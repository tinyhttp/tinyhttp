import { readFile } from 'node:fs/promises'
import http from 'node:http'
import { join } from 'node:path'
import { renderFile } from 'eta'
import { makeFetch } from 'supertest-fetch'
import { describe, expect, it, vi } from 'vitest'
import { App, type Request, type Response } from '../../packages/app/src/index'
import { View } from '../../packages/app/src/view'
import type { RouterMethod } from '../../packages/router/src'
import { InitAppAndTest } from '../../test_helpers/initAppAndTest'

describe('Testing App', () => {
  it('should launch a basic server', async () => {
    const { fetch } = InitAppAndTest((_req, res) => void res.send('Hello World'))

    await fetch('/').expect(200, 'Hello World')
  })
  it('should chain middleware', () => {
    const app = new App()

    app.use((_req, _res, next) => next()).use((_req, _res, next) => next())

    expect(app.middleware.length).toBe(2)
  })
  it('app.locals are get and set', () => {
    const app = new App()

    app.locals.hello = 'world'

    expect(app.locals.hello).toBe('world')
  })
  it('Custom noMatchHandler works', async () => {
    const app = new App({
      noMatchHandler: (req, res) => res.status(404).end(`Oopsie! Page ${req.url} is lost.`)
    })

    const server = app.listen()

    const fetch = makeFetch(server)

    await fetch('/').expect(404, 'Oopsie! Page / is lost.')
  })
  it('Custom onError works', async () => {
    const app = new App({
      onError: (err, req, res) => res.status(500).end(`Ouch, ${err} hurt me on ${req.url} page.`)
    })

    app.use((_req, _res, next) => next('you'))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/').expect(500, 'Ouch, you hurt me on / page.')
  })

  it('passes a rejected promise from a non-async handler to the error handler', async () => {
    const app = new App({
      onError: (err, _req, res) => res.status(500).end(`handled: ${(err as Error).message}`)
    })

    app.get('/', () => Promise.reject(new Error('boom')))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/').expect(500, 'handled: boom')
  })

  it.each([undefined, null])('routes a promise rejected with %s to onError', async (reason) => {
    const app = new App({
      onError: (err, _req, res) => res.status(500).end(String(err))
    })

    app.get('/', () => Promise.reject(reason))
    app.get('/', (_req, res) => res.end('fell through'))

    await makeFetch(app.listen())('/').expect(500, 'Error: Rejected promise')
  })

  it('does not crash when a handler throws after headers are sent', async () => {
    // GHSA-w65r-fqv6-q6w9 defense-in-depth: the default onError handler must
    // not call writeHead on a response whose headers are already committed,
    // otherwise ERR_HTTP_HEADERS_SENT propagates uncaught and crashes the process.
    const app = new App()

    app.get('/boom', (_req, res) => {
      res.writeHead(206, { 'Content-Type': 'text/plain' })
      res.write('partial')
      throw new Error('boom after headers sent')
    })
    app.get('/alive', (_req, res) => void res.send('still alive'))

    const server = app.listen()
    const fetch = makeFetch(server)

    // The offending request tears down its own socket instead of crashing the
    // process, so the client sees a dropped connection rather than a response.
    await expect(fetch('/boom')).rejects.toThrow()

    // Crucially, the server process is still alive and serving other requests.
    await fetch('/alive').expect(200, 'still alive')
  })

  it('App works with HTTP 1.1', async () => {
    const app = new App()

    const server = http.createServer()

    server.on('request', app.attach)

    await makeFetch(server)('/').expect(404)
  })
  it('extends req and res of a server not created by the app', async () => {
    const app = new App()

    app.get('/', (req, res) => res.status(201).json({ query: req.query, accepts: req.accepts('json') }))

    const server = http.createServer(app.attach)

    await makeFetch(server)('/?a=1').expect(201, { query: { a: '1' }, accepts: 'json' })
  })
  it('req and res inherit properties from previous middlewares', async () => {
    const app = new App()

    app
      .use((req, _res, next) => {
        req.body = { hello: 'world' }
        next()
      })
      .use((req, res) => {
        res.json(req.body)
      })

    const server = app.listen()

    const fetch = makeFetch(server)

    await fetch('/').expect(200, { hello: 'world' })
  })
  it('req and res inherit properties from previous middlewares asynchronously', async () => {
    const app = new App()

    app
      .use(async (req, _res, next) => {
        req.body = await readFile(`${process.cwd()}/tests/fixtures/test.txt`)
        next()
      })
      .use((req, res) => res.send(req.body.toString()))

    const server = app.listen()

    await makeFetch(server)('/').expect(200, 'I am a text file.')
  })
})

