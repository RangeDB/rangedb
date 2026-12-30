import { deepEqual, equal, ok } from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { RangeDB } from '@rangedb/js'

const { BUCKET_URL, WORKER_URL } = process.env
const files = ['cities.rangedb', 'cities-gzip.rangedb']
const cities = JSON.parse(
  readFileSync(new URL('../cities.json', import.meta.url), 'utf8'),
)
const ids = [0, 28550, 102344, 127057, cities.length - 1]
const missingId = cities.length

for (const file of files) {
  describe(file, () => {
    it('should read over HTTP', { skip: !BUCKET_URL }, async () => {
      const db = new RangeDB(`${BUCKET_URL}/${file}`)
      const values = await Promise.all(ids.map((id) => db.getJson(id)))

      deepEqual(
        values,
        ids.map((id) => cities[id]),
      )
      equal(await db.getJson(missingId), null)
      ok((await db.getMetadata()).attribution)
    })

    it('should read in a Worker', { skip: !WORKER_URL }, async () => {
      for (const id of ids) {
        const response = await fetch(`${WORKER_URL}/${file}/${id}`)
        deepEqual(await response.json(), cities[id])
      }
      const missing = await fetch(`${WORKER_URL}/${file}/${missingId}`)
      equal(await missing.json(), null)
    })
  })
}
