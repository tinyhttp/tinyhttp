---
"@tinyhttp/app": patch
---

Fix `app.set('trust proxy', true)` returning HTTP 500. Boolean `true` now trusts all proxies and `false` trusts none. Thanks to @nicholaswilliamsons09 for reporting this bug.
