// Publishes sites from the latest `main` on GitHub, whatever is in this folder.
//   npm run deploy                 every site whose main has something new
//   npm run deploy -- parallax     this one now, even if this commit was tried before
//   npm run deploy -- --check      only says what is waiting
// Needs to be signed in to Vercel: npx vercel login
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { pick } from './sites.js'
import { liveProblems, plan } from './plan.js'

const VERCEL = 'vercel@69.10.0'
const TEAM = 'michael-drotars-projects'

const run = promisify(execFile)
const git = (...args) => run('git', args, { env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }, timeout: 120_000 })
// Windows can only start npx through a shell. None of these arguments has a space or a quote in it.
const vercel = (...args) => run('npx', ['--yes', VERCEL, ...args, '--scope', TEAM], { shell: true, timeout: 900_000, maxBuffer: 1e8 })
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
  const [{ stdout }, { deployments }] = await Promise.all([
    git('ls-remote', `https://github.com/michaeldrotar/${site.name}`, 'refs/heads/main'),
    api(`/v6/deployments?projectId=${project.id}&target=production&limit=50`),
  ])
  return { site, ...plan({ main: stdout.split('\t')[0], live: project.targets?.production, deployments, asked: names.length > 0 }) }
}

async function publish({ site, main }) {
  const folder = await mkdtemp(join(tmpdir(), `${site.name}-`))
  try {
    await git('-c', 'core.autocrlf=false', 'clone', '--quiet', '--depth', '1', `https://github.com/michaeldrotar/${site.name}`, folder)
    const { stdout } = await git('-C', folder, 'rev-parse', 'HEAD')
    main = stdout.trim()
    await vercel('deploy', '--prod', '--yes', '--archive', 'tgz', '--project', site.project, '--meta', `commit=${main}`, '--cwd', `"${folder}"`)
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 5 })
  }
  return main
}

const looks = await Promise.all(sites.map(look))
let failed = false
for (const { site, deploy, say, main } of looks) {
  if (!deploy || check) {
    console.log(`${site.name}: ${say}`)
    continue
  }
  try {
    const commit = await publish({ site, main })
    const problems = await liveProblems(site)
    console.log(`${site.name}: published ${commit.slice(0, 7)}${problems.length ? `, but ${problems.join(', and ')}` : ` and checked ${site.url}`}`)
    if (!problems.length) continue
  } catch (error) {
    const said = `${error.stdout ?? ''}${error.stderr ?? ''}` || error.message
    if (/api-deployments-free-per-day|more than 100/.test(said)) {
      console.log(`${site.name}: Vercel's daily limit is used up, so nothing more can be published for now`)
      failed = true
      break
    }
    console.log(`${site.name}: could not be published\n${said.trim().split('\n').slice(-15).join('\n')}`)
  }
  failed = true
  if (site.relay) {
    console.log('The other sites depend on this one, so they are left as they are')
    break
  }
}
process.exitCode = failed ? 1 : 0
