# RangeDB

Read-only key/value database for storing large datasets super cheap on S3-like hosting.

## Problem

What used to be a small database grows over time. Storage requirements increase and with them cost. Most of the records are historical and either it cannot be changed or change rarely.

It would be great just to export those read only records and store it safely on a cheap cloud storage as SQL dump or CSV. But those are impossible to query. This will not work and database grow and grow.

Introducing RangeDB. RangeDB is a storage format that allows query record by it's ID from cloud storage using simple HTTP [range header](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Range).

## Implementations

### JS

Main implementation of database client in Javascript. Small footprint of 5kb(3kb minified).

#### Install

```sh
npm install @rangedb/js
yarn add @rangedb/js
```

#### Usage

This example reads a public demo file. To use your own file, host it on a server that supports range requests.

```js
import { RangeDB } from '@rangedb/js'

const db = new RangeDB('https://pub-e41cee1942e842089e7047c579c0071d.r2.dev/cities-gzip.rangedb')
const { name, country } = await db.getJson(127057)

console.log(name, country) // Bratislava SK
```

### NodeJS

Extended implementation of _@rangedb/js_. In addition it can also open rangedb as a file.

#### Install

```sh
npm install @rangedb/nodejs
yarn add @rangedb/nodejs
```

#### Usage

```js
import { RangeDBNode } from '@rangedb/nodejs'

const db = new RangeDBNode('./cities.rangedb')
const { name, country } = await db.getJson(102344)

console.log(name, country) // Bergen NO
```

### Cloudflare

For usage in Cloudflare worker. [R2 pricing](https://developers.cloudflare.com/r2/pricing/) suits RangeDB well: transferred data is free, and reads are charged only above 10 million a month.

#### Install

```sh
npm install @rangedb/cloudflare
yarn add @rangedb/cloudflare
```

#### Usage

```js
import { RangeDBCloudflare } from '@rangedb/cloudflare'

const db = new RangeDBCloudflare(env.MY_BUCKET, 'cities.rangedb')
const { name, country } = await db.getJson(28550)

console.log(name, country) // Prague CZ
```

## Demo data

[cities.rangedb](https://pub-e41cee1942e842089e7047c579c0071d.r2.dev/cities.rangedb) and [cities-gzip.rangedb](https://pub-e41cee1942e842089e7047c579c0071d.r2.dev/cities-gzip.rangedb) are built from [cities.json](https://github.com/lutangar/cities.json), based on [GeoNames](https://www.geonames.org) data, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and converted to RangeDB.

To test against the real bucket, run this in the `e2e` folder:

```sh
BUCKET_URL=https://pub-e41cee1942e842089e7047c579c0071d.r2.dev node --test r2.test.js
```

To include the Worker tests, start `npx wrangler dev` there first and add `WORKER_URL=http://localhost:8787`.
