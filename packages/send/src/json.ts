import type { IncomingMessage as I, ServerResponse as S } from 'node:http'
import { sendBody } from './send.js'

type Req = Pick<I, 'method'> & { fresh?: boolean }

type Res = Pick<S, 'setHeader' | 'end' | 'removeHeader'>

type SendRes = Pick<S, 'setHeader' | 'removeHeader' | 'end' | 'getHeader' | 'statusCode'>

/**
 * Respond with stringified JSON object
 *
 * When `req` is passed, the response also gets an ETag, HTTP cache freshness and HEAD support, like `send`.
 *
 * @param res Response
 * @param req Request
 */
export const json =
  <Response extends Res = Res, Request extends Req = Req>(res: Response, req?: Request) =>
  (body: unknown, ...args: any[]): Response => {
    res.setHeader('Content-Type', 'application/json')
    const str =
      typeof body === 'string'
        ? body
        : typeof body === 'number' || typeof body === 'boolean' || typeof body === 'object'
          ? JSON.stringify(body, null, 2)
          : undefined

    if (str === undefined) {
      res.removeHeader('Content-Length')
      res.removeHeader('Transfer-Encoding')
      res.end(null, ...args)
    } else if (req) sendBody(req, res as unknown as SendRes)(str)
    else res.end(str, ...args)

    return res
  }
