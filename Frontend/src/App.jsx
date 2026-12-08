import { useEffect, useRef, useState } from 'react'
import subscriberData from '../data/subscribers.json'
import logoSrc from './assets/logo-small.jpg'
import figureSrc from './assets/hero-figure.webp'
import './App.css'

const VIDEO_IDS = [
  'cpzfPTQvMP4', '9e7RYaR8bag', 'W0bxWYQwnR8', 'pE3x4viMEiw',
  'F65MdnriqKU', 'QyOShwegOuc', 'tBgdoBf8FnE', 'vvcxyioAvi4',
  'mGMC0vzxrR0', 'WuL-0rIW85Y', 'n86t-Tw7BzU', 'deTyjwxNAJ8'
]

const FIVERR_URL = 'https://www.fiverr.com/s/wkaQl7o'
const DISCORD_TAG = 'dhia0259'

const SUPPORT_LINKS = [
  {
    title: 'Gumroad store',
    description: 'Animation toolkits, presets and motion art you can keep.',
    url: 'https://medhianaffeti.gumroad.com/'
  },
  {
    title: 'Buy me a coffee',
    description: 'Tip the channel and pay for the next experiment.',
    url: 'https://medhianaffeti.gumroad.com/coffee'
  }
]

const TITLE_CACHE_KEY = 'dhia-video-titles-v1'

const thumbOf = (id) => `https://img.youtube.com/vi/${id}/hqdefault.jpg`
const hrefOf = (id) => `https://www.youtube.com/watch?v=${id}`

function readCache() {
  try {
    return JSON.parse(localStorage.getItem(TITLE_CACHE_KEY)) || {}
  } catch {
    return {}
  }
}

// Titles load after first paint and never block the page. Cached per browser.
function useVideoTitles(ids) {
  const [titles, setTitles] = useState(readCache)

  useEffect(() => {
    const controller = new AbortController()
    const missing = ids.filter((id) => !titles[id])
    if (!missing.length) return

    const start = window.requestIdleCallback
      ? window.requestIdleCallback(load, { timeout: 2000 })
      : window.setTimeout(load, 400)

    async function load() {
      const found = {}
      await Promise.all(
        missing.map(async (id) => {
          try {
            const res = await fetch(
              `https://www.youtube.com/oembed?url=${encodeURIComponent(hrefOf(id))}&format=json`,
              { signal: controller.signal }
            )
            if (res.ok) found[id] = (await res.json()).title
          } catch {
            /* offline or blocked: keep the placeholder */
          }
        })
      )
      if (controller.signal.aborted || !Object.keys(found).length) return
      setTitles((prev) => {
        const next = { ...prev, ...found }
        try {
          localStorage.setItem(TITLE_CACHE_KEY, JSON.stringify(next))
        } catch {
          /* storage full or disabled */
        }
        return next
      })
    }

    return () => {
      controller.abort()
      if (window.cancelIdleCallback) window.cancelIdleCallback(start)
      else window.clearTimeout(start)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return titles
}

// One shared observer adds .in to anything marked data-reveal / data-mask.
function useReveal() {
  useEffect(() => {
    const els = document.querySelectorAll('[data-reveal],[data-mask]')
    if (!('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('in'))
      return
    }
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('in')
            io.unobserve(e.target)
          }
        }),
      { threshold: 0.15, rootMargin: '0px 0px -6% 0px' }
    )
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])
}

// Hero figure leans toward the mouse. Mouse only, one rAF per frame.
function useTilt(ref) {
  useEffect(() => {
    const el = ref.current
    if (!el || !window.matchMedia('(hover: hover)').matches) return
    let frame = 0
    const onMove = (e) => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect()
        el.style.setProperty('--mx', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3))
        el.style.setProperty('--my', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3))
        frame = 0
      })
    }
    el.addEventListener('pointermove', onMove)
    return () => {
      el.removeEventListener('pointermove', onMove)
      cancelAnimationFrame(frame)
    }
  }, [ref])
}

function Mask({ as: Tag = 'h2', children }) {
  return (
    <Tag className="mask" data-mask>
      <span>{children}</span>
    </Tag>
  )
}

function CopyTag({ text }) {
  const [done, setDone] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setDone(true)
      window.setTimeout(() => setDone(false), 1800)
    } catch {
      /* clipboard blocked: the tag is still visible to copy by hand */
    }
  }
  return (
    <button type="button" className="tag" onClick={copy} aria-live="polite">
      <span className="tag__text">{text}</span>
      <span className="tag__hint">{done ? 'Copied' : 'Copy Discord tag'}</span>
    </button>
  )
}

