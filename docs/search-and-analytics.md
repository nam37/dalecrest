# Dalecrest search and visitor statistics

## Google Search Console

1. Check [Search Console](https://search.google.com/search-console/) for a verified **Domain** property for `trinsicstudios.com`. It [covers subdomains](https://support.google.com/webmasters/answer/34592). Filter results by page URLs beginning with `https://dalecrest.trinsicstudios.com/` to separate Dalecrest from the studio site.
2. If the domain is unavailable, add the **URL prefix** `https://dalecrest.trinsicstudios.com/` including the trailing slash. Select [HTML tag verification](https://support.google.com/webmasters/answer/9008080). Copy the value of the tag’s `content` attribute into `GOOGLE_SITE_VERIFICATION`. This is a public verification token. Leave it installed after verification.
3. After deploying, check the homepage source for the verification tag if used, then select **Verify**. Submit `https://dalecrest.trinsicstudios.com/sitemap.xml` under **Sitemaps**. Use [URL Inspection](https://support.google.com/webmasters/answer/9012289) for the homepage, a resident and a published edition. Check the rendered content and Google’s selected canonical URL.
4. Save a baseline in [Performance](https://support.google.com/webmasters/answer/7576553). Compare clicks, impressions and search queries over equal periods after recrawling. Separate brand and discovery queries.

## Google Analytics 4

The dedicated [Dalecrest property](https://analytics.google.com/analytics/web/#/a226948050p571917741/reports/intelligenthome) uses New York reporting time and a web stream for `https://dalecrest.trinsicstudios.com/`. Its [measurement ID](https://support.google.com/analytics/answer/9539598) is `G-9K9N8THLZR`. The app requires no Google password, service account or API secret.

**Enhanced measurement** is off for this dedicated stream. The [Google tag](https://developers.google.com/analytics/devguides/collection/ga4/views) counts the initial page when configured. Dalecrest supplies the public URL and title, then sends manual page views only for subsequent section changes or renewed consent. Search text and automatic camera movements are excluded.

The public site loads the Google tag only after a visitor chooses **Allow analytics** at the bottom of a page. **Analytics preferences** lets them change this choice. Local storage remembers the decision for this origin. The admin service has no tag. Visitor statistics do not feed into resident choices.

| Event | What it measures | Parameters |
| --- | --- | --- |
| `page_view` | A document visit or change between Village, Residents and Chronicle | Page location and title |
| `view_resident` | A profile page opened | `resident_id` |
| `select_resident` | A visitor chose a resident in the live village | `resident_id` |
| `follow_resident` | A visitor saved a resident to Following | `resident_id` |
| `open_edition` | A visitor opened a Daily issue | `edition_day` |
| `change_view` | A visitor switched between Map and Walk | `view_mode` |
| `village_time` | Visible, unpaused time, reported on a change of view, pause or departure | `seconds`, `view_mode`, `auto_watch` |

The property has four event-scoped dimensions, **Resident** (`resident_id`), **Daily edition** (`edition_day`), **Village view** (`view_mode`) and **Watching mode** (`auto_watch`). **Village viewing time** measures `seconds` in seconds. These counts reflect visitors who opted in. The analytics page paths for the live Residents and Chronicle tabs share the corresponding directory URLs.

## Release checks

The hosted deployer reads the **installed** Compose file at `/opt/stacks/dalecrest/compose.yaml`. Apply the two Google entries from `deploy/compose.yaml` there before recreating the app. The production defaults are public identifiers. Explicitly setting either variable to an empty value disables that integration. Other hostnames, including localhost, receive neither setting. The separately installed administration service needs its normal update for the new `X-Robots-Tag` header.

- Check `/robots.txt`, `/sitemap.xml`, `/residents`, `/chronicle` and `/daily/archive`. Confirm a missing resident returns 404. Check a dated edition has an article headline in its initial HTML and uses the real publication timestamp in structured data.
- Use a fresh browser. Check that no Google requests occur before consent or after declining. Opt in, check GA4 Realtime, and verify one page view per navigation. Switching Map and Walk or selecting a different resident should leave the page view count unchanged.
- Check that withdrawing consent stops new events and that the preference survives reloading. Verify that the admin login and public APIs send `X-Robots-Tag: noindex`.
