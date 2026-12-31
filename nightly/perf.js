// Measures how hard the games work the computer.
//   npm run perf                           every game whose main has changed since the last time, against that version
//   npm run perf -- parallax-ascension     what is on main now
// Needs the installed Chrome. Watts need a Mac with an Apple chip.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { commitOf, compare, tidy } from 'stubworks/perf'
import { pick } from './sites.js'

const WORK = '.perf', SEEN = join(WORK, 'seen.json')
const names = process.argv.slice(2)
mkdirSync(WORK, { recursive: true })
const seen = existsSync(SEEN) ? JSON.parse(readFileSync(SEEN)) : {}

// Only the games have a video to record.
for (const { name: game } of pick(names).filter(({ record }) => record)) {
  try {
    if (names.length) {
      await compare(WORK, game, ['main'])
      continue
    }
    const commit = await commitOf(WORK, game)
    if (seen[game] === commit) {
      console.log(`\n${game}: nothing new since ${commit.slice(0, 7)}`)
      continue
    }
    await compare(WORK, game, [seen[game], commit].filter(Boolean))
    // Only the version to compare with next time is worth its space.
    await tidy(WORK, game, commit)
    seen[game] = commit
    writeFileSync(SEEN, JSON.stringify(seen, null, 2))
  } catch (error) {
    console.log(`\n${game}: FAILED: ${`${error.message}\n${error.stdout ?? ''}`.trim().slice(-1500)}`)
    process.exitCode = 1
  }
}
