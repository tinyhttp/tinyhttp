# CSRF middleware example

Simple tinyhttp app using [Malibu](https://github.com/tinyhttp/malibu) as the CSRF middleware

## Setup

### Install dependencies

```sh
tinyhttp new csrf
```

## Run

```sh
node index.js
```

## Endpoints

`GET /` will return CSRF token in form of `{ "token": "csrf token" }`

`POST /` will do everything else, but it's protected with CSRF token.

### Example request:

The token is returned in the response body and is also stored in the signed
`_csrf` cookie, so the request has to send both:

```sh
# Save the CSRF cookie and read the token from the response body
curl -c cookies.txt http://localhost:3000/

# Replace <token> with the value from the previous response
curl -b cookies.txt --header 'csrf-token: <token>' --request POST http://localhost:3000/
```
