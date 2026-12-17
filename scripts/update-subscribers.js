import { readFile, writeFile, mkdir } from 'fs/promises'
import path from 'path'
import process from 'process'

// Resolve a repository-root-relative path for the subscribers JSON so this
// script behaves the same whether it's invoked from the repo root or from
// the `scripts/` directory (CI runners often run workflows from different
// working directories). Allow overriding via `SUBSCRIBERS_JSON_PATH` env var.
const scriptDir = path.dirname(new URL(import.meta.url).pathname)
const repoRoot = path.resolve(scriptDir, '..')
const dataFile = process.env.SUBSCRIBERS_JSON_PATH
  ? path.resolve(process.env.SUBSCRIBERS_JSON_PATH)
  : path.resolve(repoRoot, 'Frontend', 'data', 'subscribers.json')

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml',
  'Accept-Language': 'en-US,en;q=0.9',
  // Skips the EU/GDPR cookie-consent redirect page, which serves completely different HTML.
  Cookie: 'CONSENT=YES+1; SOCS=CAI'
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function fetchRetry(url, init, attempts = 3) {
  let lastError
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const res = await fetch(url, init)
      if (res.ok || (res.status < 500 && res.status !== 429)) return res
      lastError = new Error(`${res.status} ${res.statusText}`)
    } catch (error) {
      lastError = error
    }
    if (attempt < attempts) await sleep(3000 * 2 ** (attempt - 1))
  }
  throw lastError
}

function getChannelUrls() {
  const channelId = process.env.YOUTUBE_CHANNEL_ID?.trim()
  let channelUrl = process.env.YOUTUBE_CHANNEL_URL?.trim()

  if (!channelId && !channelUrl) {
    throw new Error('Missing environment variables. Define YOUTUBE_CHANNEL_ID or YOUTUBE_CHANNEL_URL.')
  }

  let base
  if (channelId) {
    base = `https://www.youtube.com/channel/${channelId}`
  } else {
    if (!/^https?:\/\//i.test(channelUrl)) channelUrl = `https://${channelUrl}`
    base = channelUrl.replace(/\/+$/, '').replace(/\/about$/, '')
  }
  // The channel home page carries the header with the subscriber count even when /about does not.
  return [base, `${base}/about`]
}

// Official, stable way: YouTube Data API v3 (free key, set YOUTUBE_API_KEY as a repository secret).
// Public counts are rounded by YouTube to 3 significant figures, same as the website shows.
async function fromApi(apiKey) {
  const channelId = process.env.YOUTUBE_CHANNEL_ID?.trim()
  const handle = /youtube\.com\/(@[\w.-]+)/i.exec(process.env.YOUTUBE_CHANNEL_URL || '')?.[1]
  const idInUrl = /youtube\.com\/channel\/(UC[\w-]{22})/i.exec(process.env.YOUTUBE_CHANNEL_URL || '')?.[1]
  const selector = channelId || idInUrl ? `id=${channelId || idInUrl}` : handle ? `forHandle=${encodeURIComponent(handle)}` : null
  if (!selector) throw new Error('YOUTUBE_API_KEY is set but no channel id or @handle could be found.')

  const url = `https://www.googleapis.com/youtube/v3/channels?part=statistics&${selector}&key=${apiKey}`
  const res = await fetchRetry(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`YouTube Data API failed: ${res.status} ${res.statusText}`)
  const stats = (await res.json()).items?.[0]?.statistics
  if (!stats) throw new Error('YouTube Data API returned no channel for this id/handle.')
  if (stats.hiddenSubscriberCount) throw new Error('This channel hides its subscriber count.')
  const count = Number(stats.subscriberCount)
  if (!Number.isFinite(count)) throw new Error('YouTube Data API returned no subscriberCount.')
  return count
}

async function fromPages() {
  const errors = []
  for (const url of getChannelUrls()) {
    console.log(`Fetching subscriber count from: ${url}`)
    try {
      const response = await fetchRetry(url, { headers: HEADERS })
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
      const html = await response.text()
      if (looksLikeConsentWall(html)) throw new Error('received a cookie-consent page')
      const count = extractSubscriberCount(html)
      if (count !== null) return count
      throw new Error(`no subscriber count in the page (${html.length} chars)`)
    } catch (error) {
      errors.push(`${url}: ${error.message}`)
    }
  }
  throw new Error(`Page scraping failed. ${errors.join(' | ')}`)
}

function parseCount(value) {
  if (!value) return null

  // Normalize non-breaking spaces and the word "subscribers" out of the string.
  const trimmed = value.replace(/\u00a0/g, ' ').replace(/subscribers?/i, '').trim()
  const normalized = trimmed.replace(/,/g, '').trim()
  const countMatch = /^([\d.]+)\s*([kKmMbBtT]?)/.exec(normalized)
  if (!countMatch) return null

  const number = Number(countMatch[1])
  if (Number.isNaN(number)) return null

  const unit = countMatch[2].toLowerCase()
  const multipliers = {
    k: 1e3,
    m: 1e6,
    b: 1e9,
    t: 1e12
  }

  return unit ? Math.round(number * (multipliers[unit] ?? 1)) : Math.round(number)
}

// Multiple patterns, tried in order, since YouTube's channel-page markup has
// changed shape more than once (legacy c4TabbedHeaderRenderer vs the newer
// pageHeaderRenderer/pageHeaderViewModel layout) and can differ by locale or
// A/B test. Matching directly against the raw HTML (rather than first trying
// to isolate and JSON.parse a `ytInitialData` blob) avoids a lazy-regex
// truncation bug where the blob gets cut off before the field we want.
const SUBSCRIBER_PATTERNS = [
  // Legacy: "subscriberCountText":{"simpleText":"530 subscribers"}
  /"subscriberCountText"\s*:\s*\{\s*"simpleText"\s*:\s*"([^"]+)"/i,
  // Legacy accessibility label variant
  /"subscriberCountText"\s*:\s*\{[^}]*"accessibility"\s*:\s*\{[^}]*"label"\s*:\s*"([^"]+)"/i,
  // Newer pageHeaderViewModel metadata rows: {"text":{"content":"530 subscribers"}}
  /"text"\s*:\s*\{\s*"content"\s*:\s*"([\d.,\u00a0\s]+[KMBTkmbt]?\s*subscribers?)"\s*\}/i,
  // Loosest fallback: any quoted "content" field mentioning subscribers
  /"content"\s*:\s*"([\d.,\u00a0\s]+[KMBTkmbt]?\s*subscribers?)"/i,
  // Accessibility labels used by the newer header: "accessibilityLabel":"572 subscribers"
  /"accessibilityLabel"\s*:\s*"([\d.,\u00a0\s]+[KMBTkmbt]?\s*subscribers?)"/i,
  // og/meta description sometimes carries it too, e.g. "1.2K subscribers • 12 videos"
  /<meta[^>]+name="description"[^>]+content="([\d.,\u00a0\s]+[KMBTkmbt]?\s*subscribers?)/i,
  // Last resort: a number directly followed by the word "subscribers" anywhere in the page
  /(?<![\w.])(\d[\d.,]*\s*[KMBTkmbt]?)\s+subscribers?\b/i
]

