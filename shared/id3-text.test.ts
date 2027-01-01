import { describe, expect, it } from 'vitest'
import { decodeLegacyId3Bytes, repairId3Text } from './id3-text'

describe('decodeLegacyId3Bytes', () => {
  it('reads UTF-8 and GB18030 Chinese tags and leaves Latin-1 titles intact', () => {
    expect(decodeLegacyId3Bytes(new TextEncoder().encode('晴天'))).toBe('晴天')
    expect(decodeLegacyId3Bytes(Uint8Array.from([0xc7, 0xe7, 0xcc, 0xec]))).toBe('晴天')
    expect(decodeLegacyId3Bytes(Uint8Array.from(Buffer.from('Motörhead', 'latin1')))).toBe('Motörhead')
    expect(decodeLegacyId3Bytes(Uint8Array.from(Buffer.from('naïve café', 'latin1')))).toBe('naïve café')
  })
})

describe('repairId3Text', () => {
  it('turns Latin-1 mojibake back into the original Chinese tag', () => {
    expect(repairId3Text('ÇçÌì')).toBe('晴天')
    expect(repairId3Text('晴天')).toBe('晴天')
    expect(repairId3Text('Motörhead')).toBe('Motörhead')
  })
})
