# CHG-192: Kick live check, several pills, LIVE NOW line, short pill labels

Prepared 2026-12-09, committed locally, not pushed, not deployed. Base `dc1172c` (CHG-190, `origin/main`). Andy wanted the Featured card to show every platform a creator is live on at once (Asmongold is live on Twitch and Kick together), a line at the top counting who is live where, and shorter pill text. Four changes, all in the Nest:

1. **Several pills (Featured).** A live creator shows one red pill per platform they are live on, side by side, each linking to that platform's stream. The API gains `lives: [{platform, link}]` (order Rumble, Twitch, Kick; empty when not live); `live`, `liveOn`, `liveLink` and `watchUrl` are unchanged and stay the primary (Rumble, else Twitch, else Kick). Alex Jones's "X" pill is exactly as before (still taken from his Rumble signal, still linking his X profile); no real X check was added. Not Featured's answer is unchanged (no `lives`).
2. **Kick live check (Featured only).** A `kick` place with `"liveCheck": true` is checked by the new `lib/kickLive.js`: Kick's public channel endpoint with no credentials (reads only `livestream.is_live`), or Kick's official API when both `KICK_CLIENT_ID` and `KICK_CLIENT_SECRET` are set. Same 120 s cache, fails closed. Marked: Fuentes (`nickfuentes`), Asmongold (`asmongold`) and Kagan Dunlap (`kagan_dunlap`) get new Kick places; Myron Gaines (`freshandfit`, `myrongainesx`), Beardson Beardly, Clavicular, John McEntee and Ryad Fudl already had verified Kick places, now checked. Left as plain links: Alex Jones (unverified, bio says live 24/7) and Gypsy Crusader (unverified).
3. **LIVE NOW line (Featured only).** Under the heading: small muted outlined pills with bold counts ("Twitch 1  Rumble 2  Kick 1  X 1"), only platforms with someone live, hidden when nobody is. A person counts once per platform. Which cards count is one setting in `public/index.html`: `var LIVE_NOW_COUNTS = ['featured'];`.
4. **Short pill labels (both lists).** The pill reads "Rumble", "Twitch", "Kick" or "X" instead of "LIVE on ...", with the red pill and dot kept; the hover text and screen-reader label say "Live on <platform>".

Layout note: a link cannot contain links, so a row is now the name (one link, stretched over the whole row, photo included) with the pills as separate links under it.

| File | Change |
|---|---|
| `lib/kickLive.js` (new) | Public and official Kick checkers, parsers, timeouts, fail-closed errors. |
| `lib/featured.js` | `kick` live-check places, `multiLive` option (Featured only): Kick check, `lives` list, Kick as third primary. |
| `lib/featuredRoster.json` | Three new Kick places (Fuentes, Asmongold, Kagan Dunlap); `"liveCheck": true` on nine Kick places (eight creators). |
| `server.js` | Featured is created with `multiLive: true`; Not Featured is not. |
| `public/featured-card.js` | Pills from `lives` (old answers still work), short text, `createSummary`, `onRender`. |
| `public/index.html` | Row layout and pill CSS, summary line and its light-theme rules, `LIVE_NOW_COUNTS`, static first-paint rows. |
| `test/kick-live.test.js` (new) | Kick checker (public and official, fake fetch), rosters, `lives` precedence, Not Featured unchanged, cadence, fail-closed, pills, short labels, summary counting and its setting. |
| `test/featured.test.js`, `test/notFeatured.test.js`, `test/twitch-live.test.js`, `test/admin.server.test.js` | Expectations updated: new row structure, pill text, Asmongold's third place, admin link-only count 14 to 11 (Kick-checked rows are now checked). |
| `package.json` | `npm test` also runs `test/kick-live.test.js`. |
| `CHANGES.md`, `README.md` | This entry; Featured section updated, new "Kick live check" and "Several pills and the LIVE NOW line" sections. |

Unchanged: Not Featured's data and API, `/login`, `/auth`, `/api/tailgate`, the Tailgate Party, dependencies, the Shop. Risk: the Kick public endpoint is not an official API and Kick is behind Cloudflare; it worked from the build computer but has not been tried from the live server. If Cloudflare refuses it, Kick shows not live (never a false live) until the two official-API variables are set.

Deploy needs `git pull` and `pm2 restart "Eagles Nest"` (the roster and `lib/` load at server start), then a hard refresh. After restart, check `/api/featured`: Kick-live creators have a Kick entry in `lives`; pm2 logs show `[kick] check failed` lines if Kick refuses the server. Optional later: set `KICK_CLIENT_ID` and `KICK_CLIENT_SECRET`. Rollback: `git revert` this commit (do not `git reset --hard`).

# CHG-190: Twitch live check for Featured and Not Featured

Prepared 2026-12-06, committed locally, not pushed, not deployed. Base `eec9a72` (CHG-189, `origin/main`). Andy noticed Asmongold was live on Twitch while his row, which only watched Rumble, showed nothing. Every creator with a Twitch place on either list is now live-checked on Twitch, and a live stream shows **LIVE on Twitch** and opens that Twitch channel. Checked rows: Asmongold (`twitch.tv/zackrawrr`, added as a second place after Rumble; his old `twitch.tv/asmongold` last streamed in 2023), Alex Jones (`alexjonesnetwork`), Clavicular (`clavicular`) and Kagan Dunlap (`kagan_dunlap`) on Featured, and Hasan Piker (`hasanabi`) on Not Featured. The roster needs no new field: a `twitch` place is the check.

Method: one batched request per list per refresh (same 120 s cache, 10 s timeout, 1 MB cap, no redirects) to Twitch's public GraphQL endpoint with the public web Client-ID, reading only `stream.type === "live"`. No credentials. If both `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` are set, the official Helix API is used instead with no other change. Fails closed: any error, timeout, bad JSON or unexpected shape shows Twitch channels as not live for that cycle. No title, viewer count or image is read, stored or served; nothing is hotlinked from Twitch. Risk: the gql endpoint is unofficial, so Twitch could change it or block datacenter addresses; the rows would then show not live (never a false live) until the Helix env vars are set.

