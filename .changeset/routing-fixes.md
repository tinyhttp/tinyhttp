---
"@tinyhttp/app": patch
"@tinyhttp/router": patch
---

Register middleware on every path passed to `Router.use()` and preserve handler order when the route path is omitted. Missing or invalid handlers now throw a `TypeError` at registration time.

Fix duplicate slashes in `app.path()` when a parent is mounted at `/` or a path ending in `/`.
