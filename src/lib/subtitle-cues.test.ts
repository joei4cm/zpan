import { describe, expect, it } from 'vitest'
import { cueAt, parseSubtitleCues } from './subtitle-cues'

describe('parseSubtitleCues', () => {
  it('reads SRT and WebVTT timings', () => {
    const cues = parseSubtitleCues(`1
00:00:01,000 --> 00:00:02,500
你好

WEBVTT

00:00:03.000 --> 00:00:04.000
world
`)
    expect(cues).toEqual([
      { start: 1, end: 2.5, text: '你好' },
      { start: 3, end: 4, text: 'world' },
    ])
    expect(cueAt(cues, 1.2)).toBe('你好')
    expect(cueAt(cues, 2.8)).toBe('')
  })
})
