---
"@tinyhttp/send": patch
"@tinyhttp/app": patch
---

Send booleans and numbers from `res.send()` as JSON instead of throwing, send `Uint8Array` and other ArrayBuffer views as binary, and stop sending `Content-Type` on 304 responses. `res.json(null)` now sends `null`, and `res.json()` sets an ETag and supports 304 and HEAD like `res.send()`.
