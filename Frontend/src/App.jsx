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

// Order requests are emailed through FormSubmit (formsubmit.co, no account needed).
// The FIRST submission makes FormSubmit email an activation link to this address: click it once.
// Set to '' to fall back to "copy my brief and send it on Discord".
const FORM_ENDPOINT = 'https://formsubmit.co/ajax/meddhianaffeti@gmail.com'

const TIERS = [
  {
    id: 'basic',
    name: 'Basic',
    price: 20,
    length: 'Up to 10 sec',
    points: ['1-2 characters', 'Simple background', 'Basic SFX', '1 revision, about 3 days']
  },
  {
    id: 'standard',
    name: 'Standard',
    price: 50,
    length: 'Up to 25 sec',
    featured: true,
    points: ['Multiple characters', 'Hit effects and speed lines', 'SFX and music', '2 revisions, about 5 days']
  },
  {
    id: 'premium',
    name: 'Premium',
    price: 100,
    length: 'Up to 50 sec',
    points: ['Complex choreography', 'Full background, glow and blood FX', 'SFX and music', '3 revisions, about 10 days']
  },
  {
    id: 'custom',
    name: 'Custom',
    priceLabel: 'Quote',
    length: '50+ sec',
    points: ['Longer fights, multi-scene stories, episodes', 'Larger casts and bigger effects', 'Usually from about $2 per second', 'Split into parts with milestone payments']
  }
]

const priceOf = (t) => t.priceLabel || `$${t.price}`

const EXTRAS = [
  ['Extra 10 seconds', '+$20'],
  ['Project file', '+$20']
]

const STEPS = [
  ['Send the form', 'Tell me the idea, length and deadline.'],
  ['Get a quote', 'I confirm the package, price and delivery date.'],
  ['50% deposit', 'Payment details are sent once we agree on the scope.'],
  ['Preview', 'You get a watermarked preview and request revisions.'],
  ['Final file', 'Pay the rest and receive the 1080p MP4.']
]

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

function OrderForm({ pkg, setPkg }) {
  const [status, setStatus] = useState('idle') // idle | sending | sent | error | brief
  const [brief, setBrief] = useState('')
  const [copied, setCopied] = useState(false)

  const onSubmit = async (e) => {
    e.preventDefault()
    const form = e.currentTarget
    const d = Object.fromEntries(new FormData(form))
    if (d.website) return // honeypot: bots fill the hidden field
    const tier = TIERS.find((t) => t.id === pkg)
    const text = [
      `Commission request from ${d.name}`,
      `Contact: ${d.contact}`,
      `Package: ${tier.name} (${priceOf(tier)}, ${tier.length.toLowerCase()})`,
      `Length wanted: ${d.length || 'not given'}`,
      `Characters: ${d.characters || 'not given'}`,
      `Deadline: ${d.deadline || 'flexible'}`,
      `Scene: ${d.scene}`,
      `Setting and mood: ${d.mood || 'not given'}`,
      `Reference: ${d.reference || 'none'}`
    ].join('\n')

    if (!FORM_ENDPOINT) {
      setBrief(text)
      try {
        await navigator.clipboard.writeText(text)
        setCopied(true)
      } catch {
        setCopied(false)
      }
      setStatus('brief')
      return
    }

    setStatus('sending')
    try {
      const res = await fetch(FORM_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          _subject: `Commission: ${d.name} (${tier.name})`,
          _captcha: 'false',
          _template: 'table',
          ...(d.contact.includes('@') ? { _replyto: d.contact } : {}),
          name: d.name,
          contact: d.contact,
          package: `${tier.name} (${priceOf(tier)})`,
          message: text
        })
      })
      const out = await res.json().catch(() => ({}))
      if (!res.ok || out.success === false || out.success === 'false') throw new Error('not sent')
      setStatus('sent')
      form.reset()
      setPkg('standard')
    } catch {
      setBrief(text)
      setStatus('error')
    }
  }

  if (status === 'sent') {
    return (
      <p className="order__done" role="status">
        Thanks, your request is in. I reply within a day, usually with questions or a quote.
      </p>
    )
  }

  return (
    <form className="order" onSubmit={onSubmit}>
      <label className="hp" aria-hidden="true">
        Leave empty
        <input name="website" tabIndex={-1} autoComplete="off" />
      </label>

      <label>
        Your name
        <input name="name" required maxLength={80} autoComplete="name" />
      </label>
      <label>
        Email or Discord
        <input name="contact" required maxLength={120} placeholder="you@mail.com or discord_name" />
      </label>
      <label>
        Package
        <select name="package" value={pkg} onChange={(e) => setPkg(e.target.value)}>
          {TIERS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} - {priceOf(t)} ({t.length.toLowerCase()})
            </option>
          ))}
        </select>
      </label>
      <label>
        Characters
        <input name="characters" maxLength={120} placeholder="2 fighters, a boss..." />
      </label>
      <label>
        Length you need
        <input name="length" maxLength={60} placeholder="about 20 seconds, or 2 minutes" />
      </label>
      <label>
        Deadline
        <input name="deadline" maxLength={60} placeholder="a date, or flexible" />
      </label>
      <label className="order__wide">
        What happens in the scene?
        <textarea name="scene" required rows={5} maxLength={2000} placeholder="Who fights, weapons or powers, how it ends." />
      </label>
      <label className="order__wide">
        Setting and mood
        <input name="mood" maxLength={200} placeholder="night city, epic, dark, funny..." />
      </label>
      <label className="order__wide">
        Reference video or link (optional)
        <input name="reference" type="url" maxLength={300} placeholder="https://" />
      </label>

      <div className="order__wide order__foot">
        <button className="btn btn--solid" type="submit" disabled={status === 'sending'}>
          {status === 'sending' ? 'Sending...' : FORM_ENDPOINT ? 'Send request' : 'Create my brief'}
        </button>
        <p>Final price is confirmed after I read your brief. No payment is taken on this page.</p>
      </div>

      {(status === 'brief' || status === 'error') && (
        <div className="order__wide order__brief" role="status">
          <p>
            {status === 'error'
              ? 'The form could not send. '
              : copied
                ? 'Brief copied. '
                : 'Copy your brief below. '}
            Send it to me on Discord: <strong>{DISCORD_TAG}</strong>
          </p>
          <textarea readOnly rows={8} value={brief} onFocus={(e) => e.target.select()} />
        </div>
      )}
    </form>
  )
}

