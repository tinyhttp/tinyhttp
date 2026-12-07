---
"@tinyhttp/app": patch
---

Match the middleware against the request url once instead of after every `next()` call. Matching again is now limited to when a middleware rewrites the url.
