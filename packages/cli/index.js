#!/usr/bin/env node

import { createRequire } from 'node:module'
import { RangeDBNode } from '@rangedb/nodejs'
import { cac } from 'cac'

const require = createRequire(import.meta.url)
const pkg = require('./package.json')

const cli = cac('rangedb')

cli
    .command(
        'show <path-or-url>',
        'Inspect a local or remote rangedb header',
    )
    .action(async (pathOrUrl) => {
        try {
            const db = new RangeDBNode(pathOrUrl)
            const header = await db.getHeader()
            console.log(header)
            await db.close()
        } catch (error) {
            console.error(error)
            process.exit(1)
        }
    })

cli.version(pkg.version)
cli.help()

try {
    cli.parse()
} catch (error) {
    console.error(error.message)
    process.exit(1)
}

const { help, version } = cli.options
if (!cli.matchedCommand && !help && !version) {
    if (cli.args.length > 0) {
        console.error(`Unknown command: ${cli.args[0]}`)
        process.exitCode = 1
    }
    cli.outputHelp()
}
