# Animation Portfolio

Portfolio site for Dhia_anims, a stick-figure animator on YouTube. React + Vite, plain CSS, no animation libraries.

**Live demo:** https://animation-portfolio-inky.vercel.app/

## Layout

| Path | Purpose |
|---|---|
| `Frontend/src/App.jsx` | Whole page: header, hero, thumbnail strip, videos, hire/support/reviews, pricing, order form, contact. Hooks: `useVideoTitles`, `useReveal`, `useTilt`. Components: `OrderForm`, `VideoModal`, `Stars`, `CopyTag`. |
| `Frontend/src/App.css` | All page styles. Colours/fonts come from variables in `index.css`. |
| `Frontend/src/index.css` | Design tokens (`--ink`, `--bone`, `--red`), font import, reset, reduced-motion rule. |
| `Frontend/src/main.jsx` | React entry. |
| `Frontend/src/assets/logo-small.jpg` | 192px logo for the header (shown at 36px). Same figure as the hero, on near-black. |
| `Frontend/src/assets/hero-figure.webp` | Transparent 1024px hero figure (solid red kick figure, cream lightning, red streaks). |
| `Frontend/data/subscribers.json` | Subscriber count + timestamp shown in the hero. |
| `Frontend/public/favicon-32.png`, `favicon-192.png`, `apple-touch-icon.png` | Tab/home-screen icons cut from the channel logo. |
| `Frontend/data/reviews.json` | Fiverr reviews shown in the Hire section. Empty array = section hidden. |
| `Frontend/vite.config.js` | Vite config, `@root` alias to the repo root. |
| `assets/Logo.jpg` | Full-size logo (kept for README/social use). |
| `Frontend/data/videos.json` | Newest 16:9 uploads (id, title, date), newest first. Written by the video updater; the first entry is the featured "Latest video". |
| `scripts/update-videos.js` | Reads the channel's public RSS feed, filters out uploads without 16:9 video streams (including Shorts), and rewrites `videos.json` only if it changed. Remembers earlier checks (`videos` = verified 16:9, `skipped` = Shorts/non-16:9) so only NEW uploads trigger a watch-page request; retries 429/5xx with backoff, and a failed check is a warning, not a failed job. Needs `YOUTUBE_CHANNEL_ID` or `YOUTUBE_CHANNEL_URL`. |
| `.github/workflows/update-videos.yml` | Runs the video updater every 3 hours and commits changes (which triggers a redeploy). |
| `scripts/update-subscribers.js` | Updates `subscribers.json`. Order: YouTube Data API if `YOUTUBE_API_KEY` is set (most reliable), then the channel home page, then `/about`. If everything fails it keeps the last number and prints a warning instead of failing the job. |
| `.github/workflows/update-subscribers.yml` | Daily job that runs the script and commits the JSON. |

## Design

- Palette from the logo: ink `#0b0a0a`, bone `#ece5d4`, vermilion `#d9513c`. One loud full-bleed vermilion block ("Hire me").
- One typeface, Archivo Variable (self-hosted), weight 900 and the width axis for headings.
- Motion (all `transform`/`opacity`, no canvas, no filters, no scroll hijacking):
  - hero: the logo figure dashes in with a skew, then floats and leans toward the mouse; speed streaks sweep across every 7 s; letters of the title drop in and jump on hover
  - scrolling thumbnail strip (pauses on hover)
  - scroll reveals via one IntersectionObserver (`data-reveal`, `data-mask`)
  - card hover: zoom + pop-in play button; hire rows wipe to ink; scroll progress bar (CSS scroll timeline where supported)
- `prefers-reduced-motion` turns animation off and shows everything.
- `Frontend/src/assets/hero-figure.webp` has a transparent background (so it sits on any page colour). Colours are the site palette: red `#d9513c`, cream `#ece5d4`. The logo and favicons are the same art cropped square on `#0b0a0a`.

## Behaviour notes

- Clicking any video (hero button, strip, featured, grid) opens an in-page player: a YouTube no-cookie embed that only loads on click. Esc, backdrop click or Close shuts it; ctrl/cmd/middle click still opens YouTube in a new tab. Videos whose owner disabled embedding will show YouTube's own message; the modal has an "Open on YouTube" link.
- Reviews: copy real reviews from your Fiverr gig into `Frontend/data/reviews.json` as `[{ "name": "buyer_name", "country": "Country", "rating": 5, "text": "Review text" }]`. Fiverr has no public embed or API, so these are pasted by hand.

- Videos come from `Frontend/data/videos.json` (up to 13 16:9 uploads shown, newest first); Shorts and other non-16:9 uploads are excluded. The GitHub Action refreshes it every 3 hours from the channel RSS feed and YouTube player dimensions, so a new upload appears after the next run plus a redeploy. Run it on demand from the Actions tab ("Update latest videos" -> Run workflow).
- Titles come from the feed data; any missing ones are fetched from YouTube oEmbed after first paint and cached in `localStorage` (`dhia-video-titles-v1`). If blocked, cards show "Watch on YouTube".
- Thumbnails use `hqdefault.jpg` cropped to 16:9.
- Links: Fiverr (`FIVERR_URL`), Patreon (`PATREON_URL`, first row in `SUPPORT_LINKS` and a footer button), Gumroad store (last row in `SUPPORT_LINKS`, shown dimmed via `soft: true`), Discord tag (`DISCORD_TAG`), email (`EMAIL`).
- Pricing: `TIERS` (Basic/Standard/Premium/Custom quote), `EXTRAS` and `STEPS` constants at the top of `App.jsx`. Edit prices there. "Order <tier>" buttons preselect the package in the form.
- Order form (`OrderForm`, section `#order`): no server. On submit it opens the visitor's email app with the whole brief written (`mailtoOf`) to `EMAIL`, and shows backup buttons: Open in Gmail (`gmailOf`), Open email app again, Copy message, plus the Discord tag. Hidden `website` field is a honeypot. Scene text is capped at 900 characters so the mailto link stays short enough. No payment details are shown on the site; they are sent privately after the scope is agreed.

## Run locally

    cd Frontend
    npm install
    npm run dev

## Build

    npm run build
    npm run preview

Output goes to `Frontend/dist/`.

## Subscriber count updater

    YOUTUBE_CHANNEL_ID="YOUR_CHANNEL_ID" node scripts/update-subscribers.js

The script scrapes YouTube page markup and may break if that changes. The count is only as fresh as the last successful run.

## Deployment

Vercel: root directory `Frontend`, build command `npm run build`.

## Optional: reliable subscriber count (YouTube Data API)
Scraping YouTube pages breaks whenever YouTube changes its markup. The official API does not.
1. Google Cloud Console -> create a project -> enable "YouTube Data API v3" -> Credentials -> Create API key (restrict it to that API).
2. GitHub repo -> Settings -> Secrets and variables -> Actions -> New repository secret `YOUTUBE_API_KEY`.
3. In `.github/workflows/update-subscribers.yml`, add this line to the `env:` block of the "Update subscribers count" step:
   `YOUTUBE_API_KEY: ${{ secrets.YOUTUBE_API_KEY }}`
The script then uses the API first and only falls back to page scraping if the API call fails.
