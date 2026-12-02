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

## Screenshots

`src/assets/screens/` holds light and dark captures of a local Outpost filled
by the product repo's demo seeder. To refresh them, in `../outpost` run
`docker compose up -d` and `python3 demo/seed/seed.py --live` (leave it
running), then `pnpm capture` here. `scripts/capture.mjs` lists the shots and
how each entity is picked.

## Reviewing a change

`scripts/review.mjs` renders the built page at 1440 / 768 / 375px in both
themes into `.review/`, reporting page height and any console errors:

```bash
pnpm preview --port 4321 &
node scripts/review.mjs
```

## Deployment

Deployed to Cloudflare Workers. `site:` in `astro.config.mjs` is set to
`https://getoutpost.dev`, which is what resolves the canonical link and the
absolute OG image URL - change it there if the domain changes.

The build is fully static (`astro build` into `dist/`), so no Astro adapter is
needed; Workers serves `dist/` as static assets. There is no `wrangler.jsonc`
and no CI workflow in this repo, so the build command, output directory and
custom domain live in the Cloudflare dashboard rather than in version control.
