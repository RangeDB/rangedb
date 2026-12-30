# @rangedb/js

JavaScript client for [RangeDB](https://github.com/RangeDB/rangedb), a read-only key/value database for storing large datasets super cheap on S3-like hosting.

```sh
npm install @rangedb/js
```

```js
import { RangeDB } from '@rangedb/js'

const db = new RangeDB('https://example.com/users.rangedb')
const user = await db.getJson(1)
```

The server must support range requests. Use `getString` or `getRaw` for values that are not JSON. A missing key returns `null`.

To create a file, use [@rangedb/nodejs](https://www.npmjs.com/package/@rangedb/nodejs).

See the [RangeDB repository](https://github.com/RangeDB/rangedb) for more.

## License

MIT
