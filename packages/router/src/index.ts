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

const createMiddlewareFromRoute = <Req = any, Res = any>({
  path,
  handler,
  fullPath,
  method
}: MethodHandler<Req, Res> & {
  method?: Method
}) => ({
  method,
  handler: handler || (path as Handler),
  path: typeof path === 'string' ? path : '/',
  fullPath: typeof path === 'string' ? fullPath : path
})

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
    const m = createMiddlewareFromRoute<Req, Res>({ path, handler, method, type, fullPath: fullPaths?.[0] })

    let waresFromHandlers: ReturnType<typeof createMiddlewareFromRoute<Req, Res>>[] = []
    let idx = 1

    if (handlers) {
      waresFromHandlers = handlers.flat().map((handler) =>
        createMiddlewareFromRoute<Req, Res>({
          path,
          handler: handler as Handler,
          method,
          type,
          fullPath: fullPaths == null ? undefined : fullPaths[idx++]
        })
      )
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
    let appIdx = 0
    for (const mdw of [m, ...waresFromHandlers]) {
      const app = apps?.[appIdx++]
      // Pre-compile regex at registration time for better request performance
      const mdwPath = mdw.path as string | undefined
      const mdwFullPath = mdw.fullPath as string | undefined
      /* c8 ignore next -- precompiledRegex branch is tested but V8 coverage doesn't track ?? operator correctly */
      const regex = normalizeKeys(
        precompiledRegex ?? (typeof mdwPath === 'string' ? parsePath(mdwPath, isMw) : undefined)
      )
      const fullPathRegex = normalizeKeys(
        isMw && typeof mdwFullPath === 'string' ? parsePath(mdwFullPath, true) : undefined
      )
      mw.push({ ...mdw, type, path: mdwPath, fullPath: mdwFullPath, regex, fullPathRegex, app })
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
    for (const m of METHODS) {
      this[m.toLowerCase()] = this.add(m as Method)
    }
  }

  add(method: Method) {
    return (...args: RouterMethodParams<Req, Res>): this => {
      const handlers = args.slice(1).flat() as Handler<Req, Res>[]
      if (Array.isArray(args[0])) {
        for (const arg of Object.values(args[0])) {
          if (typeof arg === 'string') {
            pushMiddleware<Req, Res>(this.middleware)({
              path: arg,
              handler: handlers[0],
              handlers: handlers.slice(1),
              method,
              type: 'route'
            })
          }
        }
      } else {
        pushMiddleware<Req, Res>(this.middleware)({
          path: args[0],
          handler: handlers[0],
          handlers: handlers.slice(1),
          method,
          type: 'route'
        })
      }

      return this
    }
  }

  msearch(...args: RouterMethodParams<Req, Res>): this {
    const handlers = args.slice(1).flat() as Handler<Req, Res>[]

    pushMiddleware<Req, Res>(this.middleware)({
      path: args[0],
      handler: handlers[0],
      handlers: handlers.slice(1),
      method: 'M-SEARCH',
      type: 'route'
    })

    return this
  }

  all(...args: RouterMethodParams<Req, Res>): this {
    const handlers = args.slice(1).flat() as Handler<Req, Res>[]

    pushMiddleware(this.middleware)({
      path: args[0],
      handler: handlers[0],
      handlers: handlers.slice(1),
      type: 'route'
    })

    return this
  }

  /**
   * Push middleware to the stack
   */
  use(...args: UseMethodParams<Req, Res, App>): this {
    const base = args[0]

    const handlers = args.slice(1).flat()

    if (typeof base === 'string') {
      pushMiddleware(this.middleware)({
        path: base,
        handler: handlers[0] as Handler,
        handlers: handlers.slice(1) as Handler[],
        type: 'mw'
      })
    } else {
      pushMiddleware(this.middleware)({
        path: '/',
        handler: Array.isArray(base) ? (base[0] as Handler) : (base as Handler),
        handlers: Array.isArray(base)
          ? [...(base.slice(1) as Handler[]), ...(handlers as Handler[])]
          : (handlers as Handler[]),
        type: 'mw'
      })
    }

    return this
  }
}
