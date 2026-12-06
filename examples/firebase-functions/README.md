# Firebase function example

Basic example using tinyhttp, typescript with firebase function.

Feel free to modify `firebase.json` to fit your needs.

## Setup

```sh
pnpm i
pnpm exec firebase login
tinyhttp new firebase-functions
```

## Build & Run with local emulators

```sh
pnpm run serve
```

## Deploy

You may need to enable billing before you deploy it ([more info](https://stackoverflow.com/questions/62824043/is-function-cloud-in-firebase-free-or-not-cloud-functions-deployment-requires-t)).

```sh
pnpm run deploy
```
