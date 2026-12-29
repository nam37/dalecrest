# Dalecrest search and visitor statistics

## Public page loads

Open **Admin → Reports → Public page loads** for today, yesterday, the last seven calendar days including today, and the total since counting began. Dates use Eastern time. The first day covers only the hours after the counter was installed. The chart shows up to 14 days. Counts refresh with the other admin metrics about once a minute.

The server adds one for a completed public HTML document request (200 or 304), including a reload. It excludes recognized bots, prefetches, redirects, errors, API requests, assets and admin pages. Some automated traffic can still look like a browser. Changing tabs in the live village or switching Map and Walk uses the same document. A single visitor can generate many loads.

The counter runs independently of Google Analytics. It stores just the date, a fixed section name and an aggregate count in `dalecrest.page_loads`. It sets no cookies and saves no IP addresses, visitor identifiers, URLs, queries, referrers or user agents. It sends nothing to Google. The section breakdown groups all resident profiles together. No past traffic is reconstructed.

The public app creates the table during startup. Update the separate admin UI after the app deploys so that its existing authenticated metrics feed includes the figures.

## Google Search Console

1. Check [Search Console](https://search.google.com/search-console/) for a verified **Domain** property for `trinsicstudios.com`. It [covers subdomains](https://support.google.com/webmasters/answer/34592). Filter results by page URLs beginning with `https://dalecrest.trinsicstudios.com/` to separate Dalecrest from the studio site.
2. If the domain is unavailable, add the **URL prefix** `https://dalecrest.trinsicstudios.com/` including the trailing slash. Select [HTML tag verification](https://support.google.com/webmasters/answer/9008080). Copy the value of the tag’s `content` attribute into `GOOGLE_SITE_VERIFICATION`. This is a public verification token. Leave it installed after verification.
3. After deploying, check the homepage source for the verification tag if used, then select **Verify**. Submit `https://dalecrest.trinsicstudios.com/sitemap.xml` under **Sitemaps**. Use [URL Inspection](https://support.google.com/webmasters/answer/9012289) for the homepage, a resident and a published edition. Check the rendered content and Google’s selected canonical URL.
4. Save a baseline in [Performance](https://support.google.com/webmasters/answer/7576553). Compare clicks, impressions and search queries over equal periods after recrawling. Separate brand and discovery queries.

## Google Analytics 4

The dedicated [Dalecrest property](https://analytics.google.com/analytics/web/#/a226948050p571917741/reports/intelligenthome) uses New York reporting time and a web stream for `https://dalecrest.trinsicstudios.com/`. Its [measurement ID](https://support.google.com/analytics/answer/9539598) is `G-9K9N8THLZR`. The app requires no Google password, service account or API secret.

**Enhanced measurement** is off for this dedicated stream. The [Google tag](https://developers.google.com/analytics/devguides/collection/ga4/views) counts the initial page when configured. Dalecrest supplies the public URL and title, then sends manual page views only for subsequent section changes or renewed consent. Search text and automatic camera movements are excluded.

See the [privacy policy](../public/privacy.html) for the visitor-facing explanation. The **Privacy choices** button stays at the bottom of public pages. The policy and admin pages never load the Google tag. Visitor statistics do not feed into resident choices.

- A [Global Privacy Control](https://www.w3.org/TR/gpc/) signal in the request or browser turns Analytics off, even after an earlier grant. A saved refusal is honored everywhere.
- For a US connection without a prior choice, Analytics starts with a small notice. **Opt out** stops it. **Got it** and the eight-second timeout dismiss only the notice. Hovering, focusing the notice or hiding the tab pauses the timer. An explicitly opened settings panel never closes on a timer.
- Other countries and unknown locations require an explicit **Allow analytics** choice. The separate US dismissal flag cannot authorize analytics abroad. An opt-out disables the tag, removes the site's Analytics cookies and applies in other tabs. If local storage is inaccessible, the automatic US default is disabled.

### Country lookup

The Docker build runs `npm run build:country -- --optional`. The same command without `-- --optional` refreshes the local test copy and reports download errors. The build verifies the published checksum of the [IP Location DB user-country database](https://github.com/sapics/ip-location-db) and saves it outside the web root. Lookups happen in memory on the server. The browser receives only the applicable privacy mode. Missing, invalid or more than 90-day-old data requires opt-in. Rebuild the image with fresh data to restore country detection.

The public domain points directly to Caddy. Only HTTPS requests forwarded from the private Docker address of the `caddy` service with a single public client IP qualify. [Caddy replaces incoming forwarding headers](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy#defaults). Revisit this assumption before adding a CDN or changing the proxy chain. Never cache the regional HTML across visitors.

| Event | What it measures | Parameters |
| --- | --- | --- |
| `page_view` | A document visit or change between Village, Residents and Chronicle | Page location and title |
| `view_resident` | A profile page opened | `resident_id` |
| `select_resident` | A visitor chose a resident in the live village | `resident_id` |
| `follow_resident` | A visitor saved a resident to Following | `resident_id` |
| `open_edition` | A visitor opened a Daily issue | `edition_day` |
| `change_view` | A visitor switched between Map and Walk | `view_mode` |
| `village_time` | Visible, unpaused time, reported on a change of view, pause or departure | `seconds`, `view_mode`, `auto_watch` |

The property has four event-scoped dimensions, **Resident** (`resident_id`), **Daily edition** (`edition_day`), **Village view** (`view_mode`) and **Watching mode** (`auto_watch`). **Village viewing time** measures `seconds` in seconds. These figures cover only browsers with Analytics enabled. The analytics page paths for the live Residents and Chronicle tabs share the corresponding directory URLs.

## Release checks

The hosted deployer reads the **installed** Compose file at `/opt/stacks/dalecrest/compose.yaml`. Apply the two Google entries from `deploy/compose.yaml` there before recreating the app. The production defaults are public identifiers. Explicitly setting either variable to an empty value disables that integration. Other hostnames, including localhost, receive neither setting. The separately installed administration service needs its normal update for the new `X-Robots-Tag` header.

- Check `/robots.txt`, `/sitemap.xml`, `/residents`, `/chronicle` and `/daily/archive`. Confirm a missing resident returns 404. Check a dated edition has an article headline in its initial HTML and uses the real publication timestamp in structured data.
- Check a fresh US visit, a non-US visit, an unknown location and a browser with Global Privacy Control. Only the US visit should load the Google tag by default. Confirm that the privacy policy stays free of Google requests. Check GA4 Realtime for one page view per navigation when enabled. Switching Map and Walk or selecting a different resident should leave the page view count unchanged.
- Check that withdrawing consent stops new events and that the preference survives reloading. Verify that the admin login and public APIs send `X-Robots-Tag: noindex`.
