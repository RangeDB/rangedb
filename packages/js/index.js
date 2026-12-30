// @ts-check

/**
 * @typedef {Object} RangeDBOptions
 * @property {number} [firstReadSize] Number of bytes read from the start of the file on first call.
 * Defaults to 64 KB. Files that fit save one request, because the index is at the end of the file.
 * Use 60, the header size, to download less from larger files.
 */

/**
 * @typedef {Object} Range
 * @property {bigint} [start]
 * @property {bigint} [end]
 */

/**
 * @enum {number}
 */
export const Compression = Object.freeze({
  none: 0,
  gzip: 1,
})

/**
 * @enum {number}
 */
export const ContentType = Object.freeze({
  unknown: 0,
  json: 1,
  xml: 2,
})

/**
 * @typedef {Object} Header
 * @property {number} specVersion
 * @property {bigint} metadataOffset
 * @property {number} metadataLength
 * @property {bigint} indexOffset
 * @property {number} indexLength
 * @property {bigint} dataOffset
 * @property {bigint} dataLength
 * @property {Compression} compression
 * @property {ContentType} contentType
 */

/**
 * @typedef {string | number | boolean | null | JSONObject | JSONArray} JSONValue
 */

/**
 * @typedef {Array<JSONValue>} JSONArray
 */

/**
 * @typedef {{ [key: string]: JSONValue }} JSONObject
 */

export class RangeDB {
  /**
   * Initialize database by providing url of rangedb file.
   *
   * @param {string} url
   * @param {RangeDBOptions} options
   */
  constructor(url, options = {}) {
    /** @protected @type {string}  */
    this.url = url

    /** @protected @type {string| null}  */
    this.etag = null

    /** @private @type {Header | null} */
    this.header = null

    /** @private @type {BigUint64Array | null}  */
    this.index = null

    /** @private @type {JSONObject| JSONArray | null}  */
    this.metadata = null

    /** @private @type {number}  */
    this.firstReadSize = options.firstReadSize ?? 64 * 1024

    /** @private @type {ArrayBuffer | null}  */
    this.firstRead = null

    /** @private @type {Promise<number> | null}  */
    this.indexPromise = null
  }

  /**
   * Invalidate everything cached from the database file.
   *
   * @returns {void}
   */
  invalidate() {
    this.header = null
    this.index = null
    this.metadata = null
    this.etag = null
    this.firstRead = null
  }

  /**
   * @protected
   * @param {string | null} expected
   * @param {string | null} etag
   * @returns {void}
   */
  verifyEtag(expected, etag) {
    if (!expected) {
      this.etag = etag
      return
    }
    const isCurrent = this.etag === expected
    if (isCurrent && etag === expected) {
      return
    }
    if (isCurrent) {
      this.invalidate()
    }
    throw new Error('Database file has changed based on ETag.')
  }

  /**
   * Perform HTTP range request.
   *
   * @protected
   * @param {bigint} start
   * @param {bigint} end
   * @returns {Promise<ArrayBuffer>}
   */
  async readRange(start, end) {
    const expectedEtag = this.etag
    const response = await fetch(this.url, {
      headers: {
        range: `bytes=${start}-${end}`,
      },
    })

    if (response.status !== 206) {
      await response.body?.cancel()
      if (response.status === 416) {
        this.invalidate()
      }
      throw new Error(
        `Range request failed. Expected status 206 got ${response.status}`,
      )
    }
    const buffer = await response.arrayBuffer()
    this.verifyEtag(expectedEtag, response.headers.get('etag'))

    return buffer
  }

  /**
   * @private
   * @param {bigint} offset
   * @param {number} length
   * @returns {Promise<ArrayBuffer>}
   */
  async readSection(offset, length) {
    const end = offset + BigInt(length)
    if (this.firstRead && end <= BigInt(this.firstRead.byteLength)) {
      return this.firstRead.slice(Number(offset), Number(end))
    }
    return this.readRange(offset, end - 1n)
  }

  /**
   * Get header from database or return cached.
   *
   * @returns {Promise<Header>}
   */
  async getHeader() {
    if (this.header) {
      return this.header
    }
    const buffer = await this.readRange(0n, BigInt(this.firstReadSize) - 1n)
    if (buffer.byteLength === 0) {
      throw new Error('Database file is empty.')
    }
    const view = new DataView(buffer)

    const magicNumber =
      view.getUint32(0, false) === 0x52616e67 && // Rang
      view.getUint16(4, false) === 0x6544 && // eD
      view.getUint8(6) === 0x42 // B

    if (!magicNumber) {
      throw new Error(
        'Invalid Magic Number: Expected file starting with "RangeDB" or [0x52	0x61	0x6E	0x67	0x65	0x44	0x42]',
      )
    }

    const specVersion = view.getUint8(7)
    if (specVersion !== 1) {
      throw new Error(`Unsupported spec version. Expected 1 got ${specVersion}`)
    }
    const metadataOffset = view.getBigUint64(8, true)
    const metadataLength = view.getUint32(16, true)
    const indexOffset = view.getBigUint64(20, true)
    const indexLength = view.getUint32(28, true)
    const dataOffset = view.getBigUint64(32, true)
    const dataLength = view.getBigUint64(40, true)
    const compression = view.getInt8(48)
    const contentType = view.getInt8(49)

    this.header = {
      specVersion,
      metadataOffset,
      metadataLength,
      indexOffset,
      indexLength,
      dataOffset,
      dataLength,
      compression,
      contentType,
    }
    this.firstRead = buffer
    return this.header
  }

