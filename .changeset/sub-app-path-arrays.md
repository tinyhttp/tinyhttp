---
"@tinyhttp/app": patch
---

Match each path separately when `app.use()` mounts a sub-app on an array of paths. Previously every path used the last path's pattern, so sub-app routes returned 404 under the other paths and middleware in the same call ran more than once.
