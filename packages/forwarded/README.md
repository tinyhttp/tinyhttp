# @tinyhttp/forwarded

> [`forwarded`](https://github.com/jshttp/forwarded) rewrite in TypeScript

Determine address of a proxied request

## Install

```sh
pnpm i @tinyhttp/forwarded
```

## API

```ts
import { forwarded } from '@tinyhttp/forwarded'
```

`forwarded(req)` returns the socket address followed by the addresses from the
`X-Forwarded-For` header, ordered from the closest to the farthest proxy.

```ts
import { forwarded } from '@tinyhttp/forwarded'

forwarded(req)
// ['127.0.0.1', '10.0.0.2', '10.0.0.1']
```
