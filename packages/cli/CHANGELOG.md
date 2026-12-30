# @rangedb/cli

## 1.2.3

### Patch Changes

- d7ae8ec: Add gzip compression. Build with `compression: Compression.gzip` and a bigger `chunkSize`; clients detect it automatically. Remove `Compression.brotli`, which was never supported.
- Updated dependencies [d7ae8ec]
  - @rangedb/nodejs@1.3.0

## 1.2.2

### Patch Changes

- 812a820: - Write records in order when `addRecord` is not awaited, and fail `close()` if any write failed
  - Recover in the Cloudflare client after a file is replaced by a smaller one
  - Open a local file only once when the first reads run in parallel
  - Throw a clear error for compressed, empty and incomplete files
  - Reject number keys above `Number.MAX_SAFE_INTEGER` when reading. Use BigInt instead
  - Correct the `firstReadSize` documentation
  - Add a README, description and license to each package
- Updated dependencies [812a820]
  - @rangedb/nodejs@1.2.2

## 1.2.1

### Patch Changes

- b4a2c40: Fix HTTP reads, recovery after a file change, builder value handling and CLI errors. Reuse the first read to save requests.
- Updated dependencies [b4a2c40]
  - @rangedb/nodejs@1.2.1

## 1.2.0

### Minor Changes

- be60d03: feat: cli package

### Patch Changes

- Updated dependencies [be60d03]
- Updated dependencies [39ea2b2]
  - @rangedb/nodejs@1.2.0
