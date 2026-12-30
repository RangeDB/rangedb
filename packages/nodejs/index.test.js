// ts-check

import { deepEqual, equal, ok, rejects, throws } from 'node:assert/strict'
import { once } from 'node:events'
import { readdirSync } from 'node:fs'
import { mkdtemp, readFile, rm, truncate, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { Compression, RangeDBBuilder, RangeDBNode, VERSION } from './index.js'

describe('RangeDB', () => {
  let tmpDir

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'rangedb-test'))
  })

  afterEach(async () => {
    if (tmpDir) {
      await rm(tmpDir, { recursive: true, force: true })
    }
  })

  describe('RangeDBBuilder', () => {
    it('should create empty database with default options', async () => {
      const filePath = join(tmpDir, 'empty.rangedb')
      const builder = new RangeDBBuilder(filePath)
      await builder.close()

      const b = await readFile(filePath)
      equal(b.toString('ascii', 0, 7), 'RangeDB') // Magic number
      equal(b.readUint8(7), VERSION)

      const metadataOffset = b.readBigUInt64LE(8)
      const metadataLength = b.readUint32LE(16)
      const indexOffset = b.readBigUInt64LE(20)
      const indexLength = b.readUInt32LE(28)

      equal(metadataOffset, 60n)
      equal(metadataLength, 4) // "null" stringified
      equal(indexOffset, 64n) // 60 header + 4 metadata
      equal(indexLength, 8) // 1(type)+4(length)+3(padding)

      const metadataBuffer = b.subarray(
        Number(metadataOffset),
        Number(metadataOffset) + metadataLength,
      )
      equal(metadataBuffer.toString('utf8'), 'null')
    })

    it('should create database with custom metadata', async () => {
      const filePath = join(tmpDir, 'metadata.rangedb')
      const metadata = { foo: 'bar' }
      const builder = new RangeDBBuilder(filePath, { metadata })
      await builder.close()

      const b = await readFile(filePath)

      const metadataOffset = b.readBigUInt64LE(8)
      const metadataLength = b.readUint32LE(16)

      const metadataBuffer = b.subarray(
        Number(metadataOffset),
        Number(metadataOffset) + metadataLength,
      )
      equal(metadataBuffer.toString('utf8'), JSON.stringify(metadata))
    })

    it('should add records and update index/data offsets correctly', async () => {
      const filePath = join(tmpDir, 'data.rangedb')
      const builder = new RangeDBBuilder(filePath)

      const record1 = Buffer.from('record1')
      const record2 = Buffer.from('record2')

      await builder.addRecord(10, record1)
      await builder.addRecord(20, record2)
      await builder.close()

      const fileBuffer = await readFile(filePath)

      const indexOffset = fileBuffer.readBigUInt64LE(20)
      const indexLength = fileBuffer.readUint32LE(28)
      const dataOffset = fileBuffer.readBigUInt64LE(32)
      const dataLength = fileBuffer.readBigUInt64LE(40)

      equal(dataOffset, 64n) // 60 (header) + 4 (metadata "null")

      // Each record is: 8 (key) + 4 (length) + data.byteLength
      const record1TotalLength = 8n + 4n + BigInt(record1.byteLength) // 19n
      const record2TotalLength = 8n + 4n + BigInt(record2.byteLength) // 19n
      equal(dataLength, record1TotalLength + record2TotalLength) // 38n

      equal(indexOffset, dataOffset + dataLength)

      const indexBuffer = fileBuffer.subarray(
        Number(indexOffset),
        Number(indexOffset) + indexLength,
      )
      equal(indexBuffer.readUint8(0), 1) // index type
      const indexPairs = indexBuffer.readUint32LE(1)

      equal(indexPairs, 2)

      const indexDataOffset = 8 // 1(type) + 4(count) + 3(padding)
      const indexKey1 = indexBuffer.readBigUInt64LE(indexDataOffset)
      const indexRecordOffset1 = indexBuffer.readBigUInt64LE(
        indexDataOffset + 8,
      )
      const indexKey2 = indexBuffer.readBigUInt64LE(indexDataOffset + 16)
      const indexRecordOffset2 = indexBuffer.readBigUInt64LE(
        indexDataOffset + 24,
      )

      equal(indexKey1, 10n)
      equal(indexRecordOffset1, 64n)
      equal(indexKey2, 20n)
      equal(indexRecordOffset2, 83n)
    })

    it('should chunk index correctly', async () => {
      const filePath = join(tmpDir, 'chunk.db')
      const builder = new RangeDBBuilder(filePath, { chunkSize: 2 })
      await builder.addRecord(10, 'record1')
      await builder.addRecord(20, 'record2')
      await builder.addRecord(30, 'record3')
      await builder.close()

      const fileBuffer = await readFile(filePath)
      const indexOffset = fileBuffer.readBigUInt64LE(20)
      const indexLength = fileBuffer.readUint32LE(28)
      const indexBuffer = fileBuffer.subarray(
        Number(indexOffset),
        Number(indexOffset) + indexLength,
      )

      const indexPairs = indexBuffer.readUint32LE(1)
      equal(indexPairs, 2)
    })

    it('should throw if records added in non-increasing order', async () => {
      const filePath = join(tmpDir, 'error.rangedb')
      const builder = new RangeDBBuilder(filePath)

      await builder.addRecord(20, 'record2')
      await rejects(() => builder.addRecord(10, 'record1'), {
        message: 'Records must be added in increasing order. Current key 10 is not bigger than previous key 20',
      })
      await rejects(() => builder.addRecord(20, 'duplicate'), {
        message:
          'Records must be added in increasing order. Current key 20 is not bigger than previous key 20',
      })
      await builder.close()
    })

    it('should create readable database', async () => {
      const filePath = join(tmpDir, 'readable.rangedb')
      const builder = new RangeDBBuilder(filePath)
      const items = new Array(100).fill(null).map((_, i) => i)
      for (const i of items) {
        await builder.addRecord(i, Buffer.from(`Record ${i}`))
      }
      await builder.close()

      const db = new RangeDBNode(filePath)
      const record = await db.getRaw(30)

      equal(Buffer.from(record).toString('utf8'), 'Record 30')
      equal(await db.getRaw(1000), null)
      await db.close()
    })

    it('should hit watermark', async () => {
      const filePath = join(tmpDir, 'watermark.rangedb')
      const builder = new RangeDBBuilder(filePath)
      const buffer = Buffer.alloc(70_000)
      await builder.addRecord(1, buffer)
      await builder.close()
    })

    it('should add string', async () => {
      const filePath = join(tmpDir, 'string.rangedb')
      const builder = new RangeDBBuilder(filePath)
      await builder.addRecord(1, 'String entry')
      await builder.close()
    })

    it('should add object', async () => {
      const filePath = join(tmpDir, 'object.rangedb')
      const builder = new RangeDBBuilder(filePath)
      await builder.addRecord(1, { str: 'String entry', a: 15 })
      await builder.close()
    })

    it('should fail when adding not safe number', async () => {
      const filePath = join(tmpDir, 'object.rangedb')
      const builder = new RangeDBBuilder(filePath)
      await rejects(() => builder.addRecord(Number.MAX_SAFE_INTEGER + 1, 'too big'), {
        message: 'Key is bigger than MAX_SAFE_INTEGER. Use BigInt instead.',
      })
    })

    it('should store binary and JSON values', async () => {
      const filePath = join(tmpDir, 'values.rangedb')
      const builder = new RangeDBBuilder(filePath)
      const bytes = new Uint8Array([0, 104, 105, 0])
      await builder.addRecord(1, bytes.subarray(1, 3))
      await builder.addRecord(2, bytes.buffer.slice(1, 3))
      await builder.addRecord(3, 42)
      await builder.addRecord(4, false)
      await builder.addRecord(5, null)
      await builder.addRecord(6, { a: [1] })
      await builder.close()

      await using db = new RangeDBNode(filePath)
      equal(await db.getString(1), 'hi')
      equal(await db.getString(2), 'hi')
      equal(await db.getJson(3), 42)
      equal(await db.getJson(4), false)
      equal(await db.getString(5), 'null')
      deepEqual(await db.getJson(6), { a: [1] })
    })

    it('should accept lower key after a rejected value', async () => {
      const filePath = join(tmpDir, 'rejected.rangedb')
      const builder = new RangeDBBuilder(filePath)
      await builder.addRecord(1, 'one')
      await rejects(() => builder.addRecord(9, undefined), {
        message: 'Unsupported value type: undefined',
      })
      await builder.addRecord(5, 'five')
      await builder.close()

      await using db = new RangeDBNode(filePath)
      equal(await db.getString(5), 'five')
      equal(await db.getString(9), null)
    })

    it('should keep records intact when addRecord is not awaited', async () => {
      const filePath = join(tmpDir, 'parallel.rangedb')
      const builder = new RangeDBBuilder(filePath, { chunkSize: 2 })
      const values = ['a', 'bb', 'ccc', 'dddd', 'eeeee']
      const pending = values.map((value, key) => builder.addRecord(key, value))
      await builder.close()
      await Promise.all(pending)

      await using db = new RangeDBNode(filePath)
      for (const [key, value] of values.entries()) {
        equal(await db.getString(key), value)
      }
    })

    it('should fail on close when a write failed', async () => {
      const builder = new RangeDBBuilder(join(tmpDir, 'missing', 'x.rangedb'))
      await rejects(() => builder.addRecord(1, 'one'), { code: 'ENOENT' })
      await rejects(() => builder.close(), { code: 'ENOENT' })
    })

    it('should read back gzip chunks', async () => {
      for (const chunkSize of [1, 3, 10, 100]) {
        const filePath = join(tmpDir, `gzip-${chunkSize}.rangedb`)
        const builder = new RangeDBBuilder(filePath, {
          chunkSize,
          compression: Compression.gzip,
          metadata: { name: 'test' },
        })
        for (let i = 0; i < 10; i++) {
          await builder.addRecord(i * 2, `Record ${i}`)
        }
        await builder.close()

        const db = new RangeDBNode(filePath)
        const values = await Promise.all(
          Array.from({ length: 10 }, (_, i) => db.getString(i * 2)),
        )
        deepEqual(
          values,
          Array.from({ length: 10 }, (_, i) => `Record ${i}`),
        )
        equal(await db.getString(5), null)
        equal(await db.getString(100), null)
        deepEqual(await db.getMetadata(), { name: 'test' })
        equal((await db.getHeader()).compression, Compression.gzip)
        await db.close()
      }
    })

    it('should store the value from the time addRecord was called', async () => {
      const filePath = join(tmpDir, 'reused.rangedb')
      const builder = new RangeDBBuilder(filePath, { chunkSize: 3 })
      const value = Buffer.alloc(1)
      for (let i = 0; i < 3; i++) {
        value[0] = i
        await builder.addRecord(i, value)
      }
      await builder.close()

      const db = new RangeDBNode(filePath)
      for (let i = 0; i < 3; i++) {
        deepEqual(new Uint8Array(await db.getRaw(i)), new Uint8Array([i]))
      }
      await db.close()
    })

    it('should reject a damaged gzip chunk', async () => {
      const filePath = join(tmpDir, 'damaged.rangedb')
      const builder = new RangeDBBuilder(filePath, {
        compression: Compression.gzip,
      })
      await builder.addRecord(1, 'one')
      await builder.addRecord(2, 'two')
      await builder.close()

      const db = new RangeDBNode(filePath)
      const { dataOffset } = await db.getHeader()
      const file = await readFile(filePath)
      file.fill(0, Number(dataOffset), Number(dataOffset) + 10)
      await writeFile(filePath, file)

      await rejects(() => db.getString(1), {
        message: 'Failed to decompress chunk. Database file is damaged.',
      })
      equal(await db.getString(2), 'two')
      await db.close()
    })

    it('should make repetitive data smaller with gzip', async () => {
      const sizes = []
      for (const compression of [Compression.none, Compression.gzip]) {
        const filePath = join(tmpDir, `size-${compression}.rangedb`)
        const builder = new RangeDBBuilder(filePath, {
          chunkSize: 50,
          compression,
        })
        for (let i = 0; i < 200; i++) {
          await builder.addRecord(i, { country: 'Slovakia', city: 'Bratislava' })
        }
        await builder.close()
        sizes.push((await readFile(filePath)).byteLength)
      }
      ok(sizes[1] < sizes[0] / 4)
    })

    it('should reject unsupported compression', () => {
      throws(
        () => new RangeDBBuilder('x', { compression: 2 }),
        { message: 'Unsupported compression. Got 2' },
      )
    })

    it('should reject invalid chunk size', () => {
      for (const chunkSize of [0, -1, 1.5, NaN]) {
        throws(() => new RangeDBBuilder('unused', { chunkSize }), RangeError)
      }
    })
  })

  describe('RangeDBNode', () => {
    describe('over HTTP', () => {
      let server
      let url
      let requests
      let file
      let etag
      let forcedStatus
      let holdNext

      const buildFile = async (name, records) => {
        const filePath = join(tmpDir, name)
        const builder = new RangeDBBuilder(filePath, {
          metadata: { name },
        })
        for (const [key, value] of records) {
          await builder.addRecord(key, value)
        }
        await builder.close()
        return readFile(filePath)
      }

      beforeEach(async () => {
        requests = []
        etag = '"first"'
        forcedStatus = null
        holdNext = null
        file = await buildFile('http.rangedb', [
          [1, 'one'],
          [2, 'two'],
          [3, 'three'],
        ])
        server = createServer(async (request, response) => {
          requests.push(request.headers.range)
          const [, start, end] = request.headers.range.match(/(\d+)-(\d+)/)
          const status =
            forcedStatus ?? (Number(start) < file.length ? 206 : 416)
          const headers = { etag }
          const body = file.subarray(Number(start), Number(end) + 1)
          if (holdNext) {
            const { received, release } = holdNext
            holdNext = null
            received.resolve()
            await release.promise
          }
          response.writeHead(status, headers)
          response.end(body)
        })
        server.listen(0, '127.0.0.1')
        await once(server, 'listening')
        url = `http://127.0.0.1:${server.address().port}/http.rangedb`
      })

      afterEach(async () => {
        server.closeAllConnections()
        server.close()
        await once(server, 'close')
      })

      it('should read records and metadata', async () => {
        const db = new RangeDBNode(url)
        equal(await db.getString(2), 'two')
        equal(await db.getString(4), null)
        deepEqual(await db.getMetadata(), { name: 'http.rangedb' })
      })

      it('should reuse first read for index', async () => {
        const db = new RangeDBNode(url)
        equal(await db.getString(2), 'two')
        equal(requests.length, 2)
      })

      it('should request index when first read does not cover it', async () => {
        const db = new RangeDBNode(url, { firstReadSize: 60 })
        equal(await db.getString(2), 'two')
        equal(requests.length, 3)
      })

      it('should share index between concurrent reads', async () => {
        const db = new RangeDBNode(url, { firstReadSize: 60 })
        const values = await Promise.all([1, 2, 3].map((k) => db.getString(k)))
        deepEqual(values, ['one', 'two', 'three'])
        equal(requests.length, 5)
      })

      it('should recover after file changed', async () => {
        const db = new RangeDBNode(url)
        equal(await db.getString(2), 'two')
        await db.getMetadata()

        file = await buildFile('changed.rangedb', [[2, 'changed']])
        etag = '"second"'
        await rejects(() => db.getString(2), {
          message: 'Database file has changed based on ETag.',
        })
        equal(await db.getString(2), 'changed')
        deepEqual(await db.getMetadata(), { name: 'changed.rangedb' })
      })

      it('should reject every read in flight when file changed', async () => {
        const db = new RangeDBNode(url)
        await db.getString(1)
        file = await buildFile('changed.rangedb', [[2, 'changed']])
        etag = '"second"'
        const results = await Promise.allSettled([
          db.getString(1),
          db.getString(2),
        ])
        deepEqual(
          results.map(({ status }) => status),
          ['rejected', 'rejected'],
        )
        equal(await db.getString(2), 'changed')
      })

      it('should recover when file changed while index was loading', async () => {
        const db = new RangeDBNode(url, { firstReadSize: 60 })
        await db.getHeader()
        const release = Promise.withResolvers()
        const received = Promise.withResolvers()
        holdNext = { received, release }
        const rejected = rejects(db.getString(2), {
          message: 'Database file has changed based on ETag.',
        })
        await received.promise
        file = await buildFile('changed.rangedb', [[2, 'changed']])
        etag = '"second"'
        await rejects(() => db.getMetadata(), {
          message: 'Database file has changed based on ETag.',
        })
        release.resolve()
        await rejected
        equal(await db.getString(2), 'changed')
      })

      it('should recover after file shrunk', async () => {
        const db = new RangeDBNode(url)
        await db.getString(3)
        file = await buildFile('s', [])
        etag = '"second"'
        await rejects(() => db.getString(3), {
          message: 'Range request failed. Expected status 206 got 416',
        })
        equal(await db.getString(3), null)
      })

      for (const status of [200, 404]) {
        it(`should fail on status ${status}`, async () => {
          forcedStatus = status
          const db = new RangeDBNode(url)
          await rejects(() => db.getString(1), {
            message: `Range request failed. Expected status 206 got ${status}`,
          })
        })
      }

      it('should load index again after a failure', async () => {
        const db = new RangeDBNode(url)
        forcedStatus = 500
        await rejects(() => db.getString(1))
        forcedStatus = null
        equal(await db.getString(1), 'one')
      })
    })

    it('should throw error if file does not exist', async () => {
      const db = new RangeDBNode('nonexistent.rangedb')
      await rejects(() => db.getRaw(1n), {
        message: 'ENOENT: no such file or directory, open \'nonexistent.rangedb\'',
      })
    })

    it('should close file', async () => {
      const filePath = join(tmpDir, 'close.rangedb')
      const builder = new RangeDBBuilder(filePath)
      await builder.init()
      await builder.close()

      const db = new RangeDBNode(filePath)
      await db.getRaw(1n)
      ok(db.handle, 'Handle should be opened')
      await db.close()
      equal(db.handle, null, 'Handle should be closed')
    })

    it('should open file once for parallel reads', async () => {
      const filePath = join(tmpDir, 'parallel-read.rangedb')
      const builder = new RangeDBBuilder(filePath)
      await builder.addRecord(1, 'one')
      await builder.close()

      const openFiles = readdirSync('/dev/fd').length
      const db = new RangeDBNode(filePath)
      const [metadata, value] = await Promise.all([
        db.getMetadata(),
        db.getString(1),
      ])
      equal(metadata, null)
      equal(value, 'one')
      await db.close()
      equal(readdirSync('/dev/fd').length, openFiles)
    })

    it('should open file again after a failed open', async () => {
      const filePath = join(tmpDir, 'late.rangedb')
      const db = new RangeDBNode(filePath)
      await rejects(() => db.getString(1), { code: 'ENOENT' })

      const builder = new RangeDBBuilder(filePath)
      await builder.addRecord(1, 'one')
      await builder.close()
      equal(await db.getString(1), 'one')
      await db.close()
    })

    it('should reject an empty file', async () => {
      const filePath = join(tmpDir, 'empty.rangedb')
      await writeFile(filePath, '')
      await using db = new RangeDBNode(filePath)
      await rejects(() => db.getString(1), {
        message: 'Database file is empty.',
      })
    })

    it('should reject a file without a complete index', async () => {
      const message =
        'Incomplete database file. It was not closed by the builder or not fully copied.'
      const filePath = join(tmpDir, 'incomplete.rangedb')
      const builder = new RangeDBBuilder(filePath)
      await builder.addRecord(1, 'one')
      {
        await using db = new RangeDBNode(filePath)
        await rejects(() => db.getString(1), { message })
      }
      await builder.close()
      const { byteLength } = await readFile(filePath)
      await truncate(filePath, byteLength - 1)
      {
        await using db = new RangeDBNode(filePath)
        await rejects(() => db.getString(1), { message })
      }
    })

    it('should dispose handle', async () => {
      const filePath = join(tmpDir, 'dispose.rangedb')
      const builder = new RangeDBBuilder(filePath)
      await builder.init()
      await builder.close()

      const db = new RangeDBNode(filePath)
      {
        await using dbUsed = db
        await dbUsed.getRaw(1n)
        ok(dbUsed.handle, 'Handle should be opened')
      }
      equal(db.handle, null, 'Handle should be closed')
    })
  })
})