describe('Testing App routing', () => {
  it('should add routes added before app.use', async () => {
    const app = new App()

    const router = new App()
    router.get('/list', (_, res) => {
      res.send('router/list')
    })

    router.get('/find', (_, res) => {
      res.send('router/find')
    })
    app.use('/router', router)

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/router/list').expect(200, 'router/list')
    await fetch('/router/find').expect(200, 'router/find')
  })
  it('should respond on matched route', async () => {
    const { fetch } = InitAppAndTest((_req, res) => void res.send('Hello world'), '/route')

    await fetch('/route').expect(200, 'Hello world')
  })
  it('should match wares containing base path', async () => {
    const app = new App()

    const server = app.listen()

    app.use('/abc', (_req, res) => void res.send('Hello world'))

    const fetch = makeFetch(server)

    await fetch('/abc/def').expect(200, 'Hello world')
    await fetch('/abcdef').expect(404)
  })
  it('matches the middleware against the url once per request', async () => {
    const app = new App()

    app.use((_req, _res, next) => next())
    app.use((_req, _res, next) => next())
    app.get('/', (_req, res) => void res.send('Hello world'))

    const test = vi.spyOn(app.middleware[2].regex!.pattern, 'test')

    await makeFetch(app.listen())('/').expect(200, 'Hello world')
    expect(test).toHaveBeenCalledTimes(1)
  })
  it('keeps literal, dynamic and mounted handlers in order across rewrites and stack changes', async () => {
    const app = new App()
    const calls: string[] = []
    for (let i = 0; i < 40; i++) app.get(`/unused/${i}`, (_req, res) => res.end('unused'))
    app.get('/old', (req, _res, next) => {
      req.url = '/ITEMS/42/?q=1'
      next()
    })
    app.get('/items/:id', (req, _res, next) => {
      calls.push(req.params.id)
      next()
    })
    app.all('/items/42', (_req, _res, next) => {
      calls.push('literal')
      next()
    })
    app.use('/items', (req, _res, next) => {
      calls.push(req.url)
      next()
    })
    app.post('/items/42', (_req, res) => res.end('post'))
    app.get('/items/42/', (_req, res) => res.end(calls.join(',')))
    const fetch = makeFetch(app.listen())
    await fetch('/old').expect(200, '42,literal,/42/?q=1')
    await fetch('/late').expect(404)
    app.get('/late', (_req, res) => res.end('late'))
    await fetch('/late').expect(200, 'late')
    app.middleware.reverse()
    await fetch('/unused/0').expect(200, 'unused')
    await fetch('/LATE/').expect(200, 'late')
  })
  it('runs authorization before indexed routes, including after a rewrite', async () => {
    const app = new App()
    const served = vi.fn()
    app.get('/alias', (req, _res, next) => {
      req.url = '/private/report'
      next()
    })
    app.use('/private', (req, res, next) => {
      if (req.get('authorization') === 'Bearer allowed') return next()
      res.sendStatus(403)
    })
    for (let i = 0; i < 40; i++) app.get(`/public/${i}`, (_req, res) => res.end())
    app.get('/private/report', (_req, res) => {
      served()
      res.end('report')
    })
    const fetch = makeFetch(app.listen())
    await fetch('/PRIVATE/report/').expect(403)
    await fetch('/private/report', { method: 'HEAD' }).expect(403)
    await fetch('/alias').expect(403)
    expect(served).not.toHaveBeenCalled()
    await fetch('/alias', { headers: { authorization: 'Bearer allowed' } }).expect(200, 'report')
    expect(served).toHaveBeenCalledTimes(1)
  })
  it('honors replaced and removed route patterns after indexing', async () => {
    const app = new App()
    for (let i = 0; i < 40; i++) app.get(`/item/${i}`, (_req, res) => res.end(String(i)))
    const fetch = makeFetch(app.listen())
    await fetch('/item/0').expect(200, '0')
    app.middleware[0].regex = { pattern: /^\/alias$/i, keys: [] }
    app.middleware[1].regex = undefined
    await fetch('/alias').expect(200, '0')
    await fetch('/item/0').expect(404)
    await fetch('/item/1').expect(404)
    await fetch('/item/2').expect(200, '2')
  })
  it('preserves HEAD fallback and parameters across shared route handlers on large dynamic stacks', async () => {
    const app = new App()
    for (let i = 0; i < 40; i++) {
      app.get(
        `/dynamic/${i}/:id`,
        (req, res, next) => {
          res.setHeader('X-First', req.params.id)
          next()
        },
        (req, res) => {
          res.setHeader('X-Second', req.params.id)
          res.end('body')
        }
      )
    }
    await makeFetch(app.listen())('/dynamic/32/abc', { method: 'HEAD' })
      .expect(200, '')
      .expectHeader('X-First', 'abc')
      .expectHeader('X-Second', 'abc')
  })
  it('responds with 404 once every matched middleware has called next', async () => {
    const app = new App()

    app.use((_req, _res, next) => next())
    app.get('/', (_req, _res, next) => next())

    const fetch = makeFetch(app.listen())

    await fetch('/').expect(404)
    await fetch('/', { method: 'HEAD' }).expect(204)
  })
  describe('middleware mounted on a path', () => {
    it('runs the remaining middleware for requests under the mount path', async () => {
      const app = new App()

      app.use('/public', (_req, _res, next) => next())
      app.use((_req, res) => void res.status(401).send('login required'))

      const fetch = makeFetch(app.listen())

      await fetch('/public/dashboard').expect(401, 'login required')
    })
    it('matches the routes against the original url', async () => {
      const app = new App()

      app.use('/public', (_req, _res, next) => next())
      app.get('/dashboard', (_req, res) => void res.send('dashboard'))

      const fetch = makeFetch(app.listen())

      await fetch('/dashboard').expect(200, 'dashboard')
      await fetch('/public/dashboard').expect(404)
    })
    it('matches the route registered under the mount path', async () => {
      const app = new App()

      app.use('/api', (_req, _res, next) => next())
      app.get('/api/me', (_req, res) => void res.send('api me'))
      app.get('/me', (_req, res) => void res.send('root me'))

      const fetch = makeFetch(app.listen())

      await fetch('/api/me').expect(200, 'api me')
      await fetch('/me').expect(200, 'root me')
    })
    it('gives the mounted middleware the url relative to the mount path', async () => {
      const app = new App()

      app.use('/public', (req, res) => void res.send(req.url))

      const fetch = makeFetch(app.listen())

      await fetch('/public/dashboard').expect(200, '/dashboard')
    })
    it('restores the url once the mounted middleware calls next()', async () => {
      const app = new App()

      app.use('/public', (_req, _res, next) => next())
      app.use((req, res) => void res.send(req.url))

      const fetch = makeFetch(app.listen())

      await fetch('/public/dashboard').expect(200, '/public/dashboard')
    })
  })
  it('"*" should catch all undefined routes', async () => {
    const app = new App()

    const server = app.listen()

    app
      .get('/route', (_req, res) => void res.send('A different route'))
      .all('*', (_req, res) => void res.send('Hello world'))

    const fetch = makeFetch(server)

    await fetch('/route').expect(200, 'A different route')
    await fetch('/test').expect(200, 'Hello world')
  })
  it('should throw 404 on no routes', async () => {
    await makeFetch(new App().listen())('/').expect(404)
  })
  it('should flatten the array of wares', async () => {
    const app = new App()

    let counter = 1

    app.use('/abc', [(_1, _2, next) => counter++ && next(), (_1, _2, next) => counter++ && next()], (_req, res) => {
      expect(counter).toBe(3)
      res.send('Hello World')
    })

    await makeFetch(app.listen())('/abc').expect(200, 'Hello World')
  })
  it('should can set url prefix for the application', async () => {
    const app = new App()

    const route1 = new App()
    route1.get('/route1', (_req, res) => res.send('route1'))

    const route2 = new App()
    route2.get('/route2', (_req, res) => res.send('route2'))

    const route3 = new App()
    route3.get('/route3', (_req, res) => res.send('route3'))

    app.use('/abc', ...[route1, route2, route3])

    const fetch = makeFetch(app.listen())

    await fetch('/abc/route1').expect(200, 'route1')
    await fetch('/abc/route2').expect(200, 'route2')
    await fetch('/abc/route3').expect(200, 'route3')
  })
  describe('next(err)', () => {
    it('next function skips current middleware', async () => {
      const app = new App()

      app.locals.log = 'test'

      app
        .use((req, _res, next) => {
          app.locals.log = req.url
          next()
        })
        .use((_req, res) => void res.json({ ...app.locals }))

      await makeFetch(app.listen())('/').expect(200, { log: '/' })
    })
    it('middleware is only executed once even when matched multiple times', async () => {
      const app = new App()
      const callCounts = { mw1: 0, mw2: 0, mw3: 0 }

      app.use('/path', (_req, _res, next) => {
        callCounts.mw1++
        next()
      })
      app.use('/path', (_req, _res, next) => {
        callCounts.mw2++
        next()
      })
      app.use('/path', (_req, res) => {
        callCounts.mw3++
        res.json(callCounts)
      })

      await makeFetch(app.listen())('/path').expect(200, { mw1: 1, mw2: 1, mw3: 1 })
    })
    it('next function handles errors', async () => {
      const app = new App()

      app.use((req, res, next) => {
        if (req.url === '/broken') {
          next('Your appearance destroyed this world.')
        } else {
          res.send('Welcome back')
        }
      })

      await makeFetch(app.listen())('/broken').expect(500, 'Your appearance destroyed this world.')
    })
    it("next function sends error message if it's not an HTTP status code or string", async () => {
      const app = new App()

      app.use((req, res, next) => {
        if (req.url === '/broken') {
          next(new Error('Your appearance destroyed this world.'))
        } else {
          res.send('Welcome back')
        }
      })

      await makeFetch(app.listen())('/broken').expect(500, 'Your appearance destroyed this world.')
    })
    it('errors in async wares do not destroy the app', async () => {
      const app = new App()

      app.use(async (_req, _res) => {
        throw 'bruh'
      })

      const server = app.listen()

      await makeFetch(server)('/').expect(500, 'bruh')
    })

    it('errors in sync wares do not destroy the app', async () => {
      const app = new App()

      app.use((_req, _res) => {
        throw 'bruh'
      })

      const server = app.listen()

      await makeFetch(server)('/').expect(500, 'bruh')
    })
  })
  describe('default onError handler sanitizes error output (GHSA-rqg5-h5qr-gp89)', () => {
    it('escapes HTML reflected via next(string)', async () => {
      const app = new App()

      app.use((_req, _res, next) => next('<script>alert(1)</script>'))

      await makeFetch(app.listen())('/').expect(500, '&lt;script&gt;alert(1)&lt;/script&gt;')
    })
    it('escapes HTML in Error.message', async () => {
      const app = new App()

      app.use(() => {
        throw new Error('Invalid search query: <script>alert(document.cookie)</script>')
      })

      await makeFetch(app.listen())('/').expect(
        500,
        'Invalid search query: &lt;script&gt;alert(document.cookie)&lt;/script&gt;'
      )
    })
    it('escapes HTML in Buffer errors', async () => {
      const app = new App()

      app.use((_req, _res, next) => next(Buffer.from('<script>alert(1)</script>')))

      await makeFetch(app.listen())('/').expect(500, '&lt;script&gt;alert(1)&lt;/script&gt;')
    })
    it('sets Content-Type text/plain and X-Content-Type-Options nosniff', async () => {
      const app = new App()

      app.use((_req, _res, next) => next('oops'))

      await makeFetch(app.listen())('/')
        .expect(500, 'oops')
        .expect('Content-Type', 'text/plain; charset=utf-8')
        .expect('X-Content-Type-Options', 'nosniff')
    })
    it('suppresses raw error details when NODE_ENV is production', async () => {
      const prev = process.env.NODE_ENV
      process.env.NODE_ENV = 'production'

      try {
        const app = new App()

        app.use((_req, _res, next) => next('sensitive <script>alert(1)</script> details'))

        await makeFetch(app.listen())('/').expect(500, 'Internal Server Error')
      } finally {
        process.env.NODE_ENV = prev
      }
    })
  })
})

