import type { MediaTags } from '@/lib/media-tags'

/** Builds an online catalog query from embedded tags, or from an "Artist - Title" filename. */
export function audioSearchQuery(
  filename: string,
  tags: MediaTags = {},
): { title: string; artist?: string; album?: string } {
  const base = filename.replace(/\.[a-z0-9]{1,8}$/i, '').replace(/^\d+[\s._-]+/, '') || filename
  const split = base.split(/\s*[-–—]\s*/)
  const title = tags.title || (split.length > 1 ? split.slice(1).join(' - ') : base)
  const artist = tags.artist || (split.length > 1 ? split[0] : undefined)
  return { title, artist, album: tags.album }
}

export function mergeAudioInfo(
  local: MediaTags,
  online: {
    title: string | null
    artist: string | null
    album: string | null
    coverUrl: string | null
    lyrics: string | null
  } | null,
): MediaTags {
  return {
    title: online?.title || local.title,
    artist: online?.artist || local.artist,
    album: online?.album || local.album,
    lyrics: online?.lyrics || local.lyrics,
    coverUrl: online?.coverUrl || local.coverUrl,
  }
}
