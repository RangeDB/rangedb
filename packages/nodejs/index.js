// @ts-check

import { open } from 'node:fs/promises'
import { RangeDB } from '@rangedb/js'

export const VERSION = 1

/**
 * @typedef {Object} BuilderOptions
 *
 * @property {Object} [metadata]
 * Arbitrary metadata for database as a JSON.
 *
 * @property {number} [chunkSize]
 * Number of records in one chunk. How many records can share one entry in index.
 * More items in chunk smaller the index is but more is fetched for a single get query.
 */

export class RangeDBBuilder {
  /**
   *
   * @param {string} filePath
   * @param {BuilderOptions} options
   */
  constructor(filePath, options = {}) {
    /** @private @type {string} */
    this.filePath = filePath

    /** @private @type {import('node:fs/promises').FileHandle | null}  */
    this.fileHandle

    /** @private @type {number}  */
    this.chunkSize = options.chunkSize ?? 1
    if (!Number.isInteger(this.chunkSize) || this.chunkSize < 1) {
      throw new RangeError(
        `chunkSize must be a positive integer. Got ${this.chunkSize}`,
      )
    }

    /** @private @type {bigint} */
    this.lastKey = null

    /** @private @type {bigint[]} */
    this.index = []

    /** @private @type {number} */
    this.records = 0

    /** @private @type {bigint} */
    this.offset = 0n

    /** @private @type {bigint} */
    this.dataOffset = 0n

    /** @private @type {bigint} */
    this.dataLength = 0n

    /** @private @type {any} */
    this.metadata = options.metadata

    /** @private @type {Promise<void>} */
    this.queue = Promise.resolve()
  }

  /**
   * Initialize database file. Called automatically when adding a record.
   *
   * @returns {Promise<void>}
   */
  async init() {
    this.fileHandle = await open(this.filePath, 'w')

    const metadata = Buffer.from(JSON.stringify(this.metadata ?? null))

    const header = Buffer.alloc(60)
    header.write('RangeDB', 0, 7, 'ascii') // Magic number
    header.writeUint8(VERSION, 7)
    header.writeBigUInt64LE(BigInt(header.length), 8) // metadata offset
    header.writeUint32LE(metadata.length, 16) // metadata length
    header.writeBigUInt64LE(0n, 20) // index offset
    header.writeUInt32LE(0, 28) // index length
    header.writeBigUInt64LE(0n, 32) // data offset
    header.writeBigUInt64LE(0n, 40) // data length
    header.writeUInt8(0, 48) // compression
    header.writeUInt8(0, 49) // contentType

    await this.write(header)
    this.offset += BigInt(header.length)
    await this.write(metadata)
    this.offset += BigInt(metadata.length)
    this.dataOffset = this.offset
  }

  /**
   * Handle appending to file
   * 
   * @private
   * 
   * @param {Buffer} chunk 
   * @return {Promise<void>}
   */
  async write(chunk) {
    if (!this.fileHandle) {
      await this.init()
    }
    await this.fileHandle.write(chunk)
  }

  /**
   * Add record into database file
   *
   * @param {bigint | number} key
   * @param {Buffer | ArrayBuffer | ArrayBufferView | string | number | boolean | object | null} value data to store
   *
   * @returns {Promise<void>}
   * @throws Error if record key are not in increasing orders
   */
  async addRecord(key, value) {
    if (typeof key === 'number') {
      if (key > Number.MAX_SAFE_INTEGER) {
        throw new Error(`Key is bigger than MAX_SAFE_INTEGER. Use BigInt instead.`)
      }
      key = BigInt(key)
    }
    if (this.lastKey !== null && this.lastKey >= key) {
      throw new Error(
        `Records must be added in increasing order. Current key ${key} is not bigger than previous key ${this.lastKey}`,
      )
    }

    let buffer
    if (ArrayBuffer.isView(value)) {
      buffer = Buffer.from(value.buffer, value.byteOffset, value.byteLength)
    } else if (value instanceof ArrayBuffer) {
      buffer = Buffer.from(value)
    } else if (typeof value === 'string') {
      buffer = Buffer.from(value)
    } else {
      const json = JSON.stringify(value)
      if (json === undefined) {
        throw new TypeError(`Unsupported value type: ${typeof value}`)
      }
      buffer = Buffer.from(json)
    }

    const header = Buffer.alloc(12)
    header.writeBigUint64LE(key, 0)
    header.writeUint32LE(buffer.byteLength, 8)
    this.lastKey = key

    this.queue = this.queue.then(() => this.writeRecord(key, header, buffer))
    return this.queue
  }

