import { readFile, writeFile, mkdir } from 'fs/promises'
import path from 'path'
import process from 'process'
import { fileURLToPath } from 'url'

// Writes the channel's newest uploads to Frontend/data/videos.json using the
// public YouTube RSS feed (no API key). Runs in CI because browsers can't read
// the feed directly (CORS). Only rewrites the file when the video list changed.
const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const dataFile = process.env.VIDEOS_JSON_PATH
  ? path.resolve(process.env.VIDEOS_JSON_PATH)
  : path.resolve(scriptDir, '..', 'Frontend', 'data', 'videos.json')

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
  Cookie: 'CONSENT=YES+1; SOCS=CAI'
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// YouTube answers GitHub runners with 429 when too many watch pages are requested in a row.
// Retry with backoff (honouring Retry-After) before giving up on a request.
async function fetchRetry(url, init, attempts = 4) {
  let lastError
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const res = await fetch(url, init)
      if (res.ok || (res.status < 500 && res.status !== 429)) return res
      lastError = new Error(`${res.status} ${res.statusText}`)
      const retryAfter = Number(res.headers.get('retry-after'))
      if (attempt < attempts) await sleep(Math.min(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 3000 * 2 ** (attempt - 1), 60000))
    } catch (error) {
      lastError = error
      if (attempt < attempts) await sleep(3000 * 2 ** (attempt - 1))
    }
  }
  throw lastError
}

async function resolveChannelId() {
  const id = process.env.YOUTUBE_CHANNEL_ID?.trim()
  if (id) return id

  let url = process.env.YOUTUBE_CHANNEL_URL?.trim()
  if (!url) throw new Error('Define YOUTUBE_CHANNEL_ID or YOUTUBE_CHANNEL_URL.')
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`

  const res = await fetchRetry(url, { headers: HEADERS })
  if (!res.ok) throw new Error(`Channel page failed: ${res.status}`)
  const html = await res.text()
  const match =
    /type="application\/rss\+xml"[^>]*channel_id=(UC[\w-]{22})/.exec(html) ||
    /"(?:channelId|externalId)"\s*:\s*"(UC[\w-]{22})"/.exec(html)
  if (!match) throw new Error('Could not find the channel id on the channel page. Set YOUTUBE_CHANNEL_ID instead.')
  return match[1]
}

const decode = (s) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")

export function parseFeed(xml) {
  const videos = []
  for (const entry of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const body = entry[1]
    const id = /<yt:videoId>([\w-]{11})<\/yt:videoId>/.exec(body)?.[1]
    const title = /<title>([\s\S]*?)<\/title>/.exec(body)?.[1]
    const published = /<published>([^<]+)<\/published>/.exec(body)?.[1]
    if (id) videos.push({ id, title: title ? decode(title.trim()) : undefined, published })
  }
  // Newest first, whatever order the feed used.
  return videos.sort((a, b) => String(b.published).localeCompare(String(a.published)))
}

function parsePlayerResponse(html, id) {
  const marker = 'ytInitialPlayerResponse ='
  const markerIndex = html.indexOf(marker)
  const start = html.indexOf('{', markerIndex + marker.length)
  if (markerIndex < 0 || start < 0) {
    throw new Error(`Could not find YouTube player metadata for video ${id}.`)
  }

  let depth = 0
  let inString = false
  let escaped = false
  let end = start
  for (; end < html.length; end += 1) {
    const char = html[end]
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') inString = true
    else if (char === '{') depth += 1
    else if (char === '}' && --depth === 0) break
  }
  if (depth !== 0) throw new Error(`YouTube player metadata was incomplete for video ${id}.`)

  const player = JSON.parse(html.slice(start, end + 1))
  if (player.videoDetails?.videoId !== id) {
    throw new Error(`YouTube returned mismatched player metadata for video ${id}.`)
  }
  return player
}

async function is16By9Video(id) {
  const res = await fetchRetry(`https://www.youtube.com/watch?v=${id}`, { headers: HEADERS })
  if (!res.ok) throw new Error(`Video page failed for ${id}: ${res.status} ${res.statusText}`)

  const player = parsePlayerResponse(await res.text(), id)
  const formats = [
    ...(player.streamingData?.formats || []),
    ...(player.streamingData?.adaptiveFormats || [])
  ].filter((format) => format.mimeType?.startsWith('video/'))
  if (!formats.length) throw new Error(`YouTube returned no video formats for ${id}.`)

  const targetRatio = 16 / 9
  return formats.some(
    ({ width, height }) =>
      Number.isFinite(width) &&
      Number.isFinite(height) &&
      height > 0 &&
      Math.abs(width / height - targetRatio) <= targetRatio * 0.01
  )
}

async function main() {
  let xml
  if (process.env.VIDEOS_FEED_FILE) {
    xml = await readFile(process.env.VIDEOS_FEED_FILE, 'utf8') // test hook
  } else {
    const channelId = await resolveChannelId()
    const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`
    console.log(`Fetching ${feedUrl}`)
    const res = await fetchRetry(feedUrl, { headers: HEADERS })
    if (!res.ok) throw new Error(`Feed failed: ${res.status} ${res.statusText}`)
    xml = await res.text()
  }

  const feedVideos = parseFeed(xml)

  // What earlier runs already decided, so each run only checks NEW uploads instead of
  // downloading every watch page again (that is what triggered the 429 errors).
  let prevText = ''
  let prev = { videos: [], skipped: [] }
  try {
    prevText = await readFile(dataFile, 'utf8')
    prev = { videos: [], skipped: [], ...JSON.parse(prevText) }
  } catch {
    /* first run, or unreadable file: check everything */
  }
  const known = new Set((prev.videos || []).map((v) => v.id))
  const knownSkipped = new Set(prev.skipped || [])

  const videos = []
  const skipped = []
  let failures = 0
  let fetched = false
  for (const video of feedVideos) {
    if (known.has(video.id)) {
      videos.push(video)
      continue
    }
    if (knownSkipped.has(video.id)) {
      skipped.push(video.id)
      continue
    }
    if (failures >= 2) continue // YouTube is rate-limiting this runner; the next run continues from here
    if (fetched) await sleep(1500)
    fetched = true
    try {
      if (await is16By9Video(video.id)) videos.push(video)
      else {
        console.log(`Skipping non-16:9 video: ${video.id}`)
        skipped.push(video.id)
      }
    } catch (error) {
      failures += 1
      console.warn(`::warning::Could not check ${video.id} (will retry next run): ${error.message}`)
    }
  }

  if (!videos.length) {
    if (known.size) return console.warn('::warning::No videos could be verified this run; keeping the existing videos.json.')
    throw new Error('Feed had no verifiable videos and there is no existing videos.json.')
  }

  const next = JSON.stringify({ videos, skipped }, null, 2) + '\n'
  if (prevText === next) return console.log('No change.')

  await mkdir(path.dirname(dataFile), { recursive: true })
  await writeFile(dataFile, next, 'utf8')
  console.log(`Wrote ${videos.length} videos (${skipped.length} skipped). Newest: ${videos[0].id}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
