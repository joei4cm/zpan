import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listShareMedia, lookupShareAudio, resolveSharePreviewUrl } from '@/lib/api'
import { mediaTitle, ShareMediaPlaylist } from './share-media-playlist'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, string | number>) => (values ? `${key}:${JSON.stringify(values)}` : key),
    i18n: { language: 'zh' },
  }),
}))

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  listShareMedia: vi.fn(),
  lookupShareAudio: vi.fn(),
  resolveSharePreviewUrl: vi.fn(),
}))

vi.mock('./share-video-stage', () => ({
  ShareVideoStage: () => <div>video-stage</div>,
}))

const items = [
  { ref: 't1', name: '01 开场.wav', type: 'audio/wav', size: 1200, isFolder: false },
  { ref: 't2', name: '03 现场视频.mp4', type: 'video/mp4', size: 5400, isFolder: false },
]

beforeEach(() => {
  vi.mocked(listShareMedia).mockResolvedValue({ items })
  vi.mocked(lookupShareAudio).mockResolvedValue({
    title: null,
    artist: null,
    album: null,
    coverUrl: null,
    lyrics: null,
  })
  vi.mocked(resolveSharePreviewUrl).mockImplementation(async (_token, ref) => `https://media.test/${ref}`)
  Object.defineProperty(HTMLMediaElement.prototype, 'play', {
    configurable: true,
    value: vi.fn().mockResolvedValue(undefined),
  })
  Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
    configurable: true,
    value: vi.fn(),
  })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('share media playlist', () => {
  function renderPlayer() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return render(
      <QueryClientProvider client={queryClient}>
        <ShareMediaPlaylist token="sPlayerTok1" title="音乐祷宣告会" previewOnly onPasswordRequired={() => {}} />
      </QueryClientProvider>,
    )
  }

  it('strips file extensions from displayed track titles', () => {
    expect(mediaTitle('01 开场.wav')).toBe('01 开场')
    expect(mediaTitle('README')).toBe('README')
  })

  it('shows an Apple Music style playlist and waits for Play', async () => {
    renderPlayer()

    expect(await screen.findByRole('heading', { name: '音乐祷宣告会' })).toBeTruthy()
    expect(screen.getByText('share.mediaPlaylist')).toBeTruthy()
    expect(screen.getByRole('button', { name: /01 开场/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /03 现场视频/ })).toBeTruthy()
    expect(screen.queryByText('01 开场.wav')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'share.mediaPlay' }))
    await waitFor(() => expect(resolveSharePreviewUrl).toHaveBeenCalledWith('sPlayerTok1', 't1'))
  })

  it('skips to the next track from the playback controls', async () => {
    renderPlayer()
    await screen.findByRole('heading', { name: '音乐祷宣告会' })

    fireEvent.click(screen.getByRole('button', { name: 'share.mediaPlay' }))
    expect(await screen.findByRole('button', { name: 'share.mediaNext' })).toHaveProperty('disabled', false)
    fireEvent.click(screen.getByRole('button', { name: 'share.mediaNext' }))

    expect(await screen.findAllByText('03 现场视频')).toHaveLength(2)
    await waitFor(() => expect(resolveSharePreviewUrl).toHaveBeenCalledWith('sPlayerTok1', 't2'))
    fireEvent.click(screen.getByRole('button', { name: 'share.mediaPrevious' }))
    expect(await screen.findAllByText('01 开场')).toHaveLength(2)
  })

  it('cycles repeat mode and toggles shuffle from the control bar', async () => {
    renderPlayer()
    await screen.findByRole('heading', { name: '音乐祷宣告会' })
    fireEvent.click(screen.getByRole('button', { name: 'share.mediaPlay' }))

    fireEvent.click(await screen.findByRole('button', { name: 'share.mediaRepeatOff' }))
    expect(screen.getByRole('button', { name: 'share.mediaRepeatAll' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'share.mediaRepeatAll' }))
    expect(screen.getByRole('button', { name: 'share.mediaRepeatOne' })).toBeTruthy()
    const shuffleButtons = screen.getAllByRole('button', { name: 'share.mediaShuffle' })
    fireEvent.click(shuffleButtons[shuffleButtons.length - 1]!)
    expect(shuffleButtons[shuffleButtons.length - 1]).toHaveProperty('ariaPressed', 'true')
  })

  it('loads the newly selected song instead of keeping the previous audio source', async () => {
    vi.mocked(listShareMedia).mockResolvedValue({
      items: [
        { ref: 't1', name: 'First Song.wav', type: 'audio/wav', size: 1200, isFolder: false },
        { ref: 't2', name: 'Second Song.wav', type: 'audio/wav', size: 1200, isFolder: false },
      ],
    })
    renderPlayer()
    await screen.findByRole('heading', { name: '音乐祷宣告会' })

    fireEvent.click(screen.getByRole('button', { name: /First Song/ }))
    await waitFor(() => expect(document.querySelector('audio')?.getAttribute('src')).toBe('https://media.test/t1'))
    fireEvent.click(screen.getByRole('button', { name: /Second Song/ }))
    await waitFor(() => expect(document.querySelector('audio')?.getAttribute('src')).toBe('https://media.test/t2'))
    expect(screen.getAllByText('Second Song').length).toBeGreaterThan(0)
  })

  it('shows the online song title, artist, and cover', async () => {
    vi.mocked(lookupShareAudio).mockResolvedValue({
      title: '晴天',
      artist: '周杰伦',
      album: '叶惠美',
      coverUrl: 'https://example.com/sunny.jpg',
      lyrics: '[00:12.00]故事的小黄花',
    })
    renderPlayer()
    expect(await screen.findByRole('button', { name: /晴天/ })).toBeTruthy()
    expect(screen.getAllByText('周杰伦').length).toBeGreaterThan(0)
    expect(document.querySelector('img[src="https://example.com/sunny.jpg"]')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /晴天/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'share.mediaLyrics' }))
    expect(await screen.findByText('故事的小黄花')).toBeTruthy()
  })

  it('shows an empty state when the share has no media', async () => {
    vi.mocked(listShareMedia).mockResolvedValue({ items: [] })
    renderPlayer()
    expect(await screen.findByText('share.mediaEmpty')).toBeTruthy()
  })
})
