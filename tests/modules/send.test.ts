import fs, { createReadStream } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { gzipSync } from 'node:zlib'
import { makeFetch } from 'supertest-fetch'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { App } from '../../packages/app/src'
import { json, send, sendFile, sendStatus, status } from '../../packages/send/src'
import { runServer } from '../../test_helpers/runServer'

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  const createReadStream = vi.fn(actual.createReadStream)
  return { ...actual, createReadStream, default: { ...actual, createReadStream } }
})

const __dirname = import.meta.dirname

describe('json(body)', () => {
  it('should send a json-stringified reply when an object is passed', async () => {
    const app = runServer((_, res) => json(res)({ hello: 'world' }))

    await makeFetch(app)('/').expect({ hello: 'world' })
  })
  it('should set a content-type header properly', async () => {
    const app = runServer((_, res) => json(res)({ hello: 'world' }))

    await makeFetch(app)('/').expectHeader('content-type', 'application/json')
  })
  it('should be able to respond with booleans', async () => {
    const app = runServer((_, res) => json(res)(true))

    await makeFetch(app)('/').expectBody('true')
  })
  it('should be able to respond with numbers', async () => {
    const app = runServer((_, res) => json(res)(123))

    await makeFetch(app)('/').expectBody('123')
  })
  it('should be able to respond with strings', async () => {
    const app = runServer((_, res) => json(res)('hello'))

    await makeFetch(app)('/').expectBody('hello')
  })
  it('should send "null" when null is passed', async () => {
    const app = runServer((_, res) => json(res)(null))

    await makeFetch(app)('/').expectHeader('Content-Type', 'application/json').expectBody('null')
  })
  it('should send an empty body when undefined is passed', async () => {
    const app = runServer((_, res) => json(res)(undefined))

    await makeFetch(app)('/').expectBody('')
  })
  it('should generate an ETag and respond with 304 for fresh requests when req is passed', async () => {
    const app = new App()
    app.use((_req, res) => res.json({ hello: 'world' }))
    const fetch = makeFetch(app.listen())

    const response = await fetch('/').expectStatus(200).expectBody({ hello: 'world' })
    const etag = response.headers.get('ETag')
    expect(etag).toBeTruthy()

    // fetch adds `Cache-Control: no-cache` to conditional requests unless one is set
    await fetch('/', { headers: { 'If-None-Match': etag ?? '', 'Cache-Control': 'max-age=3600' } })
      .expectStatus(304)
      .expectHeader('Content-Type', null)
  })
  it('should send no body on a HEAD request when req is passed', async () => {
    const app = new App()
    app.use((_req, res) => res.json({ hello: 'world' }))

    await makeFetch(app.listen())('/', { method: 'HEAD' })
      .expectStatus(200)
      .expectHeader('Content-Type', 'application/json')
      .expectBody('')
  })
  it('should send the Content-Length of a GET on a HEAD request when req is passed', async () => {
    const app = new App()
    app.use((_req, res) => res.json({ hello: 'world' }))
    const fetch = makeFetch(app.listen())

    await fetch('/').expectStatus(200).expectHeader('Content-Length', '22')

    await fetch('/', { method: 'HEAD' }).expectStatus(200).expectHeader('Content-Length', '22').expectBody('')
  })
})

