import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listShareMedia, resolveSharePreviewUrl } from '@/lib/api'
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

  it('plays the selected track and keeps previous disabled on the first item', async () => {
    renderPlayer()
    await screen.findByRole('heading', { name: '音乐祷宣告会' })

    fireEvent.click(screen.getByRole('button', { name: 'share.mediaPlay' }))
    expect(await screen.findByRole('button', { name: 'share.mediaPrevious' })).toHaveProperty('disabled', true)
    fireEvent.click(screen.getByRole('button', { name: /03 现场视频/ }))

    expect(await screen.findAllByText('03 现场视频')).toHaveLength(2)
    await waitFor(() => expect(resolveSharePreviewUrl).toHaveBeenCalledWith('sPlayerTok1', 't2'))
    expect(screen.getByRole('button', { name: 'share.mediaPrevious' })).toHaveProperty('disabled', false)
  })

  it('shows an empty state when the share has no media', async () => {
    vi.mocked(listShareMedia).mockResolvedValue({ items: [] })
    renderPlayer()
    expect(await screen.findByText('share.mediaEmpty')).toBeTruthy()
  })
})
