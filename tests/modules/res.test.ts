import path from 'node:path'
import { makeFetch } from 'supertest-fetch'
import { describe, expect, it, vi } from 'vitest'
import type { Request, Response } from '../../packages/app/src/index.js'
import {
  append,
  attachment,
  clearCookie,
  download,
  formatResponse,
  getResponseHeader,
  redirect,
  setContentType,
  setCookie,
  setHeader,
  setLinksHeader,
  setLocationHeader,
  setVaryHeader
} from '../../packages/res/src/index.js'
import { acceptParams, escapeHTML, normalizeType } from '../../packages/res/src/util.js'
import { runServer } from '../../test_helpers/runServer'

const __dirname = import.meta.dirname

describe('Response extensions', () => {
  describe('res.set(field, val)', () => {
    it('should set a string header with a string value', async () => {
      const app = runServer((_, res) => {
        setHeader(res)('hello', 'World')
        res.end()
      })

      await makeFetch(app)('/').expectHeader('hello', 'World')
    })
    it('should set an array of header values', async () => {
      const app = runServer((_, res) => {
        setHeader(res)('foo', ['bar', 'baz'])
        res.end()
      })

      await makeFetch(app)('/').expectHeader('foo', 'bar, baz')
    })
    it('should throw if `Content-Type` header is passed as an array', async () => {
      const app = runServer((_, res) => {
        try {
          setHeader(res)('content-type', ['foo', 'bar'])
        } catch (e) {
          res.statusCode = 500
          res.end((e as TypeError).message)
        }
      })
      await makeFetch(app)('/').expect(500, 'Content-Type cannot be set to an Array')
    })
    it('if the first argument is object, then map keys to values', async () => {
      const app = runServer((_, res) => {
        setHeader(res)({ foo: 'bar' })
        res.end()
      })

      await makeFetch(app)('/').expectHeader('foo', 'bar')
    })
    it('should not set a charset of one is already set', async () => {
      const app = runServer((_, res) => {
        setHeader(res)('content-type', 'text/plain; charset=UTF-8')
        res.end()
      })

      await makeFetch(app)('/').expectHeader('content-type', 'text/plain; charset=UTF-8')
    })
  })
  describe('res.get(field)', () => {
    it('should get a header with a specified field', async () => {
      const app = runServer((_, res) => {
        setHeader(res)('hello', 'World')
        res.end(getResponseHeader(res)('hello'))
      })

      await makeFetch(app)('/').expect('World')
    })
  })
  describe('res.vary(field)', () => {
    it('should set a "Vary" header properly', async () => {
      const app = runServer((_, res) => {
        setVaryHeader(res)('User-Agent').end()
      })

      await makeFetch(app)('/').expect('Vary', 'User-Agent')
    })
  })
  describe('res.redirect(url, status)', () => {
    it('should set 302 status and message about redirecting', async () => {
      const app = runServer((req, res) => {
        redirect(req, res, () => {})('/abc').end()
      })

      await makeFetch(app)('/', {
        redirect: 'manual'
      }).expect(302, 'Found. Redirecting to /abc')
    })
    it('should follow the redirect', async () => {
      const app = runServer((req, res) => {
        if (req.url === '/abc') {
          res.writeHead(200).end('Hello World')
        } else {
          redirect(req, res, () => {})('/abc').end()
        }
      })

      await makeFetch(app)('/', {
        redirect: 'follow'
      }).expect(200, 'Hello World')
    })
    it('should send an HTML link to redirect to', async () => {
      const app = runServer((req, res) => {
        if (req.url === '/abc') {
          res.writeHead(200).end('Hello World')
        } else {
          redirect(req, res, () => {})('/abc').end()
        }
      })

      await makeFetch(app)('/', {
        redirect: 'manual',
        headers: {
          Accept: 'text/html'
        }
      }).expect(302, '<p>Found. Redirecting to /abc</p>')
    })
    it('should not render redirect URLs in an anchor href', async () => {
      const xss = 'javascript:eval(document.body.innerHTML=`<p>XSS</p>`);'
      const encodedXss = 'javascript:eval(document.body.innerHTML=%60%3Cp%3EXSS%3C/p%3E%60);'

      const app = runServer((req, res) => {
        redirect(req, res, () => {})(xss).end()
      })

      await makeFetch(app)('/', {
        redirect: 'manual',
        headers: {
          Accept: 'text/html'
        }
      }).expect(302, `<p>Found. Redirecting to ${encodedXss}</p>`)
    })
    it('should not allow an open redirect via an authority backslash (GHSA-8q4p-mhxr-fq83)', async () => {
      const app = runServer((req, res) => {
        redirect(req, res, () => {})('https://evil.com\\@trusted.com').end()
      })

      await makeFetch(app)('/', {
        redirect: 'manual'
      })
        .expectStatus(302)
        .expectHeader('Location', 'https://evil.com%5C@trusted.com')
    })
    it('should send an empty response for unsupported MIME types', async () => {
      const app = runServer((req, res) => {
        redirect(req, res, (err) => res.writeHead(err.status).end(err.message))('/abc').end()
      })

      await makeFetch(app)('/', {
        redirect: 'manual',
        headers: {
          Accept: 'image/jpeg,image/webp'
        }
      }).expect(302, '')
    })
    it('should send empty body for HEAD requests', async () => {
      const app = runServer((req, res) => {
        redirect(req, res, () => {})('/abc')
      })

      const response = await makeFetch(app)('/', {
        method: 'HEAD',
        redirect: 'manual'
      })

      expect(response.status).toBe(302)
      expect(response.headers.get('location')).toBe('/abc')
      const body = await response.text()
      expect(body).toBe('')
    })
  })
  describe('res.format(obj)', () => {
    it('should send text by default', async () => {
      const app = runServer((req, res) => {
        formatResponse(req, res, () => {})({
          text: (_: Request, res: Response) => res.end('Hello World')
        }).end()
      })

      await makeFetch(app)('/').expect(200, 'Hello World')
    })
    it('should send HTML if specified in "Accepts" header', async () => {
      const app = runServer((req, res) => {
        formatResponse(req, res, () => {})({
          text: (_: Request, res: Response) => res.end('Hello World'),
          html: (_: Request, res: Response) => res.end('<h1>Hello World</h1>')
        }).end()
      })

      await makeFetch(app)('/', {
        headers: {
          Accept: 'text/html'
        }
      })
        .expect(200, '<h1>Hello World</h1>')
        .expectHeader('Content-Type', 'text/html')
    })
    it('should throw 406 status when invalid MIME is specified', async () => {
      const app = runServer((req, res) => {
        formatResponse(req, res, (err) => res.writeHead(err?.status as number).end(err?.message))({
          text: (_: Request, res: Response) => res.end('Hello World')
        }).end()
      })

      await makeFetch(app)('/', {
        headers: {
          Accept: 'foo/bar'
        }
      }).expect(406, 'Not Acceptable')
    })
    it('should call `default` as a function if specified', async () => {
      const app = runServer((req, res) => {
        formatResponse(req, res, () => {})({
          default: () => res.end('Hello World')
        }).end()
      })

      await makeFetch(app)('/').expect(200, 'Hello World')
    })
    it('should return 406 when object has no keys', async () => {
      const app = runServer((req, res) => {
        formatResponse(req, res, (err) => res.writeHead(err?.status as number).end(err?.message))({})
      })

      await makeFetch(app)('/').expect(406, 'Not Acceptable')
    })
  })
  describe('res.type(type)', () => {
    it('should detect MIME type', async () => {
      const app = runServer((_, res) => {
        setContentType(res)('html').end()
      })

      await makeFetch(app)('/').expect('Content-Type', 'text/html; charset=utf-8')
    })
    it('should detect MIME type by extension', async () => {
      const app = runServer((_, res) => {
        setContentType(res)('.html').end()
      })

      await makeFetch(app)('/').expect('Content-Type', 'text/html; charset=utf-8')
    })
    it('should fall back to application/octet-stream for an unknown extension', async () => {
      const app = runServer((_, res) => setContentType(res)('.unknown-ext').end())

      await makeFetch(app)('/').expectHeader('Content-Type', 'application/octet-stream')
    })
    it('should use full MIME type when it contains a slash', async () => {
      const app = runServer((_, res) => {
        setContentType(res)('application/json').end()
      })

      await makeFetch(app)('/').expect('Content-Type', 'application/json; charset=utf-8')
    })
  })
  describe('res.attachment(filename)', () => {
    it('should use a binary content type for an extensionless filename', async () => {
      const app = runServer((_, res) => attachment(res)('upload').end())

      await makeFetch(app)('/').expectHeader('Content-Type', 'application/octet-stream')
    })
    it('should set Content-Disposition without a filename specified', async () => {
      const app = runServer((_, res) => {
        attachment(res)().end()
      })

      await makeFetch(app)('/').expect('Content-Disposition', 'attachment')
    })
    it('should set Content-Disposition with a filename specified', async () => {
      const app = runServer((_, res) => {
        attachment(res)(path.join(__dirname, '../fixtures', 'favicon.ico')).end()
      })

      await makeFetch(app)('/').expect('Content-Disposition', 'attachment; filename=favicon.ico')
    })
    it('should strip the directory from the filename', async () => {
      const app = runServer((_, res) => {
        attachment(res)(path.join(__dirname, '../fixtures', 'nested', 'favicon.ico')).end()
      })

      await makeFetch(app)('/').expect('Content-Disposition', 'attachment; filename=favicon.ico')
    })
    it('should add an ASCII fallback for a non-ASCII filename', async () => {
      const app = runServer((_, res) => {
        attachment(res)(path.join(__dirname, '../fixtures', '€ rates.txt')).end()
      })

      await makeFetch(app)('/')
        .expect('Content-Disposition', 'attachment; filename="? rates.txt"; filename*=UTF-8\'\'%E2%82%AC%20rates.txt')
        .expect('Content-Type', 'text/plain; charset=utf-8')
    })
  })
  describe('res.download(filename)', () => {
    it('should set Content-Disposition based on path', async () => {
      const app = runServer((req, res) => {
        download(req, res)(path.join(__dirname, '../fixtures', 'favicon.ico')).end()
      })

      await makeFetch(app)('/').expect('Content-Disposition', 'attachment; filename=favicon.ico')
    })
    it('should set Content-Disposition based on filename', async () => {
      const app = runServer((req, res) => {
        download(req, res)(path.join(__dirname, '../fixtures', 'favicon.ico'), 'favicon.icon').end()
      })

      await makeFetch(app)('/').expect('Content-Disposition', 'attachment; filename=favicon.icon')
    })
    it('should respond to a HEAD request with the headers and call the callback', async () => {
      const cb = vi.fn()
      const app = runServer((req, res) => {
        download(req, res)(path.join(__dirname, '../fixtures', 'favicon.ico'), cb)
      })

      await makeFetch(app)('/', { method: 'HEAD' })
        .expectStatus(200)
        .expectHeader('Content-Disposition', 'attachment; filename=favicon.ico')
        .expectBody('')

      expect(cb).toHaveBeenCalledOnce()
      expect(cb).toHaveBeenCalledWith()
    })
    it('should pass the error to a callback', async () => {
      const cb = vi.fn()
      const app = runServer((req, res) => {
        download(req, res)(path.join(__dirname, '../fixtures'), 'some_file.png', cb).end()
      })

      await makeFetch(app)('/').expectStatus(200).expectHeader('Content-Disposition', null)
      expect(cb).toHaveBeenCalledWith(expect.objectContaining({ code: 'EISDIR' }))
    })
    it('should throw for a directory without a callback', async () => {
      const app = runServer((req, res) => {
        expect(() => download(req, res)(path.join(__dirname, '../fixtures'))).toThrow('EISDIR')
        res.end()
      })

      await makeFetch(app)('/').expectStatus(200).expectHeader('Content-Disposition', null)
    })
    it.each([
      ['an absolute', `${path.join(__dirname, '../fixtures/nested')}/../favicon.ico`],
      ['a relative', 'tests/fixtures/nested/../favicon.ico'],
      ['a backslash-separated', `${path.join(__dirname, '../fixtures/nested')}\\..\\favicon.ico`]
    ])('should throw if %s path contains ".." without root', async (_, filePath) => {
      const app = runServer((req, res) => {
        expect(() => download(req, res)(filePath)).toThrow('path must not contain ".."')
        res.end()
      })

      await makeFetch(app)('/').expectStatus(200).expectHeader('Content-Disposition', null)
    })
    it('should still reject ".." escaping root', async () => {
      const app = runServer((req, res) => {
        expect(() =>
          download(req, res)('../res.test.ts', undefined, { root: path.join(__dirname, '../fixtures') })
        ).toThrow('path must not contain ".."')
        res.end()
      })

      await makeFetch(app)('/').expectStatus(200)
    })
    it('should set "root" from options', async () => {
      const app = runServer((req, res) => {
        download(req, res)('favicon.ico', () => void 0, {
          root: path.join(__dirname, '../fixtures')
        }).end()
      })

      await makeFetch(app)('/').expect('Content-Disposition', 'attachment; filename=favicon.ico')
    })
    it(`'should pass options to sendFile's ReadStream'`, async () => {
      const app = runServer((req, res) => {
        download(req, res)(path.join(__dirname, '../fixtures', 'favicon.ico'), () => void 0, {
          encoding: 'ascii'
        }).end()
      })

      await makeFetch(app)('/').expect('Content-Disposition', 'attachment; filename=favicon.ico')
    })
    it('should set headers from options', async () => {
      const app = runServer((req, res) => {
        download(req, res)(path.join(__dirname, '../fixtures', 'favicon.ico'), () => void 0, {
          headers: {
            'X-Custom-Header': 'Value'
          }
        }).end()
      })

      await makeFetch(app)('/')
        .expect('Content-Disposition', 'attachment; filename=favicon.ico')
        .expect('X-Custom-Header', 'Value')
    })
    it('should ignore Content-Disposition header in options (case-insensitive)', async () => {
      const app = runServer((req, res) => {
        download(req, res)(path.join(__dirname, '../fixtures', 'favicon.ico'), 'custom.ico', {
          headers: {
            'content-disposition': 'should-be-ignored',
            'X-Custom-Header': 'Value'
          }
        }).end()
      })

      await makeFetch(app)('/')
        .expect('Content-Disposition', 'attachment; filename=custom.ico')
        .expect('X-Custom-Header', 'Value')
    })
    it('should work without a callback', async () => {
      const app = runServer((req, res) => {
        download(req, res)(path.join(__dirname, '../fixtures', 'favicon.ico'), 'file.ico')
      })

      await makeFetch(app)('/').expect('Content-Disposition', 'attachment; filename=file.ico').expect(200)
    })
    it('should strip the directory from a custom filename', async () => {
      const app = runServer((req, res) => {
        download(req, res)(path.join(__dirname, '../fixtures', 'favicon.ico'), 'nested/custom.ico').end()
      })

      await makeFetch(app)('/').expect('Content-Disposition', 'attachment; filename=custom.ico')
    })
    it('should add an ASCII fallback for a non-ASCII filename', async () => {
      const app = runServer((req, res) => {
        download(req, res)(path.join(__dirname, '../fixtures', 'favicon.ico'), '€ rates.txt', () => void 0).end()
      })

      await makeFetch(app)('/').expect(
        'Content-Disposition',
        'attachment; filename="? rates.txt"; filename*=UTF-8\'\'%E2%82%AC%20rates.txt'
      )
    })
  })
  describe('res.cookie(name, value, options)', () => {
    it('serializes the cookie and puts it in a Set-Cookie header', async () => {
      const app = runServer((req, res) => {
        setCookie(req, res)('hello', 'world').end()

        expect(res.getHeader('Set-Cookie')).toBe('hello=world; Path=/')
      })

      await makeFetch(app)('/').expect(200)
    })
    it('sets default path to "/" if not specified in options', async () => {
      const app = runServer((req, res) => {
        setCookie(req, res)('hello', 'world').end()

        expect(res.getHeader('Set-Cookie')).toContain('Path=/')
      })

      await makeFetch(app)('/').expect(200)
    })
    it('should throw if it is signed and and no secret is provided', async () => {
      const app = runServer((req, res) => {
        try {
          setCookie(req, res)('hello', 'world', {
            signed: true
          }).end()
        } catch (e) {
          res.end((e as TypeError).message)
        }
      })

      await makeFetch(app)('/').expect('cookieParser("secret") required for signed cookies')
    })
    it('should set "maxAge" and "expires" from options', async () => {
      const maxAge = 3600 * 24 * 365

      const app = runServer((req, res) => {
        setCookie(req, res)('hello', 'world', {
          maxAge
        }).end()

        expect(res.getHeader('Set-Cookie')).toContain(`Max-Age=${maxAge / 1000}; Path=/; Expires=`)
      })

      await makeFetch(app)('/').expect(200)
    })
    it('should not modify the options object', async () => {
      const maxAge = 3600 * 24 * 365
      const options = { maxAge }

      const app = runServer((req, res) => {
        setCookie(req, res)('a', '1', options)
        setCookie(req, res)('b', '2', options).end()
      })

      const response = await makeFetch(app)('/').expect(200)

      expect(options).toEqual({ maxAge })
      expect(response.headers.getSetCookie()).toEqual([
        expect.stringContaining(`a=1; Max-Age=${maxAge / 1000}; Path=/; Expires=`),
        expect.stringContaining(`b=2; Max-Age=${maxAge / 1000}; Path=/; Expires=`)
      ])
    })
    it('should append to Set-Cookie if called multiple times', async () => {
      const app = runServer((req, res) => {
        setCookie(req, res)('hello', 'world')
        setCookie(req, res)('foo', 'bar').end()
      })

      await makeFetch(app)('/').expect(200).expectHeader('Set-Cookie', 'hello=world; Path=/, foo=bar; Path=/')
    })
    it('should serialize object values as JSON', async () => {
      const app = runServer((req, res) => {
        setCookie(req, res)('data', { foo: 'bar', num: 42 }).end()

        // The value is URL-encoded, so j: becomes j%3A and quotes become %22
        expect(res.getHeader('Set-Cookie')).toContain('data=j%3A%7B%22foo%22%3A%22bar%22%2C%22num%22%3A42%7D')
      })

      await makeFetch(app)('/').expect(200)
    })
    it('should sign cookie when signed option is true and secret is provided', async () => {
      const app = runServer((req, res) => {
        ;(req as typeof req & { secret: string }).secret = 'my-secret'
        setCookie(req as typeof req & { secret: string }, res)('hello', 'world', {
          signed: true
        }).end()

        // Signed cookies start with 's:'
        expect(res.getHeader('Set-Cookie')).toContain('hello=s%3A')
      })

      await makeFetch(app)('/').expect(200)
    })
  })
  describe('res.clearCookie(name, options)', () => {
    it('sets path to "/" if not specified in options', async () => {
      const app = runServer((req, res) => {
        clearCookie(req, res)('cookie').end()

        expect(res.getHeader('Set-Cookie')).toContain('Path=/;')
      })

      await makeFetch(app)('/').expect(200)
    })
  })
  describe('res.append(field,value)', () => {
    it('sets new header if header not present', async () => {
      const app = runServer((_, res) => {
        append(res)('hello', 'World')
        res.end()
      })

      await makeFetch(app)('/').expectHeader('hello', 'World')
    })
    it('appends value to existing header value', async () => {
      const app = runServer((_, res) => {
        setHeader(res)('hello', 'World1')
        append(res)('hello', 'World2')
        res.end()
      })

      await makeFetch(app)('/').expectHeader('hello', ['World1', 'World2'])
    })
    it('appends value to existing header array', async () => {
      const app = runServer((_, res) => {
        setHeader(res)('hello', ['World1', 'World2'])
        append(res)('hello', 'World3')
        res.end()
      })

      await makeFetch(app)('/').expectHeader('hello', ['World1', 'World2', 'World3'])
    })
    it('appends value array to existing header value', async () => {
      const app = runServer((_, res) => {
        setHeader(res)('hello', 'World1')
        append(res)('hello', ['World2', 'World3'])
        res.end()
      })

      await makeFetch(app)('/').expectHeader('hello', ['World1', 'World2', 'World3'])
    })
  })
  describe('res.links(obj)', () => {
    it('should set "Links" header field', async () => {
      const app = runServer((_, res) => {
        setLinksHeader(res)({
          next: 'http://api.example.com/users?page=2',
          last: 'http://api.example.com/users?page=5'
        }).end()
      })

      await makeFetch(app)('/')
        .expectHeader(
          'Link',
          '<http://api.example.com/users?page=2>; rel="next", <http://api.example.com/users?page=5>; rel="last"'
        )
        .expectStatus(200)
    })
    it('should set "Links" for multiple calls', async () => {
      const app = runServer((_, res) => {
        setLinksHeader(res)({
          next: 'http://api.example.com/users?page=2',
          last: 'http://api.example.com/users?page=5'
        })

        setLinksHeader(res)({
          prev: 'http://api.example.com/users?page=1'
        })

        res.end()
      })

      await makeFetch(app)('/')
        .expectHeader(
          'Link',
          '<http://api.example.com/users?page=2>; rel="next", <http://api.example.com/users?page=5>; rel="last", <http://api.example.com/users?page=1>; rel="prev"'
        )
        .expectStatus(200)
    })
  })

  describe('res.location(url)', () => {
    it('sets the "Location" header', async () => {
      const app = runServer((req, res) => {
        setLocationHeader(req, res)('https://example.com').end()
      })

      await makeFetch(app)('/').expectHeader('Location', 'https://example.com').expectStatus(200)
    })
    it('should encode URL', async () => {
      const app = runServer((req, res) => {
        setLocationHeader(req, res)('https://google.com?q=\u2603 §10').end()
      })

      await makeFetch(app)('/').expectHeader('Location', 'https://google.com?q=%E2%98%83%20%C2%A710').expectStatus(200)
    })
    it('should not touch encoded sequences', async () => {
      const app = runServer((req, res) => {
        setLocationHeader(req, res)('https://google.com?q=%A710').end()
      })

      await makeFetch(app)('/').expectHeader('Location', 'https://google.com?q=%A710').expectStatus(200)
    })
    // GHSA-8q4p-mhxr-fq83: a backslash right after the host must be encoded to
    // %5C. Left raw, parsers that treat `\` like `/` resolve
    // `http://google.com\@apple.com` to host `google.com`, but a redirect
    // allowlist checking the string sees "google.com..." while the browser may
    // navigate to `apple.com` — an open redirect.
    it('should encode a backslash smuggled into the authority', async () => {
      const app = runServer((req, res) => {
        setLocationHeader(req, res)('http://google.com\\@apple.com').end()
      })

      await makeFetch(app)('/').expectHeader('Location', 'http://google.com%5C@apple.com').expectStatus(200)
    })
    it('should encode an authority backslash in a scheme-relative URL', async () => {
      const app = runServer((req, res) => {
        setLocationHeader(req, res)('//google.com\\@apple.com').end()
      })

      await makeFetch(app)('/').expectHeader('Location', '//google.com%5C@apple.com').expectStatus(200)
    })
    it('should encode backslashes in the path after the authority', async () => {
      const app = runServer((req, res) => {
        setLocationHeader(req, res)('https://google.com/foo\\bar\\baz').end()
      })

      await makeFetch(app)('/').expectHeader('Location', 'https://google.com/foo%5Cbar%5Cbaz').expectStatus(200)
    })
    it('should encode every backslash when the authority is followed by more', async () => {
      const app = runServer((req, res) => {
        setLocationHeader(req, res)('https://google.com\\@app\\l\\e.com').end()
      })

      await makeFetch(app)('/').expectHeader('Location', 'https://google.com%5C@app%5Cl%5Ce.com').expectStatus(200)
    })
    it('should encode characters in the fragment', async () => {
      const app = runServer((req, res) => {
        setLocationHeader(req, res)('https://google.com#\u2603 §10').end()
      })

      await makeFetch(app)('/').expectHeader('Location', 'https://google.com#%E2%98%83%20%C2%A710').expectStatus(200)
    })
    describe('"url" is back', () => {
      it('should set location from "Referer" header', async () => {
        const app = runServer((req, res) => {
          setLocationHeader(req, res)('back').end()
        })

        await makeFetch(app)('/', {
          headers: {
            Referer: '/some/page.html'
          }
        })
          .expect('Location', '/some/page.html')
          .expectStatus(200)
      })
      it('should set location from "Referrer" header', async () => {
        const app = runServer((req, res) => {
          setLocationHeader(req, res)('back').end()
        })

        await makeFetch(app)('/', {
          headers: {
            Referrer: '/some/page.html'
          }
        })
          .expect('Location', '/some/page.html')
          .expectStatus(200)
      })
      it('should prefer "Referrer" header', async () => {
        const app = runServer((req, res) => {
          setLocationHeader(req, res)('back').end()
        })

        await makeFetch(app)('/', {
          headers: {
            Referer: '/some/page1.html',
            Referrer: '/some/page2.html'
          }
        })
          .expect('Location', '/some/page2.html')
          .expectStatus(200)
      })
      it('should set the header to "/" without referrer', async () => {
        const app = runServer((req, res) => {
          setLocationHeader(req, res)('back').end()
        })

        await makeFetch(app)('/').expect('Location', '/').expectStatus(200)
      })
    })
  })
})

