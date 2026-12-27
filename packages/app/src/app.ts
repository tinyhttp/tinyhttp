import { createServer } from 'node:http'
import { getPathname } from '@tinyhttp/req'
import type { Handler, Middleware, NextFunction, UseMethodParams } from '@tinyhttp/router'
import { pushMiddleware, Router } from '@tinyhttp/router'
import { ExtendedIncomingMessage, ExtendedServerResponse, extendMiddleware } from './extend.js'
import type { TemplateEngineOptions } from './index.js'
import type { ErrorHandler } from './onError.js'
import { onErrorHandler } from './onError.js'
import type { Request, URLParams } from './request.js'
import type { Response } from './response.js'
import type { AppConstructor, AppInterface, AppRenderOptions, AppSettings, TemplateEngine } from './types.js'
import { View } from './view.js'

/**
 * Add leading slash if not present (e.g. path -> /path, /path -> /path)
 * @param x
 */
const lead = (x: string) => (x.charCodeAt(0) === 47 ? x : `/${x}`)

const trail = (x: string) => (x.charCodeAt(x.length - 1) === 47 ? x.substring(0, x.length - 1) : x)

const mount = (fn: App | Handler) => (fn instanceof App ? fn.attach : fn)

// Only index literal, case-insensitive route patterns. Keep middleware and
// dynamic paths in a separate list, merged by registration position.
class RouteIndex {
  readonly literals = new Map<string, number[]>()
  readonly fallback: number[] = []
  readonly patterns: (RegExp | undefined)[] = []

  constructor(stack: Middleware[]) {
    for (let i = 0; i < stack.length; i++) {
      const { path, regex, type } = stack[i]
      const pattern = regex?.pattern
      this.patterns.push(pattern)
      if (type === 'route' && path && /^\/[\w/-]+$/.test(path) && pattern?.flags === 'i') {
        const key = trail(path)
        if (pattern.source === `^${key.replaceAll('/', '\\/')}\\/?$`) {
          const name = key.toLowerCase()
          const positions = this.literals.get(name)
          if (positions) positions.push(i)
          else this.literals.set(name, [i])
          continue
        }
      }
      this.fallback.push(i)
    }
  }

  // The public middleware array can also be reordered or replaced directly.
  matches(stack: Middleware[]) {
    if (stack.length !== this.patterns.length) return false
    for (let i = 0; i < stack.length; i++) {
      if (stack[i].regex?.pattern !== this.patterns[i]) return false
    }
    return true
  }

  appendCandidates(stack: Middleware[], url: string, queue: Middleware[]) {
    const literals = this.literals.get(trail(url).toLowerCase())
    let next = 0
    for (const position of this.fallback) {
      while (literals && literals[next] < position) queue.push(stack[literals[next++]])
      queue.push(stack[position])
    }
    if (literals) {
      while (next < literals.length) queue.push(stack[literals[next++]])
    }
  }
}

/**
 * Decode named route params from a match of the route regex
 */
const decodeParams = (keys: string[], match: RegExpExecArray): URLParams => {
  const params: URLParams = {}
  for (let i = 0; i < keys.length; i++) {
    if (match[i + 1]) params[keys[i]] = decodeURIComponent(match[i + 1])
  }
  return params
}

const applyHandler = <Req, Res>(h: Handler<Req, Res>, req: Req, res: Res, next: NextFunction) => {
  try {
    // A handler can return a promise without being an async function, e.g.
    // when it forwards another promise or is a bound async function, so the
    // returned value decides rather than the function's tag.
    const result = h(req, res, next) as Promise<void> | undefined
    if (result && typeof result.then === 'function') return Promise.resolve(result).catch(next)
  } catch (e) {
    next?.(e)
  }
}

// Shared middleware for handling HEAD requests - avoids creating new object per request
const HEAD_HANDLER_MW: Middleware = {
  type: 'mw',
  handler: (req, res, next) => {
    if (req.method === 'HEAD') {
      res.statusCode = 204
      return res.end('')
    }
    next?.()
  },
  path: '/'
}

/**
 * `App` class - the starting point of tinyhttp app.
 *
 * With the `App` you can:
 * * use routing methods and `.use(...)`
 * * set no match (404) and error (500) handlers
 * * configure template engines
 * * store data in locals
 * * listen the http server on a specified port
 *
 * In case you use TypeScript, you can pass custom types to this class because it is also a generic class.
 *
 * Example:
 *
 * ```ts
 * interface CoolReq extends Request {
 *  genericsAreDope: boolean
 * }
 *
 * const app = App<any, CoolReq, Response>()
 * ```
 */

