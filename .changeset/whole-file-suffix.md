---
"@tinyhttp/send": patch
---

Serve the whole file for a suffix `Range` longer than the file instead of 416, and ignore `Range` when the response status is not 200, so an error page is never sent as 206 or 416.