describe('App methods', () => {
  it('`app.set` sets a setting', () => {
    const app = new App().set('subdomainOffset', 1)

    expect(app.settings.subdomainOffset).toBe(1)
  })
  it('app.enable enables a setting', () => {
    const app = new App({
      settings: {
        xPoweredBy: false
      }
    }).enable('xPoweredBy')

    expect(app.settings.xPoweredBy).toBe(true)
  })
  it('app.disable disables a setting', async () => {
    const app = new App({
      settings: {
        xPoweredBy: true
      }
    }).disable('xPoweredBy')

    expect(app.settings.xPoweredBy).toBe(false)
  })
  it('app.route works properly', async () => {
    const app = new App()

    app.route('/').get((req, res) => res.end(req.url))

    const server = app.listen()

    await makeFetch(server)('/').expect(200)
  })
  it('app.route supports chaining route methods', async () => {
    const app = new App()

    app.route('/').get((req, res) => res.end(req.url))

    const server = app.listen()

    await makeFetch(server)('/').expect(200)
  })
  it('app.route supports chaining route methods', async () => {
    const app = new App()

    app
      .route('/')
      .get((_, res) => res.send('GET request'))
      .post((_, res) => res.send('POST request'))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/').expect(200, 'GET request')
    await fetch('/', { method: 'POST' }).expect(200, 'POST request')
  })
})

describe('HTTP methods', () => {
  it('app.get handles get request', async () => {
    const app = new App()

    app.get('/', (req, res) => void res.send(req.method))

    await makeFetch(app.listen())('/').expect(200, 'GET')
  })
  it('app.post handles post request', async () => {
    const { fetch } = InitAppAndTest((req, res) => void res.send(req.method), '/', 'POST')

    await fetch('/', {
      method: 'POST'
    }).expect(200, 'POST')
  })
  it('app.put handles put request', async () => {
    const { fetch } = InitAppAndTest((req, res) => void res.send(req.method), '/', 'PUT')

    await fetch('/', {
      method: 'PUT'
    }).expect(200, 'PUT')
  })
  it('app.patch handles patch request', async () => {
    const { fetch } = InitAppAndTest((req, res) => void res.send(req.method), '/', 'PATCH')

    await fetch('/', { method: 'PATCH' }).expect(200, 'PATCH')
  })
  it('app.head handles head request', async () => {
    const app = new App()

    app.head('/', (req, res) => void res.send(req.method))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/', { method: 'HEAD' }).expect(200, '')
  })
  it('app.delete handles delete request', async () => {
    const app = new App()

    app.delete('/', (req, res) => void res.send(req.method))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/', { method: 'DELETE' }).expect(200, 'DELETE')
  })
  it('app.checkout handles checkout request', async () => {
    const app = new App()

    app.checkout('/', (req, res) => void res.send(req.method))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/', { method: 'CHECKOUT' }).expect(200, 'CHECKOUT')
  })
  it('app.copy handles copy request', async () => {
    const app = new App()

    app.copy('/', (req, res) => void res.send(req.method))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/', { method: 'COPY' }).expect(200, 'COPY')
  })
  it('app.lock handles lock request', async () => {
    const app = new App()

    app.lock('/', (req, res) => void res.send(req.method))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/', { method: 'LOCK' }).expect(200, 'LOCK')
  })
  it('app.merge handles merge request', async () => {
    const app = new App()

    app.merge('/', (req, res) => void res.send(req.method))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/', { method: 'MERGE' }).expect(200, 'MERGE')
  })
  it('app.mkactivity handles mkactivity request', async () => {
    const app = new App()

    app.mkactivity('/', (req, res) => void res.send(req.method))

    const server = app.listen()

    const fetch = makeFetch(server)

    await fetch('/', { method: 'MKACTIVITY' }).expect(200, 'MKACTIVITY')
  })
  it('app.mkcol handles mkcol request', async () => {
    const app = new App()

    app.mkcol('/', (req, res) => void res.send(req.method))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/', { method: 'MKCOL' }).expect(200, 'MKCOL')
  })
  it('app.move handles move request', async () => {
    const app = new App()

    app.move('/', (req, res) => void res.send(req.method))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/', { method: 'MOVE' }).expect(200, 'MOVE')
  })
  it('app.search handles search request', async () => {
    const app = new App()

    app.search('/', (req, res) => void res.send(req.method))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/', { method: 'SEARCH' }).expect(200, 'SEARCH')
  })
  it('app.notify handles notify request', async () => {
    const app = new App()

    app.notify('/', (req, res) => void res.send(req.method))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/', { method: 'NOTIFY' }).expect(200, 'NOTIFY')
  })
  it('app.purge handles purge request', async () => {
    const app = new App()

    app.purge('/', (req, res) => void res.send(req.method))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/', { method: 'PURGE' }).expect(200, 'PURGE')
  })
  it('app.report handles report request', async () => {
    const app = new App()

    app.report('/', (req, res) => void res.send(req.method))

    const fetch = makeFetch(app.listen())

    await fetch('/', { method: 'REPORT' }).expect(200, 'REPORT')
  })
  it('app.subscribe handles subscribe request', async () => {
    const app = new App()

    app.subscribe('/', (req, res) => void res.send(req.method))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/', { method: 'SUBSCRIBE' }).expect(200, 'SUBSCRIBE')
  })
  it('app.unsubscribe handles unsubscribe request', async () => {
    const app = new App()

    app.unsubscribe('/', (req, res) => void res.send(req.method))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/', { method: 'UNSUBSCRIBE' }).expect(200, 'UNSUBSCRIBE')
  })
  // Skip as TRACE method is unsupported for security reasons (backported to Node 20.19+, 22.13+)
  it.skip('app.trace handles trace request', async () => {
    const app = new App()

    app.trace('/', (req, res) => void res.send(req.method))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/', { method: 'TRACE' }).expect(200, 'TRACE')
  })
  it('HEAD request works when any of the method handlers are defined', async () => {
    const app = new App()

    app.get('/', (_, res) => res.send('It works'))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/', { method: 'HEAD' }).expect(200)
  })
  it('HEAD request does not work for undefined handlers', async () => {
    const app = new App()

    app.get('/', (_, res) => res.send('It works'))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/hello', { method: 'HEAD' }).expect(404)
  })
  it('HEAD request does not run the handlers of other methods', async () => {
    const app = new App()
    const called: string[] = []

    app.post('/', (req, res) => {
      called.push(req.method as string)
      res.send('post')
    })
    app.delete('/', (req, res) => {
      called.push(req.method as string)
      res.send('delete')
    })

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/', { method: 'HEAD' }).expect(404)
    expect(called).toEqual([])
  })
  it('HEAD request runs the GET handler registered after the handlers of other methods', async () => {
    const app = new App()

    app.post('/', (_, res) => res.set('X-Handler', 'post').send('post'))
    app.get('/', (_, res) => res.set('X-Handler', 'get').send('get'))

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/', { method: 'HEAD' }).expect(200).expectHeader('X-Handler', 'get')
  })
  it('HEAD request runs HEAD and all handlers', async () => {
    const app = new App()

    app.head('/head', (_, res) => res.set('X-Handler', 'head').end())
    app.all('/all', (_, res) => res.set('X-Handler', 'all').end())

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/head', { method: 'HEAD' }).expect(200).expectHeader('X-Handler', 'head')
    await fetch('/all', { method: 'HEAD' }).expect(200).expectHeader('X-Handler', 'all')
  })
  it('app.all runs for every path in an array', async () => {
    const app = new App()

    app.all(['/admin', '/billing'], (req, res, next) => {
      if (req.headers.authorization !== 'secret') return void res.status(403).send('denied')
      next()
    })
    app.get('/', (_, res) => res.send('root'))
    app.get('/admin', (_, res) => res.send('admin'))
    app.post('/billing', (_, res) => res.send('billing'))

    const fetch = makeFetch(app.listen())

    await fetch('/').expect(200, 'root')
    await fetch('/admin').expect(403, 'denied')
    await fetch('/billing', { method: 'POST' }).expect(403, 'denied')
    await fetch('/admin', { headers: { authorization: 'secret' } }).expect(200, 'admin')
    await fetch('/billing', { method: 'POST', headers: { authorization: 'secret' } }).expect(200, 'billing')
  })
})

