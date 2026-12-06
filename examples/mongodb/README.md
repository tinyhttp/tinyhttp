# MongoDB example

A simple note app using tinyhttp and [MongoDB](https://www.mongodb.com).

## Setup

### Install dependencies

```sh
tinyhttp new mongodb
```

### Create a database

Go to [MongoDB Atlas](https://www.mongodb.com/cloud/atlas), create a new database and grab the URI string, then put `DB_URI=<URI>` in the `.env` file.

## Run

```sh
node index.js
```

## Endpoints

- `GET /notes` - list notes with 2 properties which are title and desc.

- `POST /notes` - create a note using the `title` and `desc` body fields

- `DELETE /notes` - delete a note with the `id` body field

- `PUT /notes` - update a note with the `id`, `title` and `desc` body fields
