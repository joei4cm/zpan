import { repairId3Text } from '@shared/id3-text'
import { openMediaInput } from '@/lib/media-pipeline/probe'

export interface MediaTags {
  title?: string
  artist?: string
  album?: string
  lyrics?: string
  coverUrl?: string
}

/** Reads ID3 / container tags from a media URL. Cover URLs must be revoked by the caller. */
export async function readMediaTags(url: string, signal?: AbortSignal): Promise<MediaTags> {
  const input = openMediaInput(url)
  try {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    const tags = await input.getMetadataTags()
    const image = tags.images?.find((item) => item.kind === 'coverFront') ?? tags.images?.[0]
    return {
      title: repairId3Text(clean(tags.title)),
      artist: repairId3Text(clean(tags.artist)),
      album: repairId3Text(clean(tags.album)),
      lyrics: repairId3Text(clean(tags.lyrics) ?? lyricsFromRaw(tags.raw)),
      coverUrl: image
        ? URL.createObjectURL(new Blob([Uint8Array.from(image.data)], { type: image.mimeType || 'image/jpeg' }))
        : undefined,
    }
  } finally {
    input.dispose()
  }
}

export interface LyricLine {
  time: number | null
  text: string
}

/** Splits plain lyrics or LRC into lines. Timed lines can follow the playhead. */
export function parseLyricLines(lyrics: string): LyricLine[] {
  return lyrics
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line): LyricLine[] => {
      const stamps = [...line.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)]
      const text = line.replace(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g, '').trim()
      if (!text) return []
      if (stamps.length === 0) return [{ time: null, text }]
      return stamps.map((stamp) => ({
        time: Number(stamp[1]) * 60 + Number(stamp[2]) + Number((stamp[3] ?? '0').padEnd(3, '0')) / 1000,
        text,
      }))
    })
}

function clean(value: string | undefined): string | undefined {
  const text = value?.trim()
  return text ? text : undefined
}

function lyricsFromRaw(raw: Record<string, unknown> | undefined): string | undefined {
  if (!raw) return undefined
  if (typeof raw.USLT === 'string') return repairId3Text(clean(raw.USLT))
  const extra = raw.TXXX
  if (extra && typeof extra === 'object' && !Array.isArray(extra)) {
    const record = extra as Record<string, unknown>
    for (const key of ['USLT', 'lyrics', 'LYRICS', 'unsyncedlyrics']) {
      if (typeof record[key] === 'string') return repairId3Text(clean(record[key]))
    }
  }
  return undefined
}
