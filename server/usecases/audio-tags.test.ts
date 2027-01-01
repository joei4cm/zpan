import { describe, expect, it } from 'vitest'
import { readEmbeddedAudioTags } from './audio-tags'

function id3(frames: Array<{ id: string; data: Uint8Array }>): Uint8Array {
  const body = frames.flatMap((frame) => {
    const size = frame.data.length
    return [
      ...frame.id.split('').map((char) => char.charCodeAt(0)),
      (size >>> 24) & 0xff,
      (size >>> 16) & 0xff,
      (size >>> 8) & 0xff,
      size & 0xff,
      0,
      0,
      ...frame.data,
    ]
  })
  const size = body.length
  return Uint8Array.from([
    0x49,
    0x44,
    0x33,
    3,
    0,
    0,
    (size >>> 21) & 0x7f,
    (size >>> 14) & 0x7f,
    (size >>> 7) & 0x7f,
    size & 0x7f,
    ...body,
  ])
}

function textFrame(value: string): Uint8Array {
  return Uint8Array.from([3, ...new TextEncoder().encode(value)])
}

describe('readEmbeddedAudioTags', () => {
  it('reads ID3 title, artist, album, and unsynced lyrics', () => {
    const lyrics = Uint8Array.from([3, 0x65, 0x6e, 0x67, 0, ...new TextEncoder().encode('故事的小黄花')])
    const bytes = id3([
      { id: 'TIT2', data: textFrame('晴天') },
      { id: 'TPE1', data: textFrame('周杰伦') },
      { id: 'TALB', data: textFrame('叶惠美') },
      { id: 'USLT', data: lyrics },
    ])
    expect(readEmbeddedAudioTags(bytes)).toEqual({
      title: '晴天',
      artist: '周杰伦',
      album: '叶惠美',
      lyrics: '故事的小黄花',
    })
  })

  it('decodes GBK text stored in an ID3 Latin-1 frame', () => {
    const bytes = id3([{ id: 'TIT2', data: Uint8Array.from([0, 0xc7, 0xe7, 0xcc, 0xec]) }])
    expect(readEmbeddedAudioTags(bytes).title).toBe('晴天')
  })
})
