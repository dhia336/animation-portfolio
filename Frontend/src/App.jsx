import { useCallback, useEffect, useRef, useState } from 'react'
import subscriberData from '../data/subscribers.json'
import reviews from '../data/reviews.json'
import videosData from '../data/videos.json'
import logoSrc from './assets/logo-small.jpg'
import figureSrc from './assets/hero-figure.webp'
import './App.css'

// Newest first. data/videos.json is refreshed from the channel feed by a GitHub Action.
const VIDEOS = (videosData.videos || []).slice(0, 13)
const VIDEO_IDS = VIDEOS.map((v) => v.id)
const FEED_TITLES = Object.fromEntries(VIDEOS.filter((v) => v.title).map((v) => [v.id, v.title]))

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
  const [titles, setTitles] = useState(() => ({ ...readCache(), ...FEED_TITLES }))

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

function VideoModal({ id, title, onClose }) {
  const closeRef = useRef(null)

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    closeRef.current?.focus()
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={title || 'Video player'} onClick={onClose}>
      <div className="modal__frame" onClick={(e) => e.stopPropagation()}>
        <div className="modal__bar">
          <p className="modal__title">{title || 'Now playing'}</p>
          <button type="button" className="modal__close" ref={closeRef} onClick={onClose}>
            Close
          </button>
        </div>
        <div className="modal__player">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`}
            title={title || 'YouTube video player'}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </div>
        <a className="modal__yt" href={hrefOf(id)} target="_blank" rel="noreferrer noopener">
          Open on YouTube
        </a>
      </div>
    </div>
  )
}

const STAR = 'm12 2 3 7 7.5.6-5.7 5 1.8 7.4L12 18l-6.6 4 1.8-7.4-5.7-5L9 9z'

// Partial stars: the filled copy is clipped to the fraction of the star that is lit.
function Stars({ rating = 5 }) {
  return (
    <span className="stars" role="img" aria-label={`${rating} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, i) => {
        const frac = Math.min(1, Math.max(0, rating - i))
        return (
          <span key={i} className="star" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d={STAR} /></svg>
            <svg viewBox="0 0 24 24" className="star__fill" style={{ clipPath: `inset(0 ${(100 - (6.25 + frac * 87.5)).toFixed(1)}% 0 0)` }}>
              <path d={STAR} />
            </svg>
          </span>
        )
      })}
      {!Number.isInteger(rating) && <b className="stars__n">{rating}</b>}
    </span>
  )
}

function App() {
  const titles = useVideoTitles(VIDEO_IDS)
  const heroRef = useRef(null)
  const [playing, setPlaying] = useState(null)
  const lastFocus = useRef(null)
  const play = (e, id) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    lastFocus.current = e.currentTarget
    setPlaying(id)
  }
  const closeVideo = useCallback(() => {
    setPlaying(null)
    lastFocus.current?.focus?.()
  }, [])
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
                <a className="btn btn--solid" href={hrefOf(latestId)} onClick={(e) => play(e, latestId)} target="_blank" rel="noreferrer noopener">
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
                  onClick={(e) => play(e, id)}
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

          <a className="feature" href={hrefOf(latestId)} onClick={(e) => play(e, latestId)} target="_blank" rel="noreferrer noopener" data-reveal>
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
                <a className="card" href={hrefOf(id)} onClick={(e) => play(e, id)} target="_blank" rel="noreferrer noopener">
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
            {reviews.length > 0 && (
              <div className="reviews">
                <h3>What clients say on Fiverr</h3>
                <ul>
                  {reviews.map((r, i) => (
                    <li key={i} data-reveal style={{ '--d': `${(i % 3) * 90}ms` }}>
                      <Stars rating={r.rating} />
                      <blockquote>{r.text}</blockquote>
                      <p className="reviews__who">
                        <strong>{r.name}</strong>
                        {r.country ? `, ${r.country}` : ''}
                      </p>
                    </li>
                  ))}
                </ul>
                <a className="reviews__all" href={FIVERR_URL} target="_blank" rel="noreferrer noopener">
                  Read every review on Fiverr
                </a>
              </div>
            )}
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
      {playing && <VideoModal id={playing} title={titles[playing]} onClose={closeVideo} />}
    </>
  )
}

export default App
