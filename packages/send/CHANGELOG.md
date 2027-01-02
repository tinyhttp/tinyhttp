# @tinyhttp/send

## 2.2.15

### Patch Changes

- a20084d: Use `application/octet-stream` when `sendFile()`, `res.type()` or `res.attachment()` cannot determine a MIME type. `sendFile()` now respects `Content-Type` in `options.headers` and sends `X-Content-Type-Options: nosniff` by default.
- 7029500: `sendFile()` and `res.download()` now return 404 by default for dotfiles and files inside dot-directories. Set `dotfiles: 'deny'` to return 403 or `dotfiles: 'allow'` to intentionally serve these files. When `root` is set, only the normalized path below it is checked.
- d7a3661: Send the same `Content-Length` as a `GET` when `send()`, `json()` or `sendStatus()` answer a `HEAD` request.

## 2.2.14

### Patch Changes

- 1da908b: Reduce repeated route matching, middleware registration work, network header parsing and response encoding. Index literal routes in larger stacks while preserving middleware order and URL rewrites.

## 2.2.13

### Patch Changes

- bd9b912: Stop `sendFile()` from crashing the process when the file can't be read. A directory or other non-regular file is now rejected before any headers are sent, by throwing or through the callback, and a read error after the headers aborts the response instead of being emitted with no listener. `res.download()` passes its callback through, so without one the error reaches the app's error handler.

## 2.2.12

### Patch Changes

- ed3d276: Don't open or read the file when `sendFile()` and `res.download()` respond to a `HEAD` request. The headers are the same as for `GET` and the response ends right after them.

## 2.2.11

### Patch Changes

- ff89663: Honor If-Range when sending a file. Resume only on an exact strong ETag match or an exact Last-Modified match for a file modified at least one second ago.

  Avoid mutating shared response headers so an earlier partial response cannot leak Content-Range into a later full response.
- feece5a: Send HTTP 205 Reset Content responses with no body and a zero content length.
- 6090b2f: Do not set a Content-Encoding header for unchanged file bytes in sendFile. Preserve explicit content codings for pre-encoded files.

## 2.2.10

### Patch Changes

- eddd9f7: Send booleans and numbers from `res.send()` as JSON instead of throwing, send `Uint8Array` and other ArrayBuffer views as binary, and stop sending `Content-Type` on 304 responses. `res.json(null)` now sends `null`, and `res.json()` sets an ETag and supports 304 and HEAD like `res.send()`.
- f2c5f8c: Serve the whole file for a suffix `Range` longer than the file instead of 416, and ignore `Range` when the response status is not 200, so an error page is never sent as 206 or 416.

## 2.2.9

### Patch Changes

- 9f019bc: Ignore file Range headers for non-GET requests and unsupported range units. Keep byte-range validation and partial GET responses unchanged.

## 2.2.8

### Patch Changes

- bd43b78: Bump `header-range-parser` from 1.1.4 to 2.0.0.
  - Fixes broken TypeScript declarations shipped with v1.x ([r37r0m0d3l/header-range-parser#429](https://github.com/r37r0m0d3l/header-range-parser/issues/429))
  - Malformed `Range` headers (e.g. `bytes=abc-def`) are now classified as syntactically invalid per RFC 9110 and ignored, so `sendFile` serves a 200 full-body response instead of 416. Unsatisfiable and inverted ranges (e.g. `bytes=10-5`) still respond with 416.
  - `req.range()` now returns `-2` (invalid) instead of `-1` (unsatisfiable) for such headers.
  - header-range-parser v2 is ESM-only and declares `engines.node: >=20.19.0`. The shipped code is ES2015-compatible and keeps working on older Node versions via `import`, but package managers may emit engine warnings on Node < 20.19.

## 2.2.7

### Patch Changes

- 7f6bdf7: fix DoS via malformed `Range` header in `res.sendFile()` (GHSA-w65r-fqv6-q6w9). Range parsing now uses `header-range-parser`, so an inverted or malformed range (e.g. `bytes=10-5`) returns `416` instead of producing a negative `Content-Length` and crashing the process. The default error handler also no longer attempts to write headers after they have been sent.

## 2.2.6

### Patch Changes

- d28bdb8: replace mime with mrmime
- 65fa2f7: fix path Traversal in `res.sendFile()` and `res.download()` when `root` option is not specified

## 2.2.5

### Patch Changes

- ccd1129: Fix root traversal in sendFile

## 2.2.4

### Patch Changes

- c9710e3: 2025
