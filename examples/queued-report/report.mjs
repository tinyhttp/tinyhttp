// Compute nearest-rank percentiles for each consecutive batch of 100 requests.
export function buildReport(samples) {
  const rows = ['first,last,p50_ms,p95_ms,max_ms']
  for (let start = 0; start < samples.length; start += 100) {
    const batch = samples.slice(start, start + 100).sort((a, b) => a - b)
    const percentile = (p) => batch[Math.ceil((p * batch.length) / 100) - 1]
    rows.push([start + 1, start + batch.length, percentile(50), percentile(95), batch.at(-1)].join(','))
  }
  return `${rows.join('\r\n')}\r\n`
}
