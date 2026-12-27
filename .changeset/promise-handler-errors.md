---
"@tinyhttp/app": patch
---

Pass rejected promises from handlers that return a promise without being `async` functions (for example a bound async function) to the error handler, instead of leaving them unhandled and the request hanging.
