import { createReadStream, statSync } from 'node:fs'
import type { IncomingMessage as I, IncomingHttpHeaders, ServerResponse as S } from 'node:http'
import { extname, isAbsolute, join, normalize, sep } from 'node:path'
import { parseRange } from 'header-range-parser'
import { lookup } from 'mrmime'
import { createETag } from './utils.js'

const UP_PATH_REGEXP = /(?:^|[\\/])\.\.(?:[\\/]|$)/
const DOTFILE_REGEXP = /(?:^|[\\/])\.[^\\/]/
const STRONG_ETAG_REGEXP = /^"[\x21\x23-\x7e\x80-\xff]*"$/

export type ReadStreamOptions = Partial<{
  flags: string
  encoding: BufferEncoding
  fd: number
  mode: number
  autoClose: boolean
  emitClose: boolean
  start: number
  end: number
  highWaterMark: number
}>

export type SendFileOptions = ReadStreamOptions &
  Partial<{
    root: string
    /** How to handle dotfiles and files inside dot-directories. Defaults to 'ignore' (404). */
    dotfiles: 'ignore' | 'deny' | 'allow'
    headers: IncomingHttpHeaders
    caching: Partial<{
      maxAge: number
      immutable: boolean
    }>
  }>

export type Caching = Partial<{
  maxAge: number
  immutable: boolean
}>

type Req = Pick<I, 'headers'> & Partial<Pick<I, 'method'>>

type Res = Pick<S, 'setHeader' | 'statusCode' | 'writeHead' | 'getHeader' | 'destroy'> & NodeJS.WritableStream

const SUFFIX_RANGE_REGEXP = /([=,])\s*-\s*(\d+)\s*(?=,|$)/g

// RFC 9110 §14.1.2: a suffix longer than the file selects the whole file, but
// header-range-parser reports it as unsatisfiable, so rewrite it to `0-` first.
const clampSuffixRanges = (header: string, size: number): string =>
  header.replace(SUFFIX_RANGE_REGEXP, (spec, delimiter: string, length: string) =>
    size > 0 && Number(length) > size ? `${delimiter}0-` : spec
  )

export const enableCaching = (res: Res, caching: Caching): void => {
  let cc = caching.maxAge != null && `public,max-age=${caching.maxAge}`
  if (cc && caching.immutable) cc += ',immutable'
  else if (cc && caching.maxAge === 0) cc += ',must-revalidate'

  if (cc) res.setHeader('Cache-Control', cc)
}

/**
 * Sends a file by piping a stream to response.
 *
 * Infers `Content-Type` from the extension, falling back to `application/octet-stream`.
 *
 * Path argument must be absolute. To use a relative path, specify the `root` option first.
 *
 * @param res Response
 */
