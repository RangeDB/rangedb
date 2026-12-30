# @rangedb/cloudflare

[RangeDB](https://github.com/RangeDB/rangedb) client for Cloudflare Workers. It reads files from an R2 bucket.

```sh
npm install @rangedb/cloudflare
```

```js
import { RangeDBCloudflare } from '@rangedb/cloudflare'

export default {
  async fetch(request, env) {
    const db = new RangeDBCloudflare(env.MY_BUCKET, 'users.rangedb')
    return Response.json(await db.getJson(1))
  },
}
```

To create a file, use [@rangedb/nodejs](https://www.npmjs.com/package/@rangedb/nodejs).

See the [RangeDB repository](https://github.com/RangeDB/rangedb) for more.

## License

MIT