describe('send(body)', () => {
  it('sends identical UTF-8 bytes and ETags with and without an end wrapper', async () => {
    const body = 'héllo 世界 🌍'
    const app = runServer((req, res) => {
      if (req.url === '/wrapped') {
        const end = res.end.bind(res)
        res.end = ((chunk: string, encoding: BufferEncoding) => {
          expect(chunk).toBe(body)
          expect(encoding).toBe('utf8')
          return end(chunk, encoding)
        }) as typeof res.end
      }
      send(req, res)(body)
    })
    const fetch = makeFetch(app)
    const response = await fetch('/').expectBody(body)
    const wrapped = await fetch('/wrapped').expectBody(body)
    expect(response.headers.has('etag')).toBe(true)
    expect(wrapped.headers.get('etag')).toBe(response.headers.get('etag'))
  })
  it('should send a plain text', async () => {
    const app = runServer((req, res) => send(req, res)('Hello World'))

    await makeFetch(app)('/').expect('Hello World')
  })
  it('should set HTML content-type header when sending plain text', async () => {
    const app = runServer((req, res) => send(req, res)('Hello World'))

    await makeFetch(app)('/').expectHeader('Content-Type', 'text/html; charset=utf-8')
  })
  it('should generate an eTag on a plain text response', async () => {
    const app = runServer((req, res) => send(req, res)('Hello World'))

    await makeFetch(app)('/').expectHeader('etag', 'W/"b-Ck1VqNd45QIvq3AZd8XYQLvEhtA"')
  })
  it('should send a JSON response', async () => {
    const app = runServer((req, res) => send(req, res)({ hello: 'world' }))

    await makeFetch(app)('/').expectHeader('Content-Type', 'application/json').expectBody({ hello: 'world' })
  })
  it.each([
    [true, 'true'],
    [false, 'false'],
    [0, '0'],
    [123, '123']
  ])('should send %s as JSON', async (body, expected) => {
    const app = runServer((req, res) => send(req, res)(body))

    await makeFetch(app)('/').expectStatus(200).expectHeader('Content-Type', 'application/json').expectBody(expected)
  })
  it('should send a Uint8Array as binary', async () => {
    const app = runServer((req, res) => send(req, res)(new Uint8Array([104, 105])))

    await makeFetch(app)('/').expectHeader('Content-Type', 'application/octet-stream').expectBody('hi')
  })
  it('should send only the viewed bytes of a typed array', async () => {
    const bytes = new Uint8Array([120, 104, 105, 120])
    const app = runServer((req, res) => send(req, res)(new Uint8Array(bytes.buffer, 1, 2)))

    await makeFetch(app)('/').expectBody('hi')
  })
  it('should not send Content-Type on 304 for a buffer response', async () => {
    const app = new App()
    app.use((_req, res) => res.set('ETag', '"abc"').send(Buffer.from('Hello World')))

    await makeFetch(app.listen())('/', { headers: { 'If-None-Match': '"abc"', 'Cache-Control': 'max-age=3600' } })
      .expectStatus(304)
      .expectHeader('Content-Type', null)
  })
  it('should not send Content-Type on 304 for a JSON response', async () => {
    const app = new App()
    app.use((_req, res) => res.set('ETag', '"abc"').send({ hello: 'world' }))

    await makeFetch(app.listen())('/', { headers: { 'If-None-Match': '"abc"', 'Cache-Control': 'max-age=3600' } })
      .expectStatus(304)
      .expectHeader('Content-Type', null)
  })
  it('should send a buffer', async () => {
    const app = runServer((req, res) => send(req, res)(Buffer.from('Hello World')))

    await makeFetch(app)('/').expect('Hello World')
  })
  it('should preserve Content-Type when sending buffer with Content-Type already set', async () => {
    const app = runServer((req, res) => {
      res.setHeader('Content-Type', 'application/custom-binary')
      send(req, res)(Buffer.from('binary data'))
    })

    await makeFetch(app)('/').expectHeader('Content-Type', 'application/custom-binary')
  })
  it('should handle a body that needs toString conversion', async () => {
    const app = runServer((req, res) => send(req, res)(12345n as unknown as string))

    await makeFetch(app)('/').expect('12345')
  })
  it('should send nothing on a HEAD request', async () => {
    const app = runServer((req, res) => send(req, res)('Hello World'))

    await makeFetch(app)('/', {
      method: 'HEAD'
    }).expectBody('')
  })
  it('should send the Content-Length of a GET on a HEAD request', async () => {
    const app = runServer((req, res) => send(req, res)('héllo 世界'))
    const fetch = makeFetch(app)

    const get = await fetch('/').expectStatus(200).expectHeader('Content-Length', '13')

    const head = await fetch('/', { method: 'HEAD' })
      .expectStatus(200)
      .expectHeader('Content-Length', '13')
      .expectBody('')
    expect(head.headers.get('ETag')).toBe(get.headers.get('ETag'))
  })
  it.each(['', null])('should send a zero Content-Length for an empty HEAD response to send(%j)', async (body) => {
    const fetch = makeFetch(runServer((req, res) => send(req, res)(body)))

    await fetch('/').expectHeader('Content-Length', '0')
    await fetch('/', { method: 'HEAD' }).expectHeader('Content-Length', '0').expectBody('')
  })
  it('should finish a HEAD response without setting Content-Length after headers are flushed', async () => {
    const onError = vi.fn((_err, _req, res) => res.end())
    const app = new App({ onError })
    app.use((_req, res) => {
      res.flushHeaders()
      res.send(null)
    })

    await makeFetch(app.listen())('/', { method: 'HEAD' })
      .expectStatus(200)
      .expectHeader('Content-Length', null)
      .expectBody('')
    expect(onError).not.toHaveBeenCalled()
  })
  it('should preserve an explicit numeric Content-Length of zero on HEAD', async () => {
    const app = runServer((req, res) => {
      res.setHeader('Content-Length', 0)
      send(req, res)('Hello')
    })

    await makeFetch(app)('/', { method: 'HEAD' }).expectHeader('Content-Length', '0').expectBody('')
  })
  it('should not add Content-Length when Transfer-Encoding is set on HEAD', async () => {
    const app = runServer((req, res) => {
      res.setHeader('Transfer-Encoding', 'chunked')
      send(req, res)('Hello')
    })

    await makeFetch(app)('/', { method: 'HEAD' })
      .expectHeader('Transfer-Encoding', 'chunked')
      .expectHeader('Content-Length', null)
      .expectBody('')
  })
  it('should send nothing if body is empty', async () => {
    const app = runServer((req, res) => send(req, res)(null))

    await makeFetch(app)('/').expectBody('')
  })
  it('should remove some headers for 204 status', async () => {
    const app = runServer((req, res) => {
      res.statusCode = 204

      send(req, res)('Hello World')
    })

    await makeFetch(app)('/')
      .expectHeader('Content-Length', null)
      .expectHeader('Content-Type', null)
      .expectHeader('Transfer-Encoding', null)
  })
  it('should send an empty 205 response despite an existing nonzero Content-Length', async () => {
    const app = runServer((req, res) => {
      res.statusCode = 205
      res.setHeader('Content-Length', '11')
      send(req, res)('Hello World')
    })

    await makeFetch(app)('/').expectStatus(205).expectHeader('Content-Length', '0').expectBody('')
  })
  it('should remove some headers for 304 status', async () => {
    const app = runServer((req, res) => {
      res.statusCode = 304

      send(req, res)('Hello World')
    })

    await makeFetch(app)('/')
      .expectHeader('Content-Length', null)
      .expectHeader('Content-Type', null)
      .expectHeader('Transfer-Encoding', null)
  })
  it("should set Content-Type to application/octet-stream for buffers if the header hasn't been set before", async () => {
    const app = runServer((req, res) => send(req, res)(Buffer.from('Hello World', 'utf-8')).end())

    await makeFetch(app)('/').expectHeader('Content-Type', 'application/octet-stream')
  })
  it('should set 304 status for fresh requests', async () => {
    const etag = 'abc'

    const app = new App()

    const server = app.listen()

    app.use((_req, res) => {
      const str = Array(1000).join('-')
      res.set('ETag', etag).send(str)
    })

    await makeFetch(server)('/', {
      headers: {
        'If-None-Match': etag,
        'Cache-Control': 'max-age=3600'
      }
    }).expectStatus(304)
  })
  it.each([
    ['"current"', 'Tue, 20 Oct 2015 07:28:00 GMT', 304],
    ['"other"', 'Thu, 22 Oct 2015 07:28:00 GMT', 200],
    ['*', 'Tue, 20 Oct 2015 07:28:00 GMT', 304],
    ['"old",\tW/"current"', 'Tue, 20 Oct 2015 07:28:00 GMT', 304],
    ['', 'Thu, 22 Oct 2015 07:28:00 GMT', 304],
    ['', 'Tue, 20 Oct 2015 07:28:00 GMT', 200]
  ])('should evaluate If-None-Match %j and If-Modified-Since %s', async (validator, modifiedSince, expectedStatus) => {
    const app = new App()
    app.use((_req, res) => {
      res.set('ETag', '"current"').set('Last-Modified', 'Wed, 21 Oct 2015 07:28:00 GMT').send('Hello World')
    })
    await makeFetch(app.listen())('/', {
      headers: {
        'If-None-Match': validator,
        'If-Modified-Since': modifiedSince,
        'Cache-Control': 'max-age=3600'
      }
    }).expectStatus(expectedStatus)
  })
})

