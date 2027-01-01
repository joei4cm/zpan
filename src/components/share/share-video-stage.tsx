import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { type PreparedPlayback, preparePlayback } from '@/lib/media-pipeline'
import {
  cuesForSubtitle,
  listShareAudioTracks,
  loadShareSubtitles,
  type ShareAudioTrack,
} from '@/lib/share-video-tracks'
import { cueAt, type TimedCue } from '@/lib/subtitle-cues'
import type { SubtitleSource } from '@/lib/subtitles'

export function ShareVideoStage({
  token,
  url,
  filename,
  previewOnly,
  audioTrackId,
  subtitleId,
  mediaRef,
  onAudioTracks,
  onSubtitles,
  onDefaultSubtitle,
  onPlay,
  onPause,
  onTime,
  onDuration,
  onEnded,
}: {
  token: string
  url: string
  filename: string
  previewOnly: boolean
  audioTrackId: number | null
  subtitleId: string | null
  mediaRef: { current: HTMLMediaElement | null }
  onAudioTracks: (tracks: ShareAudioTrack[]) => void
  onSubtitles: (tracks: Array<{ id: string; label: string }>) => void
  onDefaultSubtitle: (id: string) => void
  onPlay: () => void
  onPause: () => void
  onTime: (time: number) => void
  onDuration: (duration: number) => void
  onEnded: () => void
}) {
  const { t, i18n } = useTranslation()
  const uiLanguage = i18n?.language ?? 'zh'
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const resumeRef = useRef({ time: 0, playing: true })
  const shouldPlayRef = useRef(true)
  const [cueText, setCueText] = useState('')
  const [sources, setSources] = useState<SubtitleSource[]>([])
  const cuesRef = useRef<TimedCue[]>([])

  useEffect(() => {
    shouldPlayRef.current = url.length > 0
    resumeRef.current = { time: 0, playing: true }
  }, [url])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    let cancelled = false
    let prepared: PreparedPlayback | null = null
    const resume = resumeRef.current

    void (async () => {
      try {
        const tracks = await listShareAudioTracks(url, uiLanguage)
        if (!cancelled) onAudioTracks(tracks)
        prepared = await preparePlayback(url, () => {}, audioTrackId == null ? undefined : { audioTrackId })
        if (cancelled) {
          prepared.dispose()
          return
        }
        if (prepared.kind === 'unsupported') {
          video.src = url
        } else if (prepared.kind === 'mse') {
          prepared.stream.attach(video)
        } else {
          video.src = url
        }
        const restore = () => {
          if (resume.time > 0) video.currentTime = resume.time
          if (shouldPlayRef.current) void video.play().catch(() => {})
        }
        if (video.readyState >= 1) restore()
        else video.addEventListener('loadeddata', restore, { once: true })
      } catch {
        if (!cancelled) video.src = url
      }
    })()

    return () => {
      cancelled = true
      resumeRef.current = { time: video.currentTime || resumeRef.current.time, playing: shouldPlayRef.current }
      prepared?.dispose()
    }
  }, [audioTrackId, onAudioTracks, uiLanguage, url])

  const subtitleIdRef = useRef(subtitleId)
  subtitleIdRef.current = subtitleId

  useEffect(() => {
    const controller = new AbortController()
    void loadShareSubtitles({
      token,
      videoUrl: url,
      videoName: filename,
      uiLanguage,
      signal: controller.signal,
    })
      .then((loaded) => {
        if (controller.signal.aborted) return
        setSources(loaded)
        onSubtitles(loaded.map((source) => ({ id: source.id, label: source.label })))
        const preferred = loaded.find((source) => source.isDefault) ?? loaded[0] ?? null
        if (preferred && subtitleIdRef.current == null) onDefaultSubtitle(preferred.id)
      })
      .catch(() => {
        if (!controller.signal.aborted) onSubtitles([])
      })
    return () => controller.abort()
    // Default selection is reported once per video URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filename, onDefaultSubtitle, onSubtitles, token, uiLanguage, url])

  useEffect(() => {
    const source = sources.find((item) => item.id === subtitleId)
    cuesRef.current = []
    setCueText('')
    if (!source) return
    const controller = new AbortController()
    void cuesForSubtitle(
      source,
      () => videoRef.current?.currentTime ?? 0,
      controller.signal,
      (cue) => {
        cuesRef.current = [...cuesRef.current, cue]
        setCueText(cueAt(cuesRef.current, videoRef.current?.currentTime ?? 0))
      },
    ).then((cues) => {
      if (!controller.signal.aborted) cuesRef.current = cues
    })
    return () => controller.abort()
  }, [sources, subtitleId])

  return (
    <div className="relative bg-black">
      <video
        ref={(node) => {
          videoRef.current = node
          mediaRef.current = node
        }}
        className="aspect-video w-full bg-black object-contain"
        playsInline
        crossOrigin="anonymous"
        controlsList={previewOnly ? 'nodownload noplaybackrate' : undefined}
        disablePictureInPicture={previewOnly}
        onContextMenu={previewOnly ? (event) => event.preventDefault() : undefined}
        onPlay={() => {
          shouldPlayRef.current = true
          onPlay()
        }}
        onPause={() => {
          shouldPlayRef.current = false
          onPause()
        }}
        onTimeUpdate={(event) => {
          const time = event.currentTarget.currentTime
          onTime(time)
          setCueText(cueAt(cuesRef.current, time))
        }}
        onDurationChange={(event) => onDuration(event.currentTarget.duration || 0)}
        onEnded={onEnded}
      >
        <track kind="captions" />
      </video>
      {cueText && (
        <p className="pointer-events-none absolute inset-x-4 bottom-4 text-center text-base font-medium text-white drop-shadow">
          {cueText}
        </p>
      )}
      <span className="sr-only">{t('share.mediaVideo')}</span>
    </div>
  )
}
