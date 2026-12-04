# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

ArtVista's marketing website (second edition), hosted on Netlify. All source code lives under `art-vista/` — run all npm commands from that directory. There is no test suite.

## Commands

All commands must be run from `art-vista/`:

```bash
cd art-vista

npm run start    # Local dev WITH Netlify functions (netlify dev on port 8888, proxies to vue-cli-service)
npm run serve    # Local dev WITHOUT Netlify functions (Vue CLI only)
npm run build    # Production build → dist/
npm run lint     # ESLint (vue3-essential + eslint:recommended) with Prettier, auto-fixes
```

Use `npm run start` for anything touching `/.netlify/functions/*` (artwork search, email signup); use `npm run serve` for pure frontend work. Netlify config is in `art-vista/netlify.toml`; `public/_redirects` sends every path to `index.html` for SPA history routing.

## Architecture

### Tech Stack
- **Vue 3** with Vue CLI (webpack, not Vite), Vue Router 4, Vuex 4 (store is empty — state lives in components)
- Plain JavaScript (no TypeScript), plain CSS (no Tailwind/framework)
- **Netlify** for hosting and serverless functions (`node-fetch` v2 + `form-data` in functions)
- **FontAwesome** for icons, **Inter** font

### App Shell (`src/App.vue`)
Shows `LoadingScreen` for 2.5s on first load, fades it out, then shows the routed view. `StickyCtaBar` is rendered globally below the router view. `#app` is max-width 1600px centered; page background is `#1a0933`.

### Routing (`src/router/index.js`)
| Path | View |
|---|---|
| `/` | Home |
| `/api` | Api |
| `/blog` | Blog |
| `/blog/:slug` | BlogPostDetail |
| `/about` | About |
| `/Contact` | Contact (note capital C) |
| `/terms` | Terms |

Unknown paths redirect to `/`. Navigation always scrolls to top.

### Views & Components
Views (`src/views/`) are thin shells composing components from `src/components/`. Every view wraps itself in `Header` … `Footer`. Only `Home` is in the main bundle; all other routes are lazy-loaded (`() => import(...)`) in the router.

- **Home**: `Header → Hero → Reviews → Stats → [ForArtEnthusiasts | ForArtists] (side-by-side "audience-row") → ForMuseums → Footer`
- **Api**: `Header → HeroApi → Footer`. `HeroApi` contains `ApiSearch`, the interactive artwork-recognition demo.
- **`PromoVideo`**: shared `<video>` wrapper used by both audience cards. Lazy-plays a muted MP4 via IntersectionObserver, pauses off-screen, respects `prefers-reduced-motion`.
- **`src/composables/useNewsletter.js`**: shared newsletter signup state + submit used by `Hero` and `Blog` (Options API components call it from `setup()`).

### Blog
Blog posts are **static HTML files** in `public/blog-posts/<slug>.html`. `BlogPostDetail` fetches `/blog-posts/${slug}.html` at runtime and injects it. The post list in `Blog.vue` is hardcoded — adding a post means adding both the HTML file and a card/`router-link` in `Blog.vue`.

### Netlify Serverless Functions (`netlify/functions/`)
Backend proxy layer that hides the ArtVista API secret from the browser. Every function first exchanges `ARTVISTA_SECRET_TOKEN` for a short-lived `id_token` via `GET {BASE}/get_custom_token/?token=…`, then calls the real endpoint with that token.

- **`analyze.js`** — `POST` multipart image (from `ApiSearch.sendImageToAPI`) → forwards raw body to `/get_bbox_for_website/` → returns bounding boxes. If none are returned, the frontend falls back to the full image as one box.
- **`search.js`** — `POST` JSON `{ bbox, imageData: <base64 jpeg crop> }` (crop is done client-side on a canvas in `ApiSearch`) → builds multipart form → `/artwork_search_for_website/` → returns match results.
- **`save_email.js`** — `POST` JSON `{ email_to_save }` (also accepts `GET ?email_to_save=`). Mints the token server-side like the other two; a caller-supplied `token` is still honoured for backwards compatibility.

### Environment variables
Set in the Netlify dashboard and in a local `art-vista/.env` (gitignored, not present in a fresh checkout):
- `ARTVISTA_API_BASE_URL` — base URL of the ArtVista backend
- `ARTVISTA_SECRET_TOKEN` — secret used to obtain short-lived tokens

No `VUE_APP_*` variables are needed; the browser never talks to the ArtVista backend directly.

### Styling
- Global styles: `src/assets/styles/global.css` (imported in `main.js`); `App.vue` also holds body/scrollbar/`#app` rules
- Component styles are `<style scoped>`
- Brand colors: Blue `#1D88F0`, Purple `#BF03B0`; dark background `#1a0933`
- Mobile breakpoint used throughout: `max-width: 767px`/`768px`
- Card backgrounds use the CSS custom properties `--bubbles-blue-purple`, `--bubbles-teal-magenta`, `--bubbles-gold` (radial-gradient stacks defined in `global.css`). These replaced 2.5 MB PNGs — don't reintroduce bitmap backgrounds.
- Avoid `backdrop-filter` on elements that sit directly over the page background; it's invisible there and expensive to paint. It is intentionally kept only on `Header` and `StickyCtaBar`, which overlay content.
- Fonts (Inter + Judson) are loaded once from `public/index.html`; don't add `@import` font rules in components.

### Media assets
- Promo clips are MP4 (`promo.mp4`, `promo2.mp4`) with WebP posters. Never commit GIFs for video content; if a clip changes, re-encode with ffmpeg (`libx264`, `yuv420p`, `+faststart`, crf ~28–30).
- Prefer WebP for new raster images. `src/assets/api_images/` are the demo photos for `ApiSearch` (bundled via `require.context`, one loaded at a time).
- `WebDesign.vue` and `src/assets/background_paintings/`, `imac.png`, `Iphone.png`, `iphone_images/` are currently unreferenced.

## Code Style

- Prefer `<script setup>` (Composition API) for new components; several existing components and most views still use Options API — don't rewrite them unless asked
- Descriptive boolean names (`isLoading`, `hasError`)
- `@` alias resolves to `src/`
- `vue/multi-word-component-names` is disabled, so single-word component names are fine
- `vue/setup-compiler-macros` env is enabled, so `defineProps`/`defineEmits` need no import
- Some comments in the codebase are in Turkish; that's expected

## Working conventions (from `.cursorrules`)

- Keep changes scoped to what was asked; don't refactor or "improve" unrelated code
- If you spot a security flaw, tell the user rather than silently patching around it
- The maintainer is not a front-end engineer — explain *why* a fix works, concisely
- If asked about Netlify and you don't know the answer, say so
