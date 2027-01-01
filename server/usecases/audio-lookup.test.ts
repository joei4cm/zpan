import { describe, expect, it, vi } from 'vitest'
import { lookupOnlineAudioInfo } from './audio-lookup'

describe('lookupOnlineAudioInfo', () => {
  it('returns catalog metadata, a larger cover, and synced lyrics', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('itunes.apple.com')) {
        return Response.json({
          results: [
            {
              trackName: 'Bohemian Rhapsody',
              artistName: 'Queen',
              collectionName: 'A Night at the Opera',
              artworkUrl100: 'https://example.com/100x100bb.jpg',
            },
          ],
        })
      }
      if (url.includes('/api/get')) {
        return Response.json({
          trackName: 'Bohemian Rhapsody',
          artistName: 'Queen',
          syncedLyrics: '[00:01.00]Is this the real life?',
          plainLyrics: 'Is this the real life?',
        })
      }
      return Response.json([])
    }) as unknown as typeof fetch

    await expect(lookupOnlineAudioInfo({ title: 'Bohemian Rhapsody', artist: 'Queen' }, fetchImpl)).resolves.toEqual({
      title: 'Bohemian Rhapsody',
      artist: 'Queen',
      album: 'A Night at the Opera',
      coverUrl: 'https://example.com/600x600bb.jpg',
      lyrics: '[00:01.00]Is this the real life?',
    })
  })

  it('prefers the matching Chinese catalog hit over an unrelated cover version', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('itunes.apple.com') && !url.includes('country=tw')) {
        return Response.json({
          results: [
            {
              trackName: 'Sunny Day (Piano Version)',
              artistName: 'CIP Music',
              collectionName: 'Jay Chou Piano Collection',
              artworkUrl100: 'https://example.com/piano/100x100bb.jpg',
            },
          ],
        })
      }
      if (url.includes('itunes.apple.com')) {
        return Response.json({
          results: [
            {
              trackName: '晴天',
              artistName: '周杰倫',
              collectionName: '葉惠美',
              artworkUrl100: 'https://example.com/sunny/100x100bb.jpg',
            },
          ],
        })
      }
      return new Response('missing', { status: 404 })
    }) as unknown as typeof fetch

    await expect(lookupOnlineAudioInfo({ title: '晴天', artist: '周杰伦' }, fetchImpl)).resolves.toMatchObject({
      title: '晴天',
      artist: '周杰倫',
      album: '葉惠美',
      coverUrl: 'https://example.com/sunny/600x600bb.jpg',
    })
  })

  it('returns empty fields when the catalog is unavailable', async () => {
    const fetchImpl = vi.fn(async () => new Response('nope', { status: 503 })) as unknown as typeof fetch
    await expect(lookupOnlineAudioInfo({ title: 'Unknown' }, fetchImpl)).resolves.toEqual({
      title: null,
      artist: null,
      album: null,
      coverUrl: null,
      lyrics: null,
    })
  })
})