function App() {
  const titles = useVideoTitles(VIDEO_IDS)
  const heroRef = useRef(null)
  useReveal()
  useTilt(heroRef)
  const [latestId, ...restIds] = VIDEO_IDS

  const subs = new Intl.NumberFormat('en-US').format(subscriberData.subscriberCount)
  const updated = new Date(subscriberData.updatedAt).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  })

  return (
    <>
      <header className="bar">
        <a className="bar__brand" href="#top">
          <img src={logoSrc} alt="" width="36" height="36" />
          <span>Dhia_anims</span>
        </a>
        <nav className="bar__nav" aria-label="Sections">
          <a href="#videos">Videos</a>
          <a href="#hire">Hire me</a>
          <a href="#contact">Contact</a>
        </nav>
      </header>

      <div className="progress" aria-hidden="true" />

      <main id="top">
        <section className="hero" ref={heroRef}>
          <div className="streaks" aria-hidden="true">
            <i /><i /><i /><i /><i />
          </div>
          <div className="fig" aria-hidden="true">
            <div className="fig__float">
              <img className="fig__img" src={figureSrc} alt="" width="720" height="720" fetchPriority="high" />
            </div>
          </div>

          <div className="hero__body">
            <h1 aria-label="Dhia_anims">
              {'Dhia_anims'.split('').map((ch, i) => (
                <span key={i} className="ltr" style={{ '--i': i }} aria-hidden="true">
                  {ch}
                </span>
              ))}
            </h1>
            <div className="hero__row">
              <p className="hero__lead">
                Stick-figure animation with fast fights, jokes and chases, drawn frame by frame.
              </p>
              <div className="actions">
                <a className="btn btn--solid" href={hrefOf(latestId)} target="_blank" rel="noreferrer noopener">
                  Watch the latest video
                </a>
                <a className="btn" href="#hire">
                  Hire me
                </a>
              </div>
            </div>
            <p className="hero__meta">
              {subs} subscribers on YouTube, counted {updated}.
            </p>
          </div>
        </section>

        <div className="strip" aria-label="Recent videos">
          <div className="strip__track">
            {[0, 1].map((copy) =>
              VIDEO_IDS.map((id) => (
                <a
                  key={`${copy}-${id}`}
                  href={hrefOf(id)}
                  target="_blank"
                  rel="noreferrer noopener"
                  tabIndex={copy ? -1 : undefined}
                  aria-hidden={copy ? true : undefined}
                >
                  <img src={thumbOf(id)} alt="" width="240" height="135" loading="lazy" decoding="async" />
                </a>
              ))
            )}
          </div>
        </div>

        <section className="section" id="videos">
          <Mask>Videos</Mask>

          <a className="feature" href={hrefOf(latestId)} target="_blank" rel="noreferrer noopener" data-reveal>
            <span className="thumb">
              <img src={thumbOf(latestId)} alt="" width="480" height="270" decoding="async" />
              <span className="play" />
            </span>
            <span className="feature__text">
              <span className="feature__kicker">Latest video</span>
              <span className="feature__title">{titles[latestId] || 'Watch on YouTube'}</span>
            </span>
          </a>

          <ul className="grid">
            {restIds.map((id, i) => (
              <li key={id} data-reveal style={{ '--d': `${(i % 3) * 90}ms`, '--r': i % 2 ? '2deg' : '-2deg' }}>
                <a className="card" href={hrefOf(id)} target="_blank" rel="noreferrer noopener">
                  <span className="thumb">
                    <img src={thumbOf(id)} alt="" width="480" height="270" loading="lazy" decoding="async" />
                    <span className="play" />
                  </span>
                  <span className="card__title">{titles[id] || 'Watch on YouTube'}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>

        <section className="hot" id="hire">
          <div className="wrap">
            <Mask>Hire me</Mask>
            <div className="hire">
              <div data-reveal>
                <p className="hire__lead">
                  Short brand films, animated intros and character work. Send the length, the style you
                  want and your deadline.
                </p>
                <div className="actions">
                  <a className="btn btn--ink" href={FIVERR_URL} target="_blank" rel="noreferrer noopener">
                    Book on Fiverr
                  </a>
                </div>
              </div>

              <div data-reveal style={{ '--d': '120ms' }}>
                <h3>Not hiring? Support the channel.</h3>
                <ul className="rows">
                  {SUPPORT_LINKS.map((link) => (
                    <li key={link.url}>
                      <a href={link.url} target="_blank" rel="noreferrer noopener">
                        <span className="rows__title">{link.title}</span>
                        <span className="rows__desc">{link.description}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="section foot" id="contact">
        <Mask>Contact</Mask>
        <p data-reveal>Message me on Discord for commissions, collabs or custom work.</p>
        <div data-reveal style={{ '--d': '100ms' }}>
          <CopyTag text={DISCORD_TAG} />
        </div>
      </footer>
    </>
  )
}

export default App
