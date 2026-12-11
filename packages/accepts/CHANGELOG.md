# @tinyhttp/accepts

## 2.3.3

### Patch Changes

- 3ceae5a: Split `Accept` headers on `,` and `;` in a single pass instead of re-counting quotes in the accumulated text, so a header with unbalanced quotes is parsed in linear time rather than quadratic time.

## 2.3.2

### Patch Changes

- f9939a5: Fix the README example to use the named Accepts export and document how file extensions are resolved.

## 2.3.1

### Patch Changes

- d28bdb8: replace mime with mrmime

## 2.3.0

### Minor Changes

- 8c981e0: Inline negotiator package to reduce external dependencies. The `negotiator` and `@types/negotiator` packages are no longer required as dependencies.

## 2.2.4

### Patch Changes

- c9710e3: 2025
