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

Replace the URL with your own hosted file. The server must support range requests. To create `cities.rangedb`, run `node packages/nodejs/examples/cities.js` from the repository root.

```js
import { RangeDB } from '@rangedb/js'

const db = new RangeDB('https://example.com/cities.rangedb')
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

For usage in Cloudflare worker. Cloudflare pricing model is perfect for RangeDB as reads are free. Only transfered data are charged.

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