export const sendFile =
  <Request extends Req = Req, Response extends Res = Res>(req: Request, res: Response) =>
  (path: string, opts: SendFileOptions = {}, cb?: (err?: Error) => void): Response => {
    const { root, dotfiles = 'ignore', headers: customHeaders, encoding = 'utf-8', caching, ...options } = opts

    if (!isAbsolute(path) && !root) throw new TypeError('path must be absolute')

    const normalizedPath = root ? normalize(`.${sep}${path}`) : path
    if (UP_PATH_REGEXP.test(normalizedPath)) throw new TypeError('path must not contain ".."')

    // Check only the requested path, before joining the trusted root or checking file existence.
    if (dotfiles !== 'allow' && DOTFILE_REGEXP.test(normalizedPath)) {
      const status = dotfiles === 'deny' ? 403 : 404
      if (cb) {
        const err = new Error(status === 403 ? 'Forbidden' : 'Not Found')
        cb(Object.assign(err, { status, statusCode: status }))
      } else {
        res.writeHead(status).end()
      }
      return res
    }

    if (caching) enableCaching(res, caching)

    const filePath = root ? join(root, normalizedPath) : normalizedPath
    const stats = statSync(filePath)

    // only stream regular files: reading a directory fails after the headers are sent, and devices or FIFOs can block
    if (!stats.isFile()) {
      const err: NodeJS.ErrnoException = stats.isDirectory()
        ? Object.assign(new Error('EISDIR: illegal operation on a directory'), { code: 'EISDIR' })
        : Object.assign(new Error('EINVAL: not a regular file'), { code: 'EINVAL' })
      if (!cb) throw err
      cb(err)
      return res
    }

    const headers = { ...customHeaders }
    const lastModified = stats.mtime.toUTCString()
    headers['Last-Modified'] = lastModified

    const etagHeader = Object.keys(headers).find((name) => name.toLowerCase() === 'etag')
    const suppliedETag = etagHeader ? headers[etagHeader] : res.getHeader('ETag')
    const etag = typeof suppliedETag === 'string' ? suppliedETag : createETag(stats, encoding)
    headers[etagHeader ?? 'ETag'] = etag

    let status = res.statusCode || 200

    // RFC 9110 §14.2: a range only selects from what would otherwise be a 200, never an error page.
    const rangeHeader =
      status !== 200 ? undefined : Array.isArray(req.headers.range) ? req.headers.range[0] : req.headers.range

    // For date-based resumes, require an exact Last-Modified match and at least
    // one second since modification. Weak ETags never satisfy If-Range.
    const ifRangeHeader = req.headers['if-range']
    const ifRange = typeof ifRangeHeader === 'string' ? ifRangeHeader.trim() : undefined
    const matchesIfRange =
      ifRangeHeader === undefined ||
      (ifRange !== undefined &&
        (STRONG_ETAG_REGEXP.test(ifRange)
          ? ifRange === etag
          : ifRange === lastModified && Date.now() - stats.mtimeMs >= 1000))

    // RFC 9110 §14.2: only GET has range semantics; ignore unknown units before parsing offsets.
    if (
      (req.method === undefined || req.method === 'GET') &&
      rangeHeader &&
      /^bytes=/i.test(rangeHeader) &&
      matchesIfRange
    ) {
      // Delegate parsing to header-range-parser (a maintained fork of the parser
      // Express uses). It never yields an inverted range, so a malformed header
      // such as `bytes=10-5` can no longer produce a negative Content-Length and
      // crash the process (GHSA-w65r-fqv6-q6w9).
      const ranges = parseRange(stats.size, clampSuffixRanges(rangeHeader, stats.size), {
        combine: true,
        throwError: false
      })

      if (ranges === -1) {
        // Unsatisfiable (out of bounds or inverted) → 416.
        res
          .writeHead(416, {
            'Content-Range': `bytes */${stats.size}`
          })
          .end()
        return res
      }

      // A single satisfiable range → 206. Malformed (-2) or multi-range requests
      // fall through to a normal 200 full-body response.
      if (Array.isArray(ranges) && ranges.length === 1) {
        status = 206
        const { start, end } = ranges[0]

        options.start = start
        options.end = end

        headers['Content-Range'] = `bytes ${start}-${end}/${stats.size}`
        headers['Content-Length'] = (end - start + 1).toString()
        headers['Accept-Ranges'] = 'bytes'
      } else {
        headers['Content-Length'] = stats.size.toString()
      }
    } else {
      headers['Content-Length'] = stats.size.toString()
    }

    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v as string)

    // Apply defaults after custom headers so Node handles header names case-insensitively.
    if (!res.getHeader('Content-Type')) {
      const type = lookup(extname(path))
      res.setHeader('Content-Type', type ? `${type}; charset=utf-8` : 'application/octet-stream')
    }
    if (!res.getHeader('X-Content-Type-Options')) res.setHeader('X-Content-Type-Options', 'nosniff')

    res.writeHead(status)

    // HEAD gets the same headers as GET but no body, so the file never needs to be opened.
    if (req.method === 'HEAD') {
      res.end()
      cb?.()
      return res
    }

    const stream = createReadStream(filePath, options)

    // the headers are already sent, so a read error can only abort the response
    stream.on('error', (err) => {
      res.destroy()
      cb?.(err)
    })

    if (cb) stream.on('end', () => cb())

    stream.pipe(res)

    return res
  }
