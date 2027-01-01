import { decodeLegacyId3Bytes } from '../../shared/id3-text'

export interface EmbeddedAudioTags {
  title?: string
  artist?: string
  album?: string
  lyrics?: string
  coverUrl?: string
}

const MAX_COVER_BYTES = 400_000

/** Reads ID3 title, artist, album, lyrics, and cover from the start of an audio file. */
export function readEmbeddedAudioTags(bytes: Uint8Array): EmbeddedAudioTags {
  if (bytes.length >= 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return readId3v2(bytes)
  return readId3v1(bytes)
}

function readId3v2(bytes: Uint8Array): EmbeddedAudioTags {
  const version = bytes[3] ?? 0
  const flags = bytes[5] ?? 0
  const tagSize = syncSafe(bytes.subarray(6, 10))
  const end = Math.min(bytes.length, 10 + tagSize)
  let body = bytes.subarray(10, end)
  if (flags & 0x80) body = deunsync(body)
  const tags: EmbeddedAudioTags = {}
  let offset = 0
  while (offset + 10 <= body.length) {
    const id = String.fromCharCode(body[offset]!, body[offset + 1]!, body[offset + 2]!, body[offset + 3]!)
    if (!/^[A-Z0-9]{4}$/.test(id)) break
    const size =
      version === 4 ? syncSafe(body.subarray(offset + 4, offset + 8)) : u32(body.subarray(offset + 4, offset + 8))
    const start = offset + 10
    const stop = start + size
    if (size <= 0 || stop > body.length) break
    const frame = body.subarray(start, stop)
    if (id === 'TIT2') tags.title = decodeText(frame)
    else if (id === 'TPE1') tags.artist = decodeText(frame)
    else if (id === 'TALB') tags.album = decodeText(frame)
    else if (id === 'USLT' && !tags.lyrics) tags.lyrics = decodeLyrics(frame)
    else if (id === 'APIC' && !tags.coverUrl) tags.coverUrl = decodeCover(frame)
    offset = stop
  }
  return tags
}

function readId3v1(bytes: Uint8Array): EmbeddedAudioTags {
  if (bytes.length < 128) return {}
  const tag = bytes.subarray(bytes.length - 128)
  if (tag[0] !== 0x54 || tag[1] !== 0x41 || tag[2] !== 0x47) return {}
  return {
    title: clean(decodeLegacyId3Bytes(tag.subarray(3, 33))),
    artist: clean(decodeLegacyId3Bytes(tag.subarray(33, 63))),
    album: clean(decodeLegacyId3Bytes(tag.subarray(63, 93))),
  }
}

function decodeText(frame: Uint8Array): string | undefined {
  if (frame.length < 2) return undefined
  return clean(decodeString(frame[0]!, frame.subarray(1)))
}

function decodeLyrics(frame: Uint8Array): string | undefined {
  if (frame.length < 5) return undefined
  const encoding = frame[0]!
  let offset = 4
  offset = skipTerminated(frame, offset, encoding)
  return clean(decodeString(encoding, frame.subarray(offset)))
}

function decodeCover(frame: Uint8Array): string | undefined {
  if (frame.length < 4) return undefined
  const encoding = frame[0]!
  let offset = 1
  const mimeEnd = frame.indexOf(0, offset)
  if (mimeEnd < 0) return undefined
  const mime = String.fromCharCode(...frame.subarray(offset, mimeEnd)) || 'image/jpeg'
  offset = mimeEnd + 2
  offset = skipTerminated(frame, offset, encoding)
  const image = frame.subarray(offset)
  if (image.length === 0 || image.length > MAX_COVER_BYTES) return undefined
  return `data:${mime};base64,${base64(image)}`
}

function decodeString(encoding: number, bytes: Uint8Array): string | undefined {
  if (encoding === 1 || encoding === 2) {
    const start = bytes[0] === 0xff && bytes[1] === 0xfe ? 2 : bytes[0] === 0xfe && bytes[1] === 0xff ? 2 : 0
    const little = encoding === 1 && !(bytes[0] === 0xfe && bytes[1] === 0xff)
    const units: number[] = []
    for (let index = start; index + 1 < bytes.length; index += 2) {
      units.push(little ? bytes[index]! | (bytes[index + 1]! << 8) : (bytes[index]! << 8) | bytes[index + 1]!)
    }
    return String.fromCharCode(...units)
  }
  if (encoding === 3) return new TextDecoder().decode(bytes)
  return decodeLegacyId3Bytes(bytes)
}

function skipTerminated(bytes: Uint8Array, offset: number, encoding: number): number {
  if (encoding === 1 || encoding === 2) {
    for (let index = offset; index + 1 < bytes.length; index += 2) {
      if (bytes[index] === 0 && bytes[index + 1] === 0) return index + 2
    }
    return bytes.length
  }
  const end = bytes.indexOf(0, offset)
  return end < 0 ? bytes.length : end + 1
}

function deunsync(bytes: Uint8Array): Uint8Array {
  const out: number[] = []
  for (let index = 0; index < bytes.length; index += 1) {
    out.push(bytes[index]!)
    if (bytes[index] === 0xff && bytes[index + 1] === 0x00) index += 1
  }
  return Uint8Array.from(out)
}

function syncSafe(bytes: Uint8Array): number {
  return ((bytes[0]! & 0x7f) << 21) | ((bytes[1]! & 0x7f) << 14) | ((bytes[2]! & 0x7f) << 7) | (bytes[3]! & 0x7f)
}

function u32(bytes: Uint8Array): number {
  return ((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0
}

function clean(value: string | undefined): string | undefined {
  const text = value?.replace(/\0/g, '').trim()
  return text ? text : undefined
}

function base64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}
