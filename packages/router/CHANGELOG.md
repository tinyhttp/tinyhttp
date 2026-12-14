# @tinyhttp/router

## 2.2.9

### Patch Changes

- 1da908b: Reduce repeated route matching, middleware registration work, network header parsing and response encoding. Index literal routes in larger stacks while preserving middleware order and URL rewrites.
- 97783b5: Register middleware on every path passed to `Router.use()` and preserve handler order when the route path is omitted. Missing or invalid handlers now throw a `TypeError` at registration time.

  Fix duplicate slashes in `app.path()` when a parent is mounted at `/` or a path ending in `/`.

## 2.2.8

### Patch Changes

- f6c08cb: Register every path when `all()` or `msearch()` gets an array of paths. Previously the array was ignored and the handlers were mounted on `/` only, so a guard registered with `app.all(['/admin', '/billing'], auth)` never ran for those paths.

## 2.2.7

### Patch Changes

- bbf56cf: Run a sub-app once per request. Previously a request that fell through a sub-app ran it once for every middleware it had, and routes added to a sub-app after it was mounted returned 404.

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
