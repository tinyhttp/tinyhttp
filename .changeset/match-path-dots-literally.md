---
"@tinyhttp/app": patch
"@tinyhttp/router": patch
---

Match `.` in route and mount paths literally. Previously `/report.pdf` also matched `/reportXpdf` and a mount on `/v1.0` also matched `/v1a0`. Dots after a param (`/:file.tar.gz`) are escaped too. Added `parsePath` to `@tinyhttp/router`.