  /**
   * @private
   * @param {bigint} key
   * @param {Buffer} header
   * @param {Buffer} value
   * @returns {Promise<void>}
   */
  async writeRecord(key, header, value) {
    await this.write(header)
    await this.write(value)

    if (this.records % this.chunkSize === 0) {
      this.index.push(key, this.offset)
    }
    const recordLength = BigInt(header.byteLength + value.byteLength)
    this.offset += recordLength
    this.dataLength += recordLength
    this.records++
  }

  /**
   * Finalize database file by writting index
   *
   * @returns {Promise<void>}
   */
  async close() {
    try {
      await this.queue
    } catch (error) {
      await this.fileHandle?.close()
      throw error
    }

    const indexPairs = this.index.length / 2
    const indexDataByteLength = this.index.length * 8
    // 1(type) + 4(count) + 3(padding)+data
    const indexLength = 1 + 4 + 3 + indexDataByteLength

    const indexBuffer = Buffer.alloc(1 + 4 + 3) // type + count + padding
    indexBuffer.writeUInt8(1, 0) // Index type, always 1
    indexBuffer.writeUInt32LE(indexPairs, 1)
    await this.write(indexBuffer)

    const indexDataBuffer = Buffer.alloc(indexDataByteLength)
    for (let i = 0; i < this.index.length; i++) {
      indexDataBuffer.writeBigUInt64LE(this.index[i], i * 8)
    }
    await this.write(indexDataBuffer)
    await this.fileHandle.close()

    const file = await open(this.filePath, 'r+')
    const headerUpdateBuffer = Buffer.alloc(28)
    headerUpdateBuffer.writeBigUInt64LE(this.offset, 0) // indexOffset
    headerUpdateBuffer.writeUInt32LE(indexLength, 8) // indexLength
    headerUpdateBuffer.writeBigUInt64LE(this.dataOffset, 12) // dataOffset
    headerUpdateBuffer.writeBigUInt64LE(this.dataLength, 20) // dataLength
    await file.write(headerUpdateBuffer, 0, headerUpdateBuffer.length, 20)
    await file.close()
  }
}

export class RangeDBNode extends RangeDB {
  /**
   * Initialize database by providing url of rangedb file.
   * @param {string} urlOrPath
   * @param {import('@rangedb/js').RangeDBOptions} options
   */
  constructor(urlOrPath, options = {}) {
    super(urlOrPath, options)

    /** @private @type {Promise<import('node:fs/promises').FileHandle> | null} */
    this.handle = null
  }

  /**
   * Perform range read on file.
   *
   * @protected
   * @param {bigint} start
   * @param {bigint} end
   *
   * @returns {Promise<ArrayBuffer>}
   */
  async readRange(start, end) {
    const url = this.url
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return super.readRange(start, end)
    }
    this.handle ??= open(url, 'r').catch((error) => {
      this.handle = null
      throw error
    })
    const handle = await this.handle

    const length = Number(end - start) + 1

    const buffer = Buffer.alloc(length)
    const { bytesRead } = await handle.read(buffer, 0, length, start)
    return buffer.buffer.slice(0, bytesRead)
  }

  /** Close database file.
   *
   * @returns {Promise<void>}
   */
  async close() {
    const handle = await this.handle
    this.handle = null
    await handle?.close()
  }

  async [Symbol.asyncDispose]() {
    await this.close()
  }
}
