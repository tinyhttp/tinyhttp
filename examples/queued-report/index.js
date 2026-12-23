import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { json } from 'node:stream/consumers'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { App } from '@tinyhttp/app'

if (!existsSync(new URL('./first-job/client.mjs', import.meta.url))) {
  console.error('Run npm run setup once before starting the example.')
  process.exit(1)
}

const { requestJob, readJobStatus } = await import('./first-job/client.mjs')
const run = promisify(execFile)
const worker = fileURLToPath(new URL('./first-job/worker.mjs', import.meta.url))
const app = new App()

function unconfirmed(res, outcome) {
  if (outcome === 'not_started') return res.status(400).send('Invalid report ID.')
  return res.status(503).send('Could not confirm the report. Check the original ID and input.')
}

app.put('/reports/:id', async (req, res) => {
  const size = Number(req.get('content-length'))
  if (!Number.isInteger(size)) return res.sendStatus(411)
  if (size > 128 * 1024) return res.sendStatus(413)
  if (!req.is('application/json')) return res.sendStatus(415)

  const samples = await json(req).catch(() => null)
  const valid = (ms) => Number.isSafeInteger(ms) && ms >= 0 && ms <= 600000
  if (!Array.isArray(samples) || !samples.length || samples.length > 10000 || !samples.every(valid)) {
    return res.status(400).send('Send 1 to 10000 integer durations in milliseconds (0 to 600000).')
  }

  // Repeating the same PUT after a lost reply finds the same saved request.
  const saved = await requestJob(req.params.id, Buffer.from(JSON.stringify(samples)))
  if (!saved.ok) return unconfirmed(res, saved.outcome)

  const { id, status } = saved.receipt
  res
    .location(`/reports/${id}`)
    .status(status === 'pending' ? 202 : 200)
    .json({ id, status })
})

app.get('/reports/:id', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const saved = await readJobStatus(req.params.id)
  if (!saved.ok) return unconfirmed(res, saved.outcome)
  const { id, status } = saved.receipt
  if (status === 'pending') return res.status(202).json({ id, status })

  // The worker verifies the saved result before returning the CSV as a JSON string.
  try {
    const { stdout } = await run(process.execPath, [worker, 'result', id], { env: {}, timeout: 5000 })
    res.attachment('latency.csv').send(JSON.parse(stdout))
  } catch {
    unconfirmed(res)
  }
})

const server = app.listen(
  Number(process.env.PORT ?? 3000),
  () => console.log(`Listening on http://127.0.0.1:${server.address().port}`),
  '127.0.0.1'
)