describe('Route handlers', () => {
  it('router accepts array of middlewares', async () => {
    const app = new App()

    app.use('/', [
      (req, _, n) => {
        req.body = 'hello'
        n()
      },
      (req, _, n) => {
        req.body += ' '
        n()
      },
      (req, _, n) => {
        req.body += 'world'
        n()
      },
      (req, res) => {
        res.send(req.body)
      }
    ])

    const server = app.listen()

    const fetch = makeFetch(server)

    await fetch('/').expect(200, 'hello world')
  })
  it('router accepts path as array of middlewares', async () => {
    const app = new App()

    app.use([
      (req, _, n) => {
        req.body = 'hello'
        n()
      },
      (req, _, n) => {
        req.body += ' '
        n()
      },
      (req, _, n) => {
        req.body += 'world'
        n()
      },
      (req, res) => {
        res.send(req.body)
      }
    ])

    const server = app.listen()

    const fetch = makeFetch(server)

    await fetch('/').expect(200, 'hello world')
  })
  it('router accepts list of middlewares', async () => {
    const app = new App()

    app.use(
      (req, _, n) => {
        req.body = 'hello'
        n()
      },
      (req, _, n) => {
        req.body += ' '
        n()
      },
      (req, _, n) => {
        req.body += 'world'
        n()
      },
      (req, res) => {
        res.send(req.body)
      }
    )

    const server = app.listen()

    const fetch = makeFetch(server)

    await fetch('/').expect(200, 'hello world')
  })
  it('router accepts array of wares', async () => {
    const app = new App()

    app.get(
      '/',
      [
        (req, _, n) => {
          req.body = 'hello'
          n()
        }
      ],
      [
        (req, _, n) => {
          req.body += ' '
          n()
        }
      ],
      [
        (req, _, n) => {
          req.body += 'world'
          n()
        },
        (req, res) => {
          res.send(req.body)
        }
      ]
    )

    const server = app.listen()

    const fetch = makeFetch(server)

    await fetch('/').expect(200, 'hello world')
  })
  it('router methods do not match loosely', async () => {
    const app = new App()

    app.get('/route', (_, res) => res.send('found'))

    const server = app.listen()

    const fetch = makeFetch(server)

    await fetch('/route/subroute').expect(404)

    await fetch('/route').expect(200, 'found')
  })
  it('should accept array of paths', async () => {
    const app = new App()

    app.get(['/route1', '/route2'], (_, res) => res.send('found'))

    const server = app.listen()

    const fetch = makeFetch(server)

    await fetch('/route1').expect(200, 'found')

    await fetch('/route2').expect(200, 'found')

    expect(app.middleware).toHaveLength(2)
  })
})

