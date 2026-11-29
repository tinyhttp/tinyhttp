import { Accepts } from '@tinyhttp/accepts'
import { compile } from '@tinyhttp/proxy-addr'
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
import { getHost, getIP, getIPs, getProtocol, getSubdomains, type Request } from './request.js'
import type { Response } from './response.js'
import { renderTemplate } from './response.js'
import type { TemplateEngineOptions } from './types.js'

/**
 * Extends Request and Response objects with custom properties and methods
 */
export const extendMiddleware = <EngineOptions extends TemplateEngineOptions = TemplateEngineOptions>(app: App) =>
  ((req: Request, res: Response<EngineOptions>, next: NextFunction) => {
    const { settings } = app

    res.get = getResponseHeader(res)
    req.get = getRequestHeader(req)

    if (settings?.bindAppToReqRes) {
      req.app = app
      res.app = app
    }

    if (settings?.networkExtensions) {
      let trust = settings?.['trust proxy'] || 0
      if (trust && typeof trust !== 'function') {
        trust = compile(trust)
        settings['trust proxy'] = trust
      }
      req.protocol = getProtocol(req, trust)
      req.secure = req.protocol === 'https'
      const host = getHost(req, trust)
      req.hostname = host?.hostname
      req.port = host?.port
      req.subdomains = getSubdomains(req, trust, settings.subdomainOffset)
      req.ip = getIP(req, trust)
      req.ips = getIPs(req, trust)
    }

    req.query = getQueryParams(req.url)

    req.is = reqIs(req)
    req.range = getRangeFromHeader(req)

    // Lazily cache Accepts instance to avoid creating multiple Negotiator instances per request
    let acceptsInstance: Accepts | undefined
    const getAcceptsInstance = () => {
      if (!acceptsInstance) acceptsInstance = new Accepts(req)
      return acceptsInstance
    }
    req.accepts = ((...types: string[]) => getAcceptsInstance().types(types)) as Request['accepts']
    req.acceptsCharsets = ((...charsets: string[]) =>
      getAcceptsInstance().charsets(charsets)) as Request['acceptsCharsets']
    req.acceptsEncodings = ((...encodings: string[]) =>
      getAcceptsInstance().encodings(encodings)) as Request['acceptsEncodings']
    req.acceptsLanguages = ((...languages: string[]) =>
      getAcceptsInstance().languages(languages)) as Request['acceptsLanguages']

    req.xhr = checkIfXMLHttpRequest(req)

    res.header = res.set = setHeader<Response>(res)
    res.send = send<Request, Response>(req, res)
    res.json = json<Response, Request>(res, req)
    res.status = status<Response>(res)
    res.sendStatus = sendStatus<Request, Response>(req, res)
    res.sendFile = sendFile<Request, Response>(req, res)
    res.type = setContentType<Response>(res)
    res.location = setLocationHeader<Request, Response>(req, res)
    res.links = setLinksHeader<Response>(res)
    res.vary = setVaryHeader<Response>(res)
    res.cookie = setCookie<Request, Response>(req, res)
    res.clearCookie = clearCookie<Request, Response>(req, res)
    res.render = renderTemplate(req, res, app, next)
    res.format = formatResponse(req, res, next)
    res.redirect = redirect(req, res, next)
    res.attachment = attachment<Response>(res)
    res.download = download<Request, Response>(req, res)
    res.append = append<Response>(res)
    res.locals ??= {}

    Object.defineProperty(req, 'fresh', { get: () => getFreshOrStale(req, res), configurable: true })
    Object.defineProperty(req, 'stale', { get: () => !getFreshOrStale(req, res), configurable: true })

    next()
  }) as Handler
