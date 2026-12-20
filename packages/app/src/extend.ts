import { IncomingMessage, ServerResponse } from 'node:http'
import { Accepts } from '@tinyhttp/accepts'
import { all, compile } from '@tinyhttp/proxy-addr'
import {
  checkIfXMLHttpRequest,
  getFreshOrStale,
  getQueryParams,
  getRangeFromHeader,
  getRequestHeader,
  reqIs
} from '@tinyhttp/req'
import {
  append,
  attachment,
  clearCookie,
  download,
  formatResponse,
  getResponseHeader,
  json,
  redirect,
  send,
  sendFile,
  sendStatus,
  setContentType,
  setCookie,
  setHeader,
  setLinksHeader,
  setLocationHeader,
  setVaryHeader,
  status
} from '@tinyhttp/res'
import type { NextFunction } from '@tinyhttp/router'
import type { App } from './app.js'
import type { Handler } from './index.js'
import { normalizeAddress, subdomainsFromHost } from './network.js'
import { getHost, getProtocol, type Request } from './request.js'
import type { Response } from './response.js'
import { renderTemplate } from './response.js'
import type { TemplateEngineOptions } from './types.js'

const kApp = Symbol('tinyhttp.app')
const kNext = Symbol('tinyhttp.next')
const kReq = Symbol('tinyhttp.req')
const kRes = Symbol('tinyhttp.res')
const kAccepts = Symbol('tinyhttp.accepts')
const trustNone = compile(0)
const trustAll = () => true

type ExtendedRequest = Request & { [kRes]: Response; [kAccepts]?: Accepts }
type ExtendedResponse = Response & { [kReq]: Request; [kApp]: App; [kNext]: NextFunction }

// One Accepts instance per request, shared by req.accepts* to avoid creating multiple Negotiator instances
const negotiate =
  (req: ExtendedRequest, kind: 'types' | 'charsets' | 'encodings' | 'languages') =>
  (...values: string[]) => {
    // biome-ignore lint/suspicious/noAssignInExpressions: its faster this way
    return (req[kAccepts] ??= new Accepts(req))[kind](values)
  }

/**
 * Defines a method on a prototype that is bound to the request/response it is read from.
 * The method is created on access, so requests only pay for the methods they use.
 * Assigning the property replaces it on that object only.
 */
const defineMethod = <T>(proto: object, name: string, create: (self: T) => unknown) =>
  Object.defineProperty(proto, name, {
    configurable: true,
    get(this: T) {
      return create(this)
    },
    set(value: unknown) {
      Object.defineProperty(this, name, { value, writable: true, configurable: true, enumerable: true })
    }
  })

const createRequestProto = (base: object) => {
  const proto = Object.create(base)
  const method = (name: string, create: (req: ExtendedRequest) => unknown) => defineMethod(proto, name, create)

  method('get', (req) => getRequestHeader(req))
  method('is', (req) => reqIs(req))
  method('range', (req) => getRangeFromHeader(req))
  method('accepts', (req) => negotiate(req, 'types'))
  method('acceptsCharsets', (req) => negotiate(req, 'charsets'))
  method('acceptsEncodings', (req) => negotiate(req, 'encodings'))
  method('acceptsLanguages', (req) => negotiate(req, 'languages'))

  Object.defineProperty(proto, 'fresh', {
    configurable: true,
    get(this: ExtendedRequest) {
      return getFreshOrStale(this, this[kRes])
    }
  })
  Object.defineProperty(proto, 'stale', {
    configurable: true,
    get(this: ExtendedRequest) {
      return !getFreshOrStale(this, this[kRes])
    }
  })

  return proto
}

