---
"@tinyhttp/send": patch
"@tinyhttp/res": patch
---

Use `application/octet-stream` when `sendFile()`, `res.type()` or `res.attachment()` cannot determine a MIME type. `sendFile()` now respects `Content-Type` in `options.headers` and sends `X-Content-Type-Options: nosniff` by default.
