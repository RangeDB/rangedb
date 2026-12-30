# @rangedb/js

## 1.2.0

### Minor Changes

- d7ae8ec: Add gzip compression. Build with `compression: Compression.gzip` and a bigger `chunkSize`; clients detect it automatically. Remove `Compression.brotli`, which was never supported.

## 1.1.2

### Patch Changes

- 812a820: - Write records in order when `addRecord` is not awaited, and fail `close()` if any write failed
  - Recover in the Cloudflare client after a file is replaced by a smaller one
  - Open a local file only once when the first reads run in parallel
  - Throw a clear error for compressed, empty and incomplete files
  - Reject number keys above `Number.MAX_SAFE_INTEGER` when reading. Use BigInt instead
  - Correct the `firstReadSize` documentation
  - Add a README, description and license to each package

## 1.1.1

### Patch Changes

- b4a2c40: Fix HTTP reads, recovery after a file change, builder value handling and CLI errors. Reuse the first read to save requests.

## 1.1.0

### Minor Changes

- 5636210: Replace writeStream with FileHandle
- cb777b0: feat: simplify adding string and json objects

### Patch Changes

- 11988d1: Write need to wait for drain

## 1.0.3

### Patch Changes

- 1d421b4: Fixing CI with NPM
- a66ed31: Test all on pull-request

## 1.0.2

### Patch Changes

- e613fd2: CI 2

## 1.0.1

### Patch Changes

- 348e621: Testing CI1
- 6952f87: Missing package-lock
- 80b7282: First release
