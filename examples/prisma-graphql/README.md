# Prisma + GraphQL example

A simple [GraphQL](https://graphql.org/) API using tinyhttp and [Prisma](https://www.prisma.io/)

## Setup

```sh
tinyhttp new prisma-graphql
```

## Run

```sh
pnpm start
```

Query it with `curl`:

```sh
curl http://localhost:3000/graphql \
  -H 'Content-Type: application/json' \
  -d '{"query":"{ feed { id title } }"}'
```
