---
"@tinyhttp/res": patch
---

Reject `..` segments in `res.download()` paths when `root` is not set. The path was resolved before `sendFile` checked it, so `..` was collapsed and the check from GHSA-6j45-w2wp-gg6g never saw it.
