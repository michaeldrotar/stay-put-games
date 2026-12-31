// Puts a video's or still's version in its address, so that browsers can keep it for good and still get a new one at once.
export const MEDIA = 'https://media.stayputgames.workers.dev'
const ADDRESS = new RegExp(`(${MEDIA.replaceAll('.', '\\.')}/[a-z-]+/demo\\.(?:mp4|jpg))(?:\\?v=(\\w+))?`, 'g')

/** The version of each file that `text` mentions. A file that can't be reached has none. */
async function versions(text, get) {
  const files = [...new Set([...text.matchAll(ADDRESS)].map(([, file]) => file))]
  return new Map(await Promise.all(files.map(async (file) => {
    const response = await get(file, { method: 'HEAD' }).catch(() => null)
    return [file, response?.ok ? response.headers.get('ETag')?.match(/\w+/)[0] : undefined]
  })))
}

/** `text` with the current version in the address of every video and still. */
export async function stamp(text, get = fetch) {
  const current = await versions(text, get)
  return text.replace(ADDRESS, (address, file) => (current.get(file) ? `${file}?v=${current.get(file)}` : address))
}

/** Whether a video or still in `text` has a newer version than its address says, or an address without one. */
export async function outdated(text, get = fetch) {
  const current = await versions(text, get)
  return [...text.matchAll(ADDRESS)].some(([, file, version]) => current.get(file) && version !== current.get(file))
}
