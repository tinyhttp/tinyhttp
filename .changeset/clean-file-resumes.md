---
"@tinyhttp/send": patch
---

Honor If-Range when sending a file. Resume only on an exact strong ETag match or an exact Last-Modified match for a file modified at least one second ago.

Avoid mutating shared response headers so an earlier partial response cannot leak Content-Range into a later full response.
