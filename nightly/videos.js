// Records each game's demo video again when the game has changed, and replaces the one on the
// homepage only when the picture has too.
//   npm run videos                               every game with something new on its main
//   npm run videos -- parallax-ascension         this one now
//   npm run videos -- keep parallax-ascension    puts the new video on the homepage
//   npm run videos -- skip parallax-ascension    leaves the old one there until the game changes again
// Needs Node 22, the installed Chrome, and the Cloudflare settings in .env.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { upload } from './cloudflare.js'
import { compare, sheet } from './compare.js'
import { pick } from './sites.js'

export const MEDIA = 'https://media.stayputgames.workers.dev'
const WORK = fileURLToPath(new URL('../.nightly/', import.meta.url))
const SEEN = join(WORK, 'seen.json')
const FILES = { 'demo.mp4': 'video/mp4', 'demo.jpg': 'image/jpeg' }

const env = { ...process.env, PATH: `${dirname(process.execPath)}${delimiter}${process.env.PATH}`, PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1', GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }
const run = (command, args, cwd) => promisify(execFile)(command, args, { cwd, env, shell: command === 'npm', timeout: 900_000, maxBuffer: 1e8 })

const seen = existsSync(SEEN) ? JSON.parse(await readFile(SEEN)) : {}
async function remember(name, commit) {
  seen[name] = commit
  await mkdir(WORK, { recursive: true })
  await writeFile(SEEN, JSON.stringify(seen, null, 2))
}

async function look({ name, record }, asked) {
  const { stdout } = await run('git', ['ls-remote', `https://github.com/michaeldrotar/${name}`, 'refs/heads/main'])
  const commit = stdout.split('\t')[0]
  if (seen[name] === commit && !asked) return `nothing new since ${commit.slice(0, 7)}`
  const folder = join(WORK, name)
  const game = join(folder, 'game')
  await rm(folder, { recursive: true, force: true, maxRetries: 5 })
  await mkdir(folder, { recursive: true })
  await run('git', ['clone', '--quiet', '--depth', '1', `https://github.com/michaeldrotar/${name}`, game])
  await run('npm', ['ci', '--no-audit', '--no-fund'], game)
  await run('npm', ['install', '--no-save', '--no-audit', '--no-fund', 'playwright', 'ffmpeg-static'], game)
  await run('npm', ['run', 'media', ...(record.length ? ['--', ...record] : [])], game)
  await writeFile(join(folder, 'commit'), commit)
  const after = join(game, 'public', 'media', 'demo.mp4')
  const response = await fetch(`${MEDIA}/${name}/demo.mp4`)
  if (response.status === 404) return `NEW: there is no video on the homepage yet. Look at ${after}`
  if (!response.ok) throw new Error(`the video on the homepage answers ${response.status}`)
  const before = join(folder, 'before.mp4')
  await writeFile(before, Buffer.from(await response.arrayBuffer()))
  const { same, frames } = await compare(before, after)
  if (same) {
    await remember(name, commit)
    await rm(folder, { recursive: true, force: true, maxRetries: 5 })
    return `the game changed, but its video looks the same at ${commit.slice(0, 7)}`
  }
  const picture = join(folder, 'compare.jpg')
  await sheet(before, after, frames, picture)
  return `DIFFERENT: the video on the homepage is above the new one in ${picture}`
}

async function decide(name, keep) {
  const folder = join(WORK, name)
  if (!existsSync(join(folder, 'commit'))) throw new Error('there is no new recording to decide about')
  const commit = await readFile(join(folder, 'commit'), 'utf8')
  if (keep) for (const [file, type] of Object.entries(FILES)) await upload(`${name}/${file}`, await readFile(join(folder, 'game', 'public', 'media', file)), type)
  await remember(name, commit)
  await rm(folder, { recursive: true, force: true, maxRetries: 5 })
  return keep ? `the new video is at ${MEDIA}/${name}/demo.mp4. Browsers may show the old one for an hour` : 'the old video stays'
}

if (Number(process.versions.node.split('.')[0]) < 22) throw new Error(`The games need Node 22, and this is ${process.version}`)
const [first, ...rest] = process.argv.slice(2)
const deciding = first === 'keep' || first === 'skip'
const names = deciding ? rest : process.argv.slice(2)
if (deciding && !names.length) throw new Error(`Say which game's video to ${first}`)
// One at a time, because they share the graphics card.
for (const game of pick(names).filter(({ record }) => record)) {
  try {
    console.log(`${game.name}: ${deciding ? await decide(game.name, first === 'keep') : await look(game, names.length > 0)}`)
  } catch (error) {
    console.log(`${game.name}: FAILED: ${`${error.message}\n${error.stdout ?? ''}`.trim().slice(-1500)}`)
    process.exitCode = 1
  }
}