function extractSubscriberCount(html) {
  for (const pattern of SUBSCRIBER_PATTERNS) {
    const match = pattern.exec(html)
    if (match) {
      const count = parseCount(match[1])
      if (count !== null) return count
    }
  }
  return null
}

function looksLikeConsentWall(html) {
  return /consent\.youtube\.com/i.test(html) || /Before you continue to YouTube/i.test(html)
}

async function readPrevious() {
  try {
    return JSON.parse(await readFile(dataFile, 'utf8'))
  } catch {
    return null
  }
}

async function main() {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim()
  let subscriberCount = null
  const problems = []

  if (apiKey) {
    try {
      subscriberCount = await fromApi(apiKey)
      console.log(`Subscriber count from YouTube Data API: ${subscriberCount}`)
    } catch (error) {
      problems.push(error.message)
    }
  }
  if (subscriberCount === null) {
    try {
      subscriberCount = await fromPages()
      console.log(`Parsed subscriber count from page: ${subscriberCount}`)
    } catch (error) {
      problems.push(error.message)
    }
  }

  if (subscriberCount === null) {
    const prev = await readPrevious()
    const message = `Could not update the subscriber count: ${problems.join(' | ')}`
    if (prev?.subscriberCount) {
      // Keep showing the last known number instead of failing the whole workflow.
      console.warn(`::warning::${message} Keeping ${prev.subscriberCount} from ${prev.updatedAt}.`)
      return
    }
    throw new Error(message)
  }

  const payload = { subscriberCount, updatedAt: new Date().toISOString() }
  await mkdir(path.dirname(dataFile), { recursive: true })
  await writeFile(dataFile, JSON.stringify(payload, null, 2) + '\n', 'utf8')
  console.log(`Updated ${dataFile}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
