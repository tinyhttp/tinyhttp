import { type IncomingMessage as I, ServerResponse as S } from 'node:http'
import { createETag, setCharset } from './utils.js'

type Req = Pick<I, 'method'> & { fresh?: boolean }

type Res = Pick<S, 'setHeader' | 'removeHeader' | 'end' | 'getHeader' | 'statusCode'> & Partial<Pick<S, 'headersSent'>>

/**
 * Ends the response with a prepared body, handling ETag, freshness, HEAD and bodiless statuses.
 *
 * @param req Request
 * @param res Response
 */
export const sendBody =
  <Request extends Req = Req, Response extends Res = Res>(req: Request, res: Response) =>
  (body: string | Buffer | undefined): Response => {
    const encoding = 'utf8'

    // populate ETag
    if (body && !res.getHeader('etag')) {
      // Middleware wrapping end() still receives the original string and encoding.
      if (typeof body === 'string' && res.end === S.prototype.end) body = Buffer.from(body, encoding)
      res.setHeader('etag', createETag(body, encoding))
    }

    // freshness
    if (req.fresh) res.statusCode = 304

    // strip irrelevant headers
    if (res.statusCode === 204 || res.statusCode === 304) {
      res.removeHeader('Content-Type')
      res.removeHeader('Content-Length')
      res.removeHeader('Transfer-Encoding')
      body = ''
    } else if (res.statusCode === 205) {
      res.removeHeader('Transfer-Encoding')
      res.setHeader('Content-Length', '0')
      body = ''
    } else if (
      req.method === 'HEAD' &&
      !res.headersSent &&
      res.getHeader('Content-Length') === undefined &&
      res.getHeader('Transfer-Encoding') === undefined
    ) {
      // Node cannot infer the GET length when HEAD omits the body.
      res.setHeader('Content-Length', Buffer.byteLength(body ?? '', encoding))
    }

    if (req.method === 'HEAD' || body === undefined) res.end('')
    else if (typeof body === 'string') res.end(body, encoding)
    else res.end(body)

    return res
  }

/**
 * Sends the HTTP response.
 *
 * The body parameter can be a Buffer or another ArrayBuffer view, a string, an object, an array, a number or a boolean.
 *
 * This method performs many useful tasks for simple non-streaming responses.
 * For example, it automatically assigns the Content-Length HTTP response header field (unless previously defined) and provides automatic HEAD and HTTP cache freshness support.
 *
 * @param req Request
 * @param res Response
 */
export const send =
  <Request extends Req = Req, Response extends Res = Res>(req: Request, res: Response) =>
  (body: any): Response => {
    if (body == null) return sendBody(req, res)(undefined)

    if (ArrayBuffer.isView(body)) {
      if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/octet-stream')
      const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body.buffer, body.byteOffset, body.byteLength)
      return sendBody(req, res)(buffer)
    }

    if (typeof body === 'object' || typeof body === 'number' || typeof body === 'boolean') {
      res.setHeader('Content-Type', 'application/json')
      return sendBody(req, res)(JSON.stringify(body, null, 2))
    }

    // reflect this in content-type
    const type = res.getHeader('Content-Type')

    if (type && typeof type === 'string') res.setHeader('Content-Type', setCharset(type, 'utf-8'))
    else res.setHeader('Content-Type', 'text/html; charset=utf-8')

    return sendBody(req, res)(String(body))
  }
