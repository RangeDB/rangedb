---
"@rangedb/js": minor
"@rangedb/nodejs": minor
"@rangedb/cloudflare": minor
"@rangedb/cli": patch
---

Add gzip compression. Build with `compression: Compression.gzip` and a bigger `chunkSize`; clients detect it automatically. Remove `Compression.brotli`, which was never supported.
