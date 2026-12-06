# @tinyhttp/encode-url

> [`encode-url`](https://github.com/pillarjs/encodeurl) rewrite in TypeScript.

Encode a URL to a percent-encoded form, excluding already-encoded sequences

## Install

```sh
pnpm i @tinyhttp/encode-url
```

## API

```ts
import { encodeUrl } from '@tinyhttp/encode-url'
```

`encodeUrl(url)` percent-encodes a URL while leaving already-encoded sequences
untouched.

## Example

```ts
import { encodeUrl } from '@tinyhttp/encode-url'

encodeUrl('/foo bar?q=a b')
// /foo%20bar?q=a%20b
```
