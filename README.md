# Eagles Nest Chat

AI-monitored public chat for afirstflag.com.

Live: https://chat.afirstflag.com  
Site repo: https://github.com/Cremea06/afirstflag

## Current help wanted

Open-tier chat commands — [Issue #1](https://github.com/Cremea06/eagles-nest-chat/issues/1).

Command tiers and rules: [CONTRIBUTING.md](CONTRIBUTING.md).

## Run locally

```bash
cp .env.example .env   # add keys locally; never commit .env
npm install
npm start
```

## Run your own

Want a Milliway-style chatroom for your business, club, or hobby? This repo is MIT-licensed and public.

**Prerequisites:** Node.js 20 LTS (18+ may work; this tree is developed on Node 20). Optional: [pm2](https://pm2.keymetrics.io/) for process restarts.

```bash
git clone https://github.com/Cremea06/eagles-nest-chat.git
cd eagles-nest-chat
cp .env.example .env   # fill only what you need; never commit .env
npm install
npm start              # listens on port 3000 (or NEST_PORT)
# optional: pm2 start server.js --name "my-chat"
```

Put a reverse proxy (nginx, Caddy, etc.) in front for HTTPS and WebSockets — that part is up to you. Features that need keys (mail codes, Safe Browsing, weather, Tailgate admin POST, Nest World tokens) stay off until you set the matching `.env` values; basic guest chat works without them.

## last5.txt (public room tail)

`https://chat.afirstflag.com/last5.txt` is **world-readable on purpose**. It holds only
the last 5 lines already broadcast to the public Milliway room (people and Neagle), one per
line as `username: text`, rewritten on every public message. It is a tail, not a log
archive: nothing older than 5 lines is kept, it starts empty on every server restart, and it
never contains commands, login/register/auth traffic, private-pane text, system notices,
presence events, Nest World (`/nest`) traffic, or private whispers (`/tell`, `/r`).

The file lives at `data/last5.txt` (gitignored; override with `LAST5_PATH`). The node
process must be able to create and write that directory.

## Whispers (`/tell`, `/r`) (CHG-167)

`/tell <name> <message>` sends a private line only to that online person and back
to you. The sender sees `To <name>:`, the recipient sees `<name> whispers:`, both
in a purple/magenta whisper color. `/r <message>` replies to the last person who
whispered you. Names match the room's display form, including a state prefix
(`WV Andy` or `Andy`) and `Guest-User 1234`. Guests may whisper unless
`WHISPER_MEMBERS_ONLY=1`. Whispers are not broadcast, not written to `last5.txt`,
not clippable, not shown to admins, and not sent to Neagle. They are rate-limited
(10 per minute per connection, 300 characters). A later reporting/moderation path
for bad actors is not built yet.

On the light theme (see Appearance below), whisper text uses a darker magenta
`#A00078` so it stays readable; the dark theme keeps `#FF80FF`.

## Appearance (CHG-170, CHG-172)

Milliway defaults to the current dark theme. A small Light/Dark switch on the
welcome card, in the chat header, and on the profile and Nest World door pages
lets a visitor pick a high-visibility light theme (navy, red, and gold on a
light background). The choice is stored only in that browser (`aff-nest-theme`)
and does not follow the system light/dark setting. Server behavior, including
`/login` and `/auth`, is unchanged.

The welcome-card switch is the same small pill as the one in the header, sitting
in the top-right corner of the card and clear of the "Welcome to Milliway"
title (including on a narrow phone). The label names the theme you switch to:
it reads Light with a sun when the room is dark, and Dark with a moon when the
room is light.

## Nest World (`/nest` and the Open World Enter button)

Registered members can open the members-only courtyard with the `/nest` chat command, which mints a single-use pass that expires in about 2 minutes, or with the Open World card's Enter button (CHG-180, popup-block wording CHG-181). Enter uses the same mint as `/nest`. If the tab opens, the card says Nest World opened in a new tab (it does not show the pass URL). If the browser really blocks the popup, the card shows a short clickable "Open Nest World" label, not the raw token URL. Guests are told to `/register` or `/login` first. The feature stays off until `WORLD_TOKEN_SECRET` is set. Once inside, you can walk around the courtyard on your own screen (CHG-183): Left/Right or A/D turn in place, and Up/Down or W/S walk forward or back. On a phone, the on-screen arrows work the same way. Other members do not see you move yet.

## Featured (CHG-171, title CHG-174, roster CHG-184 and CHG-187, avatars CHG-185 through CHG-187, live badge CHG-188, Twitch live check CHG-190, Kick live check, several pills, "LIVE NOW" line and short pill labels CHG-192)

The Milliway side column has a **Featured** card under Broadcast / Tailgate with 29 creators, in this order:
Nicholas J. Fuentes, Dr Disrespect, Russell Brand, Asmongold, Joel Webbon, Myron Gaines, Alex Jones, Andrew
Branca, Sam Hyde, Donald Trump, Elon Musk, Tim Pool, Zherka, Steven Crowder, Jay Dyer, Beardson Beardly,
Harrison Smith, Clavicular, Jess Elofson, Mike Benz, Chud the Builder, James Fishback, Kagan Dunlap, Gypsy
Crusader, John McEntee, Kanye West, Ryad Fudl, Robert Greene, and Justin Waller. Everyone is always shown. The
list scrolls inside the card (about five rows and a peek of the sixth). Each row is a round avatar and a name
that opens that creator's primary official page in a new tab. A creator who is live right now moves to the top
and shows a red pill for each platform they are live on, side by side (CHG-192; before that one badge reading "LIVE on Rumble" or, from CHG-190,
"LIVE on Twitch"). The pill says just the platform ("Rumble", "Twitch", "Kick", "X"), with a pulsing dot, and nothing else: no stream title. Each pill
opens that platform's stream (the Rumble watch page, the Twitch or Kick channel); a pill's hover text and screen-reader label say "Live on <platform>".
The row (photo and name) opens the primary one. The one exception is Alex Jones: his live flag is still taken from his official Rumble channel
(`c/TheAlexJonesShowLive`), but when he is live that pill reads **X** and links his official X
profile, https://x.com/RealAlexJones. The rest keep roster order. See "Several pills and the LIVE NOW line (CHG-192)" below.

The roster is a data file, `lib/featuredRoster.json`, changed only when Andy asks. Each creator has an `id`, a
`name`, an `avatar` (an official Rumble CDN profile image, a same-origin `/featured-avatars/` file, or `null`), a list of official `places` (Rumble,
YouTube, X, Kick, Twitch, Truth Social, official site; the **first place is the row's link**), and an optional
`liveCheck`: an official `https://rumble.com/c/<name>` channel that must also be one of the places. The schema
allows one `liveCheck` string per creator, not two. A creator with a `liveCheck` may also set `liveLabel` and
`liveLink` together (both or neither) to change the badge text and the live-row link. `liveLabel` must be one
of an allow-list (Rumble, YouTube, X, Kick, Twitch, Truth Social); `liveLink` must be an https URL on an allowed
host that matches that label, with no query, port or login, and must also be one of the creator's places. Alex
Jones is the only row that uses this today (`liveLabel` X, `liveLink` https://x.com/RealAlexJones). Every place is
checked at load time against exact hostnames for its platform (https, no query, port or login), so a bad entry
fails the tests instead of reaching the page. Creators with a `liveCheck` get a live badge: the original four,
Myron Gaines (Fresh & Fit), Alex Jones, Andrew Branca, Sam Hyde, Donald Trump, Tim Pool (Timcast IRL), Steven
Crowder, Jay Dyer and Harrison Smith (The War Room Live). Harrison Smith's archive channel
`rumble.com/c/WarRoomRumble` is a second place, not a second live check. Four creators also get a live badge from a Twitch
place (Asmongold, Alex Jones, Clavicular and Kagan Dunlap; see "Twitch live check" below), and eight creators get one from a Kick
place marked `"liveCheck": true` (see "Kick live check (CHG-192)" below). **Everyone else is a link
only**, because there is no Rumble `/c/` channel, Twitch place or checked Kick place for them (Rumble `/user/` pages,
YouTube and X would need a different checker). Kanye West's roster includes `rumble.com/c/kanyeYEwest` as a place, but it has
no `liveCheck` (the channel is not confirmed as his live show). Sam Hyde's row links to MDE.tv and gets its badge from his
Rumble channel. The extra places are kept in the file for those later checkers; the card only uses the first.

Images and channels are credited on the card: "Images and channels courtesy of Rumble", with a link to
https://rumble.com/, plus a note that the other rows open each creator's own official pages. Most avatars are
**hotlinked** from Rumble's official CDN (`hugh.cdn.rumble.cloud`), which allows cross-origin use
(`Access-Control-Allow-Origin: *`). Ten circles are same-origin files under `public/featured-avatars/` (eight more belong to Not Featured, below):
Donald Trump (`donaldtrump.jpg`, a 150×150 crop of the official 2 June 2025 White House portrait by Daniel Torok,
U.S. government work, public domain), Joel Webbon (`joelwebbon.jpg`, official site press portrait), Elon Musk
(`elonmusk.jpg`, U.S. Air Force photo by Trevor Cokley, 7 April 2022, public domain), Zherka (`zherka.png`,
official-site cutout), Jess Elofson (`jesselofson.jpg`, a local copy of his official X profile picture; not
hotlinked), James Fishback (`jamesfishback.jpg`, a 150×150 crop of "FishbackPortrait (B cropped).jpg" by
MakoMltch, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)), John McEntee
(`johnmcentee.jpg`, a 150×150 crop of "Updated McEntee (cropped 2).png" by Bacon11102, [CC0](https://creativecommons.org/publicdomain/zero/1.0/)),
Kanye West (`kanyewest.jpg`, a 150×150 crop of "Kanye West at the 2009 Tribeca Film Festival (crop 2).jpg" by
David Shankbone, public domain), Ryad Fudl (`ryadfudl.jpg`, a local 150×150 crop of his official Kick profile
picture; not hotlinked), and Robert Greene (`robertgreene.jpg`, a 150×150 crop of "Robert Greene B&W.jpg",
photograph by Author Robert Greene, originally on [Flickr](https://www.flickr.com/photos/88088424@N08/8052329908/),
[CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/)). The two CC BY-SA portraits were cropped and
resized from the Wikimedia Commons files; that attribution covers both the original work and this adapted crop.
The avatar allow-list accepts only those two sources (the local path is
`/featured-avatars/<id>.png|jpg|jpeg|webp` with no slashes or `..`). A creator without a verified avatar shows
their initials in the circle. Nothing is hotlinked from X or YouTube.

`GET /api/featured` (same origin, 30 requests a minute per visitor) returns the list plus cached live
flags. Each creator has `id`, `name`, `avatar`, `href` (the primary place), `platform`, `places`, `checked`
(`false` for links-only), `live`, and, when live, `liveOn` ("Rumble", "Twitch" from CHG-190 or "Kick" from CHG-192; the primary platform) plus either `watchUrl` (the
Rumble watch page) or `liveLink` (an official override such as Alex Jones's X profile, or the live Twitch or Kick channel), and, from CHG-192, `lives` (every platform the creator
is live on, see below). Live checks reuse
Tailgate's Rumble channel-page parser, but they do **not** call oEmbed and they do **not** change the shared
Tailgate window (that stays admin-controlled via `POST /api/tailgate`). Checks run on demand when a visitor
hits the endpoint and the cache is stale, at most once every 120 seconds (set `FEATURED_CACHE_MS` between 60000
and 300000), one channel after another (13 Rumble channels), then one batched Twitch request and one Kick check (see below). A Rumble check that fails keeps the last known live flag
for that creator; a failed Twitch or Kick check shows not live. Set `FEATURED_POLL=0` to keep the card and make no Rumble requests (every creator reports
`live: false`). A fresh Tailgate "this channel is live" result for nickjfuentes is reused so that channel is not
fetched twice. The card itself is drawn by `public/featured-card.js`, which re-checks every link against the same
exact hostnames and only ever sends a GET.

### Twitch live check (CHG-190)

Every creator whose places include a Twitch channel (`https://www.twitch.tv/<channel>`, nothing more) is also
checked for a live Twitch stream, on both lists. Today that is Asmongold (`zackrawrr`, the channel he streams on;
`twitch.tv/asmongold` last streamed in 2023, so it is not used), Alex Jones (`alexjonesnetwork`), Clavicular
(`clavicular`) and Kagan Dunlap (`kagan_dunlap`) on Featured, and Hasan Piker (`hasanabi`) on Not Featured. The roster
needs no new field: a `twitch` place is the check, and a place that is not a plain channel URL fails the tests.

How it works (`lib/twitchLive.js`): one request per refresh for every Twitch channel on a list (so Featured makes one
and Not Featured makes one, at most every 120 seconds, with a 10 second timeout, a 1 MB size cap and no
redirects). With no credentials it asks Twitch's public GraphQL endpoint (`gql.twitch.tv`, using the public Client-ID
Twitch's own website uses) whether each channel has a stream of type `live`. If you set **both** `TWITCH_CLIENT_ID`
and `TWITCH_CLIENT_SECRET` in the server's environment, it uses the official Helix API instead (app access token,
cached until just before it expires; `GET /helix/streams?type=live`). Neither is required, and nothing else changes
when you switch. Only live yes/no is read: no stream title, viewer count or image is requested, stored or sent, and
nothing is hotlinked from Twitch.

Fails closed: on any error (network, timeout, HTTP error, bad JSON, or an answer that is missing a channel or has a
different shape) the Twitch channels show **not live** for that cycle, never the last known flag. (A failed Rumble
check still keeps its last known flag, as before.) The failure is logged as `[featured] twitch check failed: <reason>`
and never includes a secret. `FEATURED_POLL=0` turns the Twitch checks off with the Rumble ones.

Which platform is primary (CHG-190; a row is live if Rumble **or** Twitch is live, and from CHG-192 also Kick, see below):
1. Rumble live: as before. Alex Jones reads **X** and opens his X profile; everyone else reads **Rumble** and opens the watch page. This holds even when Twitch is live too.
2. Rumble not live (or the creator has no Rumble check), Twitch live: **Twitch**, and the row opens that Twitch channel (for Alex Jones as well: the X label describes his Rumble signal, so a Twitch-only stream says Twitch).
3. Neither: not live.
In the API a Twitch-primary row has `liveOn: "Twitch"` and `liveLink` (the Twitch channel) and no `watchUrl`. (Before CHG-192 the badge text was "LIVE on <platform>"; the pill now says just the platform.)

Reliability: the gql endpoint is not an official, documented API. It has been stable for years and is what Twitch's own
site uses, but Twitch can change its Client-ID, query shapes or rate limiting without notice, and may answer from a
datacenter address differently than from a home one. If that happens the parser rejects the answer and the rows show
not live (they never show a wrong "live"). The fix is to set the two Helix env vars and restart.

Clicking a live creator's row goes to the primary platform's stream (Rumble's watch page unless Rumble is not live), except Alex Jones's live row, which goes to his official
X profile; each pill goes to its own platform. Pinning a show into the room's Tailgate window is an admin step (`POST /api/tailgate`), not
something the card does on its own.

### Kick live check (CHG-192)

Featured only. A `kick` place in `lib/featuredRoster.json` that also carries `"liveCheck": true` is live-checked on Kick;
a plain `kick` place stays just a link. The flag is only allowed on `kick` places, and the place must be a plain
`https://kick.com/<channel>` URL, so a bad entry fails the tests. Only verified, official channels are marked (Kick's own
"verified" flag, and the channel is the one the creator's own pages or profile links point to). Today that is:

| Creator | Kick channel | Verified how |
|---|---|---|
| Nicholas J. Fuentes | `nickfuentes` (added) | verified; bio "Official Kick channel for Nicholas J. Fuentes"; his own Rumble video descriptions link it, and he thanked Kick for verifying it on X (Oct 2024) |
| Asmongold | `asmongold` (added) | verified; the channel he multistreams on |
| Myron Gaines | `freshandfit`, `myrongainesx` | both verified; profiles link his X (`MyronGainesX`) and YouTube |
| Beardson Beardly | `beardsonbeardly` | verified; profile links his X and Instagram handle |
| Clavicular | `clavicular` | verified; profile links his X handle |
| Kagan Dunlap | `kagan_dunlap` (added) | verified; profile links his X (`Kagan_M_Dunlap`) and YouTube (`@kagan.dunlap`) |
| John McEntee | `johnmcentee` | verified; profile's Instagram and TikTok are his `daterightstuff` |
| Ryad Fudl | `ryadsreport` | verified; a chapter title in his own 27 Oct 2026 YouTube stream reads "Verified on Kick" |

Not checked, still plain Kick links: Alex Jones (`alexjonesnetwork`: not verified, and its bio says it is live 24/7, so it would almost always read live)
and Gypsy Crusader (`gypsycrusader`: not verified). Sam Hyde has no Kick place (a verified `kick.com/samhyde` exists but nothing
ties it to him). Not Featured is never Kick-checked, even for a Kick place.

How it works (`lib/kickLive.js`): one check per refresh for every marked channel on Featured (the same 120 s cache and `FEATURED_POLL=0` switch as
the other checks). With no credentials it asks Kick's public channel endpoint, `GET https://kick.com/api/v2/channels/<channel>` (the one Kick's own website
uses), once per channel, four at a time, with a 10 second timeout, a 2 MB cap and no redirects, and reads only `livestream.is_live === true`
(`"livestream": null` means offline). If you set **both** `KICK_CLIENT_ID` and `KICK_CLIENT_SECRET` (a free app made in Kick's developer settings),
it uses Kick's official API instead (app access token from `id.kick.com`, cached until just before it expires; `GET https://api.kick.com/public/v1/channels?slug=...`,
50 channels a request, reading `stream.is_live`, as Kick's documentation describes; this variant has not been run against real credentials). Nothing else changes when you switch. Only live yes/no is read: no stream title, viewer count or image is
requested, stored or sent, and nothing is hotlinked from Kick.

Fails closed: a channel whose answer is an error, timeout, bad JSON or an unexpected shape is **not live** (logged as `[kick] check failed for <channel>: <reason>`, never
with a page body or a secret); if every channel fails, the whole check counts as failed (`[featured] kick check failed: <reason>`) and every Kick channel shows not live
for that cycle, never the last known flag. Reliability: the public endpoint is not a documented API and Kick sits behind Cloudflare, which may refuse some
server addresses (it answered from the build computer, not yet from the live server). If that happens Kick shows not live until the two official-API variables are
set and the server is restarted. The check was built and tested without access to the live server.

### Several pills and the LIVE NOW line (CHG-192)

`GET /api/featured` (Featured only; `GET /api/not-featured` is unchanged and has no `lives`) adds `lives`: one `{ "platform": "Twitch", "link": "https://..." }` per platform the creator is
live on right now, in the order Rumble, Twitch, Kick (an empty list when not live). `platform` is the same allow-listed name as `liveOn`. Alex Jones's Rumble entry is
his "X" entry with his X profile link, exactly as before; if his Twitch channel is also live it follows. `liveOn`, `liveLink` and `watchUrl` keep their meaning
(Rumble if live, else Twitch, else Kick), so an older page keeps working; a page that only knows them shows one pill.

The card (`public/featured-card.js`, the same renderer for both lists) draws one red pill per entry, side by side, and re-checks each pill's link against the allow-listed hostnames.
A row is the name (one link) with the photo beside it, and the pills are separate links under the name, because a link cannot sit inside another link. Pills are rebuilt only when
the set of live platforms changes. Under the Featured heading, a **LIVE NOW** line shows how many people are live on each platform, for example "Twitch 1, Rumble 2, Kick 1, X 1"
(fixed order Twitch, Rumble, Kick, X, YouTube, Truth Social; a person counts once per platform; only platforms with someone live are shown; the whole line is hidden when nobody is). It counts
Featured only. Which cards count is one setting in `public/index.html`: `var LIVE_NOW_COUNTS = ['featured'];` (add `'notFeatured'` to count both lists together; Not Featured never gets a line of its own).

## Not Featured (CHG-189)

Directly below Featured, the side column has a second card titled **Not Featured**. It has no other text. It
lists 10 people in the order Andy named them: Adam Mockler, Dean Withers, Hasan Piker, Sneako, Destiny, Stephen
King, Bill Gates, Piers Morgan, Candace Owens and Sam Harris. Each row is the same as a
Featured row: a round photo, the name, and a link that opens in a new tab. The card is hidden until its list
has loaded, so a failed load shows nothing rather than an empty box. It scrolls like Featured.

It is drawn by the same code as Featured (`public/featured-card.js`, which re-checks every link against the same
exact hostnames and only ever sends a GET) from `GET /api/not-featured` (same origin, 30 requests a minute per
visitor, its own cache and rate limiter). The roster is a data file, `lib/notFeaturedRoster.json`, with the same
schema and load-time checks as `lib/featuredRoster.json`, and it changes only when Andy asks. An id may not
appear in both lists. The first place in each entry is the row's link:

| Person | Row opens | Other places | Live badge |
|---|---|---|---|
| Adam Mockler | YouTube @adammockler | X @adammocklerr | link only |
| Dean Withers | YouTube @deanwithrs | X @itsdeaann | link only |
| Hasan Piker | Twitch hasanabi | YouTube @HasanAbi, X @hasanthehun | **Twitch** pill (Twitch check, CHG-190) |
| Sneako | Rumble c/Sneako | Kick sneako, X @sneako | **Rumble** pill (Rumble `/c/` check) |
| Destiny (Steven Bonnell) | Kick destiny | YouTube @destiny, X @TheOmniLiberal | link only |
| Stephen King | X @StephenKing | none | link only |
| Bill Gates | YouTube @BillGates | X @BillGates | link only |
| Piers Morgan | YouTube @PiersMorganUncensored | X @piersmorgan | link only |
| Candace Owens | Rumble c/RealCandaceO | YouTube @RealCandaceO, X @RealCandaceO | **Rumble** pill (Rumble `/c/` check) |
| Sam Harris | YouTube @samharrisorg | X @samharrisorg | link only |

Sneako and Candace Owens get a live badge from their own Rumble channels, and Hasan Piker gets one from his Twitch
channel (CHG-190, see "Twitch live check" under Featured); the cache (120 s) and the pill text ("Rumble" or
"Twitch", from CHG-192; before that "LIVE on Rumble" and "LIVE on Twitch"; no stream title) are the same as Featured's, and `FEATURED_POLL=0` turns these checks off as well.
Everyone else is a link only. Dean Withers's YouTube is `@deanwithrs`: `@DeanWithers`
is a different, tiny channel.

Photos: Sneako and Candace Owens use their official Rumble channel pictures (hotlinked from Rumble's CDN, as in
Featured). The other eight are same-origin 150x150 crops in `public/featured-avatars/` of Wikimedia Commons
portraits; nothing is hotlinked from X or YouTube. Credits (the crops are adapted from the originals; the licence
named below covers both):
- Adam Mockler (`adammockler.jpg`): "Adam Mockler speaking in Phoenix, AZ (cropped).jpg" by Coldstoner234, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- Dean Withers (`deanwithers.jpg`): "Dean Withers Texas 2025.jpg" by Gage Skidmore, [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/)
- Hasan Piker (`hasanpiker.jpg`): "HasanStLouis-20260501-234558761 (cropped).jpg" by Poisonwithahawkseye, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Destiny (`destiny.jpg`): "Steven "Destiny" Bonnell, 2022 (cropped).jpg" by Lex Fridman, [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/)
- Stephen King (`stephenking.jpg`): "Stephen King at the 2024 Toronto International Film Festival 2 (cropped).jpg" by Kevin Payravi, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- Bill Gates (`billgates.jpg`): "Bill Gates at the European Commission - P067383-987995 (cropped) 5.jpg" by Bogdan Hoyaux / European Union, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Piers Morgan (`piersmorgan.jpg`): "Piers Morgan at 2026 SXSW London (cropped).jpg" by DavidPMaynard, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- Sam Harris (`samharris.jpg`): "Sam Harris 2016 (cropped).jpg" by Christopher Michel (Cmichel67), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

## Admin console (CHG-173, read-only)

`/admin` is a private, read-only status page for the site owner. It shows who is in the room (members vs
guests, public display names), messages per minute, the Chat pause state, server health (uptime, memory, Node
version, running and on-disk git commit), the current Tailgate state, the cached Featured live flags (links-only creators are marked "link only"), and an
in-memory audit log of the last 200 admin-relevant events (Tailgate changes, Chat pause flips, edit mode,
admin page views). It follows the Light / Dark theme like the rest of the site.

Access reuses the existing owner check (`lib/username.js`, the owner-email SHA-256) through the same
`nest_member` sign-in cookie the chat uses. There is no new password, token or setting. Anyone else (guest,
other member, signed out, or remember-me off) gets the app's normal 404, so the page is not advertised. It is
noindex, not linked from any page, and owner requests are limited to 120 a minute. It never shows chat
lines, whispers, emails, addresses or the Tailgate token (only "configured: yes/no"). There is no write
endpoint: `POST`, `PUT`, `PATCH` and `DELETE` are plain 404s. The files live in `admin/` (not `public/`, so the
static server cannot hand them out).

## Member count pill (CHG-178)

The "Who's here" card shows a small gold pill beside "N online": "N members" ("1 member" for one). It is the number
of registered accounts, read from the public `GET /api/member-count` (CHG-132), the same number the Shop's live-state
"Members" pill shows. Guests and members both see it. It is a count only: no names or emails are ever shown. It loads
with the page and refreshes quietly when someone joins (at most once every 10 seconds). If the count cannot be fetched
the pill is hidden, never "0" or an error. On a narrow row it wraps to a second line under the online count. The code
is `public/member-pill.js`; tests: `npm test` (`test/member-pill.test.js`). `/login` and `/auth` are unchanged.

## Owner-only stream test (CHG-179, proof of concept)

A private test that OBS can stream to our own server and play back on the Nest. It reuses the Go Live MediaMTX
server (CHG-177) and adds nothing to nginx, the firewall or MediaMTX's config. It is **off** unless `.env` has
`STREAM_POC_ENABLED=1` and a `STREAM_POC_TOKEN` of 32 or more characters.

- **Publish (OBS 33):** Settings → Stream → Service **WHIP**, Server
  `https://chat.afirstflag.com/mtx/live/poc-andy-test/whip`, Bearer Token = `STREAM_POC_TOKEN`. (The
  Auto-Configuration Wizard's "Custom..." option only creates RTMP services, so it cannot be used for this.)
- **Watch:** `https://chat.afirstflag.com/stream-poc`, owner only (the same owner check and `nest_member` cookie as
  `/admin`). The page asks `POST /api/stream-poc/watch` for a 30-minute, memory-only read token and plays the WHEP
  stream with it. Video only: no chat, presence or Go Live state. Anyone else, and everyone while the test is off,
  gets the app's normal 404. The page files live in `streampoc/` (not `public/`).
- **Rules (`lib/streamPoc.js`):** the MediaMTX auth hook answers for `live/poc-andy-test` only (publish = the exact
  token, read = a current owner read token, anything else refused; everything refused while off). Every other path
  goes to the unchanged Go Live rules.
- **Token:** `bash tools/stream-poc-token.sh set` (as `andy`, never with sudo) writes a new random token into `.env`
  without printing it and without changing the file's owner or mode; `disable` turns the test off and removes the
  token; `status` shows on/off and whether a token is present (never its value). Run `pm2 restart "Eagles Nest"` after
  each. The token is never sent to a browser, logged, or committed.
- **Kill switch:** `disable` + restart. The hook is only asked when a client connects, so to cut a stream that is
  already running, stop OBS (or `sudo systemctl restart mediamtx`, which also drops any Go Live broadcast).

Tests: `npm test` (`test/stream-poc.test.js`, `test/stream-poc.server.test.js`).

## Server stats (public, read-only)

`https://chat.afirstflag.com/api/server-stats` gives the homepage Server row (Live-state Analysis drawer on
afirstflag.com) its numbers: CPU % of the VPS, the last 60 readings (one every 2 s), memory % and uptime. Numbers
only. Browsers may read it only from `https://afirstflag.com` and `https://www.afirstflag.com` (no cookies); 60
requests a minute per visitor. The sampler lives in `lib/serverStats.js`; tests: `npm test`. Details: CHANGES.md (CHG-081).

## Safe link check (CHG-106)

`POST https://chat.afirstflag.com/api/safe-link` with `{"url": "..."}` (JSON, max 2 KB) answers
`{verdict: "safe"|"caution"|"danger"|"unknown", reasons: [...], host, finalUrl?}` for the homepage search box.
It asks Google Safe Browsing (Lookup API v4), checks brand lookalikes and red flags, and expands known short links
(HEAD only, max 5 hops, private/local addresses refused on every hop). Only the two afirstflag.com origins get CORS;
10 checks per minute per client. URLs are never logged or stored. Needs `GOOGLE_SAFE_BROWSING_KEY` in `.env`
(never commit it). `TRUST_PROXY=1` only if nginx sends X-Forwarded-For. Tests: `npm test`; one real Google call:
`npm run test:live`. Logic: `lib/safeLink.js`, `lib/brands.js`.

## Offline chatroom (Windows PowerShell)

`tools/offline-chatroom.ps1` is a small console script for your own PC: a local scratch chat
that can also show the public room's last 5 lines. It does not sign in and cannot post to the
live chat.

**Requirements:** Windows PowerShell 5.1+ or PowerShell 7 (`pwsh`).

**Download** the script into a folder of your choice, from
https://raw.githubusercontent.com/Cremea06/eagles-nest-chat/main/tools/offline-chatroom.ps1
or in PowerShell:

```powershell
Invoke-WebRequest -Uri https://raw.githubusercontent.com/Cremea06/eagles-nest-chat/main/tools/offline-chatroom.ps1 -OutFile offline-chatroom.ps1
```

**Run** it from that folder. `Unblock-File` removes the "downloaded from the internet" mark:

```powershell
Unblock-File .\offline-chatroom.ps1
.\offline-chatroom.ps1
```

If PowerShell still refuses to run scripts, allow it for that run only:

```powershell
powershell -ExecutionPolicy Bypass -File .\offline-chatroom.ps1
```

(With PowerShell 7, use `pwsh` instead of `powershell`.)

**Commands** at the `you:` prompt (case-insensitive; empty lines are ignored):

| Type | What happens |
|---|---|
| anything else | printed as `[local] ...` and saved to the local log |
| `/sync` | fetches https://chat.afirstflag.com/last5.txt and prints it (download only) |
| `/quit` | exits |

`/sync` prints `no remote file yet` when the tail is empty (or missing), `offline` when the
server cannot be reached, and `offline (HTTP <code>)` for any other HTTP error.

**Where local lines are saved:** `offline-chatroom.log` in the same folder as the script (or the
current folder if the script is pasted into a console), one line per entry:
`yyyy-MM-dd HH:mm:ss [local] text`.

**Privacy:** local lines stay on your PC and are never sent anywhere. `/sync` only reads the
public last-5 tail, a plain HTTPS GET of the same `last5.txt` anyone can open in a browser.
That file empties whenever the chat server restarts, so right after a restart `/sync` shows
`no remote file yet`.

## Support entry (CHG-128)

The Shop's **Need to talk?** dialog links to the national 988 Suicide & Crisis Lifeline (call, text, or chat at
988lifeline.org) and offers **Join Milliway**, which opens `https://chat.afirstflag.com/?support=1`.

- The page removes `?support=1` from the address bar and tells the server once, with the first join. Nothing is shown to
  the room about the flag itself.
- Neagle then greets you **publicly** in Milliway by your display name: `Howdy partner, what seems to troubling you?`
  Milliway is a public room: everyone in it, including Neagle (an AI, not a counselor), sees what you write.
- For the rest of that connection, Neagle answers your lines with a supportive prompt (listen, encourage, no methods,
  no medical advice) and reminds you of 988 (call or text) and 911 for immediate danger whenever self-harm or suicide
  comes up. Neagle's replies go to an AI model provider, the same as every Neagle reply.
- **Privacy:** nothing extra is stored. The flag lives only in server memory on your connection and ends when you leave.
  The greeting is limited to one per connection and a few per visitor per hour, counted in memory under a salted hash,
  never the raw IP address.
- **Short-term memory (CHG-129):** so Neagle can follow the conversation, a support chat is remembered **only in server
  memory**, per connection: your lines and Neagle's replies (including the greeting), at most the last 10 turns and about
  4,000 characters. It is discarded when you leave, after 30 minutes of quiet, or when the server restarts, and it is
  never written to disk, logs, or the last-lines file. Each Neagle reply sends that recent conversation to the AI model
  provider along with your newest line. Ordinary (non-support) chat keeps no history.

## Clips (CHG-134)

Anyone in Milliway (guests and members) can press the gold **✂ Clip** button by the message box at any time, live or not.
A tray slides up over the bottom of the chat (the chat keeps moving) with the last 30 seconds of room lines (up to 25).
Trim lines from the top or bottom, add an optional caption (80 characters), and **Save**. You get a link
`https://chat.afirstflag.com/c/ID` with share buttons, the room sees `🎬 NAME clipped a moment` with an upvote and Open.

- **Stream slot:** during a Tailgate Party the card shows a Rumble placeholder and a **Watch on Rumble** link (the time
  offset is approximate). A Go Live broadcaster's name and title appear only when that broadcaster turned on
  **Allow clipping** (off by default, can be changed mid-stream). Otherwise the slot just says Milliway. No video yet.
- **Privacy:** a clip stores the chosen chat lines exactly as the room saw them (display names and text, with times),
  the caption, who clipped it (display name), when, the stream slot info above, and the upvote count (upvoters are kept
  as member names or an anonymous per-connection key, only to stop double votes). **Usernames in the clip appear on the
  public clip page and on the preview image that X, Telegram, Facebook and others show.** Clips are stored on the
  server in `clips.json` (not in git, owner-only file) and preview images in `clips-img/`; no IP addresses are stored.
- **Deleting:** the person who clipped can delete it from the share panel right after saving (a guest only during the same
  visit; a member any time while signed in, via `DELETE /api/clips/ID`). A broadcaster's **Remove my clips** strips their
  name and stream info from clips of their broadcasts (the chat lines stay). The admin can hide or delete any clip:
  `curl -X DELETE -H "Authorization: Bearer $CLIPS_ADMIN_TOKEN" https://chat.afirstflag.com/api/clips/ID` (add `?hide=1`
  to hide, `?hide=0` to unhide). Hidden clips never render. To have a clip removed, ask in Milliway or contact the shop. Members can also delete their whole account, clips included (see below).
- Limits: 5 clips per 10 minutes per person, 3 per minute per network address (counted under a hash, in memory).
  `CLIPS_MEMBERS_ONLY=1` in `.env` limits clipping and upvotes to members. Up to 5,000 clips are kept (oldest
  un-upvoted first out). SQLite is the planned later home for clips.

## Deleting your account (CHG-138)

A signed-in member can delete their own account from the chat. Type `/delete`: the server emails a fresh code to the address
on the account (same mailer as sign-in) and shows you `auth code sent. /auth code to delete account`. Then type
`/auth <code>` as a normal chat line. Nothing else asks for confirmation, so the emailed code is the confirmation.

- **Codes:** a delete code is a different kind of code from a sign-in code. A sign-in code can never delete an account and a
  delete code can never sign anyone in. 10 minutes, single use, 5 wrong tries void it (type `/delete` again for a new one).
  The code is kept in server memory only (not in `users.json`). Requests are limited to 3 per account and 10 per network
  address (hashed, memory only) per 10 minutes. Guests get no code. The owner account is refused (the owner uses the admin route).
- **What is purged at once:** the member's record in `users.json` (username, email, join date, state, claimed X handle, sign-in fields); every
  clip they made (`clips.json`) with its cached card image in `clips-img/`; their upvotes on other clips (tallies drop with
  them); their open chat tabs, Go Live broadcast, `/nest` pass and live `/nest` session; their presence in the room; any
  waiting sign-in claim. The sign-in cookie stops working (the page also clears it). Other people's clips that show their
  name on a quoted line (`Name`, `WV Name`, `Name (flagholder)`) now show `Former member`, in the saved clips, the live clip
  buffer and `/last5.txt`; a Go Live clip that named them as broadcaster goes back to the plain Milliway slot.
- **What stays:** words typed inside someone else's message (for example "hi Alice") are not rewritten; content other people
  already saw or copied; server logs (pm2) that include the username (never the email in full); and `users.json.bak-delete`,
  one rolling copy of `users.json` taken just before each deletion (it is replaced by the next deletion; delete it by hand
  when you do not need it, and keep `users.json.bak-*` files out of git, they are gitignored). Backups made by hand on the VPS are
  yours to rotate.
- **Name hold:** the username is held for 90 days in `tombstones.json` (gitignored; names and dates only, no email), so
  nobody can take it straight away. New accounts also start at a random `tokenVersion`, so an old sign-in cookie can never
  sign in as a later owner of the same name.
- **Audit:** the log gets one line, `[account] deleted NAME clips=N votes=M anonymized=K`. No email, no code.
- Tests: `test/account-delete.test.js` (helpers) and `test/account-delete.server.test.js` (a real server on temp data and a
  fake local mail server; nothing is ever sent). `NEST_PORT` (default 3000) exists only so tests can pick a port.

## Claimed X handle (CHG-140, proof of concept)

A signed-in member can show an X (Twitter) handle on their profile page. It is **self-declared and unverified**: Milliway
never calls X, never fetches anything from X and never checks that the handle exists or belongs to the member. Start of a
possible "port my X profile" feature; for now it is only the handle.

- **Chat commands (members only):** `/x @handle` (the `@` is optional) sets it; `/x` alone shows the current value (or the
  usage); `/x clear` removes it. A bare word `clear` is the command, so to claim a handle that is literally named clear type
  `/x @clear`. Guests get `Only signed-in members can use /x. Type /login to sign in first.` and nothing is written. Every
  reply goes to the sender only (not to the room).
- **Validation:** 1 to 15 characters of `A-Z a-z 0-9 _`, ASCII only (one leading `@` is stripped; the typed case is kept).
  Anything else (spaces, dots, dashes, slashes, URLs, markup, Unicode lookalikes, longer than 15) is refused with
  `That is not a valid X handle. Use 1-15 letters, numbers or underscores, e.g. /x @handle.` (`lib/xhandle.js`).
- **Rate limit:** 5 changes (sets or clears) per member per hour, in memory (resets when the server restarts), shared by all of
  the member's tabs. Invalid input and plain reads do not count.
- **Storage:** optional field `xHandle` on the member's record in `users.json` (never for guests). It is removed by `/x clear`
  and goes with the whole record on `/delete`. Saved with the normal `saveUsers`, which also clears the profile cache.
- **Profile:** `GET /api/profile/<name>` adds `xHandle` and `xVerified: false` only when a handle is set (the stored value is
  checked again on output, so a hand-edited bad value is never served). The key list is the allow-list `PUBLIC_FIELDS` in
  `lib/profile.js` (`username`, `tier`, `joined`, `xHandle`, `xVerified`); nothing else can leave. `/u/<name>` shows
  `X: @handle (unverified)` linking to `https://x.com/<handle>` (`rel="nofollow noopener noreferrer ugc"`, `target="_blank"`)
  and the line `Claimed by the member; not verified by Milliway.` The name is set as text and the link is built only from
  the checked handle. Public profile caching still applies (API 60 s, page 5 min), so a change can take up to a minute to show.
- Tests: `test/xhandle.test.js` (validation, API allow-list, profile page script on a fake DOM) and
  `test/xhandle.server.test.js` (a real server on temp data and a fake local mail server).

## Guests join muted until 100 keystrokes (CHG-141)

A guest (anyone not signed in) cannot post a plain chat line until the chat page has reported 100 real key presses in the chat box. A blocked line is not broadcast, not written to `last5.txt`, not put in the clip buffer and never sent to Neagle's AI; Neagle answers that guest only with a canned line addressed to them by display name ("Guest-User 1901, I'll need some more keystrokes from you before I'll let you talk in here. You're at N/100." — CHG-143; "Guest" if no name), at most once per 5 s. At 100 the guest gets "Thank you, you may enter the conversation." (also private) and chats normally. Slash commands, `/login` and `/auth` are never gated. Members are never gated. The admin `/mute` still wins.

How: the page counts trusted key presses (a character or Backspace; not Ctrl/Cmd shortcuts, not bare modifiers, not Enter) and sends `keys:report {count}` (a cumulative number, up to four times a second while keys are being counted). The server (`lib/keystrokeGate.js`) credits it at no more than the speed limit below and sends `keys:state {gated, need, count}` back. The count lives in memory on the socket: no cookie, no storage, never what was typed, nothing logged. A page reload is a new guest and starts at 0. It is friction, not security: a script can still earn its 100 in about 2.6 seconds (CHG-142; it was about 8).

### Held keys count, at normal speed only (CHG-142)

Holding a key down (auto-repeat) counts as keystrokes, but only up to the normal OS default repeat speed; anything faster counts for nothing. The ceiling is one counted keystroke per 30 ms (33.3 per second sustained), with a small burst allowance (4 keys on the page for fast typists/rollover, 15 per report on the server). That sits just under the quickest everyday default (Windows ~30 chars/s after a 500 ms delay; GNOME 30 ms) and equals the fastest setting macOS's settings screen offers (macOS default is ~11/s, X11 `xset` default 25/s). A key repeating faster than that (terminal-only tweaks, macros, scripts) is simply not counted: no error, no penalty. All the numbers live in ONE file, `public/keystroke-limits.js`, which the chat page loads and the server `require`s, so the page limiter and the server cap cannot drift apart. The server enforces the ceiling on its own (credit <= 15 + 33.3 x elapsed seconds, whatever the page claims); a default-speed hold reaches 100 in about 3.5-4 s, a forged "I am at 100" report not before about 2.6 s. A hold can only be counted from real (trusted) key events; synthetic events never count. Tests: `test/keystroke-limits.test.js` (page limiter and which keys count), `test/keystroke-gate.test.js` and `test/keystroke-gate.server.test.js`.

### Terminal client (Linux/macOS)

Join Milliway as a **server-assigned Guest-User**, without a browser. Node **18+**
is required (use a supported Node 22/24 release for new installs). On Ubuntu 26.04:

```sh
sudo apt update
sudo apt install -y nodejs npm git
node --version
npm --version
git clone https://github.com/Cremea06/eagles-nest-chat.git
cd eagles-nest-chat
npm install --prefix tools
node tools/milliway-cli.js
# For a private/local room instead:
node tools/milliway-cli.js --url http://127.0.0.1:3000
```

On macOS install Node 22/24 from https://nodejs.org/ first, then use the same
clone/install/run commands (skip apt). Only `tools/` dependencies are installed;
you do not need to run the server or create a `.env` file.

Commands: `/help`, `/who`, `/tell <name> <message>`, `/r <message>`, `/quit`, `/pause`, `/resume`.
`/tell` and `/r` send a private whisper (shown in magenta on a color terminal).
`/pause` and `/resume` change the **shared room switch for everyone**, subject to
the server's cooldown. While paused, others' messages/system lines/clips are held
in memory (latest 500), your own messages and whispers appear immediately, and
held lines flush on resume. Reconnection
uses backoff and rejoins with a new guest name; pending display lines reset.
Lines typed while disconnected are not queued for later sending.

The browser's guest **100-keystroke gate still applies**: type normally in an
interactive terminal until “Chat typing unlocked.” Real character/backspace
keypresses count at the same speed ceiling as the browser. Pasting a block or
piping input does not bypass it. Commands remain available before unlocking.

Privacy: guest-only, no login/cookie, no local chat log or credentials saved by
the client. Public messages go to the room and may be retained by its server, public
last-five feed, or other participants. `/tell` and `/r` stay between you and the
other person: the server does not write them to `last5.txt`, the clip buffer, or
its log. Your terminal's scrollback/session recorder may still retain displayed
text. Remote text is stripped of terminal control sequences. Do not put secrets
into a public room.
