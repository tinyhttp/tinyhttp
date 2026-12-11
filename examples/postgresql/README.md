# PostgreSQL example

A simple user app using tinyhttp and [PostgreSQL](https://www.postgresql.org/).

## Setup

### Clone the example

```sh
tinyhttp new postgresql
```

### Install PostgreSQL

[PostgreSQL Wiki](https://wiki.postgresql.org/wiki/Detailed_installation_guides) has a good list of guides for installing postgres on different operating systems.

Alternatively, you can skip the local install and create a temporary [Prisma Postgres](https://www.prisma.io/postgres) database:

```sh
pnpm dlx create-db@latest
```

It prints a connection string. Skip `createdb` below and use that string as the `DB_CONNECTION` value.

### Create a database

Use [createdb](https://www.postgresql.org/docs/current/app-createdb.html) to create a database

```
createdb [dbname]
```

Create `.env` file

```
touch .env
```

Then add `DB_CONNECTION=<POSTGRESQL_URL>` to the `.env` file. PostgreSQL URL is broken down to:

```
postgres://YourUserName:YourPassword@YourHostname:5432/YourDatabaseName
```

## Run

```sh
node index.js
```

## Endpoints

- `GET /users` - list users

- `GET /users/:id` - get user by id

- `POST /users` - create a user from a provided `name`

- `DELETE /users` - delete a user with specified id

- `PUT /users` - update a user by ID from a provided `name`
