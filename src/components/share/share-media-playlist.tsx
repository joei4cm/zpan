import type { ShareObjectItem } from '@shared/schemas'
import { useQuery } from '@tanstack/react-query'
import {
  Maximize,
  MicVocal,
  Minimize,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { ApiError, listShareMedia, lookupShareAudio, resolveSharePreviewUrl } from '@/lib/api'
import { audioSearchQuery, mergeAudioInfo } from '@/lib/audio-search'
import { getPreviewType } from '@/lib/file-types'
import { type MediaTags, parseLyricLines, readMediaTags } from '@/lib/media-tags'
import type { ShareAudioTrack } from '@/lib/share-video-tracks'
import { cn } from '@/lib/utils'
import { ShareVideoStage } from './share-video-stage'

export function ShareMediaPlaylist({
  token,
  title,
  previewOnly,
  onPasswordRequired,
}: {
  token: string
  title: string
  previewOnly: boolean
  onPasswordRequired?: () => void
}) {
  const { t } = useTranslation()
  const shellRef = useRef<HTMLElement | null>(null)
  const mediaRef = useRef<HTMLMediaElement | null>(null)
  const [queue, setQueue] = useState<ShareObjectItem[] | null>(null)
  const [activeRef, setActiveRef] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [shuffled, setShuffled] = useState(false)
  const [repeatMode, setRepeatMode] = useState<'order' | 'all' | 'one'>('order')
  const shouldPlayRef = useRef(false)
  const [tagsByRef, setTagsByRef] = useState<Record<string, MediaTags>>({})
  const [showLyrics, setShowLyrics] = useState(false)
  const [audioTracks, setAudioTracks] = useState<ShareAudioTrack[]>([])
  const [audioTrackId, setAudioTrackId] = useState<number | null>(null)
  const [subtitles, setSubtitles] = useState<Array<{ id: string; label: string }>>([])
  const [subtitleId, setSubtitleId] = useState<string | null>(null)
  const loadedTrackRef = useRef<string | null>(null)
  const [playback, setPlayback] = useState<{ ref: string; url: string } | null>(null)
  const [lookupPending, setLookupPending] = useState(false)

  const media = useQuery({
    queryKey: ['share-media', token],
    queryFn: async () => {
      try {
        return await listShareMedia(token)
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) onPasswordRequired?.()
        throw error
      }
    },
    retry: false,
  })

  const items = media.data?.items ?? []
  const playQueue = queue ?? items
  const currentIndex = playQueue.findIndex((item) => item.ref === activeRef)
  const current = currentIndex >= 0 ? playQueue[currentIndex] : null
  const kind = current ? getPreviewType(current.name, current.type) : 'unsupported'
  const currentTags = current ? tagsByRef[current.ref] : undefined
  const currentTitle = currentTags?.title || (current ? mediaTitle(current.name) : '')
  const albumCover = items.map((item) => tagsByRef[item.ref]?.coverUrl).find(Boolean)
  const playbackUrl = playback && playback.ref === current?.ref ? playback.url : null

  const grant = useQuery({
    queryKey: ['share-preview', token, current?.ref],
    queryFn: () => resolveSharePreviewUrl(token, current!.ref),
    enabled: !!current,
    retry: false,
    staleTime: 50 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

  useEffect(() => {
    if (!current?.ref) return
    setPlaying(false)
    setCurrentTime(0)
    setDuration(0)
    setAudioTrackId(null)
    setSubtitleId(null)
    setAudioTracks([])
    setSubtitles([])
    setPlayback(null)
    loadedTrackRef.current = null
    mediaRef.current?.pause()
  }, [current?.ref])

  useEffect(() => {
    if (!current?.ref || !grant.data) return
    setPlayback({ ref: current.ref, url: grant.data })
  }, [current?.ref, grant.data])

  useEffect(() => {
    if (!current || getPreviewType(current.name, current.type) !== 'audio') return
    const controller = new AbortController()
    setLookupPending(true)
    void lookupShareAudio(token, { ...audioSearchQuery(current.name), ref: current.ref })
      .catch(() => null)
      .then((online) => {
        if (controller.signal.aborted) return
        setTagsByRef((loaded) => ({ ...loaded, [current.ref]: mergeAudioInfo(loaded[current.ref] ?? {}, online) }))
        setLookupPending(false)
      })
    return () => {
      controller.abort()
      setLookupPending(false)
    }
  }, [current, token])

  useEffect(() => {
    const audioItems = items.filter((item) => getPreviewType(item.name, item.type) === 'audio')
    if (audioItems.length === 0) return
    const controller = new AbortController()
    void (async () => {
      for (const item of audioItems) {
        if (controller.signal.aborted) return
        if (item.ref === current?.ref) continue
        const online = await lookupShareAudio(token, { ...audioSearchQuery(item.name), ref: item.ref }).catch(
          () => null,
        )
        if (controller.signal.aborted) return
        setTagsByRef((loaded) => ({ ...loaded, [item.ref]: mergeAudioInfo(loaded[item.ref] ?? {}, online) }))
      }
    })()
    return () => controller.abort()
  }, [current?.ref, items, token])

  useEffect(() => {
    if (!playbackUrl || !current || getPreviewType(current.name, current.type) !== 'audio') return
    const controller = new AbortController()
    void readMediaTags(playbackUrl, controller.signal)
      .catch(() => ({}))
      .then((local) => {
        if (controller.signal.aborted) return
        setTagsByRef((loaded) => ({
          ...loaded,
          [current.ref]: mergeAudioInfo(local, onlineFromTags(loaded[current.ref])),
        }))
      })
    return () => controller.abort()
  }, [current, playbackUrl])

  useEffect(() => {
    if (kind === 'video') return
    const node = mediaRef.current
    if (!node || !playbackUrl || !current) return
    const sameTrack = loadedTrackRef.current === current.ref && node.getAttribute('src') === playbackUrl
    if (sameTrack) return
    const resumeAt = sameTrack ? node.currentTime : 0
    const resumePlaying = shouldPlayRef.current || !sameTrack || !node.paused
    shouldPlayRef.current = false
    loadedTrackRef.current = current.ref
    node.src = playbackUrl
    const restore = () => {
      if (resumeAt > 0) node.currentTime = resumeAt
      if (resumePlaying) {
        void node.play().then(
          () => setPlaying(true),
          () => setPlaying(false),
        )
      }
    }
    if (node.readyState >= 1) restore()
    else node.addEventListener('loadedmetadata', restore, { once: true })
  }, [current, kind, playbackUrl])

  useEffect(() => {
    const node = mediaRef.current
    if (!node || !grant.data || kind === 'unsupported') return
    node.volume = volume
    node.muted = muted
  }, [grant.data, kind, muted, volume])

  useEffect(() => {
    function onFullscreen() {
      setFullscreen(document.fullscreenElement === shellRef.current)
    }
    document.addEventListener('fullscreenchange', onFullscreen)
    return () => document.removeEventListener('fullscreenchange', onFullscreen)
  }, [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target
      if (target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (event.code === 'Space') {
        event.preventDefault()
        if (!activeRef && playQueue[0]) {
          setActiveRef(playQueue[0].ref)
          return
        }
        togglePlayback(mediaRef.current, setPlaying)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeRef, playQueue])

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0
  const remaining = Math.max(0, duration - currentTime)

  function startQueue(nextQueue: ShareObjectItem[], startRef?: string) {
    setQueue(nextQueue)
    setActiveRef(startRef ?? nextQueue[0]?.ref ?? null)
  }

  function playAll() {
    if (current) {
      togglePlayback(mediaRef.current, setPlaying)
      return
    }
    shouldPlayRef.current = true
    setShuffled(false)
    startQueue(items)
  }

  function playShuffled() {
    shouldPlayRef.current = true
    const next = shuffleItems(items)
    setShuffled(true)
    setRepeatMode((mode) => (mode === 'one' ? 'all' : mode))
    startQueue(next)
  }

  function toggleShuffle() {
    if (shuffled) {
      setShuffled(false)
      setQueue(null)
      return
    }
    const rest = shuffleItems(items.filter((item) => item.ref !== current?.ref))
    setQueue(current ? [current, ...rest] : shuffleItems(items))
    setShuffled(true)
    if (repeatMode === 'one') setRepeatMode('all')
  }

  function cycleRepeatMode() {
    setRepeatMode((mode) => (mode === 'order' ? 'all' : mode === 'all' ? 'one' : 'order'))
  }

  function playItem(item: ShareObjectItem) {
    if (item.ref === activeRef) {
      togglePlayback(mediaRef.current, setPlaying)
      return
    }
    shouldPlayRef.current = true
    setActiveRef(item.ref)
  }

  function playOffset(offset: number, auto = false) {
    if (!current || playQueue.length === 0) return
    if (auto && repeatMode === 'one') {
      const node = mediaRef.current
      if (!node) return
      node.currentTime = 0
      void node.play().then(
        () => setPlaying(true),
        () => setPlaying(false),
      )
      return
    }
    let nextIndex = currentIndex + offset
    if (nextIndex < 0 || nextIndex >= playQueue.length) {
      const wrap = !auto || repeatMode === 'all' || shuffled
      if (!wrap || playQueue.length < 2) {
        setPlaying(false)
        return
      }
      nextIndex = (nextIndex + playQueue.length) % playQueue.length
    }
    const next = playQueue[nextIndex]
    if (!next) return
    shouldPlayRef.current = true
    if (next.ref === current.ref) {
      const node = mediaRef.current
      if (!node) return
      node.currentTime = 0
      void node.play().then(
        () => setPlaying(true),
        () => setPlaying(false),
      )
      return
    }
    setActiveRef(next.ref)
  }

  function seek(next: number) {
    if (mediaRef.current) mediaRef.current.currentTime = next
    setCurrentTime(next)
  }

  function changeVolume(next: number) {
    const clamped = Math.min(1, Math.max(0, next))
    setVolume(clamped)
    setMuted(clamped === 0)
    if (mediaRef.current) {
      mediaRef.current.volume = clamped
      mediaRef.current.muted = clamped === 0
    }
  }

  function toggleMute() {
    const next = !muted
    setMuted(next)
    if (mediaRef.current) mediaRef.current.muted = next
  }

  async function toggleFullscreen() {
    const node = shellRef.current
    if (!node) return
    if (document.fullscreenElement === node) await document.exitFullscreen()
    else await node.requestFullscreen()
  }

  const timeLabel = useMemo(() => `${formatClock(currentTime)} / ${formatClock(duration)}`, [currentTime, duration])

  if (media.isPending) {
    return <div className="h-[28rem] animate-pulse rounded-3xl bg-muted/50" />
  }
  if (media.isError) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{t('share.loadError')}</p>
  }
  if (items.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{t('share.mediaEmpty')}</p>
  }

  return (
    <section ref={shellRef} className="overflow-hidden rounded-3xl border bg-background shadow-sm">
      <div className="relative overflow-hidden bg-[radial-gradient(circle_at_top_left,rgba(37,99,235,0.16),transparent_42%),linear-gradient(180deg,rgba(244,244,245,0.9),transparent)] px-5 py-6 sm:px-8 sm:py-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end">
          <CoverArt name={title} kind="audio" large coverUrl={albumCover} />
          <div className="min-w-0 flex-1 space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-medium tracking-[0.18em] text-muted-foreground uppercase">
                {t('share.mediaPlaylist')}
              </p>
              <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h2>
              <p className="text-sm text-muted-foreground">{t('share.mediaTracks', { count: items.length })}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" className="h-11 rounded-full px-5" onClick={playAll}>
                {playing ? <Pause className="size-4 fill-current" /> : <Play className="size-4 fill-current" />}
                {playing ? t('share.mediaPause') : t('share.mediaPlay')}
              </Button>
              <Button type="button" variant="outline" className="h-11 rounded-full px-5" onClick={playShuffled}>
                <Shuffle className="size-4" />
                {t('share.mediaShuffle')}
              </Button>
              {previewOnly && (
                <span className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground">
                  {t('share.previewOnly')}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {kind === 'video' && current && playbackUrl && (
        <ShareVideoStage
          token={token}
          url={playbackUrl}
          filename={current.name}
          previewOnly={previewOnly}
          audioTrackId={audioTrackId}
          subtitleId={subtitleId}
          mediaRef={mediaRef}
          onAudioTracks={setAudioTracks}
          onSubtitles={setSubtitles}
          onDefaultSubtitle={setSubtitleId}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTime={setCurrentTime}
          onDuration={setDuration}
          onEnded={() => playOffset(1, true)}
        />
      )}

      {kind !== 'video' && (
        <audio
          ref={(node) => {
            mediaRef.current = node
          }}
          controlsList={previewOnly ? 'nodownload' : undefined}
          onContextMenu={previewOnly ? (event) => event.preventDefault() : undefined}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
          onDurationChange={(event) => setDuration(event.currentTarget.duration || 0)}
          onEnded={() => playOffset(1, true)}
        >
          <track kind="captions" />
        </audio>
      )}

      <ol className="divide-y">
        {items.map((item, index) => (
          <li key={item.ref}>
            <MediaRow
              item={item}
              tags={tagsByRef[item.ref]}
              index={index}
              active={item.ref === current?.ref}
              playing={playing && item.ref === current?.ref}
              onPlay={() => playItem(item)}
            />
          </li>
        ))}
      </ol>

      {current && <div className={showLyrics && kind === 'audio' ? 'h-80' : 'h-44'} aria-hidden="true" />}
      {current && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 px-4 py-3 shadow-[0_-8px_30px_rgba(15,23,42,0.08)] backdrop-blur sm:px-5">
          {showLyrics &&
            kind === 'audio' &&
            (currentTags?.lyrics ? (
              <LyricPanel lyrics={currentTags.lyrics} currentTime={currentTime} />
            ) : (
              <p className="mx-auto mb-3 max-w-[1180px] text-center text-sm text-muted-foreground">
                {lookupPending ? t('share.mediaLyricsLoading') : t('share.mediaLyricsEmpty')}
              </p>
            ))}
          <div className="mx-auto mb-2 flex max-w-[1180px] flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <CoverArt
                name={current.name}
                kind={kind === 'video' ? 'video' : 'audio'}
                playing={playing}
                coverUrl={currentTags?.coverUrl}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{currentTitle}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {currentTags?.artist || (kind === 'video' ? t('share.mediaVideo') : t('share.mediaAudio'))}
                  {currentTags?.album ? ` · ${currentTags.album}` : ''}
                  {shuffled ? ` · ${t('share.mediaShuffle')}` : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-center gap-1 sm:ml-auto">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-9 rounded-full"
                onClick={toggleMute}
                aria-label={muted || volume === 0 ? t('share.mediaUnmute') : t('share.mediaMute')}
              >
                {muted || volume === 0 ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
              </Button>
              {kind === 'audio' && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className={cn('size-9 rounded-full', showLyrics && 'bg-primary/10 text-primary')}
                  onClick={() => setShowLyrics((open) => !open)}
                  aria-label={t('share.mediaLyrics')}
                  aria-pressed={showLyrics}
                >
                  <MicVocal className="size-4" />
                </Button>
              )}
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={muted ? 0 : volume}
                onChange={(event) => changeVolume(Number(event.target.value))}
                aria-label={t('share.mediaVolume')}
                className="hidden h-1.5 w-16 cursor-pointer appearance-none rounded-full accent-primary sm:block"
                style={{
                  background: `linear-gradient(to right, var(--color-primary) ${(muted ? 0 : volume) * 100}%, var(--color-muted) ${(muted ? 0 : volume) * 100}%)`,
                }}
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className={cn('size-9 rounded-full', shuffled && 'bg-primary/10 text-primary')}
                onClick={toggleShuffle}
                aria-label={t('share.mediaShuffle')}
                aria-pressed={shuffled}
              >
                <Shuffle className="size-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-9 rounded-full"
                disabled={playQueue.length < 2}
                onClick={() => playOffset(-1)}
                aria-label={t('share.mediaPrevious')}
              >
                <SkipBack className="size-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                className="size-11 rounded-full"
                onClick={() => togglePlayback(mediaRef.current, setPlaying)}
                aria-label={playing ? t('share.mediaPause') : t('share.mediaPlay')}
              >
                {playing ? <Pause className="size-5" /> : <Play className="size-5 fill-current" />}
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-9 rounded-full"
                disabled={playQueue.length < 2}
                onClick={() => playOffset(1)}
                aria-label={t('share.mediaNext')}
              >
                <SkipForward className="size-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className={cn('size-9 rounded-full', repeatMode !== 'order' && 'bg-primary/10 text-primary')}
                onClick={cycleRepeatMode}
                aria-label={t(
                  repeatMode === 'one'
                    ? 'share.mediaRepeatOne'
                    : repeatMode === 'all'
                      ? 'share.mediaRepeatAll'
                      : 'share.mediaRepeatOff',
                )}
              >
                {repeatMode === 'one' ? <Repeat1 className="size-4" /> : <Repeat className="size-4" />}
              </Button>
              {kind === 'video' && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-9 rounded-full"
                  onClick={() => void toggleFullscreen()}
                  aria-label={fullscreen ? t('share.mediaExitFullscreen') : t('share.mediaFullscreen')}
                >
                  {fullscreen ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
                </Button>
              )}
            </div>
          </div>
          {(audioTracks.length > 1 || subtitles.length > 0) && (
            <div className="mx-auto mb-2 flex max-w-[1180px] flex-wrap items-center gap-2">
              {audioTracks.length > 1 && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  {t('share.mediaAudioTrack')}
                  <select
                    className="h-8 rounded-md border bg-background px-2 text-foreground"
                    value={audioTrackId ?? audioTracks.find((track) => track.isDefault)?.id ?? audioTracks[0]?.id}
                    onChange={(event) => setAudioTrackId(Number(event.target.value))}
                  >
                    {audioTracks.map((track) => (
                      <option key={track.id} value={track.id}>
                        {track.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {subtitles.length > 0 && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  {t('share.mediaSubtitles')}
                  <select
                    className="h-8 rounded-md border bg-background px-2 text-foreground"
                    value={subtitleId ?? ''}
                    onChange={(event) => setSubtitleId(event.target.value || null)}
                  >
                    <option value="">{t('share.mediaSubtitlesOff')}</option>
                    {subtitles.map((track) => (
                      <option key={track.id} value={track.id}>
                        {track.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}
          <label className="mx-auto block max-w-[1180px]">
            <span className="sr-only">{timeLabel}</span>
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.1}
              value={Math.min(currentTime, duration || 0)}
              onChange={(event) => seek(Number(event.target.value))}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-muted accent-primary"
              style={{
                background: `linear-gradient(to right, var(--color-primary) ${progress}%, var(--color-muted) ${progress}%)`,
              }}
            />
          </label>
          <div className="mx-auto mt-1 flex max-w-[1180px] items-center justify-between text-[11px] tabular-nums text-muted-foreground">
            <span>{formatClock(currentTime)}</span>
            <span>-{formatClock(remaining)}</span>
          </div>
          {grant.isError && <p className="mt-2 text-xs text-destructive">{t('share.mediaPlaybackError')}</p>}
        </div>
      )}
    </section>
  )
}

function MediaRow({
  item,
  tags,
  index,
  active,
  playing,
  onPlay,
}: {
  item: ShareObjectItem
  tags?: MediaTags
  index: number
  active: boolean
  playing: boolean
  onPlay: () => void
}) {
  const { t } = useTranslation()
  const kind = getPreviewType(item.name, item.type)
  return (
    <button
      type="button"
      onClick={onPlay}
      className={cn(
        'flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/70 sm:px-5',
        active && 'bg-primary/5',
      )}
    >
      <span className="flex w-6 shrink-0 items-center justify-center text-sm tabular-nums text-muted-foreground">
        {playing ? <PlayingBars /> : index + 1}
      </span>
      <CoverArt name={item.name} kind={kind === 'video' ? 'video' : 'audio'} coverUrl={tags?.coverUrl} />
      <span className="min-w-0 flex-1">
        <span className={cn('block truncate text-sm font-medium', active && 'text-primary')}>
          {tags?.title || mediaTitle(item.name)}
        </span>
        <span className="block text-xs text-muted-foreground">
          {tags?.artist || (kind === 'video' ? t('share.mediaVideo') : t('share.mediaAudio'))}
        </span>
      </span>
    </button>
  )
}

function LyricPanel({ lyrics, currentTime }: { lyrics: string; currentTime: number }) {
  const lines = parseLyricLines(lyrics)
  const activeIndex = lines.reduce(
    (found, line, index) => (line.time != null && line.time <= currentTime ? index : found),
    -1,
  )
  return (
    <div className="mx-auto mb-3 max-h-48 max-w-[1180px] overflow-auto px-5 text-center text-sm leading-7">
      {lines.map((line, index) => (
        <p
          key={`${line.time ?? 'plain'}-${line.text}`}
          className={index === activeIndex ? 'font-medium text-primary' : 'text-muted-foreground'}
        >
          {line.text}
        </p>
      ))}
    </div>
  )
}

function CoverArt({
  name,
  kind,
  large = false,
  playing = false,
  coverUrl,
}: {
  name: string
  kind: 'audio' | 'video'
  large?: boolean
  playing?: boolean
  coverUrl?: string
}) {
  return (
    <span
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden bg-[#efeae2] shadow-[0_12px_28px_rgba(41,37,36,0.14)] ring-1 ring-black/5 dark:bg-[#1c1917] dark:ring-white/10',
        large ? 'size-40 rounded-[1.35rem] sm:size-48' : 'size-11 rounded-[0.7rem] shadow-sm',
      )}
    >
      {coverUrl ? (
        <img src={coverUrl} alt={name} className="absolute inset-0 size-full object-cover" />
      ) : kind === 'video' ? (
        <VideoPlaceholder large={large} playing={playing} />
      ) : (
        <AudioPlaceholder large={large} playing={playing && !large} />
      )}
    </span>
  )
}

function AudioPlaceholder({ large, playing }: { large: boolean; playing: boolean }) {
  return (
    <span className="relative flex size-full items-center justify-center" aria-hidden="true">
      <span className="absolute inset-[12%] rounded-full bg-[#2a2724] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]" />
      <span className="absolute inset-[22%] rounded-full border border-white/10" />
      <span className="absolute inset-[32%] rounded-full border border-white/10" />
      <span className="absolute inset-[42%] rounded-full bg-[#d7c4a3]" />
      <span className="absolute size-[8%] rounded-full bg-[#2a2724]" />
      {playing ? (
        <PlayingBars tone="light" />
      ) : (
        <Music className={cn('relative text-[#3f3428]', large ? 'size-7' : 'size-3')} />
      )}
    </span>
  )
}

function VideoPlaceholder({ large, playing }: { large: boolean; playing: boolean }) {
  return (
    <span
      className="relative flex size-full items-center justify-center bg-[#e7edf2] dark:bg-[#17202a]"
      aria-hidden="true"
    >
      {playing && !large ? (
        <PlayingBars />
      ) : (
        <Video className={large ? 'size-12 text-slate-500' : 'size-4 text-slate-500'} />
      )}
    </span>
  )
}

function PlayingBars({ tone = 'primary' }: { tone?: 'primary' | 'light' }) {
  const bar = tone === 'light' ? 'bg-[#f7f1e6]' : 'bg-primary'
  return (
    <span className="relative z-10 flex h-3.5 items-end gap-0.5" aria-hidden="true">
      <span className={cn('h-2 w-0.5 animate-pulse rounded-full', bar)} />
      <span className={cn('h-3.5 w-0.5 animate-pulse rounded-full [animation-delay:120ms]', bar)} />
      <span className={cn('h-2.5 w-0.5 animate-pulse rounded-full [animation-delay:240ms]', bar)} />
    </span>
  )
}

function onlineFromTags(tags: MediaTags | undefined) {
  if (!tags) return null
  return {
    title: tags.title ?? null,
    artist: tags.artist ?? null,
    album: tags.album ?? null,
    coverUrl: tags.coverUrl ?? null,
    lyrics: tags.lyrics ?? null,
  }
}

function togglePlayback(node: HTMLMediaElement | null, setPlaying: (playing: boolean) => void) {
  if (!node) return
  if (node.paused) {
    void node.play().then(
      () => setPlaying(true),
      () => setPlaying(false),
    )
  } else {
    node.pause()
    setPlaying(false)
  }
}

function shuffleItems(items: ShareObjectItem[]): ShareObjectItem[] {
  const next = [...items]
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1))
    const current = next[index]!
    next[index] = next[swap]!
    next[swap] = current
  }
  return next
}

export function mediaTitle(name: string): string {
  return name.replace(/\.[a-z0-9]{1,8}$/i, '') || name
}

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const whole = Math.floor(seconds)
  const mins = Math.floor(whole / 60)
  const secs = whole % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}
