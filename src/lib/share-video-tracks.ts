import { listShareObjects, resolveSharePreviewUrl } from '@/lib/api'
import { openMediaInput, readMediaFacts } from '@/lib/media-pipeline/probe'
import { parseSubtitleCues, type TimedCue } from '@/lib/subtitle-cues'
import { loadSubtitleSources, type SidecarSubtitle, type SubtitleSource, streamEmbeddedCues } from '@/lib/subtitles'
import { languageLabel, normalizeLanguage } from '@/lib/subtitles/language'
import { matchSidecarSubtitle } from '@/lib/subtitles/sidecar'

export interface ShareAudioTrack {
  id: number
  label: string
  language: string | null
  isDefault: boolean
}

export async function listShareAudioTracks(url: string, uiLanguage: string): Promise<ShareAudioTrack[]> {
  const input = openMediaInput(url)
  try {
    const facts = await readMediaFacts(input)
    if (!facts) return []
    const tracks = await input.getAudioTracks()
    return Promise.all(
      tracks.map(async (track, index) => {
        const language = normalizeLanguage(await track.getLanguageCode())
        const name = await track.getName()
        const disposition = await track.getDisposition()
        return {
          id: track.id,
          label: name || (language && languageLabel(language, uiLanguage)) || `#${index + 1}`,
          language,
          isDefault: disposition.default,
        }
      }),
    )
  } finally {
    input.dispose()
  }
}

export async function findShareSidecars(token: string, videoName: string): Promise<SidecarSubtitle[]> {
  const files = await listShareFiles(token).catch(() => [])
  const matches = files.flatMap((file) => {
    const match = matchSidecarSubtitle(videoName, file.name)
    return match ? [{ file, match }] : []
  })
  const resolved = await Promise.allSettled(
    matches.map(async ({ file, match }) => ({
      name: file.name,
      url: await resolveSharePreviewUrl(token, file.ref),
      format: match.format,
      tag: match.tag,
    })),
  )
  return resolved.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
}

export async function loadShareSubtitles(options: {
  token: string
  videoUrl: string
  videoName: string
  uiLanguage: string
  signal: AbortSignal
}): Promise<SubtitleSource[]> {
  const sidecars = await findShareSidecars(options.token, options.videoName)
  return loadSubtitleSources({
    videoUrl: options.videoUrl,
    videoName: options.videoName,
    sidecars,
    uiLanguage: options.uiLanguage,
    signal: options.signal,
  })
}

export async function cuesForSubtitle(
  source: SubtitleSource,
  currentTime: () => number,
  signal: AbortSignal,
  onCue: (cue: TimedCue) => void,
): Promise<TimedCue[]> {
  if (source.kind === 'file') return parseSubtitleCues(source.content)
  const cues: TimedCue[] = []
  await streamEmbeddedCues({
    file: source.file,
    track: source.track,
    currentTime,
    signal,
    onCue: (cue) => {
      cues.push(cue)
      onCue(cue)
    },
  })
  return cues
}

async function listShareFiles(token: string): Promise<Array<{ ref: string; name: string }>> {
  const files: Array<{ ref: string; name: string }> = []
  const queue = ['']
  while (queue.length > 0) {
    const parent = queue.shift() ?? ''
    let pageToken: string | undefined
    do {
      const page = await listShareObjects(token, parent, pageToken, 100)
      for (const item of page.items) {
        if (item.isFolder) queue.push(parent ? `${parent}/${item.name}` : item.name)
        else files.push({ ref: item.ref, name: item.name })
      }
      pageToken = page.nextPageToken ?? undefined
    } while (pageToken)
  }
  return files
}