/**
 * Taken from https://github.com/component/escape-html/blob/master/test/index.js
 */
describe('util', () => {
  describe('escapeHTML', () => {
    it('when string is undefined should return "undefined"', () => {
      expect(escapeHTML(undefined as unknown as string)).toBe('undefined')
    })

    it('when string is null should return "null"', () => {
      expect(escapeHTML(null as unknown as string)).toBe('null')
    })

    it('when string is a number should return stringified number', () => {
      expect(escapeHTML(42 as unknown as string)).toBe('42')
    })

    it('when string is an object should return "[object Object]"', () => {
      expect(escapeHTML({} as string)).toBe('[object Object]')
    })

    describe("when string contains '\"'", () => {
      it('as only character it should replace with "&quot;"', () => {
        expect(escapeHTML('"')).toBe('&quot;')
      })

      it('as first character it should replace with "&quot;"', () => {
        expect(escapeHTML('"bar')).toBe('&quot;bar')
      })

      describe('as last character', () => {
        it('should replace with "&quot;"', () => {
          expect(escapeHTML('foo"')).toBe('foo&quot;')
        })
      })

      describe('as middle character', () => {
        it('should replace with "&quot;"', () => {
          expect(escapeHTML('foo"bar')).toBe('foo&quot;bar')
        })
      })

      describe('multiple times', () => {
        it('should replace all occurrances with "&quot;"', () => {
          expect(escapeHTML('foo""bar')).toBe('foo&quot;&quot;bar')
        })
      })
    })

    describe('when string contains "&"', () => {
      describe('as only character', () => {
        it('should replace with "&amp;"', () => {
          expect(escapeHTML('&')).toBe('&amp;')
        })
      })

      describe('as first character', () => {
        it('should replace with "&amp;"', () => {
          expect(escapeHTML('&bar')).toBe('&amp;bar')
        })
      })

      describe('as last character', () => {
        it('should replace with "&amp;"', () => {
          expect(escapeHTML('foo&')).toBe('foo&amp;')
        })
      })

      describe('as middle character', () => {
        it('should replace with "&amp;"', () => {
          expect(escapeHTML('foo&bar')).toBe('foo&amp;bar')
        })
      })

      describe('multiple times', () => {
        it('should replace all occurrances with "&amp;"', () => {
          expect(escapeHTML('foo&&bar')).toBe('foo&amp;&amp;bar')
        })
      })
    })

    describe('when string contains "\'"', () => {
      describe('as only character', () => {
        it('should replace with "&#39;"', () => {
          expect(escapeHTML("'")).toBe('&#39;')
        })
      })

      describe('as first character', () => {
        it('should replace with "&#39;"', () => {
          expect(escapeHTML("'bar")).toBe('&#39;bar')
        })
      })

      describe('as last character', () => {
        it('should replace with "&#39;"', () => {
          expect(escapeHTML("foo'")).toBe('foo&#39;')
        })
      })

      describe('as middle character', () => {
        it('should replace with "&#39;"', () => {
          expect(escapeHTML("foo'bar")).toBe('foo&#39;bar')
        })
      })

      describe('multiple times', () => {
        it('should replace all occurrances with "&#39;"', () => {
          expect(escapeHTML("foo''bar")).toBe('foo&#39;&#39;bar')
        })
      })
    })

    describe('when string contains "<"', () => {
      describe('as only character', () => {
        it('should replace with "&lt;"', () => {
          expect(escapeHTML('<')).toBe('&lt;')
        })
      })

      describe('as first character', () => {
        it('should replace with "&lt;"', () => {
          expect(escapeHTML('<bar')).toBe('&lt;bar')
        })
      })

      describe('as last character', () => {
        it('should replace with "&lt;"', () => {
          expect(escapeHTML('foo<')).toBe('foo&lt;')
        })
      })

      describe('as middle character', () => {
        it('should replace with "&lt;"', () => {
          expect(escapeHTML('foo<bar')).toBe('foo&lt;bar')
        })
      })

      describe('multiple times', () => {
        it('should replace all occurrances with "&lt;"', () => {
          expect(escapeHTML('foo<<bar')).toBe('foo&lt;&lt;bar')
        })
      })
    })

    describe('when string contains ">"', () => {
      describe('as only character', () => {
        it('should replace with "&gt;"', () => {
          expect(escapeHTML('>')).toBe('&gt;')
        })
      })

      describe('as first character', () => {
        it('should replace with "&gt;"', () => {
          expect(escapeHTML('>bar')).toBe('&gt;bar')
        })
      })

      describe('as last character', () => {
        it('should replace with "&gt;"', () => {
          expect(escapeHTML('foo>')).toBe('foo&gt;')
        })
      })

      describe('as middle character', () => {
        it('should replace with "&gt;"', () => {
          expect(escapeHTML('foo>bar')).toBe('foo&gt;bar')
        })
      })

      describe('multiple times', () => {
        it('should replace all occurrances with "&gt;"', () => {
          expect(escapeHTML('foo>>bar')).toBe('foo&gt;&gt;bar')
        })
      })
    })

    describe('when escaped character mixed', () => {
      it('should escape all occurrances', () => {
        expect(escapeHTML('&foo <> bar "fizz" l\'a')).toBe('&amp;foo &lt;&gt; bar &quot;fizz&quot; l&#39;a')
      })
    })
  })
  describe('acceptParams', () => {
    it('parses a string with only a value', () => {
      const result = acceptParams('text/html')
      expect(result).toEqual({
        value: 'text/html',
        quality: 1,
        params: {},
        originalIndex: undefined
      })
    })

    it('parses a string with a q value', () => {
      const result = acceptParams('application/json; q=0.5')
      expect(result).toEqual({
        value: 'application/json',
        quality: 0.5,
        params: {},
        originalIndex: undefined
      })
    })

    it('parses a string with multiple params', () => {
      const result = acceptParams('image/png; q=0.8; level=1')
      expect(result).toEqual({
        value: 'image/png',
        quality: 0.8,
        params: { level: '1' },
        originalIndex: undefined
      })
    })

    it('strips only spaces adjacent to delimiters', () => {
      const result = acceptParams(' text/plain  ;  q  =  0.5  ;  note  =  two words  ')
      expect(result.value).toBe(' text/plain')
      expect(result.quality).toBe(0.5)
      expect(result.params).toEqual({ note: 'two words  ' })
    })

    it('handles an index argument', () => {
      const result = acceptParams('text/plain; charset=utf-8', 3)
      expect(result).toEqual({
        value: 'text/plain',
        quality: 1,
        params: { charset: 'utf-8' },
        originalIndex: 3
      })
    })
  })

  describe('normalizeType', () => {
    it('should return full MIME type as-is when it contains "/"', () => {
      const result = normalizeType('application/json')
      expect(result.value).toBe('application/json')
      expect(result.params).toEqual({})
    })

    it('should look up MIME type when given an extension without "/"', () => {
      const result = normalizeType('json')
      expect(result.value).toBe('application/json')
      expect(result.params).toEqual({})
    })

    it('should look up MIME type for html extension', () => {
      const result = normalizeType('html')
      expect(result.value).toBe('text/html')
      expect(result.params).toEqual({})
    })
  })
})
