/** Serves this site's files on a free port, once for each process, and gives the address. It never keeps a process running. */
export function serve(): Promise<string>

/** A Vite plugin that swaps the live site's address for the local one in the development server, and in what Playwright's tests build. */
export function studio(): {
  name: string
  enforce: 'pre'
  config(config: unknown, env: { command: string, isPreview?: boolean }): Promise<void>
  transform(code: string): { code: string, map: null } | undefined
  transformIndexHtml: { order: 'post', handler(html: string): string }
}