describe('status(status)', () => {
  it('sets response status', async () => {
    const app = runServer((_, res) => status(res)(418).end())

    await makeFetch(app)('/').expectStatus(418)
  })
  it('supports nesting', async () => {
    const app = runServer((_, res) => {
      const r = status(res)(418)

      expect(r).toBe(res)

      r.end()
    })

    await makeFetch(app)('/').expectStatus(418)
  })
})

describe('sendStatus(status)', () => {
  it(`should send "I'm a teapot" when argument is 418`, async () => {
    const app = runServer((req, res) => sendStatus(req, res)(418).end())

    await makeFetch(app)('/').expect("I'm a Teapot")
  })
  it('should send an empty 205 response instead of the status text', async () => {
    const app = runServer((req, res) => {
      res.setHeader('Transfer-Encoding', 'chunked')
      sendStatus(req, res)(205)
    })

    await makeFetch(app)('/')
      .expectStatus(205)
      .expectHeader('Content-Length', '0')
      .expectHeader('Transfer-Encoding', null)
      .expectBody('')
  })
  it('should send stringified status code for unsupported status codes', async () => {
    const app = runServer((req, res) => sendStatus(req, res)(999).end())

    await makeFetch(app)('/').expect(999, '999')
  })
})

describe('sendFile(path)', () => {
  const testFilePath = path.resolve(__dirname, 'test.txt')

  beforeAll(() => {
    fs.writeFileSync(testFilePath, 'Hello World')
  })

  afterAll(() => {
    fs.unlinkSync(testFilePath)
  })

  it('should send the file', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath, {}))

    await makeFetch(app)('/').expect('Hello World')
  })

  it('should throw if absolute path contains ".." without root', async () => {
    const app = runServer(async (req, res) => {
      try {
        sendFile(req, res)('/tmp/../../../etc/passwd')
      } catch (err) {
        expect(err.message).toMatch(/must not contain/)

        res.end()

        return
      }

      throw new Error('Did not throw an error')
    })

    await makeFetch(app)('/')
  })
  it('should throw if path is not absolute', async () => {
    const app = runServer(async (req, res) => {
      try {
        sendFile(req, res)('../relative/path', {})
      } catch (err) {
        expect(err.message).toMatch(/absolute/)

        res.end()

        return
      }

      throw new Error('Did not throw an error')
    })

    await makeFetch(app)('/')
  })
  it('should set the Content-Type header based on the filename', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath, {}))

    await makeFetch(app)('/')
      .expectHeader('Content-Type', 'text/plain; charset=utf-8')
      .expectHeader('X-Content-Type-Options', 'nosniff')
  })
  it.each(['upload', 'upload.unknown-ext'])('should serve %s as binary when the type is unknown', async (name) => {
    const root = fs.mkdtempSync(path.join(tmpdir(), 'tinyhttp-send-'))
    try {
      fs.writeFileSync(path.join(root, name), 'Hello World')
      const app = runServer((req, res) => sendFile(req, res)(name, { root }))

      await makeFetch(app)('/')
        .expectHeader('Content-Type', 'application/octet-stream')
        .expectHeader('X-Content-Type-Options', 'nosniff')
        .expectBody('Hello World')
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })
  it('should send a relative path inside root', async () => {
    const app = runServer((req, res) => sendFile(req, res)('test.txt', { root: __dirname }))

    await makeFetch(app)('/').expect('Hello World')
  })
  it('should send a normalized path inside root', async () => {
    const app = runServer((req, res) => sendFile(req, res)('foo/../test.txt', { root: __dirname }))

    await makeFetch(app)('/').expect('Hello World')
  })
  it('should keep an absolute-looking path inside root', async () => {
    const app = runServer((req, res) => sendFile(req, res)('/test.txt', { root: __dirname }))

    await makeFetch(app)('/').expect('Hello World')
  })
  describe('dotfiles', () => {
    let root: string
    beforeAll(() => {
      root = fs.mkdtempSync(path.join(tmpdir(), 'tinyhttp-dotfiles-'))
      fs.mkdirSync(path.join(root, 'docs', '.archive'), { recursive: true })
      fs.writeFileSync(path.join(root, '.note'), 'note')
      fs.writeFileSync(path.join(root, 'docs', '.archive', 'page.txt'), 'page')
    })
    afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

    it.each(['.note', 'docs/../.note', '/docs/.archive/page.txt', 'docs\\.archive\\page.txt', '.missing'])(
      'should return 404 for %s without applying file headers',
      async (name) => {
        const app = new App()
        app.get('/', (_req, res) => res.sendFile(name, { root, caching: { maxAge: 60 } }))

        await makeFetch(app.listen())('/')
          .expectStatus(404)
          .expectHeader('Cache-Control', null)
          .expectHeader('ETag', null)
          .expectBody('')
      }
    )
    it('should also ignore dotfiles in absolute paths without root', async () => {
      const app = runServer((req, res) => sendFile(req, res)(path.join(root, '.note')))
      await makeFetch(app)('/').expectStatus(404).expectBody('')
    })
    it('should check only the normalized path below root', async () => {
      const dir = path.join(root, 'docs', '.archive')
      const app = runServer((req, res) => sendFile(req, res)('.other/../page.txt', { root: dir }))
      await makeFetch(app)('/').expect(200, 'page')
    })
    it('should deny a file inside a dot-directory with 403 on HEAD', async () => {
      const app = runServer((req, res) => sendFile(req, res)('docs/.archive/page.txt', { root, dotfiles: 'deny' }))
      await makeFetch(app)('/', { method: 'HEAD' }).expectStatus(403).expectHeader('Last-Modified', null)
    })
    it.each([
      ['ignore', 404],
      ['deny', 403]
    ] as const)('should let the callback handle dotfiles: %s before sending headers', async (dotfiles, status) => {
      const cb = vi.fn()
      const app = runServer((req, res) => {
        sendFile(req, res)('.note', { root, dotfiles }, cb)
        expect(res.headersSent).toBe(false)
        res.end('handled')
      })
      await makeFetch(app)('/').expect(200, 'handled')
      expect(cb).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ status, statusCode: status }))
    })
    it('should apply the same policy to downloads regardless of the suggested filename', async () => {
      const app = new App()
      app.get('/default', (_req, res) => res.download('.note', 'note.txt', { root }))
      app.get('/allow', (_req, res) => res.download('.note', 'note.txt', { root, dotfiles: 'allow' }))
      const fetch = makeFetch(app.listen())

      await fetch('/default').expectStatus(404).expectHeader('Content-Disposition', null).expectBody('')
      await fetch('/allow').expect(200, 'note').expectHeader('Content-Disposition', 'attachment; filename=note.txt')
    })
  })
  it('should throw if path traverses outside root', async () => {
    const app = runServer((req, res) => {
      try {
        sendFile(req, res)('../relative/path', { root: __dirname })
      } catch (err) {
        expect(err.message).toMatch(/must not contain/)

        res.end()

        return
      }

      throw new Error('Did not throw an error')
    })

    await makeFetch(app)('/')
  })
  it('should throw if normalized path traverses outside root', async () => {
    const app = runServer((req, res) => {
      try {
        sendFile(req, res)('foo/../../test.txt', { root: __dirname })
      } catch (err) {
        expect(err.message).toMatch(/must not contain/)

        res.end()

        return
      }

      throw new Error('Did not throw an error')
    })

    await makeFetch(app)('/')
  })
  it('should inherit the previously set Content-Type header', async () => {
    const app = runServer((req, res) => {
      res.setHeader('Content-Type', 'text/markdown')

      sendFile(req, res)(testFilePath, {})
    })

    await makeFetch(app)('/').expectHeader('Content-Type', 'text/markdown')
  })
  it.each(['Content-Type', 'content-type'])('should honor %s in options.headers', async (name) => {
    const headers = { [name]: 'application/octet-stream' }
    const app = runServer((req, res) => sendFile(req, res)(testFilePath, { headers }))

    await makeFetch(app)('/').expectHeader('Content-Type', 'application/octet-stream')
  })
  it('should allow custom headers through the options param', async () => {
    const HEADER_NAME = 'Test-Header'
    const HEADER_VALUE = 'Hello World'

    const app = runServer((req, res) => sendFile(req, res)(testFilePath, { headers: { [HEADER_NAME]: HEADER_VALUE } }))

    await makeFetch(app)('/').expectHeader(HEADER_NAME, HEADER_VALUE)
  })

  it.each(['items=0-4', 'items=666-777', 'items=10-5'])(
    'should ignore an unsupported range unit (%s)',
    async (range) => {
      const app = runServer((req, res) => sendFile(req, res)(testFilePath))
      await makeFetch(app)('/', { headers: { Range: range } })
        .expectStatus(200)
        .expectHeader('Content-Range', null)
        .expectHeader('Content-Length', '11')
        .expect('Hello World')
    }
  )
  it.each([
    ['HEAD', 'bytes=0-4'],
    ['HEAD', 'bytes=666-777'],
    ['HEAD', 'bytes=10-5'],
    ['POST', 'bytes=0-4'],
    ['POST', 'bytes=666-777'],
    ['POST', 'bytes=10-5']
  ])('should ignore Range on a %s request (%s)', async (method, range) => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath))
    await makeFetch(app)('/', { method, headers: { Range: range } })
      .expectStatus(200)
      .expectHeader('Content-Range', null)
      .expectHeader('Content-Length', '11')
      .expectBody(method === 'HEAD' ? '' : 'Hello World')
  })
  describe('HEAD request', () => {
    it('should send the headers of a GET without opening the file', async () => {
      const app = runServer((req, res) => sendFile(req, res)(testFilePath))
      const fetch = makeFetch(app)
      const get = await fetch('/').expectStatus(200).expectBody('Hello World')
      vi.mocked(createReadStream).mockClear()

      const head = await fetch('/', { method: 'HEAD' })
        .expectStatus(200)
        .expectHeader('Content-Length', '11')
        .expectHeader('Content-Type', 'text/plain; charset=utf-8')
        .expectBody('')

      expect(createReadStream).not.toHaveBeenCalled()
      expect(head.headers.get('ETag')).toBe(get.headers.get('ETag'))
      expect(head.headers.get('Last-Modified')).toBe(get.headers.get('Last-Modified'))
    })
    it('should call the callback without an error', async () => {
      const cb = vi.fn()
      const app = runServer((req, res) => sendFile(req, res)(testFilePath, {}, cb))

      await makeFetch(app)('/', { method: 'HEAD' }).expectStatus(200).expectBody('')

      expect(cb).toHaveBeenCalledOnce()
      expect(cb).toHaveBeenCalledWith()
    })
    it('should keep custom headers and answer 200 even when a Range is requested', async () => {
      const app = runServer((req, res) => sendFile(req, res)(testFilePath, { headers: { 'Test-Header': 'Hello' } }))

      await makeFetch(app)('/', { method: 'HEAD', headers: { Range: 'bytes=0-4' } })
        .expectStatus(200)
        .expectHeader('Test-Header', 'Hello')
        .expectHeader('Content-Range', null)
        .expectHeader('Content-Length', '11')
        .expectBody('')

      expect(createReadStream).not.toHaveBeenCalled()
    })
    it('should still read the file for a GET request', async () => {
      vi.mocked(createReadStream).mockClear()
      const app = runServer((req, res) => sendFile(req, res)(testFilePath))

      await makeFetch(app)('/').expectStatus(200).expectBody('Hello World')

      expect(createReadStream).toHaveBeenCalledOnce()
    })
  })
  describe('read errors', () => {
    const dirPath = path.join(__dirname, '../fixtures/folder')
    const failingStream = () =>
      new Readable({
        read() {
          this.destroy(new Error('read failed'))
        }
      }) as fs.ReadStream

    it('should throw EISDIR for a directory before sending headers or opening it', async () => {
      vi.mocked(createReadStream).mockClear()
      const app = runServer((req, res) => {
        let err: NodeJS.ErrnoException | undefined
        try {
          sendFile(req, res)(dirPath)
        } catch (e) {
          err = e as NodeJS.ErrnoException
        }
        expect(err?.code).toBe('EISDIR')
        expect(res.headersSent).toBe(false)
        res.writeHead(500).end()
      })

      await makeFetch(app)('/').expectStatus(500)
      expect(createReadStream).not.toHaveBeenCalled()
    })
    it('should pass EISDIR to the callback before sending headers', async () => {
      const cb = vi.fn()
      const app = runServer((req, res) => {
        sendFile(req, res)(dirPath, {}, cb)
        expect(res.headersSent).toBe(false)
        res.end('handled')
      })

      await makeFetch(app)('/').expectStatus(200).expectBody('handled')
      expect(cb).toHaveBeenCalledWith(expect.objectContaining({ code: 'EISDIR' }))
    })
    it('should answer 500 through the app error handler and keep serving', async () => {
      const app = new App()
      app.get('/dir', (_req, res) => res.sendFile(dirPath))
      app.get('/file', (_req, res) => res.sendFile(testFilePath))
      const fetch = makeFetch(app.listen())

      await fetch('/dir')
        .expectStatus(500)
        .expectBody(/EISDIR/)
      await fetch('/file').expectStatus(200).expectBody('Hello World')
    })
    it.skipIf(process.platform === 'win32')('should reject a file that is not a regular file', async () => {
      const app = runServer((req, res) => {
        expect(() => sendFile(req, res)('/dev/null')).toThrow('not a regular file')
        res.end()
      })

      await makeFetch(app)('/').expectStatus(200)
    })
    it('should abort the response and call the callback when reading fails after the headers', async () => {
      vi.mocked(createReadStream).mockImplementationOnce(failingStream)
      const cb = vi.fn()
      const app = runServer((req, res) => sendFile(req, res)(testFilePath, {}, cb))

      await expect(makeFetch(app)('/').expectBody('Hello World')).rejects.toThrow()
      expect(cb).toHaveBeenCalledWith(expect.objectContaining({ message: 'read failed' }))
    })
    it('should abort the response without crashing when reading fails and there is no callback', async () => {
      vi.mocked(createReadStream).mockImplementationOnce(failingStream)
      const app = runServer((req, res) => sendFile(req, res)(testFilePath))

      await expect(makeFetch(app)('/').expectBody('Hello World')).rejects.toThrow()
    })
  })
  it('should recognize the bytes range unit case-insensitively', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath))
    await makeFetch(app)('/', { headers: { Range: 'BYTES=0-4' } })
      .expectStatus(206)
      .expectHeader('Content-Range', 'bytes 0-4/11')
      .expect('Hello')
  })
  it('should support Range header', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath))
    await makeFetch(app)('/', {
      headers: {
        Range: 'bytes=0-4'
      }
    })
      .expectStatus(206)
      .expect('Content-Length', '5')
      .expect('Accept-Ranges', 'bytes')
      .expect('Hello')
  })
  it('should clamp an end position beyond the file size (bytes=0-666)', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath))
    await makeFetch(app)('/', {
      headers: {
        Range: 'bytes=0-666'
      }
    })
      .expectStatus(206)
      .expect('Content-Range', 'bytes 0-10/11')
      .expect('Hello World')
  })
  it('should send the full file when If-Range matches a previous strong ETag', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath, { headers: { ETag: '"current"' } }))
    await makeFetch(app)('/', { headers: { Range: 'bytes=0-4', 'If-Range': '"previous"' } })
      .expectStatus(200)
      .expectHeader('Content-Range', null)
      .expectHeader('Content-Length', '11')
      .expect('Hello World')
  })
  it('should not satisfy If-Range with a weak ETag', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath))
    const request = makeFetch(app)
    const response = await request('/')
    const validator = response.headers.get('ETag')
    expect(validator).toMatch(/^W\//)
    await request('/', { headers: { Range: 'bytes=0-4', 'If-Range': validator ?? '' } })
      .expectStatus(200)
      .expectHeader('Content-Range', null)
      .expect('Hello World')
  })
  it.each([
    { age: 999, dateOffset: 0, status: 200, contentRange: null, body: 'Hello World' },
    { age: 1000, dateOffset: 0, status: 206, contentRange: 'bytes 0-4/11', body: 'Hello' },
    { age: 2000, dateOffset: -1000, status: 200, contentRange: null, body: 'Hello World' },
    { age: 2000, dateOffset: 1000, status: 200, contentRange: null, body: 'Hello World' }
  ])('should return $status for If-Range date offset $dateOffset ms when the file is $age ms old', async (test) => {
    const stats = fs.statSync(testFilePath)
    const lastModified = stats.mtime.toUTCString()
    const ifRange = new Date(Date.parse(lastModified) + test.dateOffset).toUTCString()
    const app = runServer((req, res) => {
      const clock = vi.spyOn(Date, 'now').mockReturnValue(stats.mtimeMs + test.age)
      try {
        sendFile(req, res)(testFilePath)
      } finally {
        clock.mockRestore()
      }
    })
    await makeFetch(app)('/', { headers: { Range: 'bytes=0-4', 'If-Range': ifRange } })
      .expectStatus(test.status)
      .expectHeader('Last-Modified', lastModified)
      .expectHeader('Content-Range', test.contentRange)
      .expect(test.body)
  })
  it('should honor Range when If-Range matches a supplied strong ETag', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath, { headers: { ETag: '"current"' } }))
    await makeFetch(app)('/', { headers: { Range: 'bytes=0-4', 'If-Range': '"current"' } })
      .expectStatus(206)
      .expectHeader('ETag', '"current"')
      .expectHeader('Content-Range', 'bytes 0-4/11')
      .expect('Hello')
  })
  it('should not reuse previous range headers when an If-Range request sends the full body', async () => {
    const headers = { ETag: '"current"' }
    const app = runServer((req, res) => sendFile(req, res)(testFilePath, { headers }))
    const request = makeFetch(app)
    await request('/', { headers: { Range: 'bytes=0-4', 'If-Range': '"current"' } })
      .expectStatus(206)
      .expectHeader('Content-Range', 'bytes 0-4/11')
    await request('/', { headers: { Range: 'bytes=0-4', 'If-Range': '"old"' } })
      .expectStatus(200)
      .expectHeader('Content-Range', null)
      .expect('Hello World')
  })
  it('should send 416 when the range start is beyond the file size', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath))
    await makeFetch(app)('/', {
      headers: {
        Range: 'bytes=666-777'
      }
    })
      .expectStatus(416)
      .expectHeader('Content-Range', 'bytes */11')
  })
  // GHSA-w65r-fqv6-q6w9: an inverted range (start > end) must not crash the
  // process. Previously it slipped past the bounds check, produced a negative
  // Content-Length and made createReadStream throw after headers were committed.
  it('should send 416 for an inverted Range (start > end) without crashing', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath))
    await makeFetch(app)('/', {
      headers: {
        Range: 'bytes=10-5'
      }
    })
      .expectStatus(416)
      .expectHeader('Content-Range', 'bytes */11')
  })
  it('should send 416 for an inverted Range where end parses as falsy (bytes=1-0)', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath))
    await makeFetch(app)('/', {
      headers: {
        Range: 'bytes=1-0'
      }
    })
      .expectStatus(416)
      .expectHeader('Content-Range', 'bytes */11')
  })
  it('should serve the full body (200) for a malformed Range header', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath))
    // header-range-parser v2 classifies `bytes=abc-def` as syntactically
    // invalid (-2) rather than unsatisfiable (-1), so per RFC 9110 the header
    // is ignored and the whole file is served instead of a 416.
    await makeFetch(app)('/', {
      headers: {
        Range: 'bytes=abc-def'
      }
    })
      .expectStatus(200)
      .expect('Content-Length', '11')
      .expect('Hello World')
  })
  it('should serve the full body (200) for a syntactically invalid Range header', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath))
    // No "=" → header-range-parser returns -2 (invalid), so we ignore the
    // header and respond with the whole file instead of a partial/416.
    await makeFetch(app)('/', {
      headers: {
        Range: 'invalid-range'
      }
    })
      .expectStatus(200)
      .expect('Content-Length', '11')
      .expect('Hello World')
  })
  it('should serve the full body (200) for a multi-range request', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath))
    // Multiple ranges are parsed successfully but we only support single-range
    // responses, so this falls through to a normal 200 full-body response.
    await makeFetch(app)('/', {
      headers: {
        Range: 'bytes=0-1,4-5'
      }
    })
      .expectStatus(200)
      .expect('Content-Length', '11')
      .expect('Hello World')
  })
  it('should handle a Range header supplied as an array', async () => {
    // Node normally collapses duplicate Range headers to a string, but the type
    // allows string[]; sendFile should use the first entry rather than throw.
    const chunks: Buffer[] = []
    const res = {
      headers: {} as Record<string, string | number>,
      statusCode: 0,
      setHeader(k: string, v: string | number) {
        this.headers[k.toLowerCase()] = v
      },
      getHeader(k: string) {
        return this.headers[k.toLowerCase()]
      },
      writeHead(code: number) {
        this.statusCode = code
        return this
      },
      // WritableStream surface used by stream.pipe / .end
      on() {
        return this
      },
      once() {
        return this
      },
      emit() {
        return true
      },
      write(chunk: Buffer) {
        chunks.push(Buffer.from(chunk))
        return true
      },
      end(chunk?: Buffer) {
        if (chunk) chunks.push(Buffer.from(chunk))
        return this
      }
    }
    const req = { headers: { range: ['bytes=0-4', 'bytes=6-10'] as string[] } }

    // biome-ignore lint/suspicious/noExplicitAny: minimal req/res test doubles
    sendFile(req as any, res as any)(testFilePath)

    await new Promise((resolve) => setTimeout(resolve, 30))

    expect(res.statusCode).toBe(206)
    expect(res.headers['content-range']).toBe('bytes 0-4/11')
    expect(res.headers['content-length']).toBe('5')
  })
  it('should send an ordinary file without a content coding', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath))
    await makeFetch(app)('/')
      .expectStatus(200)
      .expectHeader('Content-Encoding', null)
      .expectHeader('Content-Type', 'text/plain; charset=utf-8')
      .expect('Hello World')
  })
  it('should preserve a caller-supplied content coding for a pre-compressed file', async () => {
    const dir = fs.mkdtempSync(path.join(tmpdir(), 'tinyhttp-send-'))
    const file = path.join(dir, 'test.txt')
    try {
      fs.writeFileSync(file, gzipSync('Hello World'))
      const app = runServer((req, res) => sendFile(req, res)(file, { headers: { 'Content-Encoding': 'gzip' } }))
      await makeFetch(app)('/').expectStatus(200).expectHeader('Content-Encoding', 'gzip').expect('Hello World')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
  it('should inherit the previously set status code', async () => {
    const app = runServer((req, res) => {
      res.statusCode = 418
      sendFile(req, res)(testFilePath)
    })

    await makeFetch(app)('/').expectStatus(418)
  })
  it('should default to status 200 when statusCode is falsy', async () => {
    const app = runServer((req, res) => {
      res.statusCode = 0
      sendFile(req, res)(testFilePath)
    })

    await makeFetch(app)('/').expectStatus(200)
  })
  it('should enable cache headers', async () => {
    const app = runServer((req, res) =>
      sendFile(req, res)(testFilePath, { caching: { maxAge: 4000, immutable: true } })
    )
    await makeFetch(app)('/').expectHeader('Cache-Control', 'public,max-age=4000,immutable')
  })
  it('should mark cache is "must-revalidate" if maxAge is 0', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath, { caching: { maxAge: 0 } }))
    await makeFetch(app)('/').expectHeader('Cache-Control', 'public,max-age=0,must-revalidate')
  })
  it('should set cache control with maxAge=0 and immutable=false', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath, { caching: { maxAge: 0, immutable: false } }))
    await makeFetch(app)('/').expectHeader('Cache-Control', 'public,max-age=0,must-revalidate')
  })
  it('should handle Range header with only start position', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath))
    // Range with only start, no end (bytes=5-)
    await makeFetch(app)('/', {
      headers: {
        Range: 'bytes=5-'
      }
    })
      .expectStatus(206)
      .expect('Content-Range', 'bytes 5-10/11')
      .expect(' World')
  })
  it.each(['bytes=-11', 'bytes=-500', 'bytes=0-1, -500'])(
    'should send the whole file for a suffix range at least as long as the file (%s)',
    async (range) => {
      const app = runServer((req, res) => sendFile(req, res)(testFilePath))
      await makeFetch(app)('/', { headers: { Range: range } })
        .expectStatus(206)
        .expectHeader('Content-Range', 'bytes 0-10/11')
        .expectHeader('Content-Length', '11')
        .expect('Hello World')
    }
  )
  it('should send 416 for a zero-length suffix range', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath))
    await makeFetch(app)('/', { headers: { Range: 'bytes=-0' } })
      .expectStatus(416)
      .expectHeader('Content-Range', 'bytes */11')
  })
  it.each(['bytes=0-4', 'bytes=666-777'])('should ignore Range when the status is not 200 (%s)', async (range) => {
    const app = runServer((req, res) => {
      res.statusCode = 404
      sendFile(req, res)(testFilePath)
    })
    await makeFetch(app)('/', { headers: { Range: range } })
      .expectStatus(404)
      .expectHeader('Content-Range', null)
      .expectHeader('Content-Length', '11')
      .expect('Hello World')
  })
  it('should set cache header with just maxAge when not immutable and not 0', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath, { caching: { maxAge: 3600 } }))
    await makeFetch(app)('/').expectHeader('Cache-Control', 'public,max-age=3600')
  })
  it('should not set Cache-Control header when no caching options provided', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath, {}))

    const response = await makeFetch(app)('/')
    expect(response.headers.get('Cache-Control')).toBeNull()
  })
  it('should not set Cache-Control header when caching is empty object', async () => {
    const app = runServer((req, res) => sendFile(req, res)(testFilePath, { caching: {} }))

    const response = await makeFetch(app)('/')
    expect(response.headers.get('Cache-Control')).toBeNull()
  })
  it('should call callback on successful stream completion', async () => {
    let callbackCalled = false
    let callbackError: Error | undefined

    const app = runServer((req, res) => {
      sendFile(req, res)(testFilePath, {}, (err) => {
        callbackCalled = true
        callbackError = err
      })
    })

    await makeFetch(app)('/').expect('Hello World')
    // Give stream time to complete and callback to fire
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(callbackCalled).toBe(true)
    expect(callbackError).toBeUndefined()
  })
  // Note: Testing callback error path requires environment-specific conditions
  // (file permission denial) that can't be reliably tested across all CI environments.
  // The success callback test above verifies the callback mechanism works correctly.
})
