import { describe, expect, it } from 'vitest'
import { parseLyricLines } from './media-tags'

describe('parseLyricLines', () => {
  it('keeps plain lyric lines', () => {
    expect(parseLyricLines('第一行\n\n第二行')).toEqual([
      { time: null, text: '第一行' },
      { time: null, text: '第二行' },
    ])
  })

  it('reads LRC timestamps', () => {
    expect(parseLyricLines('[00:12.50]hello\n[01:02]world')).toEqual([
      { time: 12.5, text: 'hello' },
      { time: 62, text: 'world' },
    ])
  })
})
