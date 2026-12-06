# @tinyhttp/type-is

> [`type-is`](https://github.com/jshttp/type-is) rewrite in TypeScript.

Infer the content-type of a request.

## Install

```sh
pnpm i @tinyhttp/type-is
```

## API

```ts
import { typeIs } from '@tinyhttp/type-is'
```

`typeIs(value, ...types)` checks whether a `Content-Type` header value matches
one of the given types. It returns the matched type, or `false` when nothing
matches. When no types are passed, it returns the normalized content type.

```ts
typeIs('application/json', 'json') // 'json'
typeIs('text/html; charset=utf-8', 'html') // 'html'
typeIs('application/json', 'html') // false
```
