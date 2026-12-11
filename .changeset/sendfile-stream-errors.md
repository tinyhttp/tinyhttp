---
"@tinyhttp/send": patch
"@tinyhttp/res": patch
---

Stop `sendFile()` from crashing the process when the file can't be read. A directory or other non-regular file is now rejected before any headers are sent, by throwing or through the callback, and a read error after the headers aborts the response instead of being emitted with no listener. `res.download()` passes its callback through, so without one the error reaches the app's error handler.
