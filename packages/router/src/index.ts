import { parse as rg } from 'regexparam'

/* HELPER TYPES */

export type NextFunction = (err?: any) => void

export type SyncHandler<Request = any, Response = any> = (req: Request, res: Response, next: NextFunction) => void

export type AsyncHandler<Request = any, Response = any> = (
  req: Request,
  res: Response,
  next: NextFunction
) => Promise<void>

export type Handler<Request = any, Response = any> = AsyncHandler<Request, Response> | SyncHandler<Request, Response>

const METHODS = [
  'ACL',
  'BIND',
  'CHECKOUT',
  'CONNECT',
  'COPY',
  'DELETE',
  'GET',
  'HEAD',
  'LINK',
  'LOCK',
  'M-SEARCH',
  'MERGE',
  'MKACTIVITY',
  'MKCALENDAR',
  'MKCOL',
  'MOVE',
  'NOTIFY',
  'OPTIONS',
  'PATCH',
  'POST',
  'PRI',
  'PROPFIND',
  'PROPPATCH',
  'PURGE',
  'PUT',
  'REBIND',
  'REPORT',
  'SEARCH',
  'SOURCE',
  'SUBSCRIBE',
  'TRACE',
  'UNBIND',
  'UNLINK',
  'UNLOCK',
  'UNSUBSCRIBE'
] as const

export type Method = (typeof METHODS)[number]

const methodNames = METHODS.map((method) => method.toLowerCase())

export type MiddlewareType = 'mw' | 'route'

type RegexParams = {
  keys: string[] | false
  pattern: RegExp
}

type RIM<Req, Res, App> = (...args: RouterMethodParams<Req, Res>) => App

export interface Middleware<Req = any, Res = any> {
  method?: Method
  handler: Handler<Req, Res>
  path?: string
  type: MiddlewareType
  regex?: RegexParams
  fullPath?: string
  fullPathRegex?: RegexParams
  app?: unknown
}

export type MethodHandler<Req = any, Res = any> = {
  path?: string | string[] | Handler<Req, Res>
  handler?: Handler<Req, Res>
  type: MiddlewareType
  regex?: RegexParams
  fullPath?: string
}

export type RouterHandler<Req = any, Res = any> = Handler<Req, Res> | Handler<Req, Res>[] | string[]

export type RouterPathOrHandler<Req = any, Res = any> = string | RouterHandler<Req, Res>

export type RouterMethod<Req = any, Res = any> = (
  path: string | string[] | Handler<Req, Res>,
  handler?: RouterHandler<Req, Res>,
  ...handlers: RouterHandler<Req, Res>[]
) => any

type RouterMethodParams<Req = any, Res = any> = Parameters<RouterMethod<Req, Res>>

export type UseMethod<Req = any, Res = any, App extends RouterInterface<App, Req, Res> = any> = (
  path: RouterPathOrHandler<Req, Res> | App,
  handler?: RouterHandler<Req, Res> | App,
  ...handlers: (RouterHandler<Req, Res> | App)[]
) => any

export type UseMethodParams<Req = any, Res = any, App extends RouterInterface<App, Req, Res> = any> = Parameters<
  UseMethod<Req, Res, App>
>

export type RouterConstructor<App extends RouterInterface<any, any, any> = any, Req = any, Res = any> = {
  new (): RouterInterface<App, Req, Res>
}

export interface RouterInterface<App extends RouterInterface<App, Req, Res>, Req, Res> {
  add(
    method: Method
  ): (
    path: string | string[] | Handler<Req, Res>,
    handler?: RouterHandler<Req, Res> | undefined,
    ...handlers: RouterHandler<Req, Res>[]
  ) => RouterInterface<App, Req, Res>
  msearch(...args: RouterMethodParams<Req, Res>): RouterInterface<App, Req, Res>
  all(...args: RouterMethodParams<Req, Res>): RouterInterface<App, Req, Res>
  use(...args: UseMethodParams<Req, Res, App>): RouterInterface<App, Req, Res>
}

/** HELPER METHODS */

/**
 * Compile a path with `regexparam`, matching `.` literally instead of as "any character".
 * regexparam only escapes the first `.` of a param suffix (`/:file.json`) and none in static segments.
 * @param path Route or mount path
 * @param loose Allow open-ended matching, used for middleware
 */
export const parsePath = (path: string, loose?: boolean) => {
  if (!path.includes('.')) return rg(path, loose)

  const escaped = path
    .split('/')
    .map((segment) => {
      const c = segment[0]
      // wildcards ignore anything after `*`
      if (c === '*') return segment
      // keep the first `.` of a param segment unescaped, regexparam uses it to find the suffix
      const start = c === ':' ? segment.indexOf('.') + 1 : 0
      if (c === ':' && start === 0) return segment
      return segment.slice(0, start) + segment.slice(start).replace(/\\?\./g, '\\.')
    })
    .join('/')

  return rg(escaped, loose)
}

/**
 * Push wares to a middleware array
 * @param mw Middleware arrays
 */
