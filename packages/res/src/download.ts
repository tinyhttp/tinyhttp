import type { IncomingMessage as Req, ServerResponse as Res } from 'node:http'
import { basename, extname, resolve } from 'node:path'
import type { SendFileOptions } from '@tinyhttp/send'
import { sendFile } from '@tinyhttp/send'
import { create } from 'content-disposition'
import { setContentType, setHeader } from './headers.js'

export type DownloadOptions = SendFileOptions &
  Partial<{
    headers: Record<string, string>
  }>

type Callback = (err?: any) => void

const UP_PATH_REGEXP = /(?:^|[\\/])\.\.(?:[\\/]|$)/

export const download =
  <Request extends Req = Req, Response extends Res = Res>(req: Request, res: Response) =>
  (path: string, filename?: string | Callback, options?: DownloadOptions | Callback, cb?: Callback): Response => {
    let done = cb
    let name = filename as string | null
    let opts = (options || null) as DownloadOptions | null

    // support function as second or third arg
    if (typeof filename === 'function') {
      done = filename
      name = null
    } else if (typeof options === 'function') {
      done = options
      opts = null
    }

    // set Content-Disposition when file is sent
    const headers = {
      'Content-Disposition': create(basename(name || path))
    }

    // merge user-provided headers
    if (opts?.headers) {
      for (const key of Object.keys(opts.headers)) {
        if (key.toLowerCase() !== 'content-disposition') headers[key] = opts.headers[key]
      }
    }

    // merge user-provided options
    opts = { ...opts, headers }

    // resolve() collapses `..` segments, so check before sendFile only sees the resolved path
    if (!opts.root && UP_PATH_REGEXP.test(path)) throw new TypeError('path must not contain ".."')

    // send file

    return sendFile(req, res)(opts.root ? path : resolve(path), opts, done || (() => undefined))
  }

export const attachment =
  <Response extends Res>(res: Response) =>
  (filename?: string): Response => {
    if (filename) {
      setContentType(res)(extname(filename))
      filename = basename(filename)
    }

    setHeader(res)('Content-Disposition', create(filename))

    return res
  }
