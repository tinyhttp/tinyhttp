---
"@tinyhttp/app": patch
"@tinyhttp/router": patch
---

Run a sub-app once per request. Previously a request that fell through a sub-app ran it once for every middleware it had, and routes added to a sub-app after it was mounted returned 404.
