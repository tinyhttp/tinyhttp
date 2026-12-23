# Queued CSV report

Return `202 Accepted` from a tinyhttp route, finish a report while the server is stopped and download the CSV after a restart.

The sample groups consecutive request durations into batches of 100 and reports nearest-rank p50, p95 and maximum latency for each batch. Five values keep the first result easy to check.

## Setup

Use Node 24.20+ on the 24.x line and npm 11. Choose a new project directory.

```sh
tinyhttp new queued-report reports --pkg npm
cd reports
npm run setup
```

Run setup once. It uses `@primitivesystemsdev/first-worker` to create a local SQLite worker in `first-job/`. Check that `first-job/job.json` points to `./report.mjs#buildReport`. Keep the calculation unchanged while the queue is in use.

## Run

Start the app with `npm start`. From another terminal, save a report under a new ID and check the URL in the `Location` header.

```sh
curl -i -X PUT --json '[80,20,10,40,30]' http://127.0.0.1:3000/reports/run-17
curl -i http://127.0.0.1:3000/reports/run-17
```

Both requests return `202` with a pending receipt. Stop the server with Ctrl+C. Run the worker once in the project directory, then start the app again.

```sh
npm run work
npm start
```

Once the worker reports `succeeded`, repeat the GET.

```sh
curl -i http://127.0.0.1:3000/reports/run-17
```

Expect `200 OK` with `latency.csv` attached.

```csv
first,last,p50_ms,p95_ms,max_ms
1,5,30,80,80
```

If a reply is lost, repeat the same PUT with the same ID and samples. A completed request returns its saved status. A second `npm run work` finds the queue idle. Use a new ID for different input. A `503` means the server could not confirm the request, including when an ID is missing or already bound to different input.

Use 1 to 10,000 integer milliseconds between 0 and 600,000. Send JSON with a `Content-Length` up to 128 KiB. This example binds to loopback for one local user. It has no authentication. Use synthetic data, keep `first-job/` private and check report ownership before adapting either route for multiple users.
