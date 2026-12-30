---
'@rangedb/js': patch
'@rangedb/nodejs': patch
'@rangedb/cloudflare': patch
'@rangedb/cli': patch
---

Fix HTTP reads, recovery after a file change, builder value handling and CLI errors. Reuse the first read to save requests.