describe('Subapps', () => {
  it('rejects invalid handlers before mounting a sub-app', () => {
    const app = new App()
    const subapp = new App()

    expect(() => app.use('/books', [])).toThrow(TypeError)
    expect(() => app.use('/books', subapp, ['invalid'])).toThrow(TypeError)
    expect(app.middleware).toHaveLength(0)
    expect(app.apps).toEqual({})
    expect(subapp.parent).toBeUndefined()
  })
  it('sub-app mounts on a specific path', () => {
    const app = new App()

    const subApp = new App()

    app.use('/subapp', subApp)

    expect(subApp.mountpath).toBe('/subapp')
  })
  describe('when a sub-app is mounted on root', () => {
    it('should execute sub-app middleware when matched', async () => {
      const app = new App()

      const subApp = new App()

      subApp.use((_, res) => void res.send('Hello World!'))

      app.use(subApp)

      const server = app.listen()
      const fetch = makeFetch(server)
      await fetch('/').expect(200, 'Hello World!')
    })
    describe.each([
      { verb: (app: App) => app.get.bind(app), name: '.get', fetchWithVerb: 'get' },
      { verb: (app: App) => app.all.bind(app), name: '.all', fetchWithVerb: 'get' }
    ])(
      'when sub-app registers middleware with $name',
      ({
        verb,
        fetchWithVerb
      }: {
        verb: (app: App) => (...args: Parameters<RouterMethod<Request, Response>>) => App
        fetchWithVerb: string
      }) => {
        it("should continue middleware execution when '.use'd sub-app middleware is exhausted", async () => {
          const app = new App()

          const subApp = new App()
          verb(subApp)((_req, res) => res.send('foo'))

          app.use('/', subApp)
          verb(app)('/bar', (_req, res) => res.send('bar'))

          const fetch = makeFetch(app.listen())

          await fetch('/', { method: fetchWithVerb }).expect(200, 'foo')
          await fetch('/bar', { method: fetchWithVerb }).expect(200, 'bar')
        })
        it("should continue middleware execution when '.route' sub-app middleware is exhausted", async () => {
          const app = new App()

          const subApp = app.route('/')
          verb(subApp)((_req, res) => res.send('foo'))

          verb(app)('/bar', (_req, res) => res.send('bar'))

          const fetch = makeFetch(app.listen())

          await fetch('/', { method: fetchWithVerb }).expect(200, 'foo')
          await fetch('/bar', { method: fetchWithVerb }).expect(200, 'bar')
        })
      }
    )
  })
  it('multiple sub-apps mount on root', async () => {
    const app = new App()

    const route1 = new App()
    route1.get('/route1', (_req, res) => res.send('route1'))

    const route2 = new App()
    route2.get('/route2', (_req, res) => res.send('route2'))

    app.use(route1)
    app.use(route2)

    const fetch = makeFetch(app.listen())

    await fetch('/route1').expect(200, 'route1')
    await fetch('/route2').expect(200, 'route2')
  })
  it('sub-app handles its own path', async () => {
    const app = new App()

    const subApp = new App()

    subApp.use((_, res) => void res.send('Hello World!'))

    app.use('/subapp', subApp)

    const server = app.listen()

    const fetch = makeFetch(server)

    await fetch('/subapp').expect(200, 'Hello World!')
  })
  it('sub-app paths get prefixed with the mount path', async () => {
    const app = new App()

    const subApp = new App()

    subApp.get('/route', (_, res) => res.send(`Hello from ${subApp.mountpath}`))

    app.use('/subapp', subApp)

    const server = app.listen()

    const fetch = makeFetch(server)

    await fetch('/subapp/route').expect(200, 'Hello from /subapp')
  })
  it('sub-app gets mounted via `app.route`', async () => {
    const app = new App()

    app.route('/path').get((_, res) => res.send('Hello World'))
  })
  /* it('req.originalUrl does not change', async () => {
    const app = new App()

    const subApp = new App()

    subApp.get('/route', (req, res) =>
      res.send({
        origUrl: req.originalUrl,
        url: req.url,
        path: req.path
      })
    )

    app.use('/subapp', subApp)

    const server = app.listen()

    const fetch = makeFetch(server)

    await fetch('/subapp/route').expect(200, {
      origUrl: '/subapp/route',
      url: '/route',
      path: '/route'
    })
  }) */

  it('lets other wares handle the URL if subapp doesnt have that path', async () => {
    const app = new App()

    const subApp = new App()

    subApp.get('/route', (_, res) => res.send(subApp.mountpath))

    app.use('/test', subApp)

    app.use('/test3', (req, res) => res.send(req.url))

    const server = app.listen()

    const fetch = makeFetch(server)

    await fetch('/test/route').expect(200, '/test')

    await fetch('/test3/abc').expect(200, '/abc')
  })

  it('should mount app on a specified path', () => {
    const app = new App()

    const subapp = new App()

    app.use('/subapp', subapp)

    expect(subapp.mountpath).toBe('/subapp')
  })
  it('should mount on "/" if path is not specified', () => {
    const app = new App()

    const subapp = new App()

    app.use(subapp)

    expect(subapp.mountpath).toBe('/')
  })
  it('app.parent should reference to the app it was mounted on', () => {
    const app = new App()

    const subapp = new App()

    app.use(subapp)

    expect(subapp.parent).toBe(app)
  })
  it('app.path() should return the mountpath', () => {
    const app = new App()

    const subapp = new App()

    app.use('/subapp', subapp)

    expect(subapp.path()).toBe('/subapp')
  })
  it('app.path() should nest mountpaths', () => {
    const app = new App()

    const subapp = new App()

    const subsubapp = new App()

    subapp.use('/admin', subsubapp)

    app.use('/blog', subapp)

    expect(subsubapp.path()).toBe('/blog/admin')
  })
  it.each([
    ['/', '/books'],
    ['/store/', '/store/books']
  ])('app.path() joins a parent mounted at %s with a single slash', (prefix, expected) => {
    const app = new App()
    const store = new App()
    const books = new App()

    app.use(prefix, store)
    store.use('/books', books)

    expect(books.path()).toBe(expected)
  })
  it('app.path() should nest multiple mountpaths for a single subapp', () => {
    const app = new App()

    const subapp = new App()

    const subsubapp = new App()

    app.use(['/t1', '/t2'], subapp)

    subapp.use('/t3', subsubapp)

    expect(subsubapp.path()).toBe('/t1, /t2/t3')
  })
  it('app.path() should nest multiple mountpaths for multiple subapp', () => {
    const app = new App()

    const subapp = new App()

    const subsubapp = new App()

    app.use(['/t1', '/t2'], subapp)

    subapp.use(['/t3', '/t4'], subsubapp)

    expect(subsubapp.path()).toBe('/t1, /t2/t3, /t4')
  })
  it('middlewares of a subapp should preserve the path', () => {
    const app = new App()

    const subapp = new App()

    subapp.use('/path', (_req, _res) => void 0)

    app.use('/subapp', subapp)

    expect(subapp.middleware[0].path).toBe('/path')
  })
  it('matches when mounted on params', async () => {
    const app = new App()

    const subApp = new App()

    subApp.get('/', (req, res) => res.send(req.params.userID))

    app.use('/users/:userID', subApp)

    const server = app.listen()

    const fetch = makeFetch(server)

    await fetch('/users/123/').expect(200, '123')
  })
  it('matches when mounted on params and on custom subapp route', async () => {
    const app = new App()

    const subApp = new App()

    subApp.get('/route', (req, res) => res.send(req.params.userID))

    app.use('/users/:userID', subApp)

    const server = app.listen()

    const fetch = makeFetch(server)

    await fetch('/users/123/route').expect(200, '123')
  })
  it('sends bad request on malformed params', async () => {
    const app = new App()

    app.get('/:id', (req, res) => res.send(req.params))

    const server = app.listen()

    const fetch = makeFetch(server)
    await fetch('/%').expect(400, 'Bad Request')
  })
  it('leaves optional params that are not in the url out of req.params', async () => {
    const app = new App()

    app.get('/user/:id?', (req, res) => res.json(req.params))

    const fetch = makeFetch(app.listen())
    await fetch('/user').expect(200, {})
    await fetch('/user/1').expect(200, { id: '1' })
  })
  describe('dots in paths', () => {
    it('matches a dot in a route path literally', async () => {
      const app = new App()

      app.get('/report.pdf', (_req, res) => void res.send('report'))

      const fetch = makeFetch(app.listen())

      await fetch('/report.pdf').expect(200, 'report')
      await fetch('/reportXpdf').expect(404)
      await fetch('/report1pdf').expect(404)
    })
    it('matches every dot in a route path literally', async () => {
      const app = new App()

      app.get('/archive.tar.gz', (_req, res) => void res.send('archive'))

      const fetch = makeFetch(app.listen())

      await fetch('/archive.tar.gz').expect(200, 'archive')
      await fetch('/archive.tarXgz').expect(404)
      await fetch('/archiveXtar.gz').expect(404)
    })
    it('matches a dot in a mount path literally', async () => {
      const app = new App()

      app.use('/v1.0', (_req, res) => void res.send('v1.0'))

      const fetch = makeFetch(app.listen())

      await fetch('/v1.0').expect(200, 'v1.0')
      await fetch('/v1.0/users').expect(200, 'v1.0')
      await fetch('/v1a0/users').expect(404)
    })
    it('matches a dot in the mount path of a sub-app literally', async () => {
      const app = new App()
      const sub = new App()

      sub.get('/users', (_req, res) => void res.send('users'))
      app.use('/v1.0', sub)

      const fetch = makeFetch(app.listen())

      await fetch('/v1.0/users').expect(200, 'users')
      await fetch('/v1a0/users').expect(404)
    })
    it('matches a dot after a param literally', async () => {
      const app = new App()

      app.get('/:file.json', (req, res) => void res.send(req.params.file))

      const fetch = makeFetch(app.listen())

      await fetch('/data.json').expect(200, 'data')
      await fetch('/dataXjson').expect(404)
    })
    it('matches every dot after a param literally', async () => {
      const app = new App()

      app.get('/:file.tar.gz', (req, res) => void res.send(req.params.file))

      const fetch = makeFetch(app.listen())

      await fetch('/data.tar.gz').expect(200, 'data')
      await fetch('/data.tarXgz').expect(404)
    })
    it('matches a dot after an optional param literally', async () => {
      const app = new App()

      app.get('/:file?.json', (req, res) => void res.json(req.params))

      const fetch = makeFetch(app.listen())

      await fetch('/data.json').expect(200, { file: 'data' })
      await fetch('/dataXjson').expect(404)
    })
    it('matches a dot before a wildcard literally', async () => {
      const app = new App()

      app.get('/static.files/*', (req, res) => void res.send(req.params.wild))

      const fetch = makeFetch(app.listen())

      await fetch('/static.files/a/b.js').expect(200, 'a/b.js')
      await fetch('/staticXfiles/a').expect(404)
    })
    it('keeps dots that are already escaped in the path', async () => {
      const app = new App()

      app.get('/report\\.pdf', (_req, res) => void res.send('report'))

      const fetch = makeFetch(app.listen())

      await fetch('/report.pdf').expect(200, 'report')
      await fetch('/reportXpdf').expect(404)
    })
  })
  it('short-circuits HEAD requests with 204 when chain falls through', async () => {
    const app = new App()
    app.use((_req, _res, next) => next?.())

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/', { method: 'HEAD' }).expect(204)
  })
  it('handles errors by parent when no onError specified', async () => {
    const app = new App({
      onError: (err, req, res) => res.status(500).end(`Ouch, ${err} hurt me on ${req.path} page.`)
    })

    const subApp = new App()

    subApp.get('/route', (_req, _res, next) => next('you'))

    app.use('/subapp', subApp).listen()

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/subapp/route').expect(500, 'Ouch, you hurt me on /subapp/route page.')
  })
  it('handles errors in sub when onError is defined', async () => {
    const app = new App({
      onError: (err, req, res) => res.status(500).end(`Ouch, ${err} hurt me on ${req.path} page.`)
    })

    const subApp = new App({
      onError: (err, req, res) => res.status(500).end(`Handling ${err} from child on ${req.path} page.`)
    })

    subApp.get('/route', (_req, _res, next) => next('you'))

    app.use('/subapp', subApp).listen()

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/subapp/route').expect(500, 'Handling you from child on /subapp/route page.')
  })
  it('subapps mount on path regardless if path has leading slash', async () => {
    const app = new App()
    const subApp = new App()
    subApp.get('/foo', (_req, res) => {
      res.send('foo')
    })
    app.use('/bar1', subApp)
    app.use('bar2', subApp)
    const fetch = makeFetch(app.listen())
    await fetch('/bar1/foo').expect(200, 'foo')
    await fetch('/bar2/foo').expect(200, 'foo')
  })
  it('should handle HEAD requests to sub-app routes', async () => {
    const app = new App()
    const subApp = new App()

    subApp.get('/resource', (_req, res) => {
      res.send('This is the resource')
    })

    app.use('/api', subApp)

    const server = app.listen()
    const fetch = makeFetch(server)

    // HEAD request should work and return empty body
    const response = await fetch('/api/resource', { method: 'HEAD' })
    expect(response.status).toBe(200)
    const body = await response.text()
    expect(body).toBe('')
  })
  it('should not continue middleware chain if response is already ended', async () => {
    const app = new App()
    const subApp = new App()

    let fallbackCalled = false

    subApp.use((_req, res, next) => {
      res.end('done')
      // Call next after response is ended
      next()
    })

    app.use('/sub', subApp)

    app.use((_req, res) => {
      fallbackCalled = true
      res.send('fallback')
    })

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/sub/test').expect(200, 'done')
    expect(fallbackCalled).toBe(false)
  })
  it('should handle empty sub-app with no middleware', async () => {
    const app = new App()
    const emptySubApp = new App()

    // Mount empty sub-app (no routes or middleware added)
    app.use('/empty', emptySubApp)

    // Add a fallback route on parent
    app.get('/other', (_req, res) => res.send('other'))

    const server = app.listen()
    const fetch = makeFetch(server)

    // Empty sub-app should result in 404 for unmatched paths
    await fetch('/empty/anything').expect(404)
    // Other routes should still work
    await fetch('/other').expect(200, 'other')
  })
  it('should call parent next when sub-app exhausts middleware', async () => {
    const app = new App()
    const subApp = new App()

    // Sub-app has middleware that calls next
    subApp.use((_req, _res, next) => {
      next?.()
    })

    // Parent app has a fallback after sub-app
    app.use('/sub', subApp)
    app.use('/sub', (_req, res) => {
      res.send('parent fallback')
    })

    const server = app.listen()
    const fetch = makeFetch(server)

    // Request should pass through sub-app and reach parent's next middleware
    await fetch('/sub/test').expect(200, 'parent fallback')
  })
  it.each([
    ['a path', '/sub', '/sub/x'],
    ['root', '/', '/x'],
    ['a path with params', '/:id', '/1/x'],
    ['an array of paths', ['/a', '/b'], '/b/x']
  ])('should run a sub-app mounted on %s once when it calls parent next', async (_name, path, url) => {
    const app = new App()
    const subApp = new App()
    const calls: string[] = []

    subApp.use((_req, _res, next) => {
      calls.push('first')
      next()
    })
    subApp.use(async (_req, _res, next) => {
      calls.push('second')
      next()
    })
    subApp.get('/x', (_req, _res, next) => {
      calls.push('route')
      next()
    })

    app.use(path, subApp)
    app.get(url, (_req, res) => void res.send('parent'))

    const fetch = makeFetch(app.listen())

    await fetch(url).expect(200, 'parent')
    expect(calls).toEqual(['first', 'second', 'route'])
  })
  it('should run nested sub-apps once when they call parent next', async () => {
    const app = new App()
    const subApp = new App()
    const nestedApp = new App()
    const calls: string[] = []

    nestedApp.use((_req, _res, next) => {
      calls.push('nested first')
      next()
    })
    nestedApp.use((_req, _res, next) => {
      calls.push('nested second')
      next()
    })
    subApp.use((_req, _res, next) => {
      calls.push('sub')
      next()
    })
    subApp.use('/nested', nestedApp)

    app.use('/sub', subApp)
    app.get('/sub/nested/x', (_req, res) => void res.send('parent'))

    const fetch = makeFetch(app.listen())

    await fetch('/sub/nested/x').expect(200, 'parent')
    expect(calls).toEqual(['sub', 'nested first', 'nested second'])
  })
  it('should match routes added to a sub-app after it was mounted', async () => {
    const app = new App()
    const subApp = new App()

    subApp.get('/early', (_req, res) => void res.send('early'))
    app.use('/sub', subApp)
    subApp.get('/late', (_req, res) => void res.send('late'))

    const fetch = makeFetch(app.listen())

    await fetch('/sub/early').expect(200, 'early')
    await fetch('/sub/late').expect(200, 'late')
    await fetch('/sub/other').expect(404)
  })
  it('should skip a sub-app when none of its middleware matches the url', async () => {
    const app = new App({ settings: { xPoweredBy: false } })
    const subApp = new App()

    subApp.get('/x', (_req, res) => void res.send('sub-app'))

    app.use(subApp)

    const fetch = makeFetch(app.listen())

    await fetch('/x').expect(200, 'sub-app').expectHeader('X-Powered-By', 'tinyhttp')
    await fetch('/y').expect(404).expectHeader('X-Powered-By', null)
    await fetch('/y', { method: 'HEAD' }).expect(404)
  })
  it('should handle HEAD request reaching fallback handler', async () => {
    const app = new App()

    // Only define GET route, no specific HEAD handler
    app.get('/resource', (_req, res) => {
      res.send('GET response')
    })

    const server = app.listen()
    const fetch = makeFetch(server)

    // HEAD request to existing route
    const response = await fetch('/resource', { method: 'HEAD' })
    expect(response.status).toBe(200)
  })
})