Precedence (live if Rumble or Twitch is live): Rumble live wins as before (Alex Jones's roster override reads **LIVE on X**, everyone else **LIVE on Rumble** with the watch page); otherwise Twitch live reads **LIVE on Twitch** and links to the Twitch channel, including for Alex Jones. Rows with neither are unchanged.

| File | Change |
|---|---|
| `lib/twitchLive.js` (new) | gql and Helix checkers, parsers, timeouts, batching, fail-closed errors. |
| `lib/featured.js` | Reads each `twitch` place as a check, one batched Twitch call per refresh, precedence, `checked` true for Twitch rows. |
| `lib/featuredRoster.json` | Asmongold gets `https://www.twitch.tv/zackrawrr` after his Rumble place. |
| `test/twitch-live.test.js` (new) | Parser fixtures, checker with fake fetch (gql, Helix, batching, token, timeouts, failures), roster, precedence, fail-closed, cadence; no real network. |
| `test/featured.test.js`, `test/notFeatured.test.js`, `test/admin.server.test.js` | Expectations updated: Twitch rows are `checked`; Rumble-order tests stub the Twitch call; admin link-only count 16 to 14. |
| `package.json` | `npm test` also runs `test/twitch-live.test.js`. |
| `CHANGES.md`, `README.md` | This entry; new "Twitch live check" section. |

Unchanged: the card (`public/featured-card.js` already shows any allow-listed `liveOn` with a `liveLink`), the Tailgate Party and its manual Twitch switch, `/login`, `/auth`, `/api/tailgate`, dependencies. The admin page still shows only a generic LIVE tag.

Deploy needs `git pull` and `pm2 restart "Eagles Nest"` (the roster and `lib/` load at server start), then a hard refresh. Optional later: set `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` to use Helix. Rollback: `git revert` this commit (do not `git reset --hard`).

# CHG-189: Not Featured list below Featured

Prepared 2026-12-06, committed locally, not pushed, not deployed. Base `c8c6ff7` (CHG-188, `origin/main`). Andy asked for a second list, **Not Featured**, directly below Featured, whose rows match Featured (photo, links, live badge). The card has the title only, no other text. It lists Adam Mockler, Dean Withers, Hasan Piker, Sneako, Destiny, Stephen King, Bill Gates, Piers Morgan, Candace Owens and Sam Harris, in that order. (Robert De Niro was researched and then left off, by Andy's choice.) The roster is a new data file with the same schema and checks as Featured, served by a new `GET /api/not-featured` (own cache and rate limiter) and drawn by the same `featured-card.js`. Only Sneako (`rumble.com/c/Sneako`) and Candace Owens (`rumble.com/c/RealCandaceO`) have a Rumble live check; the other eight are links only. Avatars: Rumble CDN for Sneako and Candace; eight new 150x150 same-origin crops of Wikimedia Commons portraits (CC BY or CC BY-SA, credits in README). The card stays hidden until its list loads.

| File | Change |
|---|---|
| `lib/notFeaturedRoster.json` (new) | The ten people, places, avatars and two Rumble `liveCheck`s. |
| `lib/featured.js` | Loads `NOT_FEATURED`; `createFeatured` takes an optional `creators` list. |
| `server.js` | Mounts `GET /api/not-featured`. |
| `public/featured-card.js` | Optional `url` (only `/api/not-featured` or the default `/api/featured`). |
| `public/index.html` | New `#notFeaturedCard` directly after Featured (hidden until loaded), shared CSS selectors, its loader. |
| `package.json` | `npm test` also runs `test/notFeatured.test.js`. |
| `public/featured-avatars/` | Eight new JPEGs: adammockler, deanwithers, hasanpiker, destiny, stephenking, billgates, piersmorgan, samharris. |
| `test/notFeatured.test.js` (new) | Roster, places, live checks, avatars, endpoint, markup, renderer. |
| `test/featured.test.js` | Two assertions widened: the host allow-list now covers both rosters, and the shared scroll-CSS selector. |
| `CHANGES.md`, `README.md` | This entry; new Not Featured section with photo credits. |

Unchanged: Featured's 29 rows, order and 13 live checks (Not Featured adds two more Rumble checks, 15 per cycle across both lists), dependencies, `/login`, `/auth`, `/api/tailgate`.

Deploy needs `git pull` and `pm2 restart "Eagles Nest"` (the roster file, `lib/featured.js` and `server.js` load at server start), then a hard refresh. Rollback: `git revert` this commit (do not `git reset --hard`).

# CHG-188: Alex Jones live badge reads "LIVE on X"

Prepared 2026-12-06, committed locally, not pushed, not deployed. Base `5ac64d3` (CHG-187, current `origin/main`). Alex Jones's Featured row still uses his official Rumble channel (`c/TheAlexJonesShowLive`) to decide whether he is live. When he is live, the badge reads **LIVE on X** instead of **LIVE on Rumble**, and the row opens his official X profile, https://x.com/RealAlexJones (verified, active). The live flag is not taken from X, and there is no X API key or scrape. This is a per-creator roster override: optional `liveLabel` and `liveLink` must be set together, `liveLabel` is an allow-listed platform name, and `liveLink` must be an https URL on an allowed host that matches that label and is also one of the creator's places. Everyone else is unchanged (still "LIVE on Rumble" and the Rumble watch page). His Rumble CDN avatar is unchanged. Nothing is hotlinked from X or YouTube. `/login` and `/auth` are untouched. The card never POSTs `/api/tailgate`. The admin page still shows only a generic LIVE tag, not the platform name.

| File | Change |
|---|---|
| `lib/featuredRoster.json` | Alex Jones gets `liveLabel` "X" and `liveLink` https://x.com/RealAlexJones. |
| `lib/featured.js` | Validate and apply `liveLabel`/`liveLink`; when set, a live payload sends `liveOn` and `liveLink` and omits `watchUrl`. |
| `public/featured-card.js` | Allow-listed `liveOn` values include X; a `liveLink` is preferred over a Rumble `watchUrl`. |
| `public/index.html` | Comments only. |
| `test/featured.test.js` | Override for Alex, other creators unchanged, bad hosts and labels rejected. |
| `CHANGES.md`, `README.md` | This entry; Featured section describes the Alex Jones badge and link. |
| `.env.example`, `server.js` | Comments only. |

Unchanged: `public/featured-avatars/`, `package.json`, `public/world/index.html`, `/login`, `/auth`, the 29-row roster order, and the 13 Rumble live checks.

Deploy needs `git pull` and `pm2 restart "Eagles Nest"` (the roster file and `lib/featured.js` load at server start), then a hard refresh. Rollback: `git revert` this commit (do not `git reset --hard`).

# CHG-187: 15 more Featured creators (Dyer through Waller)

Prepared 2026-12-06, committed locally, not pushed, not deployed. Stacked on unpushed CHG-186 (`8246848`). Andy asked to add Jay Dyer, Beardson Beardly, Harrison Smith, Clavicular, Jess Elofson, Mike Benz, Chud the Builder, James Fishback, Kagan Dunlap, Gypsy Crusader, John McEntee, Kanye West, Ryad Fudl, Robert Greene and Justin Waller, in that order, after the existing 14. The card now lists 29 creators. All 29 are always shown; the list still scrolls (286 px). Only a `rumble.com/c/` `liveCheck` gets a live badge: Jay Dyer (`c/JayDyer`) and Harrison Smith (`c/TheWarRoomLive`) are the two new checks, for 13 Rumble channels per cycle (the previous 11 plus these two). There is no cap on the number of checks; they still run one after another inside the existing 120 s cache and 30/min API limit. The schema allows one `liveCheck` string per creator, so Harrison's archive channel `c/WarRoomRumble` is a second place, not a second live check. Everyone else in the new fifteen is a link only (no Rumble `/user/` reader in this CHG). Kanye West's `c/kanyeYEwest` is a place only, with no `liveCheck`. Avatars: nine official Rumble CDN profile images, plus six new same-origin `/featured-avatars/` files (Jess Elofson's official X profile picture saved locally and never hotlinked; James Fishback, CC BY-SA 4.0, attribution in README; John McEntee, CC0; Kanye West, public-domain 2009 photograph; Ryad Fudl, local crop of his official Kick profile picture; Robert Greene, CC BY-SA 2.0, attribution in README). `AVATAR_RE` and the host allow-list are unchanged (no new official-site hosts). Roster order of the first 14, `/login` and `/auth` are unchanged. The card never POSTs `/api/tailgate`.

| File | Change |
|---|---|
| `lib/featuredRoster.json` | 15 creators appended after the existing 14, in Andy's order. |
| `public/featured-avatars/jesselofson.jpg` (new) | 150×150 local copy of Jess Elofson's official X profile picture. |
| `public/featured-avatars/jamesfishback.jpg` (new) | 150×150 crop of the Wikimedia Commons portrait, CC BY-SA 4.0. |
| `public/featured-avatars/johnmcentee.jpg` (new) | 150×150 crop of the Wikimedia Commons portrait, CC0. |
| `public/featured-avatars/kanyewest.jpg` (new) | 150×150 crop of the 2009 public-domain Tribeca photograph. |
| `public/featured-avatars/ryadfudl.jpg` (new) | 150×150 crop of his official Kick profile picture. |
| `public/featured-avatars/robertgreene.jpg` (new) | 150×150 crop of the Wikimedia Commons portrait, CC BY-SA 2.0. |
| `lib/featured.js` | Comments only (CHG-187 roster and the new local files). `AVATAR_RE` and `liveCheck` unchanged. |
| `test/featured.test.js` | 29-row order, 13 live checks, new primaries and local paths, rejected lookalikes. |
| `test/admin.server.test.js` | 29 creators, 16 links-only. |
| `CHANGES.md`, `README.md` | This entry; Featured section updated, including CC BY-SA attribution for Fishback and Greene. |
| `.env.example`, `server.js` | Comments only (13 channels, 29 creators). |

Unchanged: `public/featured-card.js`, `public/index.html` (the 286 px scroll and first-paint four rows stay), `package.json`, `public/world/index.html`, `/login`, `/auth`.

Deploy needs `git pull` and `pm2 restart "Eagles Nest"` (the roster file loads at server start), but only after CHG-186 is already pushed and live, then this commit. Rollback: `git revert` this commit (do not `git reset --hard`).

# CHG-186: official avatars for Joel Webbon, Elon Musk and Zherka

Prepared 2026-12-06, committed locally, not pushed, not deployed. Base `74d9457` (CHG-185, current live Nest). Joel Webbon, Elon Musk and Zherka no longer show initials on the Featured card. Each uses a same-origin 150×150 file under `public/featured-avatars/`, already allowed by the CHG-185 `AVATAR_RE` (no regex change). Joel Webbon uses a crop of his official joelwebbon.com hero / press portrait (`/featured-avatars/joelwebbon.jpg`). Elon Musk uses a crop of the 7 April 2022 U.S. Air Force photograph by Trevor Cokley, public domain under 17 U.S.C. § 105 (`/featured-avatars/elonmusk.jpg`); his official X avatar is a launch-tower photo, not a face, and is not used. Zherka uses a tight crop of his official-site cutout, kept as a transparent PNG (`/featured-avatars/zherka.png`). Nothing is hotlinked from X or YouTube. The three rows stay links-only for live badges (still no Rumble channel to check). Roster order, live badges, links, scroll, cache, `FEATURED_POLL`, `/login` and `/auth` are unchanged. The card never POSTs `/api/tailgate`.

| File | Change |
|---|---|
| `lib/featuredRoster.json` | Local `/featured-avatars/` paths for Joel Webbon, Elon Musk and Zherka. |
| `public/featured-avatars/joelwebbon.jpg` (new) | 150×150 JPEG crop of the official joelwebbon.com hero portrait. |
| `public/featured-avatars/elonmusk.jpg` (new) | 150×150 JPEG crop of the 2022 USAF public-domain photograph. |
| `public/featured-avatars/zherka.png` (new) | 150×150 PNG crop of the official-site cutout (transparency kept). |
| `lib/featured.js` | Comment only (names the new local files). `AVATAR_RE` unchanged. |
| `test/featured.test.js` | The three rows now assert the local paths and render as `<img>`; all 14 avatars are images; the three new files exist on disk. Test count unchanged. |
| `CHANGES.md`, `README.md` | This entry; Featured avatar paragraph updated. |

Deploy: `git pull` in `~/chat-app`, then **`pm2 restart "Eagles Nest"`** (the roster file loads at server start), then hard-refresh. Not a static-only change. Rollback: `git revert <hash>`, then `pm2 restart "Eagles Nest"` and hard-refresh. Revert removes only the three new files and restores those three avatars to `null`; CHG-185's allow-list and `donaldtrump.jpg` stay.

# CHG-185: official avatars for Branca, Hyde and Trump

Prepared 2026-12-06, committed locally, not pushed, not deployed. Base `e5a2c2e` (CHG-184, current live Nest). Andrew Branca, Sam Hyde and Donald Trump no longer show initials on the Featured card. Branca and Hyde use their official Rumble channel avatars (hotlinked from `hugh.cdn.rumble.cloud`, the same pattern as the other Featured photos). Trump uses a local 150×150 crop of the official 2 June 2025 White House portrait by Daniel Torok, hosted at `public/featured-avatars/donaldtrump.jpg` (U.S. government work, public domain under 17 U.S.C. § 105). The avatar allow-list (`AVATAR_RE` in `lib/featured.js` and `public/featured-card.js`) still accepts official Rumble CDN profile images and now also accepts a same-origin path of the exact form `/featured-avatars/<id>.png|jpg|jpeg|webp`, where `<id>` is `[A-Za-z0-9_-]+` only — no slashes, no dots, no `..`, no query, no hash, and no other hosts. Nothing is hotlinked from X or YouTube, Wikimedia, or whitehouse.gov. Joel Webbon, Elon Musk and Zherka still show initials. Roster order, live badges, links, scroll, cache, `FEATURED_POLL`, `/login` and `/auth` are unchanged. The card never POSTs `/api/tailgate`.

| File | Change |
|---|---|
| `lib/featuredRoster.json` | Official Rumble avatars for Andrew Branca and Sam Hyde; local `/featured-avatars/donaldtrump.jpg` for Donald Trump. |
| `public/featured-avatars/donaldtrump.jpg` (new) | 150×150 JPEG crop of the official 2025 White House portrait. |
| `lib/featured.js`, `public/featured-card.js` | `AVATAR_RE` also allows the tight `/featured-avatars/` path; comments updated. |
| `public/index.html` | Comments only. First-paint rows are still the original four Rumble avatars. |
| `test/featured.test.js` | Local path accepted; path traversal and other hosts rejected; Branca, Hyde and Trump render as images; 18 -> 19 tests. |
| `CHANGES.md`, `README.md` | This entry; Featured avatar paragraph updated. |

Deploy: `git pull` in `~/chat-app`, then **`pm2 restart "Eagles Nest"`** (`lib/featured.js` and the roster file load at server start), then hard-refresh. Not a static-only change. Rollback: `git revert <hash>`, then `pm2 restart "Eagles Nest"` and hard-refresh.

# CHG-184: Featured card grows to 14 creators (roster data file, live first, scrolling list)

Prepared 2026-12-05, committed locally, not pushed, not deployed. Base `4a43fcb` (CHG-183, current `origin/main`). Andy added ten creators to the Featured card: Joel Webbon, Myron Gaines, Alex Jones, Andrew Branca, Sam Hyde, Donald Trump, Elon Musk, Tim Pool, Zherka and Steven Crowder, after the existing Fuentes, Dr Disrespect, Russell Brand and Asmongold. The roster moves out of `lib/featured.js` into a data file, `lib/featuredRoster.json`, where each creator has one or more official places (Rumble, YouTube, X, Kick, Twitch, Truth Social, official site). The first place is the row's link. Every place is validated at load time against exact hostnames for its platform (https only, no query, hash, port or login), the optional `liveCheck` must be an official `rumble.com/c/` channel that is also one of the places, and an avatar must be an official Rumble CDN image or null; a bad entry throws at startup and fails the tests. All 14 are always shown, live creators sort to the top (stable, otherwise roster order), and the list scrolls inside the card (max height 286 px, about five rows and a peek of the sixth, keyboard-focusable). The badge reads **LIVE on Rumble** and nothing else (no stream titles). Live badges (existing Rumble scraper, unchanged) cover 11 channels: the original four plus `c/freshandfit` (Myron Gaines), `c/TheAlexJonesShowLive`, `c/TheBrancaShow`, `c/TheSamHydeShow` (Sam Hyde's row links to MDE.tv and only the badge comes from Rumble), `c/DonaldTrump`, `c/TimcastIRL` and `c/StevenCrowder`. **Joel Webbon (YouTube `@NXRStudios`), Elon Musk (`x.com/elonmusk`) and Zherka (`thezherkaofficial.com`) are links only**: no Rumble channel exists for them that we can check, X gets no live badge, and a YouTube, Twitch or Kick badge needs a later checker. Avatars stay hotlinked official Rumble profile images (Myron, Alex Jones, Tim Pool and Steven Crowder are new); creators without a verified Rumble avatar show initials, and nothing is hotlinked from X or YouTube. The card is now drawn by a new `public/featured-card.js` from `GET /api/featured` (the four original rows stay in `index.html` as first paint), which re-checks each link against the same exact hostnames, only ever sends a GET, and never touches the shared Tailgate. Cache (120 s, 60-300 s clamp), 30/min rate limit, `FEATURED_POLL=0`, the Tailgate reuse for `nickjfuentes`, sequential checks and "failed check keeps the last known flag" are unchanged. The `/admin` Featured list marks the three links-only creators "link only" instead of "offline". The credit line keeps "Images and channels courtesy of Rumble" and adds that the other rows open each creator's own official pages. `/login` and `/auth` are untouched.

| File | Change |
|---|---|
| `lib/featuredRoster.json` (new) | The 14 creators and their official places, avatars and live-check channels. |
| `lib/featured.js` | Loads and validates the roster (exact host allow-list per platform), skips links-only creators when polling, richer `GET /api/featured` rows (`href`, `platform`, `places`, `checked`, `liveOn`). |
| `public/featured-card.js` (new) | Draws the card from the API: live first, scrolling list, initials fallback, "LIVE on Rumble", exact-host link check, GET only. |
| `public/index.html` | Scrolling list CSS, name + badge stacked, initials style, new credit sentence, loads `featured-card.js`; the old inline `applyFeatured` is replaced by it. |
| `lib/adminConsole.js`, `admin/admin.js` | `linkOnly` flag and the "link only" tag for creators that are not live-checked. |
| `server.js` | Comments only (roster file, links-only creators). |
| `test/featured.test.js`, `test/admin.test.js`, `test/admin.server.test.js` | Roster order, primary links and live-check channels, validator rejections, host list parity, 11 sequential Rumble checks, link-only creators never fetched, client sort/render/links, initials, GET only, admin `linkOnly`. |
| `CHANGES.md`, `README.md`, `.env.example` | This entry; Featured section rewritten; env comment. |

Deploy: `git pull` in `~/chat-app`, then **`pm2 restart "Eagles Nest"`** (`lib/featured.js` and the new roster file load at server start), then hard-refresh. Not a static-only change. The first live check cycle fetches 11 Rumble channels one after another; if Rumble challenges the VPS, badges simply stay off (last known flag kept). Rollback: `git revert <hash>`, then `pm2 restart "Eagles Nest"` and hard-refresh.

# CHG-183: tank controls for Nest World walking

Prepared 2026-12-05, committed locally, not pushed, not deployed. Base `e9e476d` (CHG-182, current `origin/main`). With the CHG-182 world-fixed arrows, the first left or right press turned the figure to face that way, but a second press of the same arrow walked forward on screen, because the camera had re-centered behind the new heading. Walking is now tank controls: Left/Right (and A/D, and the phone d-pad left/right) rotate the figure in place while held, at **135 degrees per second**, frame-rate independent. Up/Down (and W/S, and the d-pad up/down) walk forward or backward along the current facing. Backward is a little slower (5.5 units/s vs 8 forward). Turning while walking works (curved paths). The camera stays behind the figure along its heading, with the same easing and the same `prefers-reduced-motion` snap. Collision, the gold-border clamp, per-axis sliding, ignoring keys while typing, and the press-and-hold d-pad are unchanged. The on-screen hint is "Turn: ← → / A D · Walk: ↑ ↓ / W S" on desktop and "Turn: ← → · Walk: ↑ ↓" on touch. The name label size and the courtyard itself are unchanged. Other members still do not see you move; shared movement is a later change and is not in this one. `server.js`, `lib/`, `public/index.html`, `/login`, and `/auth` are untouched.

| File | Change |
|---|---|
| `public/world/index.html` | Tank controls (turn in place, walk along facing), 135 deg/s turn rate, slower backward, updated hint. |
| `test/nest-world-walk.test.js` | Wiring checks for tank turn/walk, turn rate, backward speed, heading-follow camera, and the new hints. |
| `CHANGES.md`, `README.md` | This entry, and the Nest World note describes turn vs walk. |

Deploy: `git pull` in `~/chat-app`. **No pm2 restart** — this is a static file under `public/`, served by `express.static` from disk. Hard-refresh the Nest World tab (or open a new pass). Rollback: `git revert <hash>` (still no restart, then hard-refresh).

# CHG-182: walk around Nest World on your own screen

Prepared 2026-12-05, committed locally, not pushed, not deployed. Base `adc96be` (CHG-181, current `origin/main`). Nest World was a fixed view of the stone courtyard: members could see who else was in the Nest, but nobody had a figure and nothing moved. The courtyard page now shows you as a simple low-poly figure in the site gold `#f4c430` with navy `#001433` accents, and your handle as a name label above it (a canvas texture on a sprite, drawn with `fillText`, never `innerHTML`). You walk with WASD or the arrow keys on a computer (key presses are ignored while focus is in an input or textarea), or with on-screen arrow buttons on a phone (large enough to tap, with press-and-hold). Movement is frame-rate independent, the camera follows in third person, and `prefers-reduced-motion` turns off camera easing (and the water bob). The figure stays inside the gold border and cannot walk through the center platform, the flag posts, or the pool. A one-line hint says "Walk: WASD / arrows" on desktop or "Use the arrows to walk" on touch. Other members do not see you move yet (shared movement is a later change). The pass and token flow, the roster, the theme switch, and the courtyard colors are unchanged. `server.js`, `lib/`, `public/index.html`, `/login`, and `/auth` are untouched.

| File | Change |
|---|---|
| `public/world/index.html` | Local gold figure with a name label, WASD / arrow / on-screen walking, camera follow, collision, reduced-motion, and a walk hint. |
| `test/nest-world-walk.test.js` (new) | Static wiring checks for the figure, controls, hint, collision, and unchanged courtyard / pass / roster / theme. |
| `package.json` | Registers the new test file. |
| `CHANGES.md`, `README.md` | This entry, and the Nest World note mentions local walking. |

Deploy: `git pull` in `~/chat-app`. **No pm2 restart** — this is a static file under `public/`, served by `express.static` from disk. Hard-refresh the Nest World tab (and the chat page if you still have it open). Rollback: `git revert <hash>` (still no restart, then hard-refresh).

# CHG-181: Open World Enter detects a real popup block and does not show the pass URL

Prepared 2026-12-05, committed locally, not pushed, not deployed. Base `e9380da` (CHG-180, current `origin/main`). After CHG-180, Enter opened the courtyard but the card still said "Popup blocked. Open Nest World:" plus the full pass URL, because `window.open(url, '_blank', 'noopener,noreferrer')` always returns null when the `noopener` feature is set, even if the tab opened. The long URL also overflowed the card and caused a horizontal page scrollbar. Enter now opens a blank tab synchronously in the click (popup blockers are more likely to allow that, and the page keeps a real Window handle), severs `opener`, and on `world:pass` sets `location` to the pass URL. If the blank open returned null, the card shows a short "Open Nest World" link (an anchor with `target=_blank` and `rel=noopener noreferrer`, built with `textContent` and DOM APIs, never `innerHTML`) instead of the raw token URL. If the tab opened, the status is "Pass ready — Nest World opened in a new tab." with no URL. On `world:error`, or if no reply comes in 15 s, the blank tab is closed. `#worldStatus` uses `overflow-wrap: anywhere` so the card cannot overflow horizontally. Single-use pass semantics are unchanged. `server.js`, `lib/`, `/login`, `/auth`, and `public/world/index.html` are untouched.

| File | Change |
|---|---|
| `public/index.html` | Enter opens `about:blank` in the click, then navigates that tab on `world:pass`. Success copy has no URL. A real popup block shows a short "Open Nest World" label. Status line cannot overflow. |
| `test/nest-world-pass.test.js` | Card wiring assertions updated for the blank-tab open, short fallback label, and overflow-wrap. |
| `CHANGES.md`, `README.md` | This entry, and the Nest World note no longer says the card shows the pass URL. |

Deploy: `git pull` in `~/chat-app`. **No pm2 restart** — this is a static file under `public/`, served by `express.static` from disk. Hard-refresh the chat page. Rollback: `git revert <hash>` (still no restart, then hard-refresh).

# CHG-180: Open World Enter mints the same Nest World pass as /nest

Prepared 2026-12-05, committed locally, not pushed, not deployed. Base `c209997` (CHG-179, current `origin/main`). The Open World card's Enter button was emitting `world:enter` and waiting for `world:pass` / `world:error`, but `server.js` had no handler (a known gap since CHG-042), so the card stayed on "Requesting Nest World pass…" forever. The mint used by `/nest` is now a shared function (`lib/nestWorldPass.js`) called by both `/nest` and a new `socket.on('world:enter')` handler. `/nest` behavior and system messages are unchanged. On success the handler emits `world:pass` `{url}` to the requesting socket only; on failure it emits `world:error` `{message}` with the same wording `/nest` uses (not registered, already-active pass, not configured, and also full). The existing one-active-pass rule (~2 min, one per handle) is the spam guard. If the browser blocks the `window.open` that runs after the async reply, the card status line shows the URL as a clickable link (text nodes + a safe `https://chat.afirstflag.com/world?token=…` anchor; no `innerHTML`). `/login`, `/auth`, and `public/world/index.html` are untouched.

| File | Change |
|---|---|
| `lib/nestWorldPass.js` (new) | Shared mint: registered-member check, one active pass per handle, `WORLD_TOKEN_SECRET` fail-closed, JWT `sub`/`sid`/`jti`/`nonce` expiring in 120 s, URL `https://chat.afirstflag.com/world?token=…`. Does not increment `nestCount`. |
| `server.js` | `/nest` calls the shared mint and still emits the same `system` lines. New `world:enter` handler emits `world:pass` / `world:error` to that socket only. |
| `public/index.html` | After a `world:pass`, if `window.open` is blocked, show a clickable pass URL in `#worldStatus`. Rejects any URL that is not the Nest World pass shape. |
| `test/nest-world-pass.test.js`, `test/nest-world-pass.server.test.js` (new), `test/theme-toggle.test.js`, `package.json` | Unit tests for the mint and card wiring, plus real-`server.js` socket tests (guest, member, shared map with `/nest`, pass goes only to the requester, not configured, full, `/nest` wording unchanged). Drops the CHG-172 `git diff -- server.js` assertion, which only passed while `server.js` had no uncommitted edits. |
| `README.md` | Short Nest World / Enter-button note. |

Deploy: `git pull` in `~/chat-app`, then **`pm2 restart "Eagles Nest"`** (`server.js` changed). Rollback: `git revert <hash>` + restart.

# CHG-179: owner-only OBS stream test (WHIP publish + hidden WHEP player) on the existing MediaMTX

Prepared 2026-12-05, committed locally, not pushed, not deployed. Base `c49e361` (CHG-178, current `origin/main`). Proof of concept for creators streaming to the Nest: OBS 33 publishes with its built-in WHIP service to `https://chat.afirstflag.com/mtx/live/poc-andy-test/whip` using one secret Bearer Token (`STREAM_POC_TOKEN`, only in `~/chat-app/.env`), and the owner watches at `/stream-poc`. Reuses the CHG-177 MediaMTX server, nginx `/mtx/` block and auth hook: **no nginx, ufw, MediaMTX config or new port**. Off unless `STREAM_POC_ENABLED=1` and the token has 32+ characters. The page is owner-only (same owner check and `nest_member` cookie as `/admin`), video only (no chat, presence or Go Live state), and gets a 30-minute in-memory read token from `POST /api/stream-poc/watch`; WHEP reads of the PoC path need that token. Every other path goes to the unchanged Go Live rules. `public/index.html`, `lib/mediamtx.js`, the setup scripts, `/login` and `/auth` are unchanged.

| File | Change |
|---|---|
| `lib/streamPoc.js` (new) | Config (`STREAM_POC_ENABLED`, `STREAM_POC_TOKEN` 32+ chars, `STREAM_POC_PATH` default `poc-andy-test`, validated against the MediaMTX path rule); `verifyHook` for the reserved path only (publish = exact token, read = current read token, other actions 403, everything 403 while off; `null` for other paths); `wrapStore` composite for `mediamtx.authRoute`; in-memory read tokens (30 min, max 50); owner-only router for `/stream-poc`, its assets, and `POST /api/stream-poc/watch` (member-origin check, 20/min, `no-store`, noindex, strict CSP). Non-owner / off / wrong verb = the app's plain 404. |
| `server.js` | Requires the module, wraps the Go Live store for `/api/mediamtx/auth`, mounts the owner routes before the `/admin` console. Owner page views are logged with the existing `admin_view` audit type (`page: stream-poc`). |
| `streampoc/page.html`, `streampoc/player.js`, `streampoc/player.css` (new) | The hidden player: ICE servers from `/api/ice-servers`, WHEP with `Authorization: Bearer <readToken>` (POST, trickle PATCH, DELETE), waits and retries while OBS is not streaming, says so if media does not connect within 15 s, "Live" only once frames play, muted with "Tap for sound", Stop / Watch again. Text via `textContent`; no inline script. Not under `public/`. |
| `tools/stream-poc-token.sh` (new) | `set` / `disable` / `status`. Run as `andy` (refuses root). Writes `.env` in place (same inode, owner and mode: avoids the CMDB G23 root-owned `.env` outage) and never prints the token. |
| `.env.example` | Documents the three `STREAM_POC_*` variables. |
| `README.md` | New "Owner-only stream test (CHG-179, proof of concept)" section. |
| `test/stream-poc.test.js`, `test/stream-poc.server.test.js` (new), `package.json` | Unit tests (config, hook rules, read-token expiry, composite store, page hygiene, token script on a temp `.env`) and real `server.js` tests (plain 404 for guest / other member / stale / forged cookies, owner page + CSP, watch pass + hook, Go Live hook unchanged, token never in a response or log, kill switch). |

Deploy: `git pull` in `~/chat-app`, then as `andy` (no sudo) `bash tools/stream-poc-token.sh set`, then **`pm2 restart "Eagles Nest"`** (`server.js` changed). Kill switch / after the test: `bash tools/stream-poc-token.sh disable` + `pm2 restart "Eagles Nest"`; to cut a stream already running, stop OBS (or `sudo systemctl restart mediamtx`, which also drops Go Live). Rollback: `git revert <hash>` + restart.

# CHG-178: "N members" pill in the Who's here card

Prepared 2026-12-02, committed locally, not pushed, not deployed. Base `0b9220c` (CHG-177, current `origin/main`). Adds a small gold pill reading "N members" ("1 member" for one) to the Milliway "Who's here" card, beside the "N online" count, so everyone in the room (guests and members) sees how many accounts are registered. It reads the existing public `GET /api/member-count` (CHG-132, `lib/memberCount.js`), the same number the Shop's live-state "Members" pill shows. Number only: the route returns `{"members": N}` and the pill never shows names, emails or any other field. The pill loads when the page loads and refreshes quietly (no alert, no system line) whenever the room reports someone joining (`presence:join`) or a presence update (a guest registering), at most once every 10 seconds. If the fetch fails (network error, 429, 503, malformed answer) the pill is hidden: it never shows 0 or an error. At the current sidebar width the pill sits right-aligned on a second line directly under "N online" (the row is already full with the title and "My profile"); it uses the same gold pill style as the Neagle "tok / calls" chip, with the light-theme variant. `server.js`, `lib/memberCount.js` and `/api/member-count` are unchanged; `/login` and `/auth` are untouched.

| File | Change |
|---|---|
| `public/member-pill.js` (new) | Label rule ("1 member" / "N members", invalid data = no pill), `GET /api/member-count` fetch (`cache: 'no-store'`, no credentials), hide on any failure, 10 s refresh throttle. Also `require`-able for tests. |
| `public/index.html` | `#whoCount` and the new hidden `#whoMembers` pill sit in a new `#whoMeta` wrapper in the Who's here header (CSS: gold pill, light-theme colors, wrap under the online count); loads `/member-pill.js`; calls the pill on page load and on `presence:join` / `presence:update`. |
| `test/member-pill.test.js` (new), `package.json` | Unit tests (label, success, singular, every failure hides the pill, throttle), an end-to-end test against the real `memberCountRoute`, and markup / wiring checks. |
| `test/profile.test.js` | The CHG-139 markup check now expects `#whoCount` inside the new `#whoMeta` wrapper (one regex changed; nothing else in that test). |
| `README.md` | New "Member count pill (CHG-178)" section. |

Deploy: `git pull` in `~/chat-app`. **No pm2 restart** (`server.js` is not changed; `public/` files are static and are re-read per request). Visitors with the page already open get the pill on their next page load. Rollback: `git revert <hash>` (no restart).

# CHG-177: MediaMTX one-upload WHIP/WHEP SFU for Go Live

Prepared 2026-11-25, committed locally, not pushed, not deployed. Base `cf67cde` (CHG-176). Replaces peer-to-peer fanout with a single WHIP upload to MediaMTX (`v1.21.4`) and public WHEP playback for viewers when `MEDIAMTX_ENABLED=1`, keeping P2P as fallback when unset. `allowClips`, `setLiveUI`, Tailgate interplay, `End live`, room announcements, and `/login` / `/auth` stay intact.

| File | Change |
|---|---|
| `tools/setup-mediamtx.sh` (new) | Idempotent Ubuntu 24.04 script: downloads pinned MediaMTX `v1.21.4` (SHA-256 verified), installs systemd service `mediamtx`, limits paths to `~^live/[A-Za-z0-9_-]{8,32}$`, wires HTTP auth hook + WebRTC UDP port `8189` + coturn TURN (`AUTH_SECRET`), opens `ufw` `8189/udp`, and writes `MEDIAMTX_ENABLED=1`, `MEDIAMTX_PUBLIC_BASE=/mtx`, `MEDIAMTX_AUTH_SECRET` into `.env` without printing secrets. |
| `tools/nginx-mediamtx.conf` (new) | Documented nginx `location /mtx/` reverse-proxy snippet (with `proxy_redirect / /mtx/`) and `location = /api/mediamtx/auth { return 404; }`. |
| `lib/mediamtx.js` (new) | Per-session `live/<streamkey>` + publish token store and loopback-only `POST /api/mediamtx/auth` hook (enforces publish token + connected/unmuted socket, allows public read on `live/<streamkey>`, rejects other paths/actions and proxied requests). |
| `server.js` | Mounts `/api/mediamtx/auth`, emits `live:config`, includes `mediamtx` flag in `GET /api/ice-servers`, adds `live:prepare` / `live:cancel-prepare`, activates sessions in `go-live`, and revokes tokens on `end-live` / `disconnect`. |
| `public/index.html` | Publishes via WHIP and watches via WHEP when `mtxConfig.enabled` is true; falls back to P2P otherwise; keeps `setLiveUI`, Tailgate hiding, `allowClips`, and `End live`. |
| `.env.example` | Documents `MEDIAMTX_ENABLED`, `MEDIAMTX_PUBLIC_BASE`, `MEDIAMTX_AUTH_SECRET`. |
| `test/mediamtx.test.js`, `test/mediamtx.server.test.js` (new), `package.json` | Unit, setup-script dry-run, and `server.js` tests for token issuing, auth hook, revocation, and P2P fallback. |

Deploy: `git pull` in `~/chat-app`, run `sudo bash tools/setup-mediamtx.sh`, add `tools/nginx-mediamtx.conf` to nginx and reload nginx, then **`pm2 restart "Eagles Nest"`** (`server.js` changed). Rollback: set `MEDIAMTX_ENABLED=0` + `pm2 restart "Eagles Nest"` (instant P2P fallback), or `git revert <hash>` + restart.

# CHG-176: coturn TURN relay and short-lived ICE credentials for Go Live

Prepared 2026-11-25, committed locally, not pushed, not deployed. Base `2f6050b` (CHG-175). Adds a `coturn` VPS setup script (`tools/setup-coturn.sh`) and short-lived coturn REST credentials (`GET /api/ice-servers`, `lib/turn.js`) so Milliway Go Live WebRTC streams traverse restrictive cellular NATs/firewalls. Falls back seamlessly to Google STUN when `TURN_SECRET` is unset. `/login` and `/auth` are untouched.

| File | Change |
|---|---|
| `tools/setup-coturn.sh` (new) | Idempotent Ubuntu 24.04 script: installs `coturn`, enables `use-auth-secret` (`realm=chat.afirstflag.com`), listens on 3478 UDP/TCP and 5349 TLS (reusing Let's Encrypt certs via `/etc/coturn/certs` + renewal deploy hook when present), sets relay range `49152-65535`, blocks private/loopback peer IPs, opens `ufw` if active, and stores `TURN_SECRET` only in `/etc/turnserver.conf` and `.env` without printing it. |
| `lib/turn.js` (new) | Computes coturn REST HMAC-SHA1 `username` (`<expiry>:milliway`, default TTL 3600 s) and `credential`, builds `iceServers` (STUN + TURN UDP/TCP, plus TURNS when `TURN_TLS=1`), and serves `GET /api/ice-servers` (30/min per client, `Cache-Control: no-store`, same-origin/localhost gate). |
| `server.js` | Mounts `GET /api/ice-servers` before global `cors()`. |
| `public/index.html` | Replaces static `RTC_CONFIG` with `refreshIceServers()` fetching `/api/ice-servers` (2.5 s timeout, `DEFAULT_RTC_CONFIG` fallback when TURN is off or unreachable). |
| `.env.example` | Documents `TURN_SECRET`, `TURN_HOST`, `TURN_PORT`, `TURN_TLS`, `TURN_TLS_PORT`, `TURN_TTL_SEC`. |
| `test/turn.test.js`, `test/turn.server.test.js` (new), `package.json` | Unit, script dry-run, and `server.js` integration tests for credential HMAC, fallback, rate limits, and non-leakage of `TURN_SECRET`. |

Deploy: `git pull` in `~/chat-app`, run `sudo bash tools/setup-coturn.sh`, then **`pm2 restart "Eagles Nest"`** (`server.js` changed). Rollback: `git revert <hash>` then pm2 restart (and `sudo systemctl disable --now coturn` if needed).

# CHG-175: loosen Milliway Neagle system prompt

Prepared 2026-11-25, committed locally, not pushed, not deployed. Base `eb4d59c` (CHG-174). Loosens `NEAGLE_SYSTEM_PROMPT` in `server.js` so Milliway's Neagle is less restricted: drops the 2–3 sentence cap, the ban on the Milliway / end-of-the-universe theme, the "never bring up the joke" rule, the "you are not support docs" line, and the "do not invent lore" restriction, and lets Neagle talk openly about anything people bring up (news, ideas, jokes, the Hitchhiker's / Milliway theme, opinions), while keeping "don't make things up" and adding `/tell` to the room commands list. `lib/support.js` (the support-session add-on and 988/911 crisis reminder), `askNeagle` request parameters (`model: 'grok-3'`, `temperature: 0.8`, `max_tokens: 150`), and `/login` / `/auth` are unchanged.

| File | Change |
|---|---|
| `server.js` | Updated `NEAGLE_SYSTEM_PROMPT` template literal with the looser prompt text; `askNeagle` parameters (`max_tokens: 150`) and all routes untouched. |
| `test/neagle-prompt.test.js` (new), `package.json` | Verifies key lines of the new prompt, absence of the removed bans, and that `support.systemPromptFor` still appends the 988/911 support add-on. |

Deploy: `git pull` in `~/chat-app`, then **`pm2 restart "Eagles Nest"`** (`server.js` changed). Rollback: `git revert <hash>` then pm2 restart.

# CHG-174: rename Featured on Rumble card title to Featured

Prepared 2026-11-13, committed locally, not pushed, not deployed. Base `61dde3f` (CHG-173). The Milliway side-column card title, and the matching `/admin` section heading (also the accessible name via `aria-labelledby="h-feat"`), change from "Featured on Rumble" to "Featured". The bottom credit stays exactly "Images and channels courtesy of Rumble". No layout, logic, API (`GET /api/featured`), or `lib/featured.js` behavior change. The title is now platform-agnostic; Twitch, X, and YouTube sources are planned later. `/login` and `/auth` are untouched. `server.js` is not changed, so a pm2 restart is not required after `git pull`. Admin HTML is sent with `sendFile` on each request.

| File | Change |
|---|---|
| `public/index.html` | Visible card `<h3>` is now "Featured". Credit line, layout, and scripts unchanged. |
| `admin/admin.html` | Section `<h2 id="h-feat">` is now "Featured" (also the accessible name). |
| `test/featured.test.js` | Asserts `<h3>Featured</h3>` instead of the old title string. |
| `README.md` | Feature section title and card name. |

Deploy: `git pull` in `~/chat-app`. **No pm2 restart.** Rollback: `git revert <hash>` (no restart).

# CHG-173: read-only /admin console

Prepared 2026-11-12, committed locally, not pushed, not deployed. Base `82adb0f` (CHG-172). First version of the admin console Andy approved: one private page at `/admin` (and two JSON reads, `/api/admin/overview` and `/api/admin/audit`) that replaces the things done by hand today with a view only. Nothing can be changed from it. It shows: **Live room** (members vs guests, public display names, messages per minute / last 5 minutes / last 15 minute chart, Chat pause state and who set it, Tailgate "playing", edit mode, whisper setting only), **Server health** (start time, uptime, process and system memory, load, Node version, running vs on-disk git commit with a "restart needed" hint), **Tailgate** (mode, override, source, embed id, Twitch, polling, and only a yes/no for "token configured"), **Featured on Rumble** (cached live flags; it does not start a Rumble check), and an **Audit log** (in-memory ring of the last 200 events: Tailgate changes, Chat pause flips, Tailgate play flips, edit mode on/off, admin page views, server start). Access is the existing owner check (`lib/username.js` `isOwnerAccountEmail`, a SHA-256 of the account email) on the existing `nest_member` cookie; anyone else (guest, another member, stale or forged cookie, no cookie, or remember-me off) gets the app's normal 404, byte for byte what an unknown path returns. `GET`/`HEAD` only (every other verb is a 404), noindex (header and meta), `no-store`, strict CSP (no inline script or style), no link from any public page, owner requests limited to 120 a minute (429). Chat lines, whispers, emails, socket ids and the Tailgate token never appear; the audit ring only accepts a fixed list of short fields. The page follows the CHG-170/172 Light / Dark pill (`aff-nest-theme`). `/login` and `/auth` are untouched. The page files live in `admin/`, not `public/`, so the static server cannot serve them.

| File | Change |
|---|---|
| `lib/adminConsole.js` (new) | Owner gate, page/asset/JSON routes, overview builder, message-rate counter (timestamps only), git commit reader (reads `.git`, runs nothing). |
| `lib/adminAudit.js` (new) | In-memory audit ring (200), event-type and field whitelist. |
| `admin/admin.html`, `admin/admin.css`, `admin/admin.js` (new) | The page (dark default, light theme, 5 s polling, `textContent` only). |
| `server.js` | Requires, audit and message counter created after `io`; audit calls on Tailgate change, Chat pause flip, Tailgate play flip, edit mode on/off; message count in `roomLine`; mounts the console before `io.on('connection')`. No change to login, `/auth`, sockets or any existing route. |
| `test/admin.test.js`, `test/admin.server.test.js` (new), `package.json`, `README.md` | Unit and real-server tests (404 for guest/member/stale/forged, 200 for owner, no mutating verbs, no token, no chat or whisper text, rate limit); test script; README section. |

Deploy: `git pull` in `~/chat-app`, then **pm2 restart "Eagles Nest"** (`server.js` changed). No new env var, no new dependency. Rollback: `git revert <hash>` then pm2 restart.

# CHG-172: fix welcome-card theme toggle

Prepared 2026-11-10, committed locally, not pushed, not deployed. Base `9943e5e` (CHG-171). Client-only fix for the welcome/entry card: the CHG-170 Light/Dark switch was inheriting the card's full-width red Join Chat button styles (`#login button` is more specific than `.theme-toggle`), so it rendered as a red bar overlapping the "Welcome to Milliway" title. The visible label was also wrong on first paint in light mode ("Light" with a moon icon) until `theme.js` ran, while the header switch correctly said "Dark". The welcome-card switch is now the same small pill as the header switch, absolutely positioned in the top-right of the card, clear of the title (including at 390-wide). Join Chat styles are scoped to `#login button:not(.theme-toggle)`. Light and Dark labels are both in the markup so CSS can show the right one before `theme.js` binds (same idea as the sun/moon icons); `theme.js` still syncs `aria-*` on every `[data-theme-toggle]`. The profile and Nest World door switches did not inherit the red bar (they are not inside `#login`); they get the same first-paint labels only. `/login` and `/auth` behavior is unchanged. `server.js` is not changed, so a pm2 restart is not required after `git pull`.

| File | Change |
|---|---|
| `public/index.html` | Scope Join Chat styles; restated pill on `#login .theme-toggle`; extra top padding so the title stays clear; first-paint Light/Dark labels on the welcome and header switches. |
| `public/theme.js` | Leave two-span labels to CSS; still set the text when only one label is present; aria sync unchanged. |
| `public/profile.html`, `public/profile.css`, `public/world/index.html` | Same first-paint labels. Not affected by the red-bar bug. |
| `test/theme-toggle.test.js` (new), `package.json`, `README.md` | Regression checks for the welcome-card pill and labels; Appearance note. |

Deploy: `git pull` in `~/chat-app`. **No pm2 restart.** Rollback: `git revert <hash>` (no restart).

# CHG-171: Featured on Rumble creators card

Prepared 2026-11-10, committed locally, not pushed, not deployed. Base `2f25013` (CHG-170). A "Featured on Rumble" card in the Milliway side column (just under Broadcast / Tailgate) shows four official, verified Rumble channels Andy picked as Tailgate sources: Nicholas J. Fuentes, Dr Disrespect, Russell Brand, and Asmongold. Round avatars and names link out to each official channel (`target=_blank rel=noopener noreferrer`). The visible caption is "Images and channels courtesy of Rumble", linking to https://rumble.com/. Avatars are hotlinked from Rumble's official CDN (not copied into the repo) because that is the safer licensing approach; the CDN sends `Access-Control-Allow-Origin: *`. `GET /api/featured` returns the list plus a cached live flag. Live checks reuse Tailgate's `findLiveVideo` parser, are on-demand and cached 120 s (clamped 60–300 s via `FEATURED_CACHE_MS`), run one channel after another, and are skipped entirely when `FEATURED_POLL=0`. They do not call oEmbed and do not change the admin-controlled shared Tailgate (a live row still links out to Rumble; pinning a show into the window stays an admin `POST /api/tailgate`). A fresh Tailgate live result for nickjfuentes is reused so that channel is not fetched twice. `/login` and `/auth` are unchanged. The card follows the CHG-170 light and dark themes.

| File | Change |
|---|---|
| `lib/featured.js` (new) | Creator list, cache, `FEATURED_POLL` / `FEATURED_CACHE_MS`, GET handler (30/min), sequential live checks, Tailgate reuse. |
| `server.js` | `GET /api/featured`. Passes `tailgateState.get` for nickjfuentes reuse. No change to `/login`, `/auth`, or `POST /api/tailgate`. |
| `public/index.html` | Featured card, credit, official links and avatars, live badges, light-theme styles, client poll of `/api/featured` every 120 s. |
| `test/featured.test.js` (new), `package.json` | Official URLs, cache, poll-off, parser, Tailgate reuse, HTTP shape/rate limit, markup checks. |
| `.env.example`, `README.md` | Poll/cache switches; Featured section and licensing note. |

Deploy: `git pull` in `~/chat-app` then **`pm2 restart "Eagles Nest"`** (`server.js` changed). Rollback: `git revert <hash>` + restart.

# CHG-170: light/dark theme toggle

Prepared 2026-11-10, committed locally, not pushed, not deployed. Base `7d6c5ec` (CHG-167). Client-only: a small Light/Dark switch on the welcome card and in the Milliway header, and on the profile and Nest World door pages. The room stays on the current dark theme until a visitor clicks the switch. The choice is stored only in that browser (`localStorage` key `aff-nest-theme`, shared across those pages) and is applied before the first paint. The system `prefers-color-scheme` setting is ignored. Light mode keeps navy, red, and gold, with contrast-safe shades. Whisper lines stay `#FF80FF` in dark mode and use `#A00078` in light mode (same magenta family, WCAG AA on the light cards). `/login` and `/auth` behavior is unchanged. `server.js` is not changed, so a pm2 restart is not required after `git pull` (nginx will serve the new static files). The Nest World 3D courtyard mesh keeps its existing colors; only the door/page chrome follows the theme.

| File | Change |
|---|---|
| `public/theme.js` (new) | Reads/writes `aff-nest-theme`, sets `data-theme` on `<html>`, binds the switch. |
| `public/index.html` | Boot script (before paint), toggle on the welcome card and in the chat header, `[data-theme=light]` CSS. |
| `public/profile.html`, `public/profile.css` | Same switch and light theme; no inline script (existing profile tests). |
| `public/world/index.html` | Same switch; light tokens on the door/page chrome. |
| `README.md` | Appearance notes, including the light-mode whisper color. |

Deploy: `git pull` in `~/chat-app`. **No pm2 restart.** Rollback: `git revert <hash>` (no restart).

# CHG-167: private whispers (`/tell`, `/r`)

Prepared 2026-11-10, committed locally, not pushed, not deployed. Base `324c02f` (CHG-166).

| File | Change |
|---|---|
| `lib/whisper.js` (new) | Name matching (state prefix, flagholder tag, Guest-User forms), message sanitize/length, parse `/tell`, payload/label, 10/min per-socket limiter, `WHISPER_MEMBERS_ONLY` helper. |
| `server.js` | `/tell <name> <message>` and `/r <message>`. Delivered only to the two parties as a `whisper` event. No `io.emit`, `last5`, clip buffer, message-text logging, or Neagle. Guests allowed unless `WHISPER_MEMBERS_ONLY=1`. Muted senders refused. `/help` updated. |
| `public/index.html` | Purple (`#FF80FF`) whisper lines; shown immediately even while Chat is paused. |
| `tools/milliway-cli.js`, `test/milliway-cli.test.js` | Forwards `/tell` and `/r`; magenta ANSI on a TTY; `/help` updated. |
| `test/whisper.test.js`, `test/whisper.server.test.js` (new), `package.json` | Unit tests plus a real local-server socket e2e. |
| `.env.example`, `README.md` | Members-only switch; last5/privacy and terminal-client command notes. |

Deploy: `git pull` then **`pm2 restart "Eagles Nest"`**. Rollback: `git revert <hash>` + restart.

# CHG-164: Build your own Milliway card + repo-version endpoint

Prepared 2026-11-06, committed locally, not pushed, not deployed. Base `3ef11c9` (CHG-163).

| File | Change |
|---|---|
| `lib/repoVersion.js` (new) | GET helper: unauthenticated GitHub `commits/main`, 1 h memory cache, timeout, User-Agent. Returns `{available, sha?, date?, url?}` (short sha). Failure keeps last good or `{available:false}`. First GET triggers fetch (lazy); `warm()` available but not called at boot. |
| `server.js` | `GET /api/repo-version` (30/min per client, same rateKey as Tailgate GET). Lazy on first GET; never blocks listen. |
| `public/index.html` | New `#buildCard` below Open World (guests + members): title, blurb, version line, View on GitHub, How to set it up. Version via `textContent` only. |
| `test/repo-version.test.js` (new), `package.json` | Cache, failure fallback, shape, rate limit. |
| `.env.example` | Documented missing env vars already read by server/lib (`TRUST_PROXY`, `WORLD_TOKEN_SECRET`, Safe Browsing, weatherUSA, etc.). |
| `README.md` | New **Run your own** section (clone → `.env` → `npm install` → start; reverse proxy/HTTPS up to you). |
| `LICENSE` | Already present (MIT, Cremea06 / afirstflag.com) — unchanged. |

No releases tagged on the repo; card uses latest `main` commit. Deploy: `git pull` then **`pm2 restart "Eagles Nest"`**. Rollback: `git revert <hash>` + restart.

# CHG-163: site-wide Tailgate playing (anyone starts; muted join + Tap for sound)

Prepared 2026-11-05, committed locally, not pushed, not deployed. Base `7bb9b64` (CHG-162).

| File | Change |
|---|---|
| `lib/tailgatePlay.js` (new) | In-memory `{playing, by, since}`. Default not playing. `trySet` (boolean, 5 s global cooldown, 3/min per socket); refuses start when admin mode is not `tailgate`. `clear()` when mode leaves Tailgate (no rate limit). Restart -> not playing. **Stop allowed for any joiner** (same limits) so a stuck stream is not permanent. |
| `server.js` | Emit `tailgate:play` on join and on change. `tailgate:play:set {playing}`. On admin `tailgate:state` leaving Tailgate, clear playing and broadcast. Admin `POST /api/tailgate` / poller / `TAILGATE_TOKEN` / pin unchanged. |
| `public/index.html` | When site `playing`, auto-insert the Tailgate iframe **muted** (Twitch `muted=true`; Rumble `autoplay=2` without `opts=enablesnd`). "Tap for sound" reloads unmuted in-gesture (Twitch `muted=false`; Rumble `autoplay=2&opts=enablesnd`). First press of Tailgate Party starts it for everyone and that tab gets sound. Stop Tailgate while playing. Status: `Tailgate started by <name>`. Go Live still stops the local iframe and hides Tailgate chrome (`setLiveUI`). Chat pause (CHG-162) untouched. |
| `test/tailgate-play.test.js` (new), `package.json` | Unit tests for state, cooldown, per-socket limit, mode gate, clear. |

Rumble param finding: community/docs use `autoplay=2` for muted autoplay and `opts=enablesnd` for sound.

Deploy: `git pull` then **`pm2 restart "Eagles Nest"`**. Rollback: `git revert <hash>` + restart.

# CHG-162: site-wide Chat On/Off (shared pause for every visitor)

Prepared 2026-11-05, committed locally, not pushed, not deployed. Base `1419c48` (CHG-161).

| File | Change |
|---|---|
| `lib/chatPause.js` (new) | In-memory site pause state `{paused, by}`. Default On (`paused:false`). `trySet(boolean, displayName, rateKey)` enforces boolean-only input, a **5 s global cooldown** between successful flips, and **3 flips/min per socket** (`createRateLimiter`; global 5s cooldown still applies across everyone). `by` is the server `shownName` (trimmed, max 64) while paused. Restart resets to On (no data file). |
| `server.js` | On join, `socket.emit('chat:pause', state)`. On `chat:pause:set` `{paused:boolean}` (or a bare boolean) from any joined guest/member: validate + rate-limit; success -> `io.emit('chat:pause', state)`; reject -> that socket only gets `chat:pause` with current state + `notice`. Message relay unchanged (pause is display-only). Neagle untouched. `/login` `/auth` untouched. |
| `public/index.html` | Switch follows server `chat:pause` (localStorage `aff-nest-chat` removed). CHG-161 pause/buffer/flush kept; bar reads `Chat paused by <name> · N new`. Quiet per-client notice under the switch on deny. Late joiners while paused start paused after welcome settle. |
| `test/chat-pause.test.js` (new), `package.json` | Unit tests for state, cooldown, per-socket limit, validation. |

Deploy: `git pull` then **`pm2 restart "Eagles Nest"`** (server.js changed). Rollback: `git revert <hash>` + `pm2 restart "Eagles Nest"`.

# CHG-161: Chat Off pauses incoming lines (buffer) instead of hiding #chat

Prepared 2026-11-05, committed locally, not pushed, not deployed. Base `9f1f143` (CHG-160).

| File | Change |
|---|---|
| `public/index.html` | Chat Off no longer hides Milliway `#chat` or collapses the grid (CHG-160 hide/collapse CSS removed). Off = pause: a gold bar under `#messages` reads `Chat paused` or `Chat paused · N new` (or `500+ new` if the client buffer capped). Others' `chat message`, `system`, and `clip:new` lines are held client-side in order (cap 500, drop oldest); the visitor's own chat lines still render immediately (match on `joined` username, ignoring `/rep` state prefix and `(flagholder)`). On flushes the buffer through the same render path and scrolls to bottom. Input stays usable while paused. Same switch, place, `aff-nest-chat` key, default On. Cold start with stored Off: welcome/join lines from the server render, then pause arms on the next macrotask after `joined`. `/login` and `/auth` untouched. No server change. |

Deploy: `git pull` in the chat app folder. Static-only; pm2 restart not required. Rollback: `git revert <hash>` (or restore `public/index.html` + `CHANGES.md` from `9f1f143`) and `git pull`.

# CHG-160: Chat On/Off slide switch between Broadcast and Open World

Prepared 2026-11-05, committed locally, not pushed, not deployed. Base `6c872bf` (CHG-156).

| File | Change |
|---|---|
| `public/index.html` | New `#chatToggleCard` in `#sideCol` between Broadcast (`#liveCard`) and Open World (`#worldCard`): a Chat Off \| gold-ring knob \| On slide switch (same pattern as Shop CHG-148 Weather Radio). Default On. Every joiner (guest and member) can use it after join. Hides/shows Milliway `#chat` (messages + input) via `body.chat-off`; desktop grid collapses so `#sideCol` stays centered with no empty chat column; mobile stack unchanged. Preference in `localStorage` key `aff-nest-chat` (`on`/`off`). `role="switch"`, `aria-checked`, visible Off/On labels, focus ring; Space/Enter activate via the button. Turning On restores messages scroll-to-bottom and focuses `#input`. `prefers-reduced-motion` disables knob motion. No server change; `/login` and `/auth` untouched. |

Deploy: `git pull` in the chat app folder. Static-only (`public/index.html`); Express serves it from disk, so a pm2 restart is not required for this change. Rollback: `git revert <hash>` (or restore `public/index.html` from `6c872bf`) and `git pull`.

# CHG-156: Tailgate Party second source - zackrawrr on Twitch (manual only, never polled)

Prepared 2026-11-01, committed locally, not pushed, not deployed. Base `957337e` (CHG-154).

| File | Change |
|---|---|
| `lib/tailgate.js` | State gains a persisted `twitch` switch (tailgate.json `"twitch":true/false`). `POST /api/tailgate {source:'twitch', mode:'on'/'off'}` (same Bearer token, same limits). GET adds `source` (`null`/`rumble`/`twitch`), `twitch`, `twitchChannel` (fixed `zackrawrr`). Precedence: Rumble wins (override `on` with id, or `auto` + live); else Twitch if on. Old `on`/`off`/`auto` unchanged; `off` also clears Twitch. No Twitch requests anywhere. |
| `lib/clips.js` | Clip context `kind:'twitch'` (title `zackrawrr live on Twitch`, link `https://www.twitch.tv/zackrawrr`, no time offset); badge `● LIVE on Twitch`; same blurred/muted placeholder as Rumble. |
| `server.js` | Clip start tracking keys on `twitch:zackrawrr` vs Rumble embed id. |
| `public/index.html` | Broadcast card plays `player.twitch.tv/?channel=zackrawrr&parent=chat.afirstflag.com` (+localhost only when local) after pressing Tailgate Party; "Watch on Twitch" link; clip tray badge. |
| `test/tailgate.test.js`, `test/clips.test.js` | Shape updates + CHG-156 tests (precedence, persistence, HTTP validation/auth, clip context/render). |

# CHG-145: Weather Radio API - GET /api/wx (alerts + short forecast from weatherUSA; area estimated offline from the visitor IP)

Prepared 2026-10-29, committed locally, not pushed, not deployed. Base `4397aa6` (CHG-144).

| File | Change |
|---|---|
| `lib/wx.js` | New. `wxRoute()`: `GET /api/wx?zip=NNNNN` (validated `/^\d{5}$/`) or `GET /api/wx` (ZIP estimated from the client address: DB-IP Lite City mmdb -> lat/lon -> nearest Census ZCTA centroid; US only; private/unknown -> none). weatherUSA `v1/place` (24 h cache), `v1.2/alerts&data=1`, `v1/forecast?daily=1&maxtime=2d`; Bearer `WEATHERUSA_API_KEY`, never sent to the browser. 5 min per-ZIP cache, upstream budget 8/min, 20/min per visitor (CHG-106 `rateKey`: last X-Forwarded-For only with TRUST_PROXY=1 + loopback peer). CORS like member-count (two homepage origins, no credentials). IPs never logged or stored. Missing data files = no estimate. |
| `server.js` | Mounts `/api/wx` before the global cors(), next to member-count. |
| `tools/fetch-dbip.sh`, `tools/build-zcta.js` | Download DB-IP Lite (CC BY 4.0) + Census ZCTA gazetteer into `data/` (gitignored). Re-run monthly. |
| `test/wx.test.js` | 13 tests (zip validation, cache, missing DB, IP estimate stub, XFF trust, key not leaked, CORS, rate limit, errors, upstream budget). |
| `package.json` | `mmdb-lib` dependency; wx test added to `npm test`. |

Rev (Andy 2026-10-30): mmdb lazy-loaded on the first no-zip /api/wx request (one shared load promise), not at startup; key read per call from process.env (dotenv, `~/chat-app/.env`). 16 wx tests.

Deploy: `git pull && npm ci`, add `WEATHERUSA_API_KEY=` to `~/chat-app/.env`, `tools/fetch-dbip.sh`, `pm2 restart "Eagles Nest" --update-env`.

# CHG-143: Neagle's private reply to a muted guest is reworded and uses the guest's name

Prepared 2026-10-25 on the deliberate track: committed locally by Andy's identity, not pushed, not deployed. Base `6938adb` (CHG-142, live). Andy: "Guest-number, I'll need some more keystrokes from you before I'll let you talk in here. You're at 6/100."

| File | Change |
|---|---|
| `lib/keystrokeGate.js` | `blockedText(count, name)`: "<name>, I'll need some more keystrokes from you before I'll let you talk in here. You're at N/100." N/100 still comes from `NEED`. Name collapsed to one line; "Guest" when empty. Plain text. |
| `server.js` | The one call site passes the guest's current room name (`roomName(socket)`, e.g. "Guest-User 1901"). Same private whisper path, same 5 s limit. |
| `test/keystroke-gate.test.js`, `test/keystroke-gate.server.test.js` | k11 and the shared wording regex updated; one new real-server test (2b) asserts the exact line with the guest's name. |
| `README.md` | Gate section quotes the new wording. |

Unchanged: private to that guest, 5 s rate limit, unlock text 'Thank you, you may enter the conversation.', page hint 'Type 100 keystrokes to unlock chat: N/100', all gate behavior. The old reply said slash commands always work; the new one does not say so (they still work, and the page hint does not mention them either). Deploy: `git pull` and `pm2 restart "Eagles Nest"`. No `users.json` change. Rollback: `git revert <hash>` + restart.

# CHG-142: held-key auto-repeat counts toward the 100 keystrokes, at normal OS default speed only

Prepared 2026-10-24 on the deliberate track: committed locally by Andy's identity, not pushed, not deployed. Base `1f3ad04` (CHG-141, live). Andy: "allow default hold down key speed to count as stroke but nothing faster counts".

| File | Change |
|---|---|
| `public/keystroke-limits.js` (new) | The one place for the numbers and the page limiter: ceiling = one counted key per 30 ms (33.3/s), page burst 4, server burst 15, report every 250 ms; `createLimiter()` (token bucket, first key always counts, faster keys quietly not counted, no penalty) and `isCountableKey()` (trusted character or Backspace; not Ctrl/Cmd shortcuts, bare modifiers, Enter, arrows; auto-repeat allowed). Loaded by the page and `require`d by the server. |
| `lib/keystrokeGate.js` | Server cap now comes from that file: 33.3 keys/s (was 12) and a 15-key bucket (unchanged). Still enforced independently of what the page claims: credit <= 15 + 33.3 x elapsed seconds. |
| `public/index.html` | `<script src="/keystroke-limits.js">`; auto-repeat keydowns are no longer skipped, they go through the limiter like every other key; counts are reported every 250 ms (was 1 s) so a 33/s hold is credited as it goes. Hint text unchanged (it never mentioned holding). |
| `test/keystroke-limits.test.js` (new), `test/keystroke-gate.test.js`, `test/keystroke-gate.server.test.js`, `package.json` | 25 new tests (14 limiter unit, 5 gate unit, 6 real-server). Three CHG-141 tests changed for the new numbers: unit k1 (12 -> 33.3/s), k6 (12/s -> 33/s), k7 (bot unlock about 8 s -> about 2.6 s); server test 7 (12/s flood bound -> 33.3/s). The other 24 of the 28 CHG-141 tests are untouched. |
| `README.md` | Gate section updated (held keys count at normal speed; 2.6 s forged floor). |

Server code and a new static file: deploy needs `git pull` and `pm2 restart "Eagles Nest"`. No `users.json` change, no env var. Rollback: `git revert <hash>` + restart.

# CHG-141: guests join muted until they have recorded 100 keystrokes

Prepared 2026-10-24 on the deliberate track: committed locally by Andy's identity, not pushed, not deployed. Base `d887bf6` (CHG-140).

| File | Change |
|---|---|
| `lib/keystrokeGate.js` (new) | Pure logic: per-socket count (memory), human-rate credit (12 keys/s, 15 per report, bad/huge/repeat values ignored), 5 s gap between Neagle's replies to one guest, the two canned Neagle lines. |
| `server.js` | Gate in the `chat message` handler AFTER the admin-mute check, the slash-command branch and the registration step, BEFORE the edit-mode flow, the room broadcast and Neagle: a gated guest's plain line goes nowhere except a private canned Neagle reply (no `roomLine`, so no clip id and no `last5`). New events: `keys:report` (in) and `keys:state` (out, sent on join and on progress; a member or support session gets `gated:false`). Gated = not signed in AND not yet unlocked AND not a support session (CHG-128 'Need to talk?' people are never asked to type first). `/login`, `/auth`, `/logout` and every slash command unchanged. |
| `public/index.html` | Counts trusted keydown presses in the chat box (character or Backspace; not `event.repeat`, not Ctrl/Cmd, not modifier-only; phone keyboards that send 'Unidentified' are counted from the `input` event instead), reports the running number about once a second and right before a line is sent. A thin 'Type 100 keystrokes to unlock chat: N/100' line with a gold bar above the input, guests only, gone once unlocked. Members see nothing new. 360 px checked. |
| `test/keystroke-gate.test.js`, `test/keystroke-gate.server.test.js` (new), `package.json` | 28 new tests (11 unit; 17 on a real server with temp data, fake SMTP and a fetch spy that proves no AI call). `npm test` = 156. |
| `README.md` | Section on the gate. |

Server code changed: deploy needs `pm2 restart "Eagles Nest"`. No `users.json` change, no new file, no env var. Rollback: `git revert <hash>` + restart.

---

# CHG-140: /x (claimed X handle on the profile, unverified; proof of concept)

Prepared 2026-10-24 on the deliberate track: committed locally by Andy's identity, not pushed, not deployed. Base `ad60f7a` (CHG-139).

| File | Change |
|---|---|
| `lib/xhandle.js` (new) | Strict validation: 1-15 of `A-Za-z0-9_`, one leading `@` stripped, typed case kept, ASCII only. `publicHandle()` re-checks a stored value on output. |
| `server.js` | `/x @handle`, `/x`, `/x clear` (members only; guests get the 'Only signed-in members' line). Replies to the sender only. Stored as optional `xHandle` on the member's `users.json` record, saved with `saveUsers` (clears the profile cache). 5 changes per member per hour (existing `createRateLimiter`, in memory). `/help` lists `/x`. No call to X. |
| `lib/profile.js` | `GET /api/profile/:username` adds `xHandle` + `xVerified: false` only when a valid handle is set. `PUBLIC_FIELDS` is the output allow-list. |
| `public/profile.html`, `profile.js`, `profile.css` | `X: @handle (unverified)` line linking to `https://x.com/<handle>` (`rel="nofollow noopener noreferrer ugc"`, `target="_blank"`), explainer 'Claimed by the member; not verified by Milliway.'; text only, link built from the re-checked handle, no inline script/style (CSP unchanged). 360 px and 320 px checked. |
| `test/xhandle.test.js`, `test/xhandle.server.test.js` (new), `package.json` | 25 new tests (validation incl. lookalikes and URLs, API allow-list, page script, guest/set/show/clear/rate limit/profile API/delete purge on a real server with temp data and fake SMTP). `npm test` = 128. |
| `README.md` | 'Claimed X handle' section; /delete purge list mentions the handle. |

Server code changed: deploy needs `pm2 restart "Eagles Nest"`. New optional field in `users.json` (`xHandle`); old records are fine without it. Rollback: `git revert <hash>` + restart; a leftover `xHandle` in `users.json` is then simply ignored.

---

# CHG-139: 'My profile' pill moves into Who's here (visual only)

Prepared 2026-10-24 on the deliberate track: committed locally by Andy's identity, not pushed, not deployed. Base `5220c7e` (CHG-138).

| File | Change |
|---|---|
| `public/index.html` | The 'My profile' pill left the Milliway header (the Neagle badge stays) and now sits in the middle of the Who's here header row, between the title and 'N online' (3-column grid, pill centred). Members: the same blue link to `/u/<name>`, set from the existing `joined` event (no new endpoint), so it updates live after `/login` + `/auth`. Guests (and after `/logout`, which reloads the page): the same pill as a dimmed placeholder, no `href`, `aria-disabled="true"`, tooltip 'Sign in to get a profile page', so nothing jumps on sign-in. Narrow screens (320 px+): no overflow. |
| `test/profile.test.js` | Test 14 rewritten for the new markup (placeholder by default, pill gone from the Milliway header, member link / guest placeholder code). Still 103 tests. |

No server code, no `/login` or `/auth` change. Express serves `public/` from disk, so deploy is `git pull`; a pm2 restart is not needed. Rollback: `git revert <hash>`.

---

# CHG-138: /delete (a member deletes their own account)

Prepared 2026-10-24 on the deliberate track: committed locally by Andy's identity, not pushed, not deployed. Base `2b4cead` (CHG-135).

| File | Change |
|---|---|
| `lib/accountDelete.js` (new) | Purpose-tagged delete codes (own in-memory store, 10 min, single use, 5 tries), 90-day name tombstones (`tombstones.json`, atomic, no email), atomic file backup, display-name matcher. |
| `server.js` | `/delete` (members only; guests get no code; owner account refused; 3/account and 10/address per 10 min), the system line `auth code sent. /auth code to delete account`, `auth:try` checks the delete code first for a signed-in member who has one outstanding (the sign-in path is untouched). Delete = back up `users.json` to `users.json.bak-delete` (atomic), hold the name, remove the record, purge clips/PNGs/votes, anonymize quoted names, end sockets/`/nest`/presence/claims, audit line. Registration refuses a tombstoned name; every new record starts at a random `tokenVersion`. Mail text for the delete code. `NEST_PORT` (tests only). `/help` lists `/delete`. |
| `lib/clips.js`, `lib/last5.js`, `lib/username.js` | `purgeMember` (one save), buffer/last5 `redact`, `isOwnerAccountEmail` (hash only). |
| `public/index.html` | `account:deleted` clears the cookie and reloads as a guest. |
| `.gitignore` | `tombstones.json`, `tombstones.json.tmp`, `*.bak-*`. |
| `test/account-delete.test.js`, `test/account-delete.server.test.js` (new) | 16 tests: helpers with fake clocks, plus a real server on temp data with a fake local SMTP. `npm test` = 103. |
| `README.md` | Deleting your account: flow, what is purged, what stays. |

Deploy (VPS, `~/chat-app`): `cp users.json users.json.bak-138`, `git pull`, `pm2 restart "Eagles Nest"` (no `npm ci`, no `.env` change). Rollback: `git revert <hash>` (a deleted account does not come back; restore from `users.json.bak-delete` while the server is stopped).

---

# CHG-135: Share card keeps text out of the bottom-left (X's caption bar)

Prepared 2026-10-22 on the deliberate track: committed locally by Andy's identity, not pushed, not deployed. Base `d344615` (CHG-134).

| File | Change |
|---|---|
| `lib/clips.js` | X overlays its own caption bar ("Milliway clip by NAME") on the bottom-left of the share card and hid the footer text. The card now has no text in the bottom-left: the brand `chat.afirstflag.com` (+ small `Milliway clip — afirstflag`) moved to the top-right of the chat panel, the footer strip is decorative on its left, and `clipped by NAME` stays bottom-right (shortened by measured width so a long name never reaches the left 60 %). Layout version `CARD_LAYOUT = 2` is now part of the PNG cache key (`clips-img/ID-VERSION.png`), so every PNG cached by the CHG-134 layout regenerates on its next view. Size (1200x630), fonts, emoji stripping and caching are unchanged. |
| `test/clips.test.js` | 2 new tests (87 total): bottom-left (x < 60 %, y >= 85 %) renders as one flat colour for normal, very long name/caption/title cases; stale legacy-keyed cache file is replaced and removed. |

Deploy (VPS, `~/chat-app`): `git pull`, `pm2 restart "Eagles Nest"` (no `npm ci`, no `.env` change). Rollback: `git revert <hash>`.

---

# CHG-134: Clips (save a moment of Milliway chat as a shareable card)

Prepared 2026-10-22 on the deliberate track: committed locally by Andy's identity, not pushed, not deployed. Base `01ab81b` (CHG-133).

| File | Change |
|---|---|
| `lib/clips.js` (new) | Recent-line buffer (ids + times, 30 s / 25 lines shown, 5 min selectable), caption sanitizing (80 chars), stream-slot context (room / tailgate / golive), clip store (`clips.json`, 0600, atomic, cap 5000, oldest unvoted out), clip page `/c/ID` (escaped, OG + Twitter summary_large_image, strict CSP), PNG card `/c/ID.png` 1200x630 via `@resvg/resvg-js` + bundled DejaVu Sans (cache `clips-img/`), routes `GET /api/clips/recent`, `POST /api/clips`, `POST /api/clips/:id/vote`, `DELETE /api/clips/:id`. |
| `server.js` | Every public room line gets `id` + `t` and goes into the buffer. Per-connection clip session (`clips:session`, header `X-Clip-Session`). `clips:context` pushes; Go Live carries `allowClips` (default off); `clips:allow` (only the current broadcaster) and `clips:remove-mine`. Room line events `clip:new`, `clip:votes`, `clip:removed`. |
| `public/index.html` | Gold ✂ Clip button, tray (moment card, trim handles, caption, Cancel/Save), share panel (Copy, X, Telegram, Facebook, Reddit, Bluesky, Share…, Video coming soon, Delete), clip line with upvote/Open, Go Live 'Allow clipping' + 'Remove my clips'. |
| `assets/fonts/` (new) | DejaVu Sans + Bold with license (PNG text on the VPS). |
| `package.json` | `@resvg/resvg-js` (prebuilt binaries, no native build); `npm ci` needed on deploy. `test/clips.test.js` (14 tests). |
| `.env.example`, `.gitignore`, `README.md` | `CLIPS_MEMBERS_ONLY`, `CLIPS_ADMIN_TOKEN`; `clips.json`, `clips-img/`; Clips privacy note. |

Deploy (VPS, `~/chat-app`): `cp users.json users.json.bak-134`, `git pull`, `npm ci`, `pm2 restart "Eagles Nest"`.

---

# CHG-129: Short-term memory for support chats

Prepared 2026-10-13 on the deliberate track: committed locally by Andy's identity, not pushed, not deployed. Base `5e79d7b` (CHG-128).

| File | Change |
|---|---|
| `lib/support.js` | `createSupportMemory()`: per-socket (Map keyed by socket.id) rolling history of user/assistant messages, capped at 20 messages and 4,000 characters (oldest trimmed first), 30-minute inactivity TTL (lazy check on every access + unref'd 60 s sweep; `now`/`ttlMs` injectable), `forget()` on disconnect. Memory only; never logged or written. `buildMessages()` = system, history, newest line last. The scripted greeting is recorded as the first assistant message. |
| `server.js` | `askNeagle(…, history)`: support sessions send their history; non-support chat sends exactly the same two messages as before. Every support line is recorded (lines inside the 4 s cooldown too) and Neagle's final reply (after the 988/911 code reminder). Disconnect wipes it. `max_tokens` stays 150. |
| `test/support-memory.test.js` (new) | 8 tests, AI stubbed, fake clock; `npm test` runs it. |
| `README.md` | Support privacy note: short-term memory. |

Deploy (VPS, `~/chat-app`): `cp users.json users.json.bak-129`, `git pull`, `pm2 restart "Eagles Nest"`.

---

# CHG-128: Support-flag greeting from Neagle (`/?support=1`)

Prepared 2026-10-13 on the deliberate track: committed locally by Andy's identity, not pushed, not deployed. Base `fd72646`.

| File | Change |
|---|---|
| `lib/support.js` (new) | `createSupport()`: `onJoin` reads `{ support: true }` on join, one greeting per socket, 3 per visitor per hour (CHG-081 `createRateLimiter`, key = sha256(per-process salt + CHG-106 `rateKey`), memory only); Neagle's scripted public line `<name>: Howdy partner, what seems to troubling you?` (no AI call). `systemPromptFor()` adds the support-session prompt (listen, encourage, no methods, no medical advice, 988/911). `withCrisisReminder()` appends the 988/911 reminder in code when self-harm comes up and the reply lacks 988. |
| `server.js` | Join calls `onJoin` after the welcome. In a support session Neagle answers every line from that guest (4 s cooldown) with the support prompt, plus the code reminder; no-key/error/empty replies use a gentle fallback instead of the sarcastic lines. Everything else unchanged. |
| `public/index.html` | Strips `?support=1` from the address bar on load and sends `{ support: true }` with the first join only. |
| `test/support.test.js` (new) | 7 tests, stubbed AI; `npm test` runs it. |
| `README.md` | Support entry + privacy note. |

# CHG-115: read-only public profile page (GET /api/profile/:username + /u/:username)

Prepared 2026-10-12 on the deliberate track: committed locally by Andy's identity, not pushed, not deployed. Base `b912df1` (CHG-106).

| File | Change |
|---|---|
| `lib/profile.js` (new) | Lookup by the CHG-051 `fold()` (lookalikes resolve to the real account; two stored names that fold together are both hidden). Returns only `{username, tier: 'Member', joined?}` (joined = `createdAt` day, omitted when missing). Plain 404 `{"error":"not_found"}` for unknown, unfinished sign-ups (`verified:false` / `pendingCode`), names failing today's CHG-051 `check()`, and collisions. 30/min per visitor with the CHG-106 `rateKey` (X-Forwarded-For only with `TRUST_PROXY=1` and a loopback peer), 429 + Retry-After. `Cache-Control: public, max-age=60`; in-memory index rebuilt after 60 s or on `invalidate()`. |
| `server.js` | Mounts `GET /api/profile/:username` and `GET /u/:username` (serves `public/profile.html`, strict CSP `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; ...`, max-age 300) after users load; `saveUsers()` calls `profile.invalidate()`. |
| `public/profile.html`, `profile.js`, `profile.css` (new) | Static page in the chat's glass style; fills name, tier, join date with `textContent` only; 'No such member.' on 404, 'Slow down…' on 429; `noindex`. |
| `public/index.html` | Hidden 'My profile' pill in the chat header, shown on `joined` for members only (link `/u/<name>`, new tab). |
| `tools/audit-usernames.js` (new) | Prints only `N of M stored usernames fail today's CHG-051 rules` (exit 1 when N > 0). |
| `test/profile.test.js` (new) | 14 tests; `npm test` runs it. Test 12 starts a copy of server.js on port 3000 (skipped if busy). |
| `package.json` | `npm test` includes test/profile.test.js. No new dependency. |

No editing, no bio, no listing endpoint. users.json is only read. No `.env` change.
Deploy (VPS, `~/chat-app`): `cp users.json users.json.bak-115`, `git pull`, `node tools/audit-usernames.js users.json` (expect 0), `pm2 restart "Eagles Nest"`.

---

# CHG-106: POST /api/safe-link (Google Safe Browsing + lookalike + short-link checks)

Goes with the CHG-106 Shop change (Safe Search in the third-window search box on afirstflag.com).
Prepared 2026-10-09: committed locally by Andy's identity, not pushed, not deployed. Base `6674d7f` (CHG-081).

| File | Change |
|---|---|
| `lib/safeLink.js` (new) | Normalize (https default, http/https only, IDN both ways, 2048 cap), SSRF guard (literal + DNS, every hop, pinned at connect), Safe Browsing threatMatches:find (3 s, clientId afirstflag), red flags, short-link expansion, daily verdict counters (no URLs), the route. |
| `lib/brands.js` (new) | ~35 phished brands + official domains; lookalike check reusing the CHG-051 `fold()` skeleton plus vv->w. |
| `server.js` | Mounts `app.all('/api/safe-link', ...)` after server-stats, before the global `cors()`; `trust proxy` loopback only when `TRUST_PROXY=1`. |
| `test/safe-link.test.js`, `test/safe-link.live.test.js` (new) | Mocked unit + API tests; one real Google call (`npm run test:live`). |
| `package.json` | `npm test` also runs the safe-link tests; `test:live` script. No new dependency. |
| `README.md` | Short section. |

Env: `GOOGLE_SAFE_BROWSING_KEY` (required, in `.env`, never committed), `TRUST_PROXY=1` (optional, only with the nginx X-Forwarded-For line).

---

# CHG-081: GET /api/server-stats (CPU, memory and uptime for the homepage Server row)

Nest/Milliway repo (Cremea06/eagles-nest-chat). Goes with the CHG-081 Shop change (the Server row in the Live-state Analysis drawer on afirstflag.com).
Prepared 2026-10-08 on the deliberate track: committed locally by Andy's identity, not pushed, not deployed. Andy tests first.

## Base

- Repo: https://github.com/Cremea06/eagles-nest-chat, branch `main`
- Base SHA: `46eeca9` ("CHG-058: Neagle edit mode (scripted flow, EDIT MODE badge)").

## What changed

| File | Change |
|---|---|
| `lib/serverStats.js` (new) | The sampler, the rate limiter, the client key and the route handler. |
| `server.js` | Requires it, starts the sampler once at boot and mounts `app.all('/api/server-stats', ...)` right after `/api/member/me`, before the global `cors()`. +8 lines, nothing else touched. |
| `test/server-stats.test.js` (new) | `node:test` unit and route tests (no new dependency). |
| `package.json` | `npm test` now runs `node --test test/server-stats.test.js` (it was a placeholder that always failed). No dependency change. |
| `README.md` | Short section on the endpoint. |
| `CHANGES.md` | This write-up. |

**The endpoint**
- `GET https://chat.afirstflag.com/api/server-stats` answers JSON, numbers only:
  `{"cpu":12.4,"cores":2,"mem":{"usedPct":41.2},"load":[0.12,0.3,0.25],"uptimeSec":273600,"samples":[...up to 60...],"intervalMs":2000,"ts":1791497868950}`
  - `cpu`: CPU % of the whole VPS over the last 2 s (all cores together, 0 to 100, one decimal). `null` for the first 2 s after a restart.
  - `samples`: the last 60 readings, oldest first (2 minutes). `cpu` is the newest one.
  - `mem.usedPct`: memory in use, like Task Manager (cache does not count).
  - `load`: the 1, 5 and 15 minute load averages. `uptimeSec`: time since the VPS booted (not since the chat restarted).
- Nothing else: no process names, versions, hostnames, IPs, usernames, paths or env. The `X-Powered-By` banner is removed on this route.
- `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Vary: Origin`.
- GET and HEAD only. `OPTIONS` answers 204. Any other method gets 405 with `Allow: GET, HEAD, OPTIONS`.

**How the numbers are measured**
- A background timer (every 2 s, `unref`'d so it never keeps the process alive) reads the first line of `/proc/stat` and `/proc/meminfo`. Both are small in-memory kernel files (no disk). One tick takes about 40 to 60 microseconds, so the sampler costs well under 0.01% of one core. Requests never read `/proc`: they send the JSON built at the last tick.
- CPU % = busy time / (busy + idle time) between two ticks. Busy = user + nice + system + irq + softirq. Idle = idle + iowait. `steal` (time the host gave to other customers' VMs) is left out of both, so a VPS that is fully busy reads about 100% even when the host is crowded. This matches what Task Manager means by "how busy is my machine".
- Memory % = (MemTotal - MemAvailable) / MemTotal.
- On a machine without `/proc` (for example a Windows PC while developing) it falls back to `os.cpus()` times and `os.freemem()`.

**CORS**
- Only `https://afirstflag.com` and `https://www.afirstflag.com` get `Access-Control-Allow-Origin` (their own origin back). Never `Access-Control-Allow-Credentials`, so the browser sends no cookies and the homepage asks with `credentials: 'omit'`.
- The route is mounted before the global `cors()`, the same way as `/api/member/me`, so the global list (which also allows localhost ports) never applies here. Other origins get the same JSON with no CORS header, so a browser on another site cannot read it. CORS is not access control: anyone can still `curl` it, which is fine for these numbers.

**Rate limit**
- 60 requests per minute per client (fixed window, kept in memory, at most 5000 clients remembered). Over the limit: 429 `{"error":"rate_limit"}` with `Retry-After` (seconds). The homepage polls about 24 times a minute while the drawer is open, so one person with two tabs open stays under it.
- Who is "one client": when the request comes from nginx on the same machine (loopback), the last `X-Forwarded-For` entry (the one nginx adds; earlier entries are whatever the visitor sent), else `X-Real-IP`. When it comes from anywhere else, those headers are ignored and the socket address is used. This is stricter than the older `/api/flag-wallet-lookup` limiter, which trusts the first `X-Forwarded-For` entry.

## What did not change

- Every other route, the socket.io chat, `/api/member/me` (still credentialed CORS), `/api/online`, `/api/heartbeat`, the global `cors()` list, `/last5.txt`, edit mode, /rep, `users.json`.
- No new dependency, no `npm install`, no `.env` change.

## VPS steps (after Andy approves)

1. In `~/chat-app`: `cp users.json users.json.bak-081`, then `git pull`, then `pm2 restart "Eagles Nest"`.
2. Check: `curl.exe -s -i -H "Origin: https://afirstflag.com" https://chat.afirstflag.com/api/server-stats` shows 200, `Access-Control-Allow-Origin: https://afirstflag.com` and the JSON. Full checklist: TEST-081.md.

## Checks (done 2026-10-08 on the box, local test copies only)

- `npm test`: 9 tests (unit and route).
- Endpoint tests against the real `server.js`: JSON shape, no leaks, CORS matrix, preflight, 405s, rate limit (including spoofed `X-Forwarded-For`), other routes unchanged, CPU against an independent `/proc/stat` reading at idle, half load and full load, sampler cost, idle CPU against base 46eeca9.
- Browser tests (headless Chromium, page served as https://afirstflag.com through a local HTTPS front): desktop, phone, /rust/ and /c/, www, polling only while the drawer is open and the tab is visible, fallbacks, a foreign origin blocked by CORS.

## Risks and notes

- The numbers are public on purpose (they show on the homepage). They reveal the core count, memory use and when the VPS last rebooted. Nothing that names or locates the machine.
- If nginx does not send `X-Forwarded-For` or `X-Real-IP`, every visitor counts as the same client and the limit (60 a minute) would be shared, so the Server row would show `CPU: …` for some visitors when several have the drawer open. TEST-081.md has a one-line check of the nginx config.
- Port 3000 is open to the internet only if the firewall allows it (the server listens on all interfaces). A direct caller there is limited by its own address.
- Tier (CONTRIBUTING.md): Trusted. Read-only, no accounts, no files written.
