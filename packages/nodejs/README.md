# @rangedb/nodejs

Build and read [RangeDB](https://github.com/RangeDB/rangedb) files in Node.js.

```sh
npm install @rangedb/nodejs
```

## Build a file

```js
import { RangeDBBuilder } from '@rangedb/nodejs'

const builder = new RangeDBBuilder('./users.rangedb')
await builder.addRecord(1, { name: 'Alice' })
await builder.addRecord(2, { name: 'Bob' })
await builder.close()
```

Add records in ascending key order. The file is complete only after `close()`.

## Read a file

```js
import { RangeDBNode } from '@rangedb/nodejs'

const db = new RangeDBNode('./users.rangedb')
const user = await db.getJson(1)
await db.close()
```

A URL works in place of the path.

See the [RangeDB repository](https://github.com/RangeDB/rangedb) for more.

## License

MIT