describe('Template engines', () => {
  describe('app.engine', () => {
    it('registers a new engine', () => {
      const app = new App()

      app.engine('.eta', renderFile)

      expect(app.engines).toEqual({ '.eta': renderFile })
    })
    it('appends a dot if not passed', () => {
      const app = new App()

      app.engine('eta', renderFile)

      expect(app.engines).toEqual({ '.eta': renderFile })
    })
  })

  // Ported from https://github.com/expressjs/express/blob/3531987844e533742f1159b0c3f1e07fad2e4597/test/app.render.js
  describe('app.render', async () => {
    it('should support absolute paths', () => {
      const app = new App()

      app.engine('eta', renderFile)
      app.locals.name = 'v1rtl'

      app.render(`${process.cwd()}/tests/fixtures/views/index.eta`, {}, {}, (err, str) => {
        if (err) throw err
        expect(str).toEqual('Hello from v1rtl')
      })
    })
    it('should expose app.locals', () => {
      const app = new App({
        settings: {
          views: `${process.cwd()}/tests/fixtures/views`
        }
      })
      app.engine('eta', renderFile)
      app.locals.name = 'v1rtl'

      app.render('index.eta', {}, {}, (err, str) => {
        if (err) throw err
        expect(str).toEqual('Hello from v1rtl')
      })
    })
    it('should support index files', () => {
      const app = new App({
        settings: {
          views: `${process.cwd()}/tests/fixtures`
        }
      })
      app.engine('eta', renderFile)
      app.set('view engine', 'eta')
      app.locals.name = 'v1rtl'

      app.render('views', {}, {}, (err, str) => {
        if (err) throw err
        expect(str).toEqual('Hello from v1rtl')
      })
    })
    it('should work without a callback', () => {
      const app = new App({
        settings: {
          views: `${process.cwd()}/tests/fixtures/views`
        }
      })
      app.engine('eta', renderFile)
      app.locals.name = 'v1rtl'

      // Should not throw when no callback is provided
      app.render('index.eta', {}, {})
    })
    it('should use view cache in production mode', () => {
      const originalEnv = process.env.NODE_ENV
      process.env.NODE_ENV = 'production'

      const app = new App({
        settings: {
          views: `${process.cwd()}/tests/fixtures/views`
        }
      })
      app.engine('eta', renderFile)
      app.locals.name = 'v1rtl'

      // First render should cache the view
      app.render('index.eta', {}, {}, (err, str) => {
        if (err) throw err
        expect(str).toEqual('Hello from v1rtl')
      })

      // Second render should use cached view
      app.render('index.eta', {}, {}, (err, str) => {
        if (err) throw err
        expect(str).toEqual('Hello from v1rtl')
        expect(app.cache['index.eta']).toBeDefined()
      })

      process.env.NODE_ENV = originalEnv
    })
    it('should handle view engine with leading dot', () => {
      const app = new App({
        settings: {
          views: `${process.cwd()}/tests/fixtures/views`
        }
      })
      // Register engine WITH leading dot
      app.engine('.eta', renderFile)
      // Set view engine WITH leading dot (covers the branch where defaultEngine starts with '.')
      app.set('view engine', '.eta')
      app.locals.name = 'v1rtl'

      app.render('index', {}, {}, (err, str) => {
        if (err) throw err
        expect(str).toEqual('Hello from v1rtl')
      })
    })
    describe('errors', () => {
      it('should catch errors', () => {
        const app = new App({
          settings: {
            views: `${process.cwd()}/tests/fixtures`
          }
        })

        class TestView {
          render() {
            throw new Error('oops')
          }
        }

        app.set('view', TestView as unknown as typeof View)

        app.render('nothing', {}, {}, (err) => {
          expect((err as Error).message, 'err!')
        })
      })
      it('when the file does not exist should provide a helpful error', () => {
        const app = new App({
          settings: {
            views: `${process.cwd()}/tests/fixtures`
          }
        })
        app.engine('eta', renderFile)
        app.render('ate.eta', {}, {}, (err) => {
          expect((err as Error).message).toEqual(
            `Failed to lookup view "ate.eta" in views directory "${process.cwd()}/tests/fixtures"`
          )
        })
      })
      it('when error occurs should trigger a callback', () => {
        const app = new App({
          settings: {
            views: `${process.cwd()}/tests/fixtures/views`
          }
        })
        app.engine('eta', renderFile)
        app.render('error.eta', {}, {}, (err, str) => {
          expect(err).toBeInstanceOf(ReferenceError)
          expect(str).toBeUndefined()
        })
      })
    })

    describe('multiple roots', () => {
      it('should lookup the file in paths', () => {
        const app = new App({
          settings: {
            views: [`${process.cwd()}/tests/fixtures/views/root1`, `${process.cwd()}/tests/fixtures/views/root2`]
          }
        })
        app.engine('eta', renderFile)
        app.locals.user = { name: 'v1rtl' }

        app.render('user.eta', {}, {}, (_, str) => {
          expect(str).toEqual('<p>v1rtl</p>')
        })
      })
      it('should look until the file is found', () => {
        const app = new App({
          settings: {
            views: [`${process.cwd()}/tests/fixtures/views/root1`, `${process.cwd()}/tests/fixtures/views/root2`]
          }
        })
        app.engine('eta', renderFile)

        app.render('home.eta', {}, {}, (_, str) => {
          expect(str).toEqual('this is a home page')
        })
      })
      it('should error if could not find the file', () => {
        const app = new App({
          settings: {
            views: [`${process.cwd()}/tests/fixtures/views/root1`, `${process.cwd()}/tests/fixtures/views/root2`]
          }
        })
        app.engine('eta', renderFile)

        app.render('uknown.eta', {}, {}, (err) => {
          expect((err as Error).message).toMatch(/Failed to lookup view "uknown.eta" in views directories/)
        })
      })
    })

    it('View constructor honors opts.root', () => {
      const root = `${process.cwd()}/tests/fixtures/views`
      const view = new View('index.eta', {
        defaultEngine: 'eta',
        root,
        engines: { '.eta': renderFile as never }
      })

      expect(view.root).toBe(root)
      expect(view.path).toBe(join(root, 'index.eta'))
    })

    it('View constructor defaults root to [] when opts.root is omitted', () => {
      expect(
        () =>
          new View('index.eta', {
            defaultEngine: 'eta',
            engines: { '.eta': renderFile as never }
          })
      ).toThrow(/Failed to lookup view "index.eta"/)
    })

    it('supports custom View', () => {
      const app = new App()

      class TestView {
        name: string
        path = 'test'
        constructor(name: string) {
          this.name = name
        }
        render(_options: never, _data: never, fn: (err: null, msg: string) => void) {
          fn(null, 'testing')
        }
      }

      app.set('view', TestView as unknown as typeof View)

      app.render('something', {}, {}, (_err, str) => {
        expect(str).toEqual('testing')
      })
    })

    describe('caching', () => {
      it('should always lookup view without cache', () => {
        const app = new App()

        let count = 0

        class TestView {
          name: string
          path = 'test'
          constructor(name: string) {
            this.name = name
            count++
          }
          render(_options: never, _data: never, fn: (err: null, msg: string) => void) {
            fn(null, 'testing')
          }
        }

        app.set('view cache', false)
        app.set('view', TestView as unknown as typeof View)

        app.render('something', {}, {}, (_, str) => {
          expect(count).toEqual(1)
          expect(str).toEqual('testing')

          app.render('something', {}, {}, (_, str) => {
            expect(count).toEqual(2)
            expect(str).toEqual('testing')
          })
        })
      })
      it('should cache with "view cache" setting', () => {
        const app = new App()

        let count = 0

        class TestView {
          name: string
          path = 'test'
          constructor(name: string) {
            this.name = name
            count++
          }
          render(_options: never, _data: never, fn: (err: null, msg: string) => void) {
            fn(null, 'testing')
          }
        }

        app.set('view cache', true)
        app.set('view', TestView as unknown as typeof View)

        app.render('something', {}, {}, (_, str) => {
          expect(count).toEqual(1)
          expect(str).toEqual('testing')

          app.render('something', {}, {}, (_, str) => {
            expect(count).toEqual(1)
            expect(str).toEqual('testing')
          })
        })
      })
      it('should respect explicit cache option passed to render()', () => {
        const app = new App()

        let count = 0

        class TestView {
          name: string
          path = 'test'
          constructor(name: string) {
            this.name = name
            count++
          }
          render(_options: never, _data: never, fn: (err: null, msg: string) => void) {
            fn(null, 'cached')
          }
        }

        app.set('view', TestView as unknown as typeof View)

        // Explicitly pass cache: true (this covers the opts.cache != null branch)
        app.render('something', {}, { cache: true }, (_, str) => {
          expect(count).toEqual(1)
          expect(str).toEqual('cached')

          // Second render with explicit cache: true should use cached view
          app.render('something', {}, { cache: true }, (_, str) => {
            expect(count).toEqual(1)
            expect(str).toEqual('cached')
          })
        })
      })
      it('should use default View class when no custom view is set', async () => {
        const app = new App()

        app.engine('eta', renderFile)
        app.set('views', `${process.cwd()}/tests/fixtures/views`)
        app.set('view engine', 'eta')
        app.locals.name = 'default-view-test'

        app.use((_req, res) => {
          res.render('index')
        })

        const server = app.listen()
        const fetch = makeFetch(server)

        await fetch('/').expect(200, 'Hello from default-view-test')
      })
    })
  })
  describe('res.render', () => {
    it('passes an error of an engine calling back asynchronously to the error handler', async () => {
      const app = new App({
        onError: (err, _req, res) => res.status(500).end(`handled: ${(err as Error).message}`)
      })

      app.engine('eta', (_path, _data, _options, cb) => setImmediate(() => cb(new Error('template failed'), '')))
      app.set('views', `${process.cwd()}/tests/fixtures/views`)

      app.get('/', (_req, res) => res.render('index.eta'))

      const server = app.listen()
      const fetch = makeFetch(server)

      await fetch('/').expect(500, 'handled: template failed')
    })
    it('passes an error of an engine calling back synchronously to the error handler', async () => {
      const app = new App({
        onError: (err, _req, res) => res.status(500).end(`handled: ${(err as Error).name}`)
      })

      app.engine('eta', renderFile)
      app.set('views', `${process.cwd()}/tests/fixtures/views`)

      app.get('/', (_req, res) => res.render('error.eta'))

      const server = app.listen()
      const fetch = makeFetch(server)

      await fetch('/').expect(500, 'handled: ReferenceError')
    })
    it('passes an error of an engine calling back asynchronously to the error handler of the sub-app', async () => {
      const app = new App({
        onError: (err, _req, res) => res.status(500).end(`app: ${(err as Error).message}`)
      })
      const subApp = new App({
        onError: (err, _req, res) => res.status(500).end(`sub-app: ${(err as Error).message}`)
      })

      subApp.engine('eta', (_path, _data, _options, cb) => setImmediate(() => cb(new Error('template failed'), '')))
      subApp.set('views', `${process.cwd()}/tests/fixtures/views`)
      subApp.get('/', (_req, res) => res.render('index.eta'))

      app.use('/sub', subApp)

      const server = app.listen()
      const fetch = makeFetch(server)

      await fetch('/sub').expect(500, 'sub-app: template failed')
    })
  })
})

