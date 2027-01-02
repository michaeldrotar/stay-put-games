// Gives a game on this computer its own copy of this site's shared files, so that trying or testing it never asks the
// live site. README.md explains how a game adds it.
import { readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const LIVE = /https:\/\/www\.stayputgames\.com(?![\w.-])/g
const PUBLIC = fileURLToPath(new URL('../public', import.meta.url))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.m4a': 'audio/mp4' }
// How long each holiday lasts here. The live site asks its store.
const DAYS = { 'new-year': { before: 2, after: 2 }, valentines: { before: 2, after: 0 }, 'st-patricks': { before: 2, after: 0 }, easter: { before: 7, after: 1 }, perseids: { before: 2, after: 2 }, halloween: { before: 14, after: 1 }, thanksgiving: { before: 3, after: 3 }, christmas: { before: 24, after: 1 } }

async function fileAt(path) {
  for (const name of [path, `${path}.html`, join(path, 'index.html')]) {
    const file = join(PUBLIC, name)
    if (file.startsWith(PUBLIC) && (await stat(file).catch(() => null))?.isFile()) return file
  }
}

let started
/** Serves this site's files on a free port, once for each process, and gives the address. It never keeps a process running. */
export const serve = () => started ??= new Promise((resolve, reject) => {
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost'), headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache' }
    if (pathname === '/api/holidays') return response.writeHead(200, { ...headers, 'Content-Type': 'application/json' }).end(JSON.stringify(DAYS))
    const file = await fileAt(pathname)
    if (!file) return response.writeHead(404, headers).end()
    response.writeHead(200, { ...headers, 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file))
  })
  server.once('error', reject)
  // Not plain localhost, which has sign-in and holidays ask for more servers on this computer.
  server.listen(0, '127.0.0.1', () => resolve(`http://studio.localhost:${server.address().port}`))
  server.unref()
})

/** A Vite plugin that swaps the live site's address for the local one in the development server, and in what Playwright's tests build. */
export function studio() {
  let address
  const swap = text => address ? text.replace(LIVE, address) : text
  return {
    name: 'stay-put-studio',
    enforce: 'pre',
    async config(_, { command, isPreview }) {
      // Playwright numbers its workers. Vitest has a development server too, but opens no pages.
      const local = process.env.TEST_WORKER_INDEX || (command === 'serve' && !process.env.VITEST)
      if (local && !isPreview) address = await serve()
    },
    transform: code => address && code.search(LIVE) >= 0 ? { code: swap(code), map: null } : undefined,
    transformIndexHtml: { order: 'post', handler: swap },
  }
}
