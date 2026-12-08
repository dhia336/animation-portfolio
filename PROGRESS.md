# Progress

## Status (redesign + performance pass)
- Builds cleanly (`vite build`) and lints cleanly. Checked in headless Chromium at 1440 and 390 px wide: layout OK, no horizontal scroll. (untested: real phones, real YouTube thumbnails/titles, Vercel deploy, scroll smoothness on low-end devices)
- Bundle: JS 197 kB (62 kB gzip), CSS 6 kB. Before: Three.js, GSAP, Lenis, motion, use-gesture all shipped.

## Changes
1. **Lag sources removed.** Three.js ASCII "ANIMATOR" canvas; 3D DomeGallery with drag physics; ElectricBorder (animated SVG filter); GSAP ScrollReveal with blur; looping Shuffle title; ClickSpark canvas; animated Counter; FlowingMenu marquee; StaggeredMenu; Lenis smooth scroll (also forced on touch); JS scroll parallax; loading screen that waited on 12 oEmbed calls plus 12 image preloads.
2. **Replaced with CSS-only equivalents.** `html { scroll-behavior: smooth }`, plain sticky header (3 links, no hamburger), static video list.
3. **Design reset.** Dropped the neon-red-glow-on-black look, gradient washes, glass cards and pixel font. New identity from the logo: ink/bone/vermilion, Archivo Variable, left-aligned, rules instead of cards.
4. **Hero (superseded by #10).** Subscriber count is a sentence, not stat cards.
5. **Videos.** First video featured, rest in a 3/2/1 column grid. Hover moves a red frame behind the thumbnail (transform only).
6. **Titles** load after first paint, never block rendering, cached in localStorage.
7. **Sections merged:** Support + Commissions -> "Hire me"; Contact kept as footer. Anchors now `#videos`, `#hire`, `#contact`.
8. **Cleanup.** Removed `src/reference_components`, `src/Shuffle`, Pixelify Sans fonts and zip (290 kB), unused Vite/React/hero assets, full-size logo copy in `Frontend/src/assets`. Fixed `__dirname` lint error in `vite.config.js`. Replaced default purple Vite favicon.

## Round 2 (feedback: hero weak, site boring, no transitions)
9. **Root cause of "boring":** round 1 removed the heavy effects but replaced them with nothing. Hand-drawn SVG run cycle looked crude.
10. **Hero rebuilt** around the actual logo figure: dash-in, float, mouse lean, speed streaks, per-letter drop-in and hover jump. Removed the SVG run cycle.
11. **Added** thumbnail strip, scroll reveals, masked headings, card play-button hover, red "Hire me" block, ink wipe on rows, copy-to-clipboard Discord tag, scroll progress bar.
12. **Perf rules kept:** transform/opacity only, one IntersectionObserver, one rAF-throttled pointer handler (mouse only), `content-visibility:auto` on below-fold sections, no blend modes (logo background converted to real transparency instead). Bundle JS 66 kB gzip.
13. **Not verified:** frame rate on real phones, and real thumbnails (sandbox cannot reach youtube.com). Marquee/strip is 24 lazy images.

## Round 3
14. **In-site player.** `VideoModal` (YouTube nocookie embed, autoplay on click, Esc/backdrop/Close, scroll lock, focus returns to the clicked item). Nothing loads until click. Tested: opens with correct embed URL and closes on Esc (untested: real playback, embed-disabled videos, iOS fullscreen).
15. **Favicon** was my stick figure, not the channel logo. Replaced with PNG icons cropped from `assets/Logo.jpg` (32, 192, apple-touch 180).
16. **Fiverr reviews.** No API/embed exists and scraping is fragile and unverifiable, so reviews come from `data/reviews.json` (ships empty, section hidden). Layout checked with temporary sample data, then removed. **Update:** 9 real reviews transcribed from the owner's Fiverr screenshots into `data/reviews.json` (tedproduction39 appears 3 times: three separate reviews). `Stars` draws fractional ratings as partial stars (4.7 = four full stars + 70% of the fifth, plus the number 4.7). The Kenya review was completed with the full text supplied by the owner; verify usernames against Fiverr (esp. `moranlc`).

## Decisions
- Removed rather than tuned the heavy effects: each ran continuous GPU/JS work, which is what caused phone lag.
- Self-hosted font instead of Google Fonts to avoid an extra third-party request.
- Brand badges (G, fi) dropped; text links are clearer.

## Known limitations
- Thumbnails and titles need access to youtube.com; offline they show blank boxes / "Watch on YouTube".
- Subscriber updater depends on YouTube markup.
- `Frontend/README.md` is still the Vite template text.

## TODO / ideas
- If it still lags on a phone, first try: remove `.fig__float` and `.streaks`, then pause the strip when off-screen.
- Add a real animated clip in the hero if the channel has a short one.
- Upwork link when available.
