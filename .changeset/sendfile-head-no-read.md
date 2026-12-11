---
"@tinyhttp/send": patch
---

Don't open or read the file when `sendFile()` and `res.download()` respond to a `HEAD` request. The headers are the same as for `GET` and the response ends right after them.
