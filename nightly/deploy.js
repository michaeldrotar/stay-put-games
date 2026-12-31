// Publishes sites from the latest `main` on GitHub, whatever is in this folder.
//   npm run deploy                           every site whose main has something new
//   npm run deploy -- parallax-ascension     this one now, even if this commit was tried before
//   npm run deploy -- --check                only says what is waiting
// Needs to be signed in to Vercel: npx vercel login
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { pick } from './sites.js'
import { liveProblems, plan } from './plan.js'
import { MEDIA, outdated, stamp } from './versions.js'

const VERCEL = 'vercel@69.10.0'
const TEAM = 'michael-drotars-projects'

const run = promisify(execFile)
const git = (...args) => run('git', args, { env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }, timeout: 120_000 })
// Windows can only start npx through a shell. None of these arguments has a space or a quote in it.
const vercelIn = (cwd, ...args) => run('npx', ['--yes', VERCEL, ...args, '--scope', TEAM], { cwd, shell: true, timeout: 900_000, maxBuffer: 1e8 })
const vercel = (...args) => vercelIn(undefined, ...args)
const api = async (path) => {
  const { stdout } = await vercel('api', `"${path}"`)
  return JSON.parse(stdout.slice(stdout.indexOf('{')))
}

const args = process.argv.slice(2)
const names = args.filter((arg) => !arg.startsWith('--'))
const check = args.includes('--check')
const sites = pick(names)
const { projects } = await api('/v9/projects?limit=100')

/** What GitHub has, what is live, and which commits have been published before. */
async function look(site) {
  const project = projects.find(({ name }) => name === site.project)
  if (!project) throw new Error(`Vercel has no project called ${site.project}`)
  const [{ stdout }, { deployments }, page] = await Promise.all([
    git('ls-remote', `https://github.com/michaeldrotar/${site.name}`, 'refs/heads/main'),
    api(`/v6/deployments?projectId=${project.id}&target=production&limit=50`),
    fetch(site.url).then((response) => response.text(), () => ''),
  ])
  return { site, before: project.targets?.production?.url, ...plan({ main: stdout.split('\t')[0], live: project.targets?.production, deployments, asked: names.length > 0, outdated: await outdated(page) }) }
}

/** Builds the latest commit first, and then switches the site's address over to it. */
async function publish(site) {
  const folder = await mkdtemp(join(tmpdir(), `${site.name}-`))
  try {
    await git('-c', 'core.autocrlf=false', 'clone', '--quiet', '--depth', '1', `https://github.com/michaeldrotar/${site.name}`, folder)
    const commit = (await git('-C', folder, 'rev-parse', 'HEAD')).stdout.trim()
    // Git answers 1 when no file has a video.
    const { stdout: list } = await git('-C', folder, 'grep', '-lIF', MEDIA).catch((error) => (error.code === 1 ? { stdout: '' } : Promise.reject(error)))
    for (const name of list.split('\n').filter(Boolean)) await writeFile(join(folder, name), await stamp(await readFile(join(folder, name), 'utf8')))
    // From the site's own folder: --cwd would still use the vercel.json of the folder this runs in.
    const { stdout } = await vercelIn(folder, 'deploy', '--prod', '--skip-domain', '--yes', '--archive', 'tgz', '--project', site.project, '--meta', `commit=${commit}`)
    const [address] = stdout.match(/https:\/\/[a-z0-9-]+\.vercel\.app/) ?? []
    if (!address) throw new Error(`Vercel gave no address for the new version:\n${stdout}`)
    await vercel('promote', address, '--yes')
    return commit
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 5 })
  }
}

const looks = await Promise.all(sites.map(look))
const published = []
let failed = false

/** Goes back to the version from before if the new one doesn't work. */
async function keepIfWorking({ site, before, commit }) {
  const problems = await liveProblems(site)
  if (!problems.length) return true
  failed = true
  await vercel('rollback', `https://${before}`, '--yes')
  // That version can be from before the site moved, when the old addresses still had the game itself.
  const still = await liveProblems({ ...site, old: [] })
  console.log(`${site.name}: ${commit.slice(0, 7)} was taken back, because ${problems.join(', and ')}. ${still.length ? `IT IS STILL BROKEN: ${still.join(', and ')}` : 'The version from before is live again'}`)
  return false
}

for (const { site, before, deploy, say } of looks) {
  if (!deploy || check) {
    console.log(`${site.name}: ${say}`)
    continue
  }
  try {
    const one = { site, before, commit: await publish(site) }
    // For a few seconds Vercel can still answer with the old version.
    await new Promise((resolve) => setTimeout(resolve, 10_000))
    if (await keepIfWorking(one)) {
      published.push(one)
      continue
    }
  } catch (error) {
    failed = true
    const said = `${error.stdout ?? ''}${error.stderr ?? ''}` || error.message
    if (/api-deployments-free-per-day|more than 100/.test(said)) {
      console.log(`${site.name}: Vercel's daily limit is used up, so nothing more can be published for now`)
      break
    }
    console.log(`${site.name}: could not be published\n${said.trim().split('\n').slice(-15).join('\n')}`)
  }
  if (site.relay) {
    console.log('The other sites depend on this one, so they are left as they are')
    break
  }
}
// Once more at the end, in case a first look still saw an old version.
for (const one of published) if (await keepIfWorking(one)) console.log(`${one.site.name}: published ${one.commit.slice(0, 7)} and checked ${one.site.url}`)
process.exitCode = failed ? 1 : 0
