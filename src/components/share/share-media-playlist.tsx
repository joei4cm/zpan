import type { ShareObjectItem } from '@shared/schemas'
import { useQuery } from '@tanstack/react-query'
import {
  Maximize,
  Minimize,
  Music,
  Pause,
  Play,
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
import { ApiError, listShareMedia, resolveSharePreviewUrl } from '@/lib/api'
import { getPreviewType } from '@/lib/file-types'
import { cn } from '@/lib/utils'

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
  const currentTitle = current ? mediaTitle(current.name) : ''

  const grant = useQuery({
    queryKey: ['share-preview', token, current?.ref],
    queryFn: () => resolveSharePreviewUrl(token, current!.ref),
    enabled: !!current,
    retry: false,
  })

  useEffect(() => {
    if (!current?.ref) return
    setPlaying(false)
    setCurrentTime(0)
    setDuration(0)
  }, [current?.ref])

  useEffect(() => {
    const node = mediaRef.current
    if (!node || !grant.data) return
    node.src = grant.data
    void node.play().then(
      () => setPlaying(true),
      () => setPlaying(false),
    )
  }, [grant.data])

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
    setShuffled(false)
    startQueue(items)
  }

  function playShuffled() {
    const next = shuffleItems(items)
    setShuffled(true)
    startQueue(next)
  }

  function playItem(item: ShareObjectItem) {
    if (item.ref === activeRef) {
      togglePlayback(mediaRef.current, setPlaying)
      return
    }
    setActiveRef(item.ref)
  }

  function playOffset(offset: number) {
    const next = playQueue[currentIndex + offset]
    if (next) setActiveRef(next.ref)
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
          <CoverArt name={title} kind="audio" large />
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

      {kind === 'video' && current && (
        <div className="relative bg-black">
          <video
            ref={(node) => {
              mediaRef.current = node
            }}
            className="aspect-video w-full bg-black object-contain"
            playsInline
            controlsList={previewOnly ? 'nodownload noplaybackrate' : undefined}
            disablePictureInPicture={previewOnly}
            onContextMenu={previewOnly ? (event) => event.preventDefault() : undefined}
            onClick={() => togglePlayback(mediaRef.current, setPlaying)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
            onDurationChange={(event) => setDuration(event.currentTarget.duration || 0)}
            onEnded={() => playOffset(1)}
          >
            <track kind="captions" />
          </video>
          {grant.isPending && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-sm text-white/80">
              {t('common.loading')}
            </div>
          )}
        </div>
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
          onEnded={() => playOffset(1)}
        >
          <track kind="captions" />
        </audio>
      )}

      <ol className="divide-y">
        {items.map((item, index) => (
          <li key={item.ref}>
            <MediaRow
              item={item}
              index={index}
              active={item.ref === current?.ref}
              playing={playing && item.ref === current?.ref}
              onPlay={() => playItem(item)}
            />
          </li>
        ))}
      </ol>

      {current && (
        <div className="sticky bottom-0 border-t bg-background/95 px-4 py-3 backdrop-blur sm:px-5">
          <div className="mb-2 flex items-center gap-3">
            <CoverArt name={current.name} kind={kind === 'video' ? 'video' : 'audio'} playing={playing} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{currentTitle}</p>
              <p className="truncate text-xs text-muted-foreground">
                {kind === 'video' ? t('share.mediaVideo') : t('share.mediaAudio')}
                {shuffled ? ` · ${t('share.mediaShuffle')}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-1">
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
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={muted ? 0 : volume}
                onChange={(event) => changeVolume(Number(event.target.value))}
                aria-label={t('share.mediaVolume')}
                className="hidden h-1.5 w-16 cursor-pointer appearance-none rounded-full bg-muted accent-primary sm:block"
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-9 rounded-full"
                disabled={currentIndex <= 0}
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
                disabled={currentIndex >= playQueue.length - 1}
                onClick={() => playOffset(1)}
                aria-label={t('share.mediaNext')}
              >
                <SkipForward className="size-4" />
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
          <label className="block">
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
          <div className="mt-1 flex items-center justify-between text-[11px] tabular-nums text-muted-foreground">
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
  index,
  active,
  playing,
  onPlay,
}: {
  item: ShareObjectItem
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
      <CoverArt name={item.name} kind={kind === 'video' ? 'video' : 'audio'} />
      <span className="min-w-0 flex-1">
        <span className={cn('block truncate text-sm font-medium', active && 'text-primary')}>
          {mediaTitle(item.name)}
        </span>
        <span className="block text-xs text-muted-foreground">
          {kind === 'video' ? t('share.mediaVideo') : t('share.mediaAudio')}
        </span>
      </span>
    </button>
  )
}

function CoverArt({
  name,
  kind,
  large = false,
  playing = false,
}: {
  name: string
  kind: 'audio' | 'video'
  large?: boolean
  playing?: boolean
}) {
  const hue = coverHue(name)
  const Icon = kind === 'video' ? Video : Music
  return (
    <span
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden text-white shadow-md',
        large ? 'size-40 rounded-[1.75rem] sm:size-48' : 'size-11 rounded-xl',
      )}
      style={{
        background: `linear-gradient(145deg, hsl(${hue} 48% 46%), hsl(${(hue + 36) % 360} 42% 22%))`,
      }}
    >
      <span className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.28),transparent_46%)]" />
      {playing && !large ? (
        <PlayingBars />
      ) : (
        <Icon className={large ? 'relative size-14 text-white/92' : 'relative size-4'} />
      )}
    </span>
  )
}

function PlayingBars() {
  return (
    <span className="relative flex h-3.5 items-end gap-0.5" aria-hidden="true">
      <span className="h-2 w-0.5 animate-pulse rounded-full bg-primary" />
      <span className="h-3.5 w-0.5 animate-pulse rounded-full bg-primary [animation-delay:120ms]" />
      <span className="h-2.5 w-0.5 animate-pulse rounded-full bg-primary [animation-delay:240ms]" />
    </span>
  )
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

function coverHue(name: string): number {
  let hash = 0
  for (const char of name) hash = (hash * 33 + char.charCodeAt(0)) >>> 0
  return hash % 360
}

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const whole = Math.floor(seconds)
  const mins = Math.floor(whole / 60)
  const secs = whole % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}
