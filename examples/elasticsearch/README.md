# [Elasticsearch](https://www.elastic.co/elasticsearch/) example

A simple search and index app with an Elasticsearch backend

## Setup

### Install dependencies

```sh
tinyhttp new elasticsearch
```

### Set up Elasticsearch

There are multiple ways to set up Elasticsearch. The simplest way is Docker. If you have Docker installed, run the following command:

```sh
docker run -p 9200:9200 -p 9300:9300 -e ELASTIC_PASSWORD=elastic -e "discovery.type=single-node" -t docker.elastic.co/elasticsearch/elasticsearch:8.17.1
```

This will set up a Docker container running on host ports 9200 and 9300, single node, with password 'elastic'.

## Run

```sh
pnpm start
```

## Endpoints

- `GET /search/:index?query=field_to_search&value=value_to_search` - Search index **index** for field **field_to_search** which contains value **value_to_search**

- `POST /insert/:index` - Insert a single document in index **index**

Request Body

```typescript
{
    "title": string,
    "link": string,
    "abstract": string
}
```

- `POST /insert/bulk/:index` - Insert multiple documents in index **index**

Request Body

```typescript
{
    "data": [
        {
            "title": string,
            "link": string,
            "abstract": string
        }
    ]
}
```
