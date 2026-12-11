---
"@tinyhttp/rate-limit": patch
---

Count keys such as `__proto__` and `constructor` in `MemoryStore`. Previously a `__proto__` key was never limited, and `constructor` or `toString` let one extra request through per window.
