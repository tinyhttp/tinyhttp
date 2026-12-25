---
"@tinyhttp/res": patch
---

Reject ambiguous backslashes in redirect and Location URL authorities before encoding can change the destination host. The default app error handler returns 400.

Thanks to @Yanchon918s for reporting [GHSA-r8jq-hvc6-7g2p](https://github.com/tinyhttp/tinyhttp/security/advisories/GHSA-r8jq-hvc6-7g2p).
