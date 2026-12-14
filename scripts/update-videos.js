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

async function resolveChannelId() {
  const id = process.env.YOUTUBE_CHANNEL_ID?.trim()
  if (id) return id

  let url = process.env.YOUTUBE_CHANNEL_URL?.trim()
  if (!url) throw new Error('Define YOUTUBE_CHANNEL_ID or YOUTUBE_CHANNEL_URL.')
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`

  const res = await fetch(url, { headers: HEADERS })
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
  const res = await fetch(`https://www.youtube.com/watch?v=${id}`, { headers: HEADERS })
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
    const res = await fetch(feedUrl, { headers: HEADERS })
    if (!res.ok) throw new Error(`Feed failed: ${res.status} ${res.statusText}`)
    xml = await res.text()
  }

  const feedVideos = parseFeed(xml)
  const videos = []
  for (const video of feedVideos) {
    if (await is16By9Video(video.id)) videos.push(video)
    else console.log(`Skipping non-16:9 video: ${video.id}`)
  }
  if (!videos.length) throw new Error('Feed had no videos; leaving videos.json untouched.')

  const next = JSON.stringify({ videos }, null, 2) + '\n'
  let prev = ''
  try {
    prev = await readFile(dataFile, 'utf8')
  } catch {
    /* first run */
  }
  if (prev === next) return console.log('No change.')

  await mkdir(path.dirname(dataFile), { recursive: true })
  await writeFile(dataFile, next, 'utf8')
  console.log(`Wrote ${videos.length} videos. Newest: ${videos[0].id}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
