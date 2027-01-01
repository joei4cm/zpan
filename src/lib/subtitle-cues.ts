export interface TimedCue {
  start: number
  end: number
  text: string
}

/** Parses SRT or WebVTT into cues the share player can draw over the video. */
export function parseSubtitleCues(content: string): TimedCue[] {
  const blocks = content.replace(/^\uFEFF/, '').split(/\r?\n\r?\n/)
  const cues: TimedCue[] = []
  for (const block of blocks) {
    const lines = block.split(/\r?\n/).filter((line) => line.trim() && line.trim() !== 'WEBVTT')
    const timing = lines.find((line) => line.includes('-->'))
    if (!timing) continue
    const [startRaw, endRaw] = timing.split('-->').map((part) => part.trim().split(/\s+/)[0] ?? '')
    const start = parseTimestamp(startRaw)
    const end = parseTimestamp(endRaw)
    const text = lines
      .slice(lines.indexOf(timing) + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim()
    if (start == null || end == null || !text) continue
    cues.push({ start, end, text })
  }
  return cues
}

export function cueAt(cues: readonly TimedCue[], time: number): string {
  return cues
    .filter((cue) => time >= cue.start && time <= cue.end)
    .map((cue) => cue.text)
    .join('\n')
}

function parseTimestamp(value: string): number | null {
  const match = value.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})$/)
  if (!match) return null
  const hours = Number(match[1] ?? 0)
  const minutes = Number(match[2])
  const seconds = Number(match[3])
  const millis = Number(match[4].padEnd(3, '0'))
  return hours * 3600 + minutes * 60 + seconds + millis / 1000
}
