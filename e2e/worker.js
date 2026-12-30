import { RangeDBCloudflare } from '@rangedb/cloudflare'

export default {
  async fetch(request, env) {
    const [, file, id] = new URL(request.url).pathname.split('/')
    if (!file || !/^\d+$/.test(id)) {
      return new Response('Use /<file>/<id>', { status: 400 })
    }
    const db = new RangeDBCloudflare(env.BUCKET, file)
    return Response.json(await db.getJson(BigInt(id)))
  },
}
