import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { build, createServer } from 'vite'
import { serve, studio } from '../local/index.js'

const HEADER = 'https://www.stayputgames.com/header/header.js'

/** A little game that uses a shared file in its page and in its code. */
async function game(t) {
  const root = await mkdtemp(join(tmpdir(), 'local-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await writeFile(join(root, 'index.html'), `<script async type="module" src="${HEADER}"></script><script type="module" src="/game.js"></script>`)
  await writeFile(join(root, 'game.js'), `console.log('${HEADER}')`)
  return { root, configFile: false, logLevel: 'silent', plugins: [studio()] }
}
async function built(options) {
  await build(options)
  const assets = join(options.root, 'dist/assets')
  return [await readFile(join(options.root, 'dist/index.html'), 'utf8'), await readFile(join(assets, (await readdir(assets))[0]), 'utf8')]
}

test('a game on a development server uses the files on this computer', async t => {
  const server = await createServer(await game(t))
  t.after(() => server.close())
  await server.listen()
  const local = `${await serve()}/header/header.js`, get = async path => (await fetch(server.resolvedUrls.local[0] + path)).text()
  for (const text of [await get(''), await get('game.js')]) {
    assert.ok(text.includes(local))
    assert.ok(!text.includes(HEADER))
  }
})
test('so does a game that Playwright builds for a test', async t => {
  process.env.TEST_WORKER_INDEX = '0'
  t.after(() => delete process.env.TEST_WORKER_INDEX)
  for (const text of await built(await game(t))) assert.ok(text.includes(`${await serve()}/header/header.js`) && !text.includes(HEADER))
})
test('a game that is built to be published uses the live site', async t => {
  for (const text of await built(await game(t))) assert.ok(text.includes(HEADER))
})
test('the files and the holidays are there for a page on another address', async () => {
  const at = (await serve()).replace('studio.localhost', '127.0.0.1')
  for (const [path, type] of [['/header/header.js', /javascript/], ['/account', /html/], ['/api/holidays', /json/]]) {
    const { ok, headers } = await fetch(at + path)
    assert.ok(ok && type.test(headers.get('Content-Type')) && headers.get('Access-Control-Allow-Origin') === '*', path)
  }
  assert.equal((await fetch(`${at}/..%2fpackage.json`)).status, 404)
})
