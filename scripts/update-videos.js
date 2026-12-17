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

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function retryDelay(response, attempt) {
  const retryAfter = response?.headers.get('retry-after')
  if (retryAfter) {
    const seconds = Number(retryAfter)
    const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retryAfter) - Date.now()
    if (Number.isFinite(delay) && delay > 0) return Math.min(delay, 30_000)
  }
  return 1000 * 2 ** (attempt - 1)
}

async function fetchWithRetry(url, options = {}) {
  const maxAttempts = 4
  let lastError

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let response
    try {
      response = await fetch(url, options)
      if (response.status !== 429 && response.status < 500) return response
      lastError = new Error(`Request failed: ${response.status} ${response.statusText}`)
    } catch (error) {
      lastError = error
    }

    if (attempt < maxAttempts) {
      const delay = retryDelay(response, attempt)
      console.warn(`Request attempt ${attempt} failed; retrying in ${delay} ms: ${lastError.message}`)
      await wait(delay)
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

  const res = await fetchWithRetry(url, { headers: HEADERS })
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

function classifyShortsResponse(response, id) {
  const location = response.headers.get('location')
  if (response.status >= 300 && response.status < 400 && location) {
    const destination = new URL(location, `https://www.youtube.com/shorts/${id}`)
    return (
      ['www.youtube.com', 'youtube.com'].includes(destination.hostname) &&
      destination.pathname === '/watch' &&
      destination.searchParams.get('v') === id
    )
  }
  return null
}

async function isNonShortVideo(id) {
  const shortsUrl = `https://www.youtube.com/shorts/${id}`
  const head = await fetchWithRetry(shortsUrl, {
    method: 'HEAD',
    redirect: 'manual',
    headers: HEADERS
  })
  const redirectResult = classifyShortsResponse(head, id)
  if (redirectResult !== null) return redirectResult
  if (!head.ok && head.status !== 405 && head.status !== 501) {
    throw new Error(`Shorts check failed for ${id}: ${head.status} ${head.statusText}`)
  }

  const res = await fetchWithRetry(shortsUrl, {
    redirect: 'manual',
    headers: HEADERS
  })
  if (!res.ok) throw new Error(`Shorts page failed for ${id}: ${res.status} ${res.statusText}`)

  const canonical = /<link rel="canonical" href="([^"]+)"/.exec(await res.text())?.[1]
  if (!canonical) throw new Error(`Could not verify YouTube page type for video ${id}.`)
  const pageUrl = new URL(canonical)
  if (pageUrl.hostname !== 'www.youtube.com') {
    throw new Error(`YouTube returned an unexpected canonical URL for video ${id}.`)
  }
  if (pageUrl.pathname === `/shorts/${id}`) return false
  if (pageUrl.pathname === '/watch' && pageUrl.searchParams.get('v') === id) return true
  throw new Error(`YouTube returned a mismatched canonical URL for video ${id}.`)
}

async function main() {
  let xml
  if (process.env.VIDEOS_FEED_FILE) {
    xml = await readFile(process.env.VIDEOS_FEED_FILE, 'utf8') // test hook
  } else {
    const channelId = await resolveChannelId()
    const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`
    console.log(`Fetching ${feedUrl}`)
    const res = await fetchWithRetry(feedUrl, { headers: HEADERS })
    if (!res.ok) throw new Error(`Feed failed: ${res.status} ${res.statusText}`)
    xml = await res.text()
  }

  const feedVideos = parseFeed(xml)
  const videos = []
  for (const video of feedVideos) {
    if (await isNonShortVideo(video.id)) videos.push(video)
    else console.log(`Skipping YouTube Short: ${video.id}`)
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
