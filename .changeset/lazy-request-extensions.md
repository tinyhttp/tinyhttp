---
"@tinyhttp/app": patch
---

Define the request and response extensions on shared prototypes instead of creating about 25 closures and two property descriptors on every request. Methods are created when they are read, so they stay bound when detached from `req` or `res`. `app.listen()` creates its server with request and response classes that already have the extensions.
