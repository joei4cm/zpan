import type { ShareObjectItem } from '@shared/schemas'
import { useQuery } from '@tanstack/react-query'
import { Maximize, Minimize, Music, Pause, Play, SkipBack, SkipForward, Video, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { ApiError, listShareMedia, resolveSharePreviewUrl } from '@/lib/api'
import { getPreviewType } from '@/lib/file-types'
import { cn } from '@/lib/utils'

export function ShareMediaPlaylist({
  token,
  previewOnly,
  onPasswordRequired,
}: {
  token: string
  previewOnly: boolean
  onPasswordRequired?: () => void
}) {
  const { t } = useTranslation()
  const shellRef = useRef<HTMLElement | null>(null)
  const mediaRef = useRef<HTMLMediaElement | null>(null)
  const [activeRef, setActiveRef] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)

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
  const currentIndex = Math.max(
    0,
    items.findIndex((item) => item.ref === activeRef),
  )
  const current = items[currentIndex] ?? null
  const kind = current ? getPreviewType(current.name, current.type) : 'unsupported'
  const title = current ? mediaTitle(current.name) : ''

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
        togglePlayback(mediaRef.current, setPlaying)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0
  const remaining = Math.max(0, duration - currentTime)

  function playIndex(index: number) {
    const item = items[index]
    if (!item) return
    setActiveRef(item.ref)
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
    return <div className="h-[28rem] animate-pulse rounded-3xl bg-zinc-900/80" />
  }
  if (media.isError) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{t('share.loadError')}</p>
  }
  if (items.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{t('share.mediaEmpty')}</p>
  }

  return (
    <section
      ref={shellRef}
      className="overflow-hidden rounded-3xl bg-zinc-950 text-zinc-50 shadow-[0_24px_80px_-32px_rgba(15,23,42,0.55)] ring-1 ring-black/10"
    >
      <div className="grid lg:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.85fr)]">
        <div className="flex flex-col">
          <div
            className={cn(
              'relative flex items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.08),_transparent_42%),linear-gradient(180deg,#18181b_0%,#09090b_100%)]',
              kind === 'video' ? 'aspect-video bg-black' : 'min-h-[320px] sm:min-h-[360px]',
            )}
          >
            {kind === 'video' ? (
              <video
                ref={(node) => {
                  mediaRef.current = node
                }}
                className="h-full w-full bg-black object-contain"
                playsInline
                controlsList={previewOnly ? 'nodownload noplaybackrate' : undefined}
                disablePictureInPicture={previewOnly}
                onContextMenu={previewOnly ? (event) => event.preventDefault() : undefined}
                onClick={() => togglePlayback(mediaRef.current, setPlaying)}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
                onDurationChange={(event) => setDuration(event.currentTarget.duration || 0)}
                onEnded={() => playIndex(currentIndex + 1)}
              >
                <track kind="captions" />
              </video>
            ) : (
              <>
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
                  onEnded={() => playIndex(currentIndex + 1)}
                >
                  <track kind="captions" />
                </audio>
                <div className="flex flex-col items-center gap-5 px-6 py-8 text-center sm:py-10">
                  <CoverArt name={current?.name ?? ''} kind="audio" large playing={playing} />
                  <div className="space-y-2">
                    <p className="text-[11px] tracking-[0.22em] text-white/50 uppercase">
                      {t('share.mediaNowPlaying')}
                    </p>
                    <h2 className="max-w-lg text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h2>
                    <p className="text-sm text-white/55">
                      {t('share.mediaAudio')} ·{' '}
                      {t('share.mediaPosition', { current: currentIndex + 1, total: items.length })}
                    </p>
                  </div>
                </div>
              </>
            )}
            {kind === 'video' && !playing && !grant.isPending && (
              <button
                type="button"
                className="absolute inset-0 flex items-center justify-center bg-black/25"
                onClick={() => togglePlayback(mediaRef.current, setPlaying)}
                aria-label={t('share.mediaPlay')}
              >
                <span className="flex size-16 items-center justify-center rounded-full bg-white text-zinc-950 shadow-lg">
                  <Play className="size-7 fill-current" />
                </span>
              </button>
            )}
            {grant.isPending && (
              <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/70 text-sm text-white/70">
                {t('common.loading')}
              </div>
            )}
            {grant.isError && (
              <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/80 px-6 text-center text-sm text-white/75">
                {t('share.mediaPlaybackError')}
              </div>
            )}
          </div>

          <div className="space-y-4 border-t border-white/10 px-4 py-4 sm:px-6">
            {kind === 'video' && (
              <div className="min-w-0">
                <p className="truncate text-base font-medium">{title}</p>
                <p className="text-xs text-white/50">
                  {t('share.mediaVideo')} ·{' '}
                  {t('share.mediaPosition', { current: currentIndex + 1, total: items.length })}
                </p>
              </div>
            )}
            <div className="space-y-2">
              <label className="block">
                <span className="sr-only">{timeLabel}</span>
                <input
                  type="range"
                  min={0}
                  max={duration || 0}
                  step={0.1}
                  value={Math.min(currentTime, duration || 0)}
                  onChange={(event) => seek(Number(event.target.value))}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-white [&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow"
                  style={{
                    background: `linear-gradient(to right, white ${progress}%, rgba(255,255,255,0.16) ${progress}%)`,
                  }}
                />
              </label>
              <div className="flex items-center justify-between text-xs tabular-nums text-white/55">
                <span>{formatClock(currentTime)}</span>
                <span>-{formatClock(remaining)}</span>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-1">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-10 rounded-full text-white hover:bg-white/10 hover:text-white"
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
                  className="hidden h-1 w-20 cursor-pointer appearance-none rounded-full bg-white/20 accent-white sm:block"
                />
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-10 rounded-full text-white hover:bg-white/10 hover:text-white disabled:opacity-100 disabled:text-white/30"
                  disabled={currentIndex <= 0}
                  onClick={() => playIndex(currentIndex - 1)}
                  aria-label={t('share.mediaPrevious')}
                >
                  <SkipBack className="size-4" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  className="size-14 rounded-full bg-white text-zinc-950 hover:bg-white/90"
                  onClick={() => togglePlayback(mediaRef.current, setPlaying)}
                  aria-label={playing ? t('share.mediaPause') : t('share.mediaPlay')}
                >
                  {playing ? <Pause className="size-6" /> : <Play className="size-6 fill-current" />}
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-10 rounded-full text-white hover:bg-white/10 hover:text-white disabled:opacity-100 disabled:text-white/30"
                  disabled={currentIndex >= items.length - 1}
                  onClick={() => playIndex(currentIndex + 1)}
                  aria-label={t('share.mediaNext')}
                >
                  <SkipForward className="size-4" />
                </Button>
              </div>
              <div className="flex min-w-0 items-center justify-end">
                {kind === 'video' ? (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-10 rounded-full text-white hover:bg-white/10 hover:text-white"
                    onClick={() => void toggleFullscreen()}
                    aria-label={fullscreen ? t('share.mediaExitFullscreen') : t('share.mediaFullscreen')}
                  >
                    {fullscreen ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
                  </Button>
                ) : (
                  <span className="w-10" />
                )}
              </div>
            </div>
          </div>
        </div>

        <aside className="flex max-h-[70dvh] flex-col border-t border-white/10 bg-zinc-900/80 lg:max-h-none lg:border-t-0 lg:border-l">
          <div className="flex items-center justify-between px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold">{t('share.mediaPlaylist')}</h2>
              <p className="mt-0.5 text-xs text-white/45">{t('share.mediaTracks', { count: items.length })}</p>
            </div>
            {previewOnly && (
              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-white/65">
                {t('share.previewOnly')}
              </span>
            )}
          </div>
          <ol className="min-h-0 flex-1 space-y-1 overflow-auto px-3 pb-3">
            {items.map((item, index) => (
              <li key={item.ref}>
                <MediaRow
                  item={item}
                  index={index}
                  active={item.ref === current?.ref}
                  playing={playing && item.ref === current?.ref}
                  onPlay={() => playIndex(index)}
                />
              </li>
            ))}
          </ol>
        </aside>
      </div>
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
        'flex w-full items-center gap-3 rounded-2xl px-2.5 py-2.5 text-left transition-colors hover:bg-white/5',
        active && 'bg-white/10',
      )}
    >
      <CoverArt name={item.name} kind={kind === 'video' ? 'video' : 'audio'} playing={playing} />
      <span className="min-w-0 flex-1">
        <span className={cn('block truncate text-sm font-medium', active ? 'text-white' : 'text-white/90')}>
          {mediaTitle(item.name)}
        </span>
        <span className="block text-xs text-white/45">
          {kind === 'video' ? t('share.mediaVideo') : t('share.mediaAudio')}
        </span>
      </span>
      <span className="w-5 text-right text-xs tabular-nums text-white/35">{index + 1}</span>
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
        'relative flex shrink-0 items-center justify-center overflow-hidden text-white shadow-inner',
        large ? 'size-44 rounded-[2rem] sm:size-52' : 'size-11 rounded-xl',
      )}
      style={{
        background: `linear-gradient(145deg, hsl(${hue} 48% 42%), hsl(${(hue + 36) % 360} 42% 18%))`,
      }}
    >
      <span className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.28),transparent_46%)]" />
      {playing && !large ? (
        <PlayingBars />
      ) : (
        <Icon className={large ? 'relative size-16 text-white/92' : 'relative size-4'} />
      )}
    </span>
  )
}

function PlayingBars() {
  return (
    <span className="relative flex h-3.5 items-end gap-0.5" aria-hidden="true">
      <span className="h-2 w-0.5 animate-pulse rounded-full bg-white" />
      <span className="h-3.5 w-0.5 animate-pulse rounded-full bg-white [animation-delay:120ms]" />
      <span className="h-2.5 w-0.5 animate-pulse rounded-full bg-white [animation-delay:240ms]" />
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
