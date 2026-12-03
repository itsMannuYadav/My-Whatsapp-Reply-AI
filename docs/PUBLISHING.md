# Publishing checklist

## 1. Website (do this first: the store listing links to it)

1. Push the repository to GitHub (or deploy `website/` with the Vercel CLI).
2. In Vercel: **New Project** → import the repo → **Root Directory** `website` → Framework *Next.js*.
   The build command (`npm run build`) produces a static site in `website/out`.
3. Add the domain `replyai.mannuyadav.me` in Vercel → Settings → Domains, and create the DNS
   record it asks for (a `CNAME` for `replyai` pointing to `cname.vercel-dns.com`) at your DNS
   provider.
4. Open `https://replyai.mannuyadav.me/privacy/` and check it loads.

Using a different address? Change it in **both** `src/shared/constants.ts` (`SITE_URL`) and
`website/src/lib/site.ts` (`url`), then rebuild the extension and the site.

## 2. Build and check the extension

```powershell
npm run verify
```

This typechecks, lints, runs the unit and browser tests, builds the production bundle and writes
`release/my-whatsapp-reply-ai-v<version>.zip` (it refuses to package if a check fails).

Then load `dist/` in Chrome (chrome://extensions → Developer mode → Load unpacked) and try it on
real WhatsApp Web once: Replies button visible, three suggestions, insert, send, learn.

## 3. Store graphics

```powershell
npm run icons
```

```powershell
npm run screenshots
```

Everything ends up in `assets/store/` (see the table in `docs/STORE_LISTING.md`).

## 4. Chrome Web Store dashboard

1. https://chrome.google.com/webstore/devconsole → **New item** → upload the zip from `release/`.
2. Fill **Store listing**, **Privacy practices** and **Distribution** from `docs/STORE_LISTING.md`.
3. Submit for review. Tip: publish as **Unlisted** first and share the link with friends; switch to
   Public once you're happy.

## 5. After approval

1. Put the listing URL in `website/src/lib/site.ts` → `chromeStoreUrl`. Every "Get it free" button
   becomes "Add to Chrome — free" and links to the store, and the setup guide drops the manual
   install steps. Redeploy the website.
2. Optionally add a support e-mail in `website/src/lib/site.ts` → `supportUrl` (`mailto:…`).

## Releasing an update

1. Bump `version` in `package.json` (the manifest version is taken from it at build time).
2. Add an entry to `CHANGELOG.md`.
3. `npm run verify`, upload the new zip in the dashboard, submit.
