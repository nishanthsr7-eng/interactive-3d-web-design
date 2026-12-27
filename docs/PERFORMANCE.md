# Performance

## Lighthouse

Lighthouse 12, desktop preset, run against the live site on 6 October 2026:

| Performance | Accessibility | Best practices | SEO |
| --- | --- | --- | --- |
| 61 | 96 | 100 | 92 |

| Metric | Value |
| --- | --- |
| First Contentful Paint | 1.2 s |
| Largest Contentful Paint | 2.9 s |
| Total Blocking Time | 160 ms |
| Cumulative Layout Shift | 0.28 |

These predate the current sketchbook and layout-shift fix; the live site has not
been re-run since. Scores vary between runs and machines. Treat these as a baseline, not a
guarantee.

## Loading, measured locally

Headless Chrome, 1440x810, against a Brotli-compressing local server with the
same cache rules, December 2026. "Ready" is when the preloader lifts; it holds
for at least 2.4 s by design, so its mark can finish drawing.

| Connection | First paint | Ready, first visit | Ready, repeat visit |
| --- | --- | --- | --- |
| 20 Mbps, 30 ms | 0.7 s | 3.3 s | 2.7 s |
| 10 Mbps, 40 ms | 0.7 s | 3.3 s | 2.7 s |
| 1.6 Mbps, 150 ms (slow 4G) | 0.9 s | 5.5 s | 3.4 s |

A first visit downloads about 750 KB before the page is ready and 1.6 MB after
scrolling to the end; a repeat visit, 13 to 69 KB. Layout shift is 0 on load and 0.001
after scrolling the whole page.

## Scrolling, measured locally

Headless Chrome with an empty profile (so no cached shaders) and no frame cap,
1440x810, RTX 5050 laptop GPU, CPU slowed 4x, December 2026:

| | Result |
| --- | --- |
| Page ready | about 3.5 s |
| Sketchbook, median frame | 3.9 ms |
| Sketchbook, 99th percentile | 7.5 ms |
| Sketchbook, longest frame | 16 ms |
| Hero to sketchbook, longest frame | 43 ms, once, on a first visit |

The same laptop's integrated GPU, an AMD Radeon 610M (one of the slowest still
sold), with the CPU at full speed: 72 to 74 fps through the sketchbook in the last
two runs (earlier runs ranged from 69 to 128), median frame 12 to 13 ms, 95th
percentile about 22 ms. On a first visit a few single frames take 70 to 240 ms, as
sections hand over.

With no GPU at all (software rendering) the sketchbook runs at about 10 fps.

`core/quality.js` steps down when frames run over 22 ms: the hero gives up its
bloom, then resolution; the sketchbook gives up resolution.

## What ships

Sizes from `npm run build`, gzipped with level 9:

| File | Minified | Gzipped |
| --- | --- | --- |
| `js/site-[hash].js` (three.js, GSAP, Lenis, site code) | 700 KB | 200 KB |
| `js/wheel-[hash].js` (React, framer-motion, photo components) | 296 KB | 97 KB |
| `css/main.css` | 29 KB | 8 KB |
| `css/wheel-[hash].css` | 9 KB | 2 KB |

| Assets | Size |
| --- | --- |
| Project photos (`assets/house/`, WebP) | 0.8 MB |
| Sketchbook plates (`assets/sketchbook/`) | 260 KB |
| Baked model (`assets/model/`) | 176 KB |
| Phone preview video (`assets/video/`, only loaded on phones) | 8 MB |

## What has been optimised

- **Baked model.** The hero loads about 170 KB of quantised edges instead of a
  116 MB model. See [DECISIONS.md](DECISIONS.md#3-pre-processing-the-3d-model-offline).
- **Tree-shaken libraries.** three.js, GSAP and Lenis are bundled by Vite, so
  only the parts the site imports ship. An earlier version loaded three.js's
  unminified 1.3 MB build directly.
- **Long caching.** Bundles have content-hashed names, so `public/_headers`
  caches them for a year. Photos and model files are cached the same way.
- **Photos as WebP.** The project photos are WebP at the sizes they are
  shown (polaroids at 900 px wide), down from 2.3 MB of JPEG, and lazy-loaded.
- **Model preload.** `index.html` preloads the baked model from `<head>`, so it
  downloads alongside the JS bundle instead of after it runs.
- **Idle render loop.** Once the hero has faded out, the WebGL loop stops
  rendering, so the bloom passes no longer run under the DOM sections.
- **Preview video only on phones.** The gate sets the video's source only when
  the notice is shown, so desktop visitors never download it.

## What's next

- **Bundle size.** The site bundle is a single 200 KB gzipped file. Splitting
  the hero from the rest would let the first paint happen sooner.