  /**
   * Load index from database or return cached
   *
   * @private
   * @returns {Promise<number>}
   */
  async getIndex() {
    if (this.index) {
      return this.index.length / 2
    }

    const { indexLength, indexOffset } = await this.getHeader()

    const buffer = await this.readSection(indexOffset, indexLength)
    if (indexLength === 0 || buffer.byteLength < indexLength) {
      throw new Error(
        'Incomplete database file. It was not closed by the builder or not fully copied.',
      )
    }
    const view = new DataView(buffer)

    const indexType = view.getUint8(0)
    if (indexType !== 1) {
      throw new Error(`Unsuported index type: Expected 1 got ${indexType}`)
    }
    const count = view.getUint32(1, true)

    this.index = new BigUint64Array(buffer, 1 + 4 + 3, count * 2)
    return count
  }

  /**
   * Get metadata from database or return cached
   *
   * @return {Promise<JSONObject | JSONArray>}
   */
  async getMetadata() {
    if (this.metadata) {
      return this.metadata
    }

    const { metadataOffset, metadataLength } = await this.getHeader()
    const buffer = await this.readSection(metadataOffset, metadataLength)
    const text = new TextDecoder().decode(buffer)
    this.metadata = JSON.parse(text)
    return this.metadata
  }

  /**
   * @private
   * @param {ArrayBuffer} buffer
   * @returns {Promise<ArrayBuffer>}
   */
  static async gunzip(buffer) {
    const stream = new Blob([buffer])
      .stream()
      .pipeThrough(new DecompressionStream('gzip'))
    try {
      return await new Response(stream).arrayBuffer()
    } catch (cause) {
      throw new Error('Failed to decompress chunk. Database file is damaged.', {
        cause,
      })
    }
  }

  /**
   * Traverse chunk consisting of mulitple key/value pairs and returns value
   * for given key or null if not founded
   * @private
   * @param {ArrayBuffer} chunk
   * @param {bigint} key
   *
   * @returns {ArrayBuffer | null}
   */
  static findInChunk(key, chunk) {
    const view = new DataView(chunk)
    const length = chunk.byteLength
    let offset = 0

    // Chunk format
    // [Key: BigUint64][Data Length: UInt32][Data bytes]
    while (offset < length) {
      const recordKey = view.getBigUint64(offset, true)
      if (key < recordKey) {
        return null
      }
      offset += 8

      const dataLength = view.getUint32(offset, true)
      offset += 4
      if (recordKey === key) {
        return chunk.slice(offset, offset + dataLength)
      }
      offset += dataLength
    }
    return null
  }

  /**
   * Binary search in index for a given key and return value
   * @param {bigint} key
   * @param {BigUint64Array} index
   * @param {bigint} dataEndOffset one behind data ends
   *
   * @return {Range | null} Offset of data
   */
  static binarySearch(key, index, dataEndOffset) {
    let low = 0,
      high = (index.length >> 1) - 1,
      blockIndex = -1

    while (low <= high) {
      const midPair = (low + high) >>> 1
      const midIdx = midPair * 2
      const midKey = index[midIdx]

      if (midKey === key) {
        blockIndex = midIdx
        break
      } else if (midKey < key) {
        blockIndex = midIdx
        low = midPair + 1
      } else {
        high = midPair - 1
      }
    }

    if (blockIndex === -1) {
      return null
    }
    const start = index[blockIndex + 1]
    const end =
      blockIndex + 2 < index.length ? index[blockIndex + 3] : dataEndOffset
    return {
      start,
      end,
    }
  }

  /**
   * Get a raw ArrayBuffer from database for given key or null if not exists.
   *
   * @param {bigint | number} key
   *
   * @returns {Promise<ArrayBuffer | null>}
   */
  async getRaw(key) {
    if (typeof key === 'number') {
      if (key > Number.MAX_SAFE_INTEGER) {
        throw new Error(
          'Key is bigger than MAX_SAFE_INTEGER. Use BigInt instead.',
        )
      }
      key = BigInt(key)
    }
    if (!this.index) {
      this.indexPromise ??= this.getIndex().finally(() => {
        this.indexPromise = null
      })
      await this.indexPromise
    }
    const { dataOffset, dataLength, compression } = this.header
    if (compression !== Compression.none && compression !== Compression.gzip) {
      throw new Error(
        `Unsupported compression. Expected ${Compression.none} or ${Compression.gzip} got ${compression}`,
      )
    }
    const range = RangeDB.binarySearch(key, this.index, dataOffset + dataLength)
    if (!range) {
      return null
    }
    const { start, end } = range
    const buffer = await this.readRange(start, end - 1n)
    const chunk =
      compression === Compression.gzip ? await RangeDB.gunzip(buffer) : buffer

    return RangeDB.findInChunk(key, chunk)
  }

  /**
   * Get a string from database for a given key or null if not exists
   *
   * @param {bigint | number} key
   *
   * @returns {Promise<string | null>}
   */
  async getString(key) {
    const buffer = await this.getRaw(key)
    if (buffer === null) {
      return null
    }
    return new TextDecoder().decode(buffer)
  }

  /**
   * Get a JSON from database for a given key or null if not exists
   * It may throw JSON parsing error
   *
   * @param {bigint | number} key
   *
   * @returns {Promise<JSONValue | null>}
   * @throws {SyntaxError}
   */
  async getJson(key) {
    const str = await this.getString(key)
    if (str === null) {
      return null
    }
    return JSON.parse(str)
  }
}