const createResponseProto = (base: object) => {
  const proto = Object.create(base)
  const method = (name: string, create: (res: ExtendedResponse) => unknown) => defineMethod(proto, name, create)

  method('get', (res) => getResponseHeader(res))
  method('header', (res) => setHeader<Response>(res))
  method('set', (res) => setHeader<Response>(res))
  method('send', (res) => send<Request, Response>(res[kReq], res))
  method('json', (res) => json<Response, Request>(res, res[kReq]))
  method('status', (res) => status<Response>(res))
  method('sendStatus', (res) => sendStatus<Request, Response>(res[kReq], res))
  method('sendFile', (res) => sendFile<Request, Response>(res[kReq], res))
  method('type', (res) => setContentType<Response>(res))
  method('location', (res) => setLocationHeader<Request, Response>(res[kReq], res))
  method('links', (res) => setLinksHeader<Response>(res))
  method('vary', (res) => setVaryHeader<Response>(res))
  method('cookie', (res) => setCookie<Request, Response>(res[kReq], res))
  method('clearCookie', (res) => clearCookie<Request, Response>(res[kReq], res))
  method('render', (res) => renderTemplate(res[kReq], res, res[kApp], res[kNext]))
  method('format', (res) => formatResponse(res[kReq], res, res[kNext]))
  method('redirect', (res) => redirect(res[kReq], res, res[kNext]))
  method('attachment', (res) => attachment<Response>(res))
  method('download', (res) => download<Request, Response>(res[kReq], res))
  method('append', (res) => append<Response>(res))

  return proto
}

// Extended prototypes, keyed by the prototype they extend (e.g. IncomingMessage.prototype)
const requestProtos = new WeakMap<object, object>()
const responseProtos = new WeakMap<object, object>()
const extendedProtos = new WeakSet<object>()

const getExtendedProto = (base: object, protos: WeakMap<object, object>, create: (base: object) => object) => {
  let proto = protos.get(base)
  if (!proto) {
    proto = create(base)
    protos.set(base, proto)
    extendedProtos.add(proto)
  }
  return proto
}

const extendProto = (obj: object, protos: WeakMap<object, object>, create: (base: object) => object) => {
  const base = Object.getPrototypeOf(obj)
  // already extended, e.g. by the app this one is mounted on or by the server
  if (extendedProtos.has(base)) return

  Object.setPrototypeOf(obj, getExtendedProto(base, protos, create))
}

/**
 * Request and response classes that already have the extensions, for `createServer`.
 * Swapping the prototype of every request and response is comparatively slow.
 */
export class ExtendedIncomingMessage extends IncomingMessage {}
export class ExtendedServerResponse<Req extends IncomingMessage = IncomingMessage> extends ServerResponse<Req> {}

Object.setPrototypeOf(
  ExtendedIncomingMessage.prototype,
  getExtendedProto(IncomingMessage.prototype, requestProtos, createRequestProto)
)
Object.setPrototypeOf(
  ExtendedServerResponse.prototype,
  getExtendedProto(ServerResponse.prototype, responseProtos, createResponseProto)
)
extendedProtos.add(ExtendedIncomingMessage.prototype)
extendedProtos.add(ExtendedServerResponse.prototype)

/**
 * Extends Request and Response objects with custom properties and methods
 */
export const extendMiddleware = <EngineOptions extends TemplateEngineOptions = TemplateEngineOptions>(app: App) =>
  ((req: ExtendedRequest, res: ExtendedResponse & Response<EngineOptions>, next: NextFunction) => {
    const { settings } = app

    extendProto(req, requestProtos, createRequestProto)
    extendProto(res, responseProtos, createResponseProto)

    req[kRes] = res
    res[kReq] = req
    res[kApp] = app
    res[kNext] = next

    if (settings?.bindAppToReqRes) {
      req.app = app
      res.app = app
    }

    if (settings?.networkExtensions) {
      let trust = settings['trust proxy'] || trustNone
      if (typeof trust !== 'function') {
        trust = trust === true ? trustAll : compile(trust)
        settings['trust proxy'] = trust
      }
      req.protocol = getProtocol(req, trust)
      req.secure = req.protocol === 'https'
      const host = getHost(req, trust)
      req.hostname = host?.hostname
      req.port = host?.port
      req.subdomains = subdomainsFromHost(host?.hostname, settings.subdomainOffset)
      const addresses = all(req, trust)
      req.ip = normalizeAddress(addresses[addresses.length - 1])
      req.ips = addresses
    }

    req.query = getQueryParams(req.url)
    req.xhr = checkIfXMLHttpRequest(req)

    res.locals ??= {}

    next()
  }) as Handler
