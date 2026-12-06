# File upload example

Simple tinyhttp + [formidable](https://github.com/node-formidable/formidable) example.

## Install

```sh
tinyhttp new file-upload
```

## Run

```
node index.js
```

Then send a file (using `curl` or any other HTTP client):

```sh
curl -F "file=@index.js" localhost:3000/api/upload
```

Output should be something like this:

```json
{
  "fields": {},
  "files": {
    "file": {
      "size": 705,
      "filepath": "/tmp/upload_09830274c55da0f3ffdc1d45ebe2bbe9",
      "newFilename": "upload_09830274c55da0f3ffdc1d45ebe2bbe9",
      "mimetype": "application/octet-stream",
      "mtime": "2020-09-08T19:36:52.735Z",
      "originalFilename": "index.js"
    }
  }
}
```
