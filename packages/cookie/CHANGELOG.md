# @tinyhttp/cookie

## 2.1.2

### Patch Changes

- ab4ec64: Validate cookie names, values, `Domain` and `Path` against the RFC 6265 grammar in `serialize`. Previously any printable character was accepted, so a `;` in a name, a custom-encoded value, `domain` or `path` could inject extra `Set-Cookie` attributes (same issue as CVE-2024-47764 in `cookie`).
