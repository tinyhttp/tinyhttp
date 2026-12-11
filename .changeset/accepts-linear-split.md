---
"@tinyhttp/accepts": patch
---

Split `Accept` headers on `,` and `;` in a single pass instead of re-counting quotes in the accumulated text, so a header with unbalanced quotes is parsed in linear time rather than quadratic time.
