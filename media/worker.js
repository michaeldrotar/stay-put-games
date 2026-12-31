// Serves the games' demo videos and stills from the R2 bucket. Cloudflare's free plan stops it after
// 100,000 requests a day, so it can't read the bucket more often than R2 allows for free.
const FILE = /^\/([a-z-]+\/demo\.(?:mp4|jpg))$/

export default {
  async fetch(request, { MEDIA }) {
    const headers = new Headers({ 'Access-Control-Allow-Origin': '*', 'Accept-Ranges': 'bytes' })
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers })
    const { pathname, searchParams } = new URL(request.url)
    const [, key] = pathname.match(FILE) ?? []
    let file = null
    try {
      if (key) file = request.method === 'HEAD' ? await MEDIA.head(key) : await MEDIA.get(key, { range: request.headers, onlyIf: request.headers })
    } catch {
      return new Response(null, { status: 416, headers })
    }
    if (!file) return new Response(null, { status: 404, headers })
    file.writeHttpMetadata(headers)
    headers.set('ETag', file.httpEtag)
    // An address with the current version never gets anything else. Without one, browsers ask each time whether theirs is still current.
    const lasting = file.httpEtag === `"${searchParams.get('v')}"`
    headers.set('Cache-Control', lasting ? 'public, max-age=31536000, immutable' : 'no-cache')
    if (request.method === 'HEAD') {
      headers.set('Content-Length', file.size)
      return new Response(null, { headers })
    }
    if (!file.body) return new Response(null, { status: 304, headers })
    if (!request.headers.has('Range')) return new Response(file.body, { headers })
    const { offset = 0, length = file.size - offset } = file.range
    headers.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${file.size}`)
    return new Response(file.body, { status: 206, headers })
  },
}