export class App<Req extends Request = Request, Res extends Response = Response>
  extends Router<App, Req, Res>
  implements AppInterface<Req, Res>
{
  middleware: Middleware<Req, Res>[] = []
  locals: Record<string, unknown> = {}
  noMatchHandler: Handler
  onError: ErrorHandler
  settings: AppSettings
  engines: Record<string, TemplateEngine> = {}
  applyExtensions?: Handler
  #extensions?: Handler
  #index?: RouteIndex
  #linearSize = 0
  attach: (req: Req, res: Res, next?: NextFunction) => void
  cache: Record<string, unknown>

  constructor(options: AppConstructor<Req, Res> = {}) {
    super()
    this.onError = options?.onError || onErrorHandler
    // @ts-expect-error typescript is not smart enough to understand "this" ts(2345)
    this.noMatchHandler = options?.noMatchHandler || this.onError.bind(this, { code: 404 })
    this.settings = {
      view: View,
      xPoweredBy: true,
      views: `${process.cwd()}/views`,
      'view cache': process.env.NODE_ENV === 'production',
      'trust proxy': 0,
      ...options.settings
    }
    if (options.applyExtensions) this.applyExtensions = options?.applyExtensions
    this.attach = this.handler.bind(this)
    this.cache = {}
  }

  set<K extends keyof AppSettings>(setting: K, value: AppSettings[K]): this {
    this.settings[setting] = value

    return this
  }

  enable<K extends keyof AppSettings>(setting: K): this {
    this.settings[setting] = true as AppSettings[K]
    return this
  }

  enabled<K extends keyof AppSettings>(setting: K) {
    return !!this.settings[setting]
  }

  disable<K extends keyof AppSettings>(setting: K): this {
    this.settings[setting] = false as AppSettings[K]

    return this
  }

  path() {
    return this.parent ? trail(this.parent.path()) + this.mountpath : ''
  }

  engine<RenderOptions extends TemplateEngineOptions = TemplateEngineOptions>(
    ext: string,
    fn: TemplateEngine<RenderOptions>
  ): this {
    this.engines[ext[0] === '.' ? ext : `.${ext}`] = fn as TemplateEngine
    return this
  }

  render<RenderOptions extends TemplateEngineOptions = TemplateEngineOptions>(
    name: string,
    data: Record<string, unknown> = {},
    options: AppRenderOptions<RenderOptions> = {} as AppRenderOptions<RenderOptions>,
    cb: (err: unknown, html?: unknown) => void = () => {}
  ) {
    let view: View | undefined

    const { _locals, ...opts } = options

    let locals = this.locals

    if (_locals) locals = { ...locals, ..._locals }

    locals = { ...locals, ...data }

    // biome-ignore lint/suspicious/noAssignInExpressions: its faster this way
    if ((opts.cache ??= this.enabled('view cache'))) {
      view = this.cache[name] as View
    }

    if (!view) {
      const ViewClass = this.settings.view!

      try {
        view = new ViewClass(name, {
          defaultEngine: this.settings['view engine'],
          root: this.settings.views,
          engines: this.engines
        })
      } catch (err) {
        return cb(err)
      }

      if (opts.cache) {
        this.cache[name] = view
      }
    }

    try {
      view.render(opts, locals, cb)
    } catch (err) {
      cb(err)
    }
  }
  use(...args: UseMethodParams<Req, Res, AppInterface<any, any>>): this {
    const { paths, handlers: fns } = this.parseUse(args)
    const pathArray = paths.map(lead)
    const mountpath = pathArray.join(', ')
    const handlers = fns.map(mount)
    const apps = fns.map((fn) => (fn instanceof App ? fn : undefined))

    for (const path of pathArray) {
      pushMiddleware(this.middleware)({ path, type: 'mw', handlers, apps })
    }

    for (const app of apps) {
      if (!app) continue
      app.mountpath = mountpath
      // @ts-expect-error typescript is not smart enough to understand "this" ts(2345)
      app.parent = this
      for (const path of pathArray) this.apps[path] = app
    }

    return this
  }

  route(path: string): App<any, any> {
    const app = new App({ settings: this.settings })

    this.use(path, app)

    return app
  }

  #routeIndex() {
    const stack = this.middleware
    if (stack.length < 32 || stack.length === this.#linearSize) return
    if (this.#index?.matches(stack)) return this.#index
    const index = new RouteIndex(stack)
    if (index.fallback.length > stack.length / 2) {
      this.#linearSize = stack.length
      this.#index = undefined
      return
    }
    this.#index = index
    return index
  }

  #find(url: string, method: string, queue: Middleware[]) {
    const start = queue.length
    const index = this.#routeIndex()
    // Filter indexed candidates in place; small or dynamic stacks scan directly.
    index?.appendCandidates(this.middleware, url, queue)
    const stack = index ? queue : this.middleware
    const isHead = method === 'HEAD'
    let previous: RegExp | undefined
    let matched = false
    let end = start
    for (let i = index ? start : 0; i < stack.length; i++) {
      const m = stack[i]
      if (m.method && m.method !== method && !(isHead && m.method === 'GET')) continue
      const pattern = m.regex?.pattern
      if (!pattern) continue
      if (pattern !== previous || pattern.global || pattern.sticky) {
        matched = pattern.test(url)
        previous = pattern
      }
      if (!matched) continue

      // Skip a mounted app when none of its middleware matches the rest of the url
      const app = m.app as App | undefined
      if (app?.middleware.length) {
        const rest = m.path === '/' ? url : lead(url.replace(pattern, ''))
        if (!app.middleware.some((mw) => mw.regex?.pattern.test(rest))) continue
      }

      // Only exclude handlers already run before a rewrite, not newly queued ones.
      if (start > 1 && queue.lastIndexOf(m, start - 1) !== -1) continue
      queue[end++] = m
    }
    queue.length = end
    if (end > start) queue.push(HEAD_HANDLER_MW)
  }

  handler<RenderOptions extends TemplateEngineOptions = TemplateEngineOptions>(
    req: Req,
    res: Res,
    next?: NextFunction
  ) {
    /* Set X-Powered-By header */
    const { xPoweredBy } = this.settings
    if (xPoweredBy) res.setHeader('X-Powered-By', typeof xPoweredBy === 'string' ? xPoweredBy : 'tinyhttp')
    let exts = this.applyExtensions || this.#extensions
    if (!exts) {
      // @ts-expect-error App is invariant in its request and response types
      exts = extendMiddleware<RenderOptions>(this)
      this.#extensions = exts
    }

    const mw: Middleware[] = [
      {
        handler: exts,
        type: 'mw',
        path: '/'
      }
    ]

    req.baseUrl = ''

    // Holds the url state the running middleware was invoked with, so that the url can be
    // restored once the middleware hands the request back to the app.
    let currentUrl = ''
    let currentBaseUrl = ''
    let currentEntryUrl: string | null = null

    const handle = (middleware: Middleware, pathname: string) => {
      const { path, handler, regex } = middleware

      const needsMatch = middleware.type === 'mw' || (Array.isArray(regex?.keys) && regex.keys.length > 0)
      const match = needsMatch || regex?.pattern.global || regex?.pattern.sticky ? regex?.pattern.exec(pathname) : null

      let params: URLParams | undefined

      if (match && regex?.keys && regex.keys.length > 0) {
        try {
          params = decodeParams(regex.keys, match)
        } catch (e) {
          console.error(e)
          if (e instanceof URIError) return res.sendStatus(400)
          throw e
        }
      }

      req.params ??= {}
      if (params) Object.assign(req.params, params)

      currentUrl = req.url
      currentBaseUrl = req.baseUrl

      if (middleware.type === 'mw') {
        const prefixLength = match?.[0].length ?? (path as string).length
        req.url = lead(req.originalUrl.slice(prefixLength))
        req.baseUrl = trail(req.originalUrl.slice(0, prefixLength))
      }

      currentEntryUrl = req.url

      req.path ??= pathname
      if (this.settings?.enableReqRoute) req.route = middleware

      return applyHandler<Req, Res>(handler as unknown as Handler<Req, Res>, req, res, next as NextFunction)
    }

    let idx = 0
    let queuedUrl: string | undefined
    let queuedPathname: string | undefined

    const loop = () => {
      req.originalUrl = req.baseUrl + req.url
      const pathname = queuedUrl === req.url && queuedPathname !== undefined ? queuedPathname : getPathname(req.url)
      queuedUrl = req.url

      // Match the middleware once per pathname. While the pathname stays the same, everything that
      // matches it is already queued.
      if (pathname !== queuedPathname) {
        // url was rewritten, rematch the middleware that has not run yet
        if (queuedPathname !== undefined) {
          mw.length = idx
          req.params = {}
        }
        queuedPathname = pathname

        this.#find(pathname, req.method as string, mw)
        if (this.parent == null) {
          mw.push({
            handler: this.noMatchHandler,
            type: 'route',
            path: '/'
          })
        }
      }

      void handle(mw[idx++], pathname)
    }

    const parentNext = next
    next = (err) => {
      if (err != null) {
        // @ts-expect-error The 'this' context of type 'this' is not assignable to method's 'this' of type 'App<Request, Response<unknown>>' ts(2345)
        return this.onError(err, req, res)
      }

      if (res.writableEnded) return

      // A middleware mounted on a path is given the url relative to that path. When it hands
      // the request back without rewriting the url itself, the original url is restored so
      // that the remaining middleware and routes are matched against it.
      if (currentEntryUrl !== null) {
        if (req.url === currentEntryUrl) {
          req.url = currentUrl
          req.baseUrl = currentBaseUrl
        }
        currentEntryUrl = null
      }

      if (idx >= mw.length) {
        parentNext?.()
        return
      }

      loop()
    }

    loop()
  }

  listen(port?: number, cb?: () => void, host?: string) {
    // a server creating already extended requests and responses saves extending each of them
    const server = this.applyExtensions
      ? createServer()
      : createServer({ IncomingMessage: ExtendedIncomingMessage, ServerResponse: ExtendedServerResponse })
    return server.on('request', this.attach).listen(port, host, cb)
  }
}
