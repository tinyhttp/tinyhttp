# Prisma example

A simple REST API using tinyhttp and [Prisma](https://www.prisma.io/)

This example uses Prisma ORM 8, which is currently a release candidate, so the Prisma packages are pinned to exact versions.

## Setup

```sh
tinyhttp new prisma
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

The server is now running on `http://localhost:3000`.

## Using the REST API

You can access the REST API of the server using the following endpoints:

### `GET`

- `/post/:id`: Fetch a single post by its `id`
- `/feed`: Fetch all _published_ posts
- `/filterPosts?searchString=example`: SearchString gets used to search through the title and content property of posts

### `POST`

- `/post`: Create a new post
  - Body:
    - `title: String` (required): The title of the post
    - `content: String` (optional): The content of the post
    - `authorEmail: String` (required): The email of the user that creates the post
- `/user`: Create a new user
  - Body:
    - `email: String` (required): The email address of the user
    - `name: String` (optional): The name of the user

### `PUT`

- `/publish/:id`: Publish a post by its `id`

### `DELETE`

- `/post/:id`: Delete a post by its `id`
