import { readFileSync } from 'node:fs'
import { Compression, RangeDBBuilder } from '@rangedb/nodejs'

const cities = JSON.parse(
  readFileSync(new URL('../cities.json', import.meta.url), 'utf8'),
)
const files = {
  'cities.rangedb': Compression.none,
  'cities-gzip.rangedb': Compression.gzip,
}

for (const [name, compression] of Object.entries(files)) {
  const builder = new RangeDBBuilder(name, {
    chunkSize: 50,
    compression,
    metadata: {
      source: 'https://github.com/lutangar/cities.json',
      attribution: 'GeoNames, https://www.geonames.org',
      license: 'https://creativecommons.org/licenses/by/4.0/',
      changes: 'Converted from JSON to RangeDB',
    },
  })
  for (const [id, city] of cities.entries()) {
    await builder.addRecord(id, city)
  }
  await builder.close()
}
