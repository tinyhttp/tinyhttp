# @tinyhttp/url

[![npm (scoped)][npm-badge]](https://npmjs.com/package/@tinyhttp/url) [![npm][dl-badge]](https://npmjs.com/package/@tinyhttp/url) [![][web-badge]](https://tinyhttp.v1rtl.site/docs/api/request.html)

URL extensions for parsing query parameters, URL parameters, and more.

## Install

```sh
pnpm i @tinyhttp/url
```

## API

```ts
import { getPathname, getQueryParams, getURLParams } from '@tinyhttp/url'
```

- `getURLParams(regex, url)` extracts named route parameters using a
  `regexparam` pattern.
- `getPathname(url)` returns the URL without its query string.
- `getQueryParams(url)` parses the query string into an object.

```ts
import { getPathname, getQueryParams } from '@tinyhttp/url'

getPathname('/posts?page=2') // '/posts'
getQueryParams('/posts?page=2') // { page: '2' }
```

[npm-badge]: https://img.shields.io/npm/v/@tinyhttp/url?style=flat-square
[dl-badge]: https://img.shields.io/npm/dt/@tinyhttp/url?style=flat-square
[web-badge]: https://img.shields.io/badge/website-visit-hotpink?style=flat-square