describe('App.use with array of paths', () => {
  it('should handle array of string paths', async () => {
    const app = new App()

    app.use(['/api', '/v1'], (_req, res) => {
      res.send('matched array path')
    })

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/api').expect(200, 'matched array path')
    await fetch('/v1').expect(200, 'matched array path')
    await fetch('/other').expect(404)
  })
  it('should handle single string path', async () => {
    const app = new App()

    app.use('/single', (_req, res) => {
      res.send('matched single path')
    })

    const server = app.listen()
    const fetch = makeFetch(server)

    await fetch('/single').expect(200, 'matched single path')
    await fetch('/single/nested').expect(200, 'matched single path')
  })
  it.each([[['/a', '/b']], [['/a', '/b', '/c']]])(
    'should mount a sub-app and its middleware on every path in %j',
    async (paths) => {
      const app = new App()
      const subapp = new App()
      let calls = 0

      subapp.get('/x', (_req, res) => void res.send('sub'))
      app.use(
        paths,
        (req, res, next) => {
          calls++
          if (req.headers['x-pass']) next()
          else res.status(403).send('stopped')
        },
        subapp
      )
      for (const path of paths) app.get(`${path}/page`, (_req, res) => void res.send('page'))

      const server = app.listen()
      const fetch = makeFetch(server)

      for (const path of paths) {
        calls = 0
        await fetch(`${path}/page`).expect(403, 'stopped')
        expect(calls).toBe(1)

        calls = 0
        await fetch(`${path}/x`, { headers: { 'x-pass': '1' } }).expect(200, 'sub')
        expect(calls).toBe(1)
      }
      server.close()
    }
  )
})

