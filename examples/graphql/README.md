# GraphQL example

Basic [GraphQL](https://graphql.org) API with tinyhttp and [graphql-http](https://github.com/graphql/graphql-http).

## Setup

```sh
tinyhttp new graphql
```

## Run

```sh
node index.js
```

Query it with `curl`:

```sh
curl 'http://localhost:3000/graphql?query={%0A++hello%0A}'
```
