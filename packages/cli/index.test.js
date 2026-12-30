import { equal, match } from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { RangeDBBuilder } from '@rangedb/nodejs'

const script = fileURLToPath(new URL('./index.js', import.meta.url))
const run = (...args) =>
  spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })

it('should print help once', () => {
  for (const args of [[], ['--help']]) {
    const { status, stdout } = run(...args)
    equal(status, 0)
    equal(stdout.match(/Usage:/g).length, 1)
  }
})

it('should print only version', () => {
  const { status, stdout } = run('--version')
  equal(status, 0)
  equal(stdout.includes('Usage:'), false)
})

it('should fail on unknown command', () => {
  const { status, stderr } = run('bogus')
  equal(status, 1)
  equal(stderr, 'Unknown command: bogus\n')
})

it('should fail without stack trace when argument is missing', () => {
  const { status, stderr } = run('show')
  equal(status, 1)
  match(stderr, /^missing required args[^\n]*\n$/)
})

it('should show header', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'rangedb-cli-'))
  try {
    const path = join(directory, 'test.rangedb')
    const builder = new RangeDBBuilder(path)
    await builder.addRecord(1, 'one')
    await builder.close()
    const { status, stdout } = run('show', path)
    equal(status, 0)
    match(stdout, /specVersion: 1/)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