function App() {
  const titles = useVideoTitles(VIDEO_IDS)
  const heroRef = useRef(null)
  const [playing, setPlaying] = useState(null)
  const [pkg, setPkg] = useState('standard')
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
          <a href="#pricing">Pricing</a>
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
                Stick-figure animation with fast fights, jokes and chases, rigged and animated by hand.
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
                  Custom stickman fight scenes, intros and story animation for YouTube, from $20.
                  Pick a package, send the details and I send a quote.
                </p>
                <div className="actions">
                  <a className="btn btn--ink" href="#order">
                    Fill the order form
                  </a>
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

        <section className="section" id="pricing">
          <Mask>Pricing</Mask>
          <ul className="tiers">
            {TIERS.map((t, i) => (
              <li key={t.id} className={t.featured ? 'tier tier--hot' : 'tier'} data-reveal style={{ '--d': `${i * 90}ms` }}>
                <h3>{t.name}</h3>
                <p className="tier__price">{priceOf(t)}</p>
                <p className="tier__len">{t.length}</p>
                <ul>
                  {t.points.map((pt) => (
                    <li key={pt}>{pt}</li>
                  ))}
                </ul>
                <a className="btn" href="#order" onClick={() => setPkg(t.id)}>
                  Order {t.name}
                </a>
              </li>
            ))}
          </ul>

          <div className="extras" data-reveal>
            <h3>Add-ons</h3>
            <ul>
              {EXTRAS.map(([label, price]) => (
                <li key={label}>
                  <span>{label}</span>
                  <b>{price}</b>
                </li>
              ))}
            </ul>
            <p className="fine">
              All packages are 1080p MP4. Going past 50 seconds? Add 10-second blocks to Premium, or pick
              Custom for a longer project and I will quote it. Music is royalty-free; if a track needs
              credit, I will tell you.
            </p>
          </div>

          <ol className="steps" data-reveal>
            {STEPS.map(([title, text]) => (
              <li key={title}>
                <b>{title}</b>
                <span>{text}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="section" id="order">
          <Mask>Order</Mask>
          <OrderForm pkg={pkg} setPkg={setPkg} />
        </section>
      </main>

      <footer className="section foot" id="contact">
        <Mask>Contact</Mask>
        <p data-reveal>Prefer chat? Message me on Discord for commissions, collabs or custom work.</p>
        <div data-reveal style={{ '--d': '100ms' }}>
          <CopyTag text={DISCORD_TAG} />
        </div>
      </footer>
      {playing && <VideoModal id={playing} title={titles[playing]} onClose={closeVideo} />}
    </>
  )
}

export default App
