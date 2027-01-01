const CJK = /[\u3400-\u9fff]/

/** Decodes ID3 text that was stored as UTF-8, GB18030, or Latin-1 without a reliable encoding flag. */
export function decodeLegacyId3Bytes(bytes: Uint8Array): string {
  const body = trimNuls(bytes)
  if (body.length === 0) return ''
  if (body.every((byte) => byte < 0x80)) return ascii(body)

  const utf8 = decode(body, 'utf-8')
  if (utf8 && [...utf8].some((char) => char.charCodeAt(0) > 0x7f)) return utf8

  const highBytes = body.filter((byte) => byte >= 0x80).length
  const gbk = decode(body, 'gb18030')
  if (gbk && highBytes >= 2 && CJK.test(gbk)) return gbk

  return latin1(body)
}

/** Repairs a tag that was decoded as Latin-1 even though the bytes were UTF-8 or GB18030. */
export function repairId3Text(value: string | undefined): string | undefined {
  const text = value?.trim()
  if (!text) return undefined
  if ([...text].some((char) => char.charCodeAt(0) > 0xff)) return text
  if (![...text].some((char) => char.charCodeAt(0) > 0x7f)) return text
  const bytes = Uint8Array.from(text, (char) => char.charCodeAt(0))
  const repaired = decodeLegacyId3Bytes(bytes).trim()
  return repaired || text
}

function decode(bytes: Uint8Array, encoding: string): string | null {
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes).replace(/\0/g, '').trim()
  } catch {
    return null
  }
}

function trimNuls(bytes: Uint8Array): Uint8Array {
  let end = bytes.length
  while (end > 0 && bytes[end - 1] === 0) end -= 1
  return bytes.subarray(0, end)
}

function ascii(bytes: Uint8Array): string {
  return String.fromCharCode(...bytes)
}

function latin1(bytes: Uint8Array): string {
  return String.fromCharCode(...bytes)
}
