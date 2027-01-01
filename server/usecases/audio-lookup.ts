export interface AudioLookupQuery {
  title: string
  artist?: string
  album?: string
}

export interface AudioLookupResult {
  title: string | null
  artist: string | null
  album: string | null
  coverUrl: string | null
  lyrics: string | null
}

interface ItunesSong {
  trackName?: string
  artistName?: string
  collectionName?: string
  artworkUrl100?: string
}

interface LyricHit {
  trackName?: string
  artistName?: string
  plainLyrics?: string | null
  syncedLyrics?: string | null
  instrumental?: boolean
}

const LOOKUP_HEADERS = { 'User-Agent': 'ZPan/2.10 (https://zpan.space)', Accept: 'application/json' }
const CACHE_TTL_MS = 6 * 60 * 60 * 1000
const cache = new Map<string, { expires: number; value: AudioLookupResult }>()

const EMPTY: AudioLookupResult = { title: null, artist: null, album: null, coverUrl: null, lyrics: null }

/** Looks up catalog title, cover art, and lyrics for a shared audio file. */
export async function lookupOnlineAudioInfo(
  query: AudioLookupQuery,
  fetchImpl: typeof fetch = fetch,
): Promise<AudioLookupResult> {
  const key = cacheKey(query)
  const cached = fetchImpl === fetch ? cache.get(key) : undefined
  if (cached && cached.expires > Date.now()) return cached.value

  const catalog = await searchCatalog(query, fetchImpl)
  const lyrics = await searchLyrics(
    {
      title: catalog?.trackName || query.title,
      artist: catalog?.artistName || query.artist,
      album: catalog?.collectionName || query.album,
    },
    fetchImpl,
  )
  const value: AudioLookupResult = {
    title: catalog?.trackName ?? null,
    artist: catalog?.artistName ?? null,
    album: catalog?.collectionName ?? null,
    coverUrl: catalog?.artworkUrl100 ? largerArtwork(catalog.artworkUrl100) : null,
    lyrics,
  }
  if (fetchImpl === fetch) cache.set(key, { expires: Date.now() + CACHE_TTL_MS, value })
  return value
}

async function searchCatalog(query: AudioLookupQuery, fetchImpl: typeof fetch): Promise<ItunesSong | null> {
  const term = [query.artist, query.title].filter(Boolean).join(' ')
  const countries = hasCjk(term) ? ['tw', 'hk', 'cn', undefined] : [undefined, 'tw']
  const songs: ItunesSong[] = []
  for (const country of countries) {
    const found = await searchItunes(term, country, fetchImpl)
    songs.push(...found)
    const best = pickCatalogMatch(query, songs)
    if (best && catalogScore(query, best) >= 4.2) return best
  }
  return pickCatalogMatch(query, songs)
}

async function searchItunes(term: string, country: string | undefined, fetchImpl: typeof fetch): Promise<ItunesSong[]> {
  const url = new URL('https://itunes.apple.com/search')
  url.searchParams.set('term', term)
  url.searchParams.set('entity', 'song')
  url.searchParams.set('limit', '8')
  if (country) url.searchParams.set('country', country)
  const response = await fetchJson(url, fetchImpl)
  if (!response || typeof response !== 'object') return []
  const results = (response as { results?: ItunesSong[] }).results
  return Array.isArray(results) ? results : []
}

function pickCatalogMatch(query: AudioLookupQuery, songs: ItunesSong[]): ItunesSong | null {
  let best: ItunesSong | null = null
  let bestScore = 0
  for (const song of songs) {
    const score = catalogScore(query, song)
    if (score > bestScore) {
      best = song
      bestScore = score
    }
  }
  return bestScore >= 1.6 ? best : null
}

function catalogScore(query: AudioLookupQuery, song: ItunesSong): number {
  const title = overlap(query.title, song.trackName ?? '')
  if (title < 0.5) return 0
  const artist = query.artist ? overlap(query.artist, song.artistName ?? '') : 0.5
  if (query.artist && artist < 0.34) return 0
  const album = query.album ? overlap(query.album, song.collectionName ?? '') : 0
  return title * 3 + artist * 2 + album
}

async function searchLyrics(query: AudioLookupQuery, fetchImpl: typeof fetch): Promise<string | null> {
  const exact = new URL('https://lrclib.net/api/get')
  exact.searchParams.set('track_name', query.title)
  if (query.artist) exact.searchParams.set('artist_name', query.artist)
  if (query.album) exact.searchParams.set('album_name', query.album)
  const hit = (await fetchJson(exact, fetchImpl)) as LyricHit | null
  const exactLyrics = lyricText(hit)
  if (exactLyrics) return exactLyrics

  const search = new URL('https://lrclib.net/api/search')
  search.searchParams.set('track_name', query.title)
  if (query.artist) search.searchParams.set('artist_name', query.artist)
  const hits = await fetchJson(search, fetchImpl)
  if (!Array.isArray(hits)) return null
  const matched = (hits as LyricHit[]).find((item) => lyricText(item) && titleClose(query, item))
  return lyricText(matched ?? null)
}

function lyricText(hit: LyricHit | null): string | null {
  if (!hit || hit.instrumental) return null
  return hit.syncedLyrics || hit.plainLyrics || null
}

function titleClose(query: AudioLookupQuery, hit: LyricHit): boolean {
  if (overlap(query.title, hit.trackName ?? '') < 0.5) return false
  if (query.artist && overlap(query.artist, hit.artistName ?? '') < 0.34) return false
  return true
}

async function fetchJson(url: URL, fetchImpl: typeof fetch): Promise<unknown> {
  try {
    const response = await fetchImpl(url, { headers: LOOKUP_HEADERS, signal: AbortSignal.timeout(4500) })
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  }
}

function largerArtwork(url: string): string {
  return url.replace(/\/\d+x\d+bb\./, '/600x600bb.')
}

function hasCjk(value: string): boolean {
  return /[\u3400-\u9fff]/.test(value)
}

function cacheKey(query: AudioLookupQuery): string {
  return [query.artist ?? '', query.title, query.album ?? ''].join('\u0001').toLowerCase()
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[\s\-_.·・'’"()（）[\]【】]/g, '')
}

function overlap(leftValue: string, rightValue: string): number {
  const left = normalize(leftValue)
  const right = normalize(rightValue)
  if (!left || !right) return 0
  if (left === right) return 1
  if (left.includes(right) || right.includes(left)) return 0.86
  const counts = new Map<string, number>()
  for (const char of left) counts.set(char, (counts.get(char) ?? 0) + 1)
  let hit = 0
  for (const char of right) {
    const count = counts.get(char) ?? 0
    if (count > 0) {
      hit += 1
      counts.set(char, count - 1)
    }
  }
  return hit / Math.max(left.length, right.length)
}

export function emptyAudioLookup(): AudioLookupResult {
  return { ...EMPTY }
}
