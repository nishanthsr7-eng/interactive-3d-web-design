# Changelog

## Unreleased

- The README demo, tour video, design screenshots and share image show the
  current site.

## v1.1.0 — 2026-12-28

### Changed

- The sketchbook is now a red cloth-bound book in a dark studio. The hero house
  shrinks and flattens into the drawing on its cover, the lights come on, the
  cover swings over and the pages riffle after it. Each picture runs across a
  whole spread with the fold on its seam: drawing on the left, building on the
  right. Scrolling triggers each page turn, which then plays out by itself. It
  replaces the drag-to-turn album, its magnifier and the elevation-ink
  transition. Plates 5-8 are no longer shipped.
- The sketchbook's words are HTML, and "Start your drawing" is a real link.
- Instrument Serif is gone; the whole site is set in Inter.
- The masthead highlights the section being viewed.
- Phones see a short notice, without the preview video.
- The hero wireframe is re-baked with whole outlines instead of loose edges.
  The bake used to keep the 13,000 individually longest edges, which cut
  curved trims, rails and roof edges into pieces with line ends hanging in
  mid-air. Edges are now joined into continuous outlines first, and each
  outline is kept or dropped as a whole, ranked by its longest edge. Same
  segment budget, same framing, base rings included. The model URLs carry a
  version so returning visitors don't keep the old bake from cache.

### Performance

- Shaders are compiled for the target they are drawn into, off the main thread,
  so a first visit no longer freezes while the page loads.
- The sketchbook has one shadow-casting light and no post-processing, draws only
  when something moves, and is warmed up behind the preloader.
- The hero drops its bloom, then some resolution, on a GPU that cannot keep up.
- The unused velocity-warp pass is gone.
- Layout shift is 0: the hero title animates with transforms instead of
  letter-spacing.

### Fixed

- The footer's year no longer breaks onto its own line.
- The opening fly-through around the house no longer goes missing on refresh.
  Reloading while scrolled used to restore the old scroll position, and the
  hero's scroll trigger then took the camera before the intro could play. The
  page now always starts at the top, and the intro and scroll position are
  blended into one camera instead of fighting over it. The intro also waits
  for the tab to be visible.
- The intro's look-at target now starts from the intro pose instead of
  snapping to the end pose on the first frame.

### Production

- SEO: canonical URL, Open Graph and Twitter cards with a 1200×630 share
  image, `GeneralContractor` structured data, `robots.txt`, `sitemap.xml`,
  and a real `404.html` (Cloudflare Pages otherwise answers every unknown path
  with the home page and a 200).
- Security headers: Content-Security-Policy, HSTS, `X-Frame-Options`,
  `Cross-Origin-Opener-Policy` and `Permissions-Policy`. `npm run serve` now
  applies the same site-wide headers locally.
- The hero model is preloaded from `<head>`, in parallel with the JS bundle.
- Project photos are WebP at the sizes actually shown (2.3 MB → 0.8 MB) and
  lazy-loaded.
- The WebGL render loop idles once the hero has faded out, instead of running
  the bloom pipeline every frame for the rest of the page.
- `<noscript>` fallback that hides the preloader and shows the content.

## v1.0.0 — 2026-10-06

First release.

### Site

- Hero with a glowing wireframe house that assembles in construction order and
  turns away as you scroll, drawn from a model baked down to its feature edges.
- Page-turning 3D sketchbook with drag and arrow-key page turns and a
  magnifier.
- Scattered polaroid photo wall and a drag-to-reveal drawing/photo slider,
  built as a small React island.
- Scroll-driven lamp glow, custom cursor, split-text reveals and smooth
  scrolling.
- Enquiry form with validation, delivered through Web3Forms, with a mail-client
  fallback when no endpoint is set.
- Desktop-only gate. Phones see a notice with a looping preview video.
- `prefers-reduced-motion` support.

### Engineering

- Two Vite builds into `dist/` with content-hashed bundles and long-lived
  caching.
- ESLint, Prettier and type-checking across both halves of the codebase.
- Vitest unit tests for the form rules and the wireframe loader.
- GitHub Actions CI running lint, format check, typecheck, tests and the build
  on every push and pull request.
- Deployed on Cloudflare Pages.
