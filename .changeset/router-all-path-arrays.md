---
"@tinyhttp/router": patch
---

Register every path when `all()` or `msearch()` gets an array of paths. Previously the array was ignored and the handlers were mounted on `/` only, so a guard registered with `app.all(['/admin', '/billing'], auth)` never ran for those paths.
