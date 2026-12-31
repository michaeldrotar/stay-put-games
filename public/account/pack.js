// Makes a save small enough to send while the page closes, and gives it back in the store. It's LZW: whatever was there before is only pointed to.
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_' // 6 bits each

// The nth code can point to any byte and to what each code before it added, so that sets how many bits it takes.
const width = n => 32 - Math.clz32(255 + n)

export function pack(text) {
  const longer = new Map()
  let code, codes = 0, held = 0, bits = 0, packed = ''
  const add = () => {
    const more = width(codes++)
    held = held << more | code
    for (bits += more; bits >= 6; held &= (1 << bits) - 1) packed += LETTERS[held >> (bits -= 6)]
  }
  for (const byte of new TextEncoder().encode(text)) {
    const key = code * 256 + byte
    if (code === undefined) code = byte
    else if (longer.has(key)) code = longer.get(key)
    else {
      add()
      longer.set(key, 255 + codes)
      code = byte
    }
  }
  if (code !== undefined) add()
  return bits ? packed + LETTERS[held << (6 - bits)] : packed
}

// Gives null for something that `pack` didn't make, or that is over `most` bytes.
export function unpack(packed, most) {
  const parts = Array.from({ length: 256 }, (_, byte) => String.fromCharCode(byte))
  let last, codes = 0, held = 0, bits = 0, bytes = ''
  for (const letter of packed) {
    const value = LETTERS.indexOf(letter), more = width(codes)
    if (value < 0) return null
    held = held << 6 | value
    bits += 6
    if (bits < more) continue
    const code = held >> (bits -= more), part = parts[code] ?? (last !== undefined && code === parts.length ? last + last[0] : null)
    if (part === null || bytes.length + part.length > most) return null
    held &= (1 << bits) - 1
    codes++
    bytes += part
    if (last !== undefined) parts.push(last + part[0])
    last = part
  }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bytes, byte => byte.charCodeAt(0))) } catch { return null }
}
