# Schnittstellenpass

Website of the Schnittstellenpass football podcast: an [Angular](https://angular.dev) 22 single-page app, prerendered at build time and hosted on Netlify, with texts editable through Decap CMS. The app runs without zone.js (zoneless change detection, the default since Angular 21); component state lives in signals.

Use the Node version from `.nvmrc` (Node 24) and run `npm ci` once.

## Spotify API Configuration

This application integrates with the Spotify Web API to fetch podcast episode data and show information.

### Setup Instructions

1. **Create a Spotify Developer Account**
   - Go to [Spotify Developer Dashboard](https://developer.spotify.com/dashboard)
   - Log in with your Spotify account
   - Click "Create app"

2. **Configure Your App**
   - App name: `Schnittstellenpass` (or your preferred name)
   - App description: `Podcast website integration`
   - Redirect URI: `http://localhost:4200` (for development)
   - Which API/SDKs are you planning to use?: Select "Web API"
   - Accept the terms and click "Save"

3. **Get Your Credentials**
   - After creating the app, you'll see your **Client ID**
   - Click "Show client secret" to reveal your **Client Secret**
   - Copy both values

4. **Configure the Netlify Function**
   - The credentials are used only by the Netlify function `netlify/functions/spotify.mts`. The browser talks to that function at `/.netlify/functions/spotify` and never sees the credentials.
   - In the Netlify site settings under *Environment variables*, set `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`. Their scope must include **Functions** and **Builds**.
   - Builds: `scripts/fetch-episodes.mjs` calls the same function before `ng build` and writes the latest episodes to `public/generated/episodes.json`. Prerendering puts them into the HTML of the start page, so search engines see them. Without the Builds scope the build still succeeds, the page then only loads the episodes in the browser.
   - `SPOTIFY_SHOW_ID` is optional; it defaults to the Schnittstellenpass podcast.

### Episode pages

`scripts/fetch-feed.mjs` reads the podcast's public RSS feed (`LINKS.rssFeed`) before every build and writes one page per episode under `/folgen/<slug>`, the archive `/folgen` and `public/sitemap.xml`. No credentials needed. New episodes get their page with the next build (any deploy, e.g. after a CMS change). If the feed cannot be read, the Netlify build stops and the last deploy stays online.

### Important Notes

- **Never put the Client Secret into `src/environments/*` or any other frontend file.** Everything under `src/` is shipped to the browser. The Client Credentials flow is server-to-server only.
- **Never commit your actual credentials to Git!**
- For local development with Spotify data, run `npx netlify dev` instead of `ng serve`: it serves the app together with the function. Put the credentials into a `.env` file in the project root (already git-ignored). With plain `ng serve` the function is not available and the "Aktuelle Folge" card shows its fallback content.

## Instagram Feed ("Aus der Kabine")

The four tiles in the "Aus der Kabine" section show the latest Instagram posts. The Netlify function `netlify/functions/instagram.mts` loads them from the Instagram API and also serves their images. Visitors therefore only talk to this site, never to Instagram or Meta, so no cookie consent is needed for the feed. Clicking a tile opens the post on Instagram. Without a token the tiles keep their placeholders.

The function keeps the last good posts and their images in Netlify Blobs (store `instagram`, keys `fallback/…`). If Instagram rejects the token or cannot be reached, it serves those instead, so the tiles keep showing the latest known posts until the token is replaced. Such answers carry the header `X-Instagram-Fallback: true` and are cached for 5 minutes only; the daily feed check (below) reports them as an outage. Before the first successful request after a deploy nothing is saved, and the tiles show their placeholders on an error.

### Setup Instructions

1. **Professional account**
   - The Instagram account must be a Business or Creator account (Instagram app → Settings → *Account type and tools*).

2. **Create a Meta app**
   - Go to [Meta for Developers](https://developers.facebook.com/apps) and click *Create app*.
   - Choose the Instagram use case (Instagram API with Instagram Login).

3. **Generate an access token**
   - In the app dashboard, open *Instagram → API setup with Instagram login*.
   - Under *Generate access tokens*, click *Add account* and log in with the Schnittstellenpass account.
   - Copy the token; it is shown only once. The permission `instagram_business_basic` is sufficient.
   - If the account cannot be added, give it the *Instagram Tester* role under *App roles* and accept the invite in Instagram (Settings → *Website permissions → Apps and websites → Tester invites*).

4. **Configure the Netlify Function**
   - In the Netlify site settings under *Environment variables*, set `INSTAGRAM_ACCESS_TOKEN`. Its scope must include **Functions**.
   - Trigger a new deploy so the functions pick up the variable.

### Token renewal

- The token is valid for 60 days. The scheduled function `netlify/functions/instagram-token-refresh.mts` renews it once a week and stores the renewed token in Netlify Blobs (store `instagram`). Nothing has to be done manually.
- Scheduled functions only run on the published production deploy. Their runs are visible in Netlify under *Logs → Functions → instagram-token-refresh* ("Instagram token refreshed, valid for 60 days").
- If the token does expire (e.g. the site was paused for two months), it cannot be renewed anymore: generate a new one (step 3) and replace `INSTAGRAM_ACCESS_TOKEN`. A changed environment variable always takes precedence over the stored token.
- Meta also invalidates a token before it expires, for example when the password of the Instagram or linked Facebook account changes, after *log out of all devices*, or after a security check. The feed then shows its placeholders, and the function log names the reason ("The session has been invalidated …"). Such a token cannot be renewed either: generate a new one and replace `INSTAGRAM_ACCESS_TOKEN` as above.

### Important Notes

- **Never put the access token into `src/` or any other frontend file.**
- Reels are left out; the tiles show the latest photos and carousels.
- The post list is cached on the Netlify CDN for 15 minutes and the images for 7 days, so a new post can take up to about 15 minutes to appear.
- For local development, put `INSTAGRAM_ACCESS_TOKEN` into `.env` and run `npx netlify dev`.

## Merch shop (Shopify)

The section "Shop" on the start page (`#shop`, between host and Instagram) previews the products of one Shopify collection. The shop itself runs on Shopify (own theme, own subdomain); the website only shows the products and links there.

- `netlify/functions/shopify.mts` reads the products at request time from Shopify's Storefront API (title, price, sizes, availability, picture) and also serves the product pictures. Visitors' browsers never contact Shopify before they click, so the CSP stays at `'self'` and no cookie consent is needed.
- "Kaufen" is a plain link to Shopify's cart permalink `https://<shop>/cart/<variant id>:1` and opens in a new tab; products with sizes get a size selection first. "Zum Shop" opens the shop's start page.
- A change in Shopify (price, picture, new product) needs no new build: the list is cached for 5 minutes in the browser and 15 minutes on Netlify's CDN, pictures for a day and a week (their URL changes with a new picture).
- The section and the navigation entry only appear when "Shop-Bereich anzeigen" is on in the CMS (*Startseite → 5 · Shop*) **and** the collection has products. If Shopify cannot be reached or the collection is empty, both stay hidden. While the switch is off, the site does not call the function at all.

### Setup Instructions

1. **Sales channel for the Storefront API**: in the Shopify admin, install Shopify's *Headless* app (*Sales channels → Add sales channel → Headless*, or from the Shopify App Store) and create a storefront there. Its *Public access token* is optional: without it the function uses the tokenless Storefront API, which covers products and collections.
2. **Collection**: create a collection with the products to show (e.g. handle `merch`; the handle is at the end of the collection's URL in the admin). Publish the collection **and** its products to the *Headless* channel (and to the *Online Store*, so the product pages work). The site shows the first six products in the collection's sort order.
3. **Netlify environment variables** (*Site configuration → Environment variables*, scope must include Functions):
   - `SHOPIFY_STORE_DOMAIN` – the shop's myshopify.com address, currently `equjej-af.myshopify.com` (not a custom domain)
   - `SHOPIFY_COLLECTION_HANDLE` – handle of the collection, e.g. `merch`
   - `SHOPIFY_STOREFRONT_TOKEN` – optional, the public access token from step 1
4. **Own domain** `shop.schnittstellenpass.de`: add a DNS record `CNAME shop → shops.myshopify.com` where schnittstellenpass.de is managed, connect it in Shopify under *Settings → Domains → Connect existing domain* and make it the primary domain. The cart links follow the primary domain automatically; `SHOPIFY_STORE_DOMAIN` stays the myshopify.com address.
5. Trigger a deploy so the function picks up the variables, check `https://schnittstellenpass.de/.netlify/functions/shopify` (JSON with `products`), then switch the section on in the CMS and set the shop address there.

### Important Notes

- Prices are read for Germany (`@inContext(country: DE)`); the cart links use the shop's primary domain from Shopify.
- The function uses Storefront API version `2026-10` (`API_VERSION` in the function). Shopify supports each version for about a year; update it once a year.
- **Never put a private Storefront or Admin API token into `src/`**; the public token also belongs into the Netlify variable only.
- The shop needs its own legal pages (Impressum, AGB, Widerrufsbelehrung, Datenschutzerklärung) in Shopify. The website's privacy policy (section 5 and 6) covers only the preview and the link to the shop.
- Locally the section shows only with `npx netlify dev` and the variables in `.env`, and with the switch on in `public/content/shop.json`.
- Unit tests of the function: `npm run test:functions` (Node's test runner, `netlify/tests/`).

## Feed check

`.github/workflows/feed-check.yml` checks every morning that the Instagram and Spotify functions on the live site deliver posts and episodes (`scripts/check-feeds.mjs`). Each request carries a unique query parameter, so it passes Netlify's CDN cache and really reaches Instagram and Spotify.

- An Instagram answer from the saved posts (`X-Instagram-Fallback`) counts as a failure, although visitors still see posts.
- If a feed fails (after one retry a minute later), the workflow opens an issue labelled `feed-ausfall`, assigned to the repository owner, so GitHub sends a mail. While it is open, no second issue is opened. When the feeds work again, the workflow closes it.
- Run it by hand under *Actions → Feed-Check → Run workflow*, or locally with `node scripts/check-feeds.mjs`.
- GitHub pauses scheduled workflows of public repositories after 60 days without commits and warns by mail beforehand. Re-enable it under *Actions → Feed-Check*.

## Development server

Run `npm start` (or `npx ng serve`) for a dev server and open `http://localhost:4200/`. The app reloads when a source file changes. The Netlify functions are not available there, so Spotify and Instagram show their fallback content and the shop section stays hidden; use `npx netlify dev` for those (see above).

## Decap CMS (Admin UI)

Texts and photos of the start page can be edited at `/admin`. Changes are saved as drafts (a branch with a pull request) and go live once they are published in the CMS.

### Editable content files

- `public/content/home-hero.json` – headline and text of the hero section
- `public/content/live.json` – live section, banner and live photo
- `public/content/folgen.json` – texts of the episode section (the episodes themselves come from Spotify)
- `public/content/ueber-uns.json` – host section, portrait and facts
- `public/content/shop.json` – switch, texts and shop address of the merch section (the products come from Shopify)
- `public/content/social.json` – headline of the Instagram section

### Editor interface

- `public/admin/config.yml` sets up the German interface, the logo, the link to the website and the sections in the order of the start page, with a hint and length limits for every field. The `name` of the collection and its files are part of the draft branch names (`cms/site_texts/live`): change labels and hints only, otherwise open drafts are lost.
- `public/admin/preview.js` and `preview.css` render the live preview next to the form in the colours and fonts of the website (fonts are copied to `admin/fonts` at build time, see `angular.json`). When the design of a section changes, update its preview too.
- Lists with a single field (the headline lines) are stored as plain strings, e.g. `"headlineLines": ["Jetzt", "auch live."]`.

### Login with GitHub

Editors log in with their GitHub account; everyone with write access to the repository can edit. Netlify handles the OAuth handshake, so no secret is stored in this repository.

One-time setup:

1. **GitHub OAuth app:** GitHub → Settings → Developer settings → OAuth Apps → *New OAuth App*
   - Homepage URL: `https://schnittstellenpass.de`
   - Authorization callback URL: `https://api.netlify.com/auth/done`
   - Register, then *Generate a new client secret*; keep the Client ID and the client secret at hand.
2. **Netlify:** Project configuration → Access & security → OAuth → Authentication providers → *Install provider* → GitHub, enter Client ID and client secret.
3. Open `https://schnittstellenpass.de/admin/` and click *Mit GitHub einloggen*.
4. **Switch off the old login** once the GitHub login works: in Netlify, disable Git Gateway (Identity → Services) and then Identity, and delete its users. Otherwise Git Gateway keeps its own write access to the repository, and Identity users could still commit through it.

Further editors are added as collaborators of the GitHub repository.

Decap CMS itself is served from this site (`public/vendor/decap-cms-<version>/`), not from a CDN; that folder's README describes how to update it.

**About the login token:** after logging in, the browser keeps a GitHub token in its local storage for schnittstellenpass.de. The CMS requests the `public_repo` scope, the smallest GitHub offers for this, but the token is then valid for *all* public repositories the editor can push to, not just this one, and logging out of the CMS does not revoke it. Editors should log out after editing and can revoke the access at any time under GitHub → Settings → Applications → *Authorized OAuth Apps*. If the repository is ever made private, change `auth_scope` in `public/admin/config.yml` to `repo`.

### Local testing

1. Start the app with `npm start`.
2. Start Decap local backend with `npx decap-server`. Without it, Decap falls back to the GitHub login of its demo site; do not authorize that.
3. Open `http://localhost:4200/admin/` (with the trailing slash).

`npm start` does not send the headers from `netlify.toml`. To test the CMS with its Content Security Policy, run `npx netlify dev` instead of `npm start` (together with `npx decap-server`) and open `http://localhost:8888/admin/`.

## Code scaffolding

Run `npx ng generate component component-name` to generate a new component (standalone by default). You can also use `npx ng generate directive|pipe|service|guard|interface|enum`.

## Build

Run `npm run build`. It reads the podcast feed (`scripts/fetch-feed.mjs`), loads the latest episodes from Spotify if credentials are set (`scripts/fetch-episodes.mjs`) and then runs `ng build`, which prerenders the pages. The output is stored in `dist/`.

## Running unit tests

Run `npx ng test --watch=false --browsers=ChromeHeadless` to execute the unit tests once with [Karma](https://karma-runner.github.io) and Jasmine, as CI does; `npx ng test` keeps watching. The tests run zoneless as well: for timers, use `jasmine.clock()` instead of `fakeAsync`, which needs zone.js.

The Netlify functions have their own tests in `netlify/tests/` (Node's test runner, with Shopify's API stubbed): `npm run test:functions`, also in CI.

## Running end-to-end tests

The end-to-end tests run the site in a real browser (Chromium, through [Playwright](https://playwright.dev)), at desktop (1440 px) and phone width (390 px). They live in `e2e/` and run in CI on every pull request.

```bash
npx playwright install chromium   # once, downloads the browser
npm run e2e                       # builds the site with the test feed, then runs all tests
npx playwright test               # runs the tests again on the last build
npm run e2e:ui                    # interactive mode: pick tests, watch them, inspect each step
npx playwright show-report        # report of the last run, with traces of failed tests
```

How they work:

- They test the **production build**, served by `e2e/serve.mjs` with the redirects and headers from `netlify.toml`, so they also catch Content Security Policy violations and broken routes.
- `e2e/build.mjs` builds the episode pages from the fixed feed in `e2e/fixtures/feed.xml` instead of the live podcast feed, so the tests know which pages exist.
- The Netlify functions are not called: `e2e/fixtures.ts` answers Spotify, Instagram and Shopify with test data. No secrets are needed.
- The shop section is off in the committed content; `enableShop()` in `e2e/fixtures.ts` switches it on for a test (it also drops the CMS file from the prerendered page's transfer state, which the browser would otherwise reuse).
- Every test fails on console errors, uncaught exceptions, CSP violations, failed requests and **requests to other hosts** (the privacy policy promises that visitors' browsers only talk to this site). A test that expects one of these sets `allowErrors` or `allowRequests`.
- `a11y.spec.ts` checks accessibility with axe-core and fails on serious and critical findings; `seo.spec.ts` reads the prerendered pages with JavaScript switched off.

**CMS editor tests** need a local Decap backend and run on request only, not in CI:

```bash
npm run e2e:cms
```

They start `decap-server` on a throwaway clone of the repository in the temp folder, so nothing is saved to the working copy or GitHub. The clone contains the last commit: commit changes to the CMS configuration before running them. In CI, `cms.spec.ts` only checks that the CMS loads under its CSP and shows the GitHub login.

In Claude Code on the web, Chromium is preinstalled: set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to its path (for example `/opt/pw-browsers/chromium-1194/chrome-linux/chrome`) instead of running `playwright install`.

## Further help

To get more help on the Angular CLI use `npx ng help` or see the [Angular CLI reference](https://angular.dev/cli).
