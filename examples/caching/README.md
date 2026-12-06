# Caching example

Example of a passive caching strategy in tinyhttp using [lru-send](https://github.com/tinyhttp/lru-send).

## Setup

```sh
tinyhttp new caching
```

## Run

```sh
pnpm start
```

## Endpoints

- `GET /weather/search?city=NewYork` - Get weather information for a city. Responses are cached by URL, so repeated requests for the same city are served from the in-memory cache.
