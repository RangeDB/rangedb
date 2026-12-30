---
"@rangedb/js": patch
"@rangedb/nodejs": patch
"@rangedb/cloudflare": patch
"@rangedb/cli": patch
---

- Write records in order when `addRecord` is not awaited, and fail `close()` if any write failed
- Recover in the Cloudflare client after a file is replaced by a smaller one
- Open a local file only once when the first reads run in parallel
- Throw a clear error for compressed, empty and incomplete files
- Reject number keys above `Number.MAX_SAFE_INTEGER` when reading. Use BigInt instead
- Correct the `firstReadSize` documentation
- Add a README, description and license to each package
