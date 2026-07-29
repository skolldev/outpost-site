# outpost-site

Marketing landing page for [Outpost](https://github.com/skolldev/outpost) - a
self-hosted, Sentry SDK compatible observability backend.

Astro 5 + Tailwind v4.

```bash
pnpm install
pnpm dev
pnpm build
pnpm preview
```

## Design tokens

`src/styles/global.css` copies the product UI's tokens verbatim from
`outpost/ui/src/styles.css`, so screenshots of the app sit natively in the page
instead of looking pasted in. If you change a token there, change it here.

## Reviewing a change

`scripts/review.mjs` renders the built page at 1440 / 768 / 375px in both
themes into `.review/`, reporting page height and any console errors:

```bash
pnpm preview --port 4321 &
node scripts/review.mjs
```

## Before deploying

`astro.config.mjs` still has a placeholder `site:` URL, and there is no CI
workflow - deploy target is undecided. Set both, and add `public/og-image.png`
(referenced by the OG tags, currently missing).
