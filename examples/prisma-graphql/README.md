# Prisma + GraphQL example

A simple [GraphQL](https://graphql.org/) API using tinyhttp and [Prisma](https://www.prisma.io/)

This example uses Prisma ORM 8, which is currently a release candidate, so the Prisma packages are pinned to exact versions.

## Setup

```sh
tinyhttp new prisma-graphql
```

### Create a database

The example needs a PostgreSQL database. Create a `.env` file and add `DATABASE_URL=<POSTGRESQL_URL>` to it.

If you don't have PostgreSQL installed, this command creates a temporary [Prisma Postgres](https://www.prisma.io/postgres) database and writes its `DATABASE_URL` to `.env`:

```sh
pnpm dlx create-db@latest --env .env
```

Then create the tables described in `prisma/contract.prisma`:

```sh
pnpm prisma db init
```

## Run

```sh
pnpm start
```

Create a user and a post with `curl`, then publish the post:

```sh
curl http://localhost:3000/graphql \
  -H 'Content-Type: application/json' \
  -d '{"query":"mutation { addUser(email: \"alice@example.com\", name: \"Alice\") { id email } }"}'

curl http://localhost:3000/graphql \
  -H 'Content-Type: application/json' \
  -d '{"query":"mutation { addPost(authorEmail: \"alice@example.com\", title: \"Hello tinyhttp\") { id title } }"}'

curl http://localhost:3000/graphql \
  -H 'Content-Type: application/json' \
  -d '{"query":"mutation { publishPost(id: 1) { id published } }"}'
```

Query the published posts:

```sh
curl http://localhost:3000/graphql \
  -H 'Content-Type: application/json' \
  -d '{"query":"{ feed { id title author { name } } }"}'
```