export const pushMiddleware =
  <Req = any, Res = any>(mw: Middleware[]) =>
  ({
    path,
    handler,
    method,
    handlers,
    type,
    regex: precompiledRegex,
    fullPaths,
    apps
  }: MethodHandler<Req, Res> & {
    method?: Method
    handlers?: RouterHandler<Req, Res>[]
    fullPaths?: string[]
    apps?: unknown[]
  }): void => {
    let fns: unknown[] = handlers ?? []
    for (let i = 0; i < fns.length; i++) {
      if (typeof fns[i] !== 'function') {
        fns = fns.flat()
        break
      }
    }
    if (handler !== undefined) fns = [handler, ...fns]
    else if (typeof path === 'function') fns = [path, ...fns]
    if (!fns.length || !fns.every((fn): fn is Handler<Req, Res> => typeof fn === 'function')) {
      throw new TypeError('Expected one or more handler functions')
    }

    const isMw = type === 'mw'
    // Normalize '*' key to 'wild' for consistency with existing API
    const normalizeKeys = (regex: RegexParams | undefined): RegexParams | undefined => {
      if (!regex || !regex.keys) return regex
      return {
        ...regex,
        keys: regex.keys.map((k) => (k === '*' ? 'wild' : k))
      }
    }
    const mdwPath = typeof path === 'string' ? path : '/'
    const regex = normalizeKeys(precompiledRegex ?? parsePath(mdwPath, isMw))
    for (const [i, fn] of fns.entries()) {
      const fullPath = (typeof path === 'function' ? path : fullPaths?.[i]) as string | undefined
      const fullPathRegex = normalizeKeys(isMw && typeof fullPath === 'string' ? parsePath(fullPath, true) : undefined)
      mw.push({ method, handler: fn, type, path: mdwPath, fullPath, regex, fullPathRegex, app: apps?.[i] })
    }
  }

/**
 * tinyhttp Router. Manages middleware and has HTTP methods aliases, e.g. `app.get`, `app.put`
 */
export class Router<App extends Router = any, Req = any, Res = any> implements RouterInterface<App, Req, Res> {
  middleware: Middleware[] = []
  mountpath = '/'
  parent!: App
  apps: Record<string, App> = {}

  acl!: RIM<Req, Res, this>
  bind!: RIM<Req, Res, this>
  checkout!: RIM<Req, Res, this>
  connect!: RIM<Req, Res, this>
  copy!: RIM<Req, Res, this>
  delete!: RIM<Req, Res, this>
  get!: RIM<Req, Res, this>
  head!: RIM<Req, Res, this>
  link!: RIM<Req, Res, this>
  lock!: RIM<Req, Res, this>
  merge!: RIM<Req, Res, this>
  mkactivity!: RIM<Req, Res, this>
  mkcalendar!: RIM<Req, Res, this>
  mkcol!: RIM<Req, Res, this>
  move!: RIM<Req, Res, this>
  notify!: RIM<Req, Res, this>
  options!: RIM<Req, Res, this>
  patch!: RIM<Req, Res, this>
  post!: RIM<Req, Res, this>
  pri!: RIM<Req, Res, this>
  propfind!: RIM<Req, Res, this>
  proppatch!: RIM<Req, Res, this>
  purge!: RIM<Req, Res, this>
  put!: RIM<Req, Res, this>
  rebind!: RIM<Req, Res, this>
  report!: RIM<Req, Res, this>
  search!: RIM<Req, Res, this>
  source!: RIM<Req, Res, this>
  subscribe!: RIM<Req, Res, this>
  trace!: RIM<Req, Res, this>
  unbind!: RIM<Req, Res, this>
  unlink!: RIM<Req, Res, this>
  unlock!: RIM<Req, Res, this>
  unsubscribe!: RIM<Req, Res, this>

  constructor() {
    for (let i = 0; i < METHODS.length; i++) {
      this[methodNames[i]] = this.add(METHODS[i])
    }
  }

  #route(method: Method | undefined, args: RouterMethodParams<Req, Res>): this {
    const handlers = args.slice(1) as RouterHandler<Req, Res>[]
    const paths = Array.isArray(args[0]) ? args[0].filter((p) => typeof p === 'string') : [args[0]]

    for (const path of paths) {
      pushMiddleware<Req, Res>(this.middleware)({
        path,
        handlers,
        method,
        type: 'route'
      })
    }

    return this
  }

  add(method: Method) {
    return (...args: RouterMethodParams<Req, Res>): this => this.#route(method, args)
  }

  msearch(...args: RouterMethodParams<Req, Res>): this {
    return this.#route('M-SEARCH', args)
  }

  all(...args: RouterMethodParams<Req, Res>): this {
    return this.#route(undefined, args)
  }

  protected parseUse(args: UseMethodParams<Req, Res>) {
    const base = args[0]
    if (!Array.isArray(base)) {
      const hasPath = typeof base === 'string'
      const handlers = hasPath ? args.slice(1) : args
      return { paths: [hasPath ? base : '/'], handlers: handlers.some(Array.isArray) ? handlers.flat() : handlers }
    }

    const paths = base.filter((item): item is string => typeof item === 'string')
    const handlers = base.filter((item) => typeof item !== 'string').concat(args.slice(1).flat())

    return { paths: paths.length ? paths : ['/'], handlers }
  }

  /**
   * Push middleware to the stack
   */
  use(...args: UseMethodParams<Req, Res, App>): this {
    const { paths, handlers } = this.parseUse(args)
    for (const path of paths) {
      pushMiddleware(this.middleware)({ path, handlers, type: 'mw' })
    }

    return this
  }
}
