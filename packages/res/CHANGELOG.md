# @tinyhttp/res

## 2.3.6

### Patch Changes

- a20084d: Use `application/octet-stream` when `sendFile()`, `res.type()` or `res.attachment()` cannot determine a MIME type. `sendFile()` now respects `Content-Type` in `options.headers` and sends `X-Content-Type-Options: nosniff` by default.
- 7029500: `sendFile()` and `res.download()` now return 404 by default for dotfiles and files inside dot-directories. Set `dotfiles: 'deny'` to return 403 or `dotfiles: 'allow'` to intentionally serve these files. When `root` is set, only the normalized path below it is checked.
- 37b38f0: Reject ambiguous backslashes in redirect and Location URL authorities before encoding can change the destination host. The default app error handler returns 400.

  Thanks to @Yanchon918s for reporting [GHSA-r8jq-hvc6-7g2p](https://github.com/tinyhttp/tinyhttp/security/advisories/GHSA-r8jq-hvc6-7g2p).
- Updated dependencies [a20084d]
- Updated dependencies [7029500]
- Updated dependencies [d7a3661]
  - @tinyhttp/send@2.2.15

## 2.3.5

### Patch Changes

- f762297: Avoid quadratic processing of long runs of spaces when parsing media type parameters in `res.format()`.
- Updated dependencies [1da908b]
  - @tinyhttp/send@2.2.14

## 2.3.4

### Patch Changes

- bd9b912: Stop `sendFile()` from crashing the process when the file can't be read. A directory or other non-regular file is now rejected before any headers are sent, by throwing or through the callback, and a read error after the headers aborts the response instead of being emitted with no listener. `res.download()` passes its callback through, so without one the error reaches the app's error handler.
- Updated dependencies [bd9b912]
  - @tinyhttp/send@2.2.13

## 2.3.3

### Patch Changes

- 5e72132: Reject `..` segments in `res.download()` paths when `root` is not set. The path was resolved before `sendFile` checked it, so `..` was collapsed and the check from GHSA-6j45-w2wp-gg6g never saw it.
- Updated dependencies [ed3d276]
  - @tinyhttp/send@2.2.12
  - @tinyhttp/req@2.2.13

## 2.3.2

### Patch Changes

- Updated dependencies [ff89663]
- Updated dependencies [f01db58]
- Updated dependencies [feece5a]
- Updated dependencies [6090b2f]
  - @tinyhttp/send@2.2.11
  - @tinyhttp/req@2.2.12

## 2.3.1

### Patch Changes

- Updated dependencies [eddd9f7]
- Updated dependencies [ab4ec64]
- Updated dependencies [f2c5f8c]
  - @tinyhttp/send@2.2.10
  - @tinyhttp/cookie@2.1.2

## 2.3.0

### Minor Changes

- a657eff: Build the `Content-Disposition` header with [`content-disposition@3`](https://github.com/jshttp/content-disposition) instead of `@tinyhttp/content-disposition`, which is deprecated.

  `res.attachment` and `res.download` now send plain filenames without quotes (`attachment; filename=favicon.ico`), and add an ASCII fallback plus `filename*` for non-ASCII names. `res.download(path, name)` also strips the directory from `name`, so a custom filename containing a path no longer leaks it to the client.

### Patch Changes

- Updated dependencies [9f019bc]
  - @tinyhttp/send@2.2.9
  - @tinyhttp/req@2.2.11

## 2.2.16

### Patch Changes

- ae7f7a0: fix: do not modify the options passed to `res.cookie`

  `res.cookie` converted `maxAge` from milliseconds to seconds and set `expires`
  and `path` on the options object it was given. When the same object was reused,
  which is common for a shared cookie config, `maxAge` was divided by 1000 again
  on every call and the cookies expired sooner and sooner. The options are now
  copied before they are adjusted.

## 2.2.15

### Patch Changes

- 0d81969: fix: sanitize default error handler output (GHSA-rqg5-h5qr-gp89)

  The default `onErrorHandler` reflected attacker-influenced error content
  (route params, query strings, cookies, etc.) byte-for-byte into the response
  body with no escaping and no `Content-Type`, which browsers could MIME-sniff
  as HTML and execute (reflected XSS).
  - Escape all reflected error content using the existing `escapeHTML` helper.
  - Always set `Content-Type: text/plain; charset=utf-8` and
    `X-Content-Type-Options: nosniff` on error responses.
  - Suppress raw error details when `NODE_ENV === 'production'`.

  `escapeHTML` is now exported from `@tinyhttp/res` so it can be reused
  framework-wide.

- Updated dependencies [e46a5cc]
  - @tinyhttp/cookie-signature@2.1.2

## 2.2.14

### Patch Changes

- Updated dependencies [bd43b78]
  - @tinyhttp/req@2.2.10
  - @tinyhttp/send@2.2.8

## 2.2.13

### Patch Changes

- 4869a41: fix open redirect via a backslash in the authority of `res.redirect()` / `res.location()` (GHSA-8q4p-mhxr-fq83). A URL such as `https://evil.com\@trusted.com` was written to the `Location` header with the backslash raw; some URL parsers resolve that to the host `evil.com`, bypassing redirect allowlists. The backslash is now encoded to `%5C`, matching Express, while the real host is still left verbatim.
- Updated dependencies [7f6bdf7]
  - @tinyhttp/send@2.2.7

## 2.2.12

### Patch Changes

- d28bdb8: replace mime with mrmime
- Updated dependencies [d28bdb8]
- Updated dependencies [65fa2f7]
  - @tinyhttp/send@2.2.6
  - @tinyhttp/req@2.2.9

## 2.2.11

### Patch Changes

- 29a4c87: harden redirect location handling
- Updated dependencies [ccd1129]
  - @tinyhttp/send@2.2.5

## 2.2.10

### Patch Changes

- 8b4743c: Fix invalid (duplicate and uneeded) dependencies
- Updated dependencies [8b4743c]
  - @tinyhttp/req@2.2.8

## 2.2.9

### Patch Changes

- 7576d70: Remove dead code
- Updated dependencies [7576d70]
  - @tinyhttp/content-disposition@2.2.4

## 2.2.8

### Patch Changes

- @tinyhttp/req@2.2.7

## 2.2.7

### Patch Changes

- Updated dependencies
  - @tinyhttp/content-disposition@2.2.3

## 2.2.6

### Patch Changes

- c9710e3: 2025
- Updated dependencies [c9710e3]
  - @tinyhttp/send@2.2.4
  - @tinyhttp/req@2.2.6

## 2.2.5

### Patch Changes

- 2645916: stop using non-null assertion in source
- Updated dependencies [2645916]
  - @tinyhttp/req@2.2.5
