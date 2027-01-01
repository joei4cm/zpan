import { describe, expect, it } from 'vitest'
import { audioSearchQuery, mergeAudioInfo } from './audio-search'

describe('audioSearchQuery', () => {
  it('prefers embedded tags and otherwise splits artist and title', () => {
    expect(audioSearchQuery('Queen - Bohemian Rhapsody.mp3')).toEqual({
      title: 'Bohemian Rhapsody',
      artist: 'Queen',
      album: undefined,
    })
    expect(audioSearchQuery('01 track.mp3', { title: '开场曲', artist: '祷诗班' })).toEqual({
      title: '开场曲',
      artist: '祷诗班',
      album: undefined,
    })
    expect(audioSearchQuery('周杰伦 - 晴天.mp3')).toEqual({
      title: '晴天',
      artist: '周杰伦',
      album: undefined,
    })
    expect(audioSearchQuery('周杰伦-晴天.mp3')).toEqual({
      title: '晴天',
      artist: '周杰伦',
      album: undefined,
    })
  })
})

describe('mergeAudioInfo', () => {
  it('lets online catalog fields replace local tags', () => {
    expect(
      mergeAudioInfo(
        { title: 'local', coverUrl: 'blob:local' },
        { title: 'Online', artist: 'Artist', album: 'Album', coverUrl: 'https://example.com/cover.jpg', lyrics: 'la' },
      ),
    ).toEqual({
      title: 'Online',
      artist: 'Artist',
      album: 'Album',
      coverUrl: 'https://example.com/cover.jpg',
      lyrics: 'la',
    })
  })
})