describe('App settings', () => {
  describe('xPoweredBy', () => {
    it('is enabled by default', () => {
      const app = new App()

      expect(app.settings.xPoweredBy).toBe(true)
    })
    it('should set X-Powered-By to "tinyhttp"', async () => {
      const { fetch } = InitAppAndTest((_req, res) => void res.send('hi'))

      await fetch('/').expectHeader('X-Powered-By', 'tinyhttp')
    })
    it('when disabled should not send anything', async () => {
      const app = new App({ settings: { xPoweredBy: false } })

      app.use((_req, res) => void res.send('hi'))

      const server = app.listen()

      const fetch = makeFetch(server)

      await fetch('/').expectHeader('X-Powered-By', null)
    })
    it('should use custom string when xPoweredBy is a string', async () => {
      const app = new App({ settings: { xPoweredBy: 'My Custom Server' } })

      app.use((_req, res) => void res.send('hi'))

      const server = app.listen()

      const fetch = makeFetch(server)

      await fetch('/').expectHeader('X-Powered-By', 'My Custom Server')
    })
  })
  describe('bindAppToReqRes', () => {
    it('references the current app instance in req.app and res.app', async () => {
      const app = new App({
        settings: {
          bindAppToReqRes: true
        }
      })

      app.locals.hello = 'world'

      app.use((req, res) => {
        expect(req.app).toBeInstanceOf(App)
        expect(res.app).toBeInstanceOf(App)
        expect(req.app?.locals.hello).toBe('world')
        expect(res.app?.locals.hello).toBe('world')
        res.end()
      })

      const server = app.listen()

      await makeFetch(server)('/').expect(200)
    })
  })
  describe('enableReqRoute', () => {
    it('attach current fn to req.route when enabled', async () => {
      const app = new App({ settings: { enableReqRoute: true } })

      app.use((req, res) => {
        expect(req.route).toEqual(app.middleware[0])
        res.end()
      })

      const server = app.listen()

      const fetch = makeFetch(server)

      await fetch('/').expect(200)
    })
  })
  describe('applyExtensions', () => {
    it('should use custom applyExtensions function when provided', async () => {
      let extensionsCalled = false
      const customExtensions = (req: Request, _res: Response, next: () => void) => {
        extensionsCalled = true
        ;(req as Request & { custom: boolean }).custom = true
        next()
      }

      const app = new App({ applyExtensions: customExtensions })

      app.use((req, res) => {
        expect((req as Request & { custom: boolean }).custom).toBe(true)
        res.end('ok')
      })

      const server = app.listen()
      await makeFetch(server)('/').expect(200)
      expect(extensionsCalled).toBe(true)
    })
  })
  describe('request and response extensions', () => {
    it('adds the methods and properties to req and res', async () => {
      const reqMethods = ['get', 'is', 'range', 'accepts', 'acceptsCharsets', 'acceptsEncodings', 'acceptsLanguages']
      const resMethods = [
        'get',
        'header',
        'set',
        'send',
        'json',
        'status',
        'sendStatus',
        'sendFile',
        'type',
        'location',
        'links',
        'vary',
        'cookie',
        'clearCookie',
        'render',
        'format',
        'redirect',
        'attachment',
        'download',
        'append'
      ]
      const { fetch } = InitAppAndTest((req, res) => {
        for (const name of reqMethods) expect(req[name], `req.${name}`).toBeTypeOf('function')
        for (const name of resMethods) expect(res[name], `res.${name}`).toBeTypeOf('function')
        res.json({ fresh: req.fresh, stale: req.stale, query: req.query, xhr: req.xhr, locals: res.locals })
      })

      await fetch('/?a=1').expect(200, { fresh: false, stale: true, query: { a: '1' }, xhr: false, locals: {} })
    })
    it('keeps methods bound when they are detached from req and res', async () => {
      const { fetch } = InitAppAndTest((req, res) => {
        const { get } = req
        const { status, send } = res
        status(201)
        send(get('x-test'))
      })

      await fetch('/', { headers: { 'x-test': 'detached' } }).expect(201, 'detached')
    })
    it('lets a middleware replace a method on a single response', async () => {
      const app = new App()

      app.use((req, res, next) => {
        if (req.url === '/wrapped') {
          const send = res.send
          res.send = (body) => send(`wrapped: ${body}`)
        }
        next()
      })
      app.get('/wrapped', (_req, res) => res.send('body'))
      app.get('/plain', (_req, res) => res.send('body'))

      const fetch = makeFetch(app.listen())

      await fetch('/wrapped').expect(200, 'wrapped: body')
      await fetch('/plain').expect(200, 'body')
    })
    it('renders with the app the route is mounted on', async () => {
      const app = new App()
      const subApp = new App()

      app.engine('eta', (_path, _data, _options, cb) => cb(null, 'app'))
      subApp.engine('eta', (_path, _data, _options, cb) => cb(null, 'sub-app'))
      app.set('views', `${process.cwd()}/tests/fixtures/views`)
      subApp.set('views', `${process.cwd()}/tests/fixtures/views`)

      subApp.get('/', (_req, res) => res.render('index.eta'))
      app.use('/sub', subApp)
      app.get('/', (_req, res) => res.render('index.eta'))

      const fetch = makeFetch(app.listen())

      await fetch('/').expect(200, 'app')
      await fetch('/sub').expect(200, 'sub-app')
    })
  })
  it('returns the correct middleware if there are more than one', async () => {
    const app = new App({ settings: { enableReqRoute: true } })
    expect.assertions(2)
    app.use('/home', (req, res) => {
      expect(req.route).toEqual(app.middleware[0])
      res.end()
    })

    app.use('/main', (req, res) => {
      expect(req.route).toEqual(app.middleware[1])
      res.end()
    })

    const server = app.listen()

    const fetch = makeFetch(server)

    await fetch('/home').expect(200)
    await fetch('/main').expect(200)
  })
})
