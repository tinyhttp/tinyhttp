---
"@tinyhttp/app": patch
---

Forward promise rejections to the error handler even when the handler is a regular function. If a promise rejects with `null` or `undefined`, pass an `Error` to the error handler so the request doesn't fall through to the next middleware.
