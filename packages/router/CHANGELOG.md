# @tinyhttp/router

## 2.2.6

### Patch Changes

- 711efe2: Match `.` in route and mount paths literally. Previously `/report.pdf` also matched `/reportXpdf` and a mount on `/v1.0` also matched `/v1a0`. Dots after a param (`/:file.tar.gz`) are escaped too. Added `parsePath` to `@tinyhttp/router`.

## 2.2.5

### Patch Changes

- 962c6ab: Improve performance of the router and app
- 8b4743c: Fix invalid (duplicate and uneeded) dependencies

## 2.2.4

### Patch Changes

- 7221030: Improve performance by caching instances and avoiding reaction on function calls (no breaking changes)
