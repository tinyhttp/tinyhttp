# @tinyhttp/rate-limit

## 2.1.20

### Patch Changes

- Updated dependencies [a20084d]
- Updated dependencies [7029500]
- Updated dependencies [d7a3661]
  - @tinyhttp/send@2.2.15

## 2.1.19

### Patch Changes

- Updated dependencies [1da908b]
  - @tinyhttp/send@2.2.14

## 2.1.18

### Patch Changes

- a06f819: Count keys such as `__proto__` and `constructor` in `MemoryStore`. Previously a `__proto__` key was never limited, and `constructor` or `toString` let one extra request through per window.

## 2.1.17

### Patch Changes

- Updated dependencies [bd9b912]
  - @tinyhttp/send@2.2.13

## 2.1.16

### Patch Changes

- Updated dependencies [ed3d276]
  - @tinyhttp/send@2.2.12

## 2.1.15

### Patch Changes

- Updated dependencies [ff89663]
- Updated dependencies [feece5a]
- Updated dependencies [6090b2f]
  - @tinyhttp/send@2.2.11

## 2.1.14

### Patch Changes

- Updated dependencies [eddd9f7]
- Updated dependencies [f2c5f8c]
  - @tinyhttp/send@2.2.10

## 2.1.13

### Patch Changes

- Updated dependencies [9f019bc]
  - @tinyhttp/send@2.2.9

## 2.1.12

### Patch Changes

- c78acaa: fix: fall back to the socket address for the default key

  The default `keyGenerator` keyed the requests by `req.ip`, which tinyhttp only
  sets when the `networkExtensions` setting is enabled. Without it every request
  was counted under the same `undefined` key, so all clients shared one limit.
  The default key falls back to the address of the socket when `req.ip` is not
  set.

## 2.1.11

### Patch Changes

- Updated dependencies [bd43b78]
  - @tinyhttp/send@2.2.8

## 2.1.10

### Patch Changes

- Updated dependencies [7f6bdf7]
  - @tinyhttp/send@2.2.7

## 2.1.9

### Patch Changes

- Updated dependencies [d28bdb8]
- Updated dependencies [65fa2f7]
  - @tinyhttp/send@2.2.6

## 2.1.8

### Patch Changes

- Updated dependencies [ccd1129]
  - @tinyhttp/send@2.2.5

## 2.1.7

### Patch Changes

- 7576d70: Remove dead code

## 2.1.6

### Patch Changes

- Updated dependencies [c9710e3]
  - @tinyhttp/send@2.2.4

## 2.1.5

### Patch Changes

- 2645916: stop using non-null assertion in source
