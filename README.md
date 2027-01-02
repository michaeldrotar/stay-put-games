# Stay Put Games

The studio homepage, the logo, and the intro that every game can share.

```sh
npm install
npm run dev      # the homepage, at http://localhost:3000
npm test         # needs `npx playwright install chromium` once
npm run render   # redraws the intro videos and the homepage's pictures and sound, in about two minutes
```

## Test a game without the live site

Every visit to the live site counts against Vercel's 1,000,000 requests a month, which all the games share. So a game on this computer gets this site's shared files, such as the strip and sign-in, from a small server of its own. Add this repo to the game's `devDependencies`, as `https://github.com/michaeldrotar/stay-put-games/archive/<commit>.tar.gz`, and its plugin to the game's Vite settings:

```js
import { studio } from 'stay-put-games/local'

export default defineConfig({ plugins: [studio()] })
```

[It](local/index.js) swaps `https://www.stayputgames.com` for the local address in the development server, and in what Playwright's tests build. A build to publish keeps the live address. Holidays have fixed lengths there. To try a change to a shared file, run `npm link ../stay-put-games` in the game.

## Use the intro in a game

```js
import { playIntro } from 'https://www.stayputgames.com/intro/intro.js'

startButton.addEventListener('click', async () => {
  await playIntro()
  startGame()
})
```

It covers the page, plays for 8 seconds, ends on white (`#fffaf0`) and fades away. M mutes and unmutes it, and any other press or key skips it. If it can't play, the game carries on.

- **Sound:** browsers only allow it after a press, so call `playIntro()` from one. Otherwise it plays silently.
- **Reduced motion:** the intro is skipped for players who have it turned on.
- **Offline or packaged games:** copy [public/intro](public/intro) into the game and import `intro.js` from there.

| Video | Size | For |
| --- | --- | --- |
| [stay-put-games.mp4](public/intro/stay-put-games.mp4) | 1920 × 1080 | Trailers and video sites |
| [stay-put-games-wide.mp4](public/intro/stay-put-games-wide.mp4) | 2340 × 1080 | `intro.js`, on landscape screens |
| [stay-put-games-tall.mp4](public/intro/stay-put-games-tall.mp4) | 1080 × 2340 | `intro.js`, on portrait screens |

## Add the strip to a game

[header.css](public/header/header.css) draws the thin strip that stays at the top of every game's site and links to this one. It's the same on every site, and a change to it reaches them all when this site is published.

1. Load it in the `<head>` of the homepage and other ordinary pages, after the game's own styles:

   ```html
   <link rel="stylesheet" href="https://www.stayputgames.com/header/header.css">
   ```

2. Start the `<body>` with the strip:

   ```html
   <stay-put-header role="navigation" aria-label="Stay Put Games"><a href="https://www.stayputgames.com/">Stay Put Games</a></stay-put-header>
   ```

3. Load [header.js](public/header/header.js) too, even if the game keeps nothing in an account, so that the strip stays the same everywhere. It adds Sign in at the right of the strip, or the player's name with a menu for their account:

   ```html
   <script async type="module" src="https://www.stayputgames.com/header/header.js"></script>
   ```

   A game can add its own links and buttons to that menu by putting them in the `<stay-put-header>` with `slot="menu"`, once it knows that someone is signed in.

It is 32 pixels high, so take that off anything as tall as the window, and add it to the `top` of anything else that sticks. Leave it off `/play` and other pages where the game is on, and off kids' games.

## Type with a controller

[keyboard.js](public/keyboard/keyboard.js) is an on-screen keyboard for people who play with a controller. It types into the game's own text field, so the field's limits and `input` events work as usual.

```js
let keyboard, typing = false
addEventListener('gamepadconnected', () => {
  keyboard ??= import('https://www.stayputgames.com/keyboard/keyboard.js').catch(() => null)
})

// Call this when a controller presses a text field.
async function type(field) {
  typing = true
  const done = await (await keyboard)?.openKeyboard(field)
  typing = false
  if (done) field.form.requestSubmit()
}
```

- **Only one reads the controller:** the game doesn't while `typing` is true. The promise resolves once the keyboard has closed and every button is up, so the press that closed it does nothing in the game.
- **What it gives:** `true` for Done. `false` if it closed any other way, or didn't open because no controller is connected. What was typed stays in the field either way.
- **It closes by itself** when someone types on a real keyboard, presses something outside it, or disconnects the controller, and when the field goes away.

There are four layouts. Each always looks the same, on every screen:

| Layout | Keys |
| --- | --- |
| Digits | 0 to 9 |
| Letters | Letters and Space |
| Text | Letters, digits, symbols and Space |
| Email | Letters, digits and `@ . _ - +` |

A field gets the smallest one that has everything it takes, which its own attributes say:

| Attribute | What it does |
| --- | --- |
| `inputmode="numeric"`, or `type="number"` or `"tel"` | Digits |
| `type="email"` or `inputmode="email"` | Email |
| `pattern="[A-Z]{5}"` | Letters or text, or digits if it takes nothing else. Keys that the field doesn't take stay in their place, but are dimmed and do nothing. The pattern has to be one pair of brackets, with or without a count. |
| `autocapitalize="characters"` | Letters are always capitals. They are too if the pattern has no small ones. |
| `enterkeyhint` | Names the Done key: `go`, `search`, `send` or `next` |

Without any of them, a field gets text. Shift stays on until it's pressed again. It gives capitals, and the symbols that are small in the corner of a key.

It has letters without accents, and always types at the end of the field. Its title is the field's label.

To make it look like the game, set any of these in the game's CSS:

```css
stay-put-keyboard {
  --keyboard-font: system-ui; --keyboard-radius: 4px;
  --keyboard-background: #f4efe4; --keyboard-color: #15171c;
  --keyboard-key: #fff; --keyboard-line: transparent;
  --keyboard-focus: #15171c; --keyboard-focus-color: #f4efe4; /* the chosen key */
}
stay-put-keyboard::part(key):focus { /* anything else */ }
```

Its parts are `panel`, `label`, `text`, `key`, `second` for the small symbols, and `hint`. The keys with words are also `action`, and `shift`, `space`, `delete`, `done` or `close`. A key that the field doesn't take is also `disabled`.

[`/admin/workbench/keyboard`](public/admin/workbench/keyboard/index.html) has a field for each layout and two looks, and can pretend that there is a controller.

## Change the intro

Everything is drawn and synthesized in code:

- [cues.js](public/intro/cues.js) sets when each thing happens. The picture and the sound both follow it.
- [scene.js](public/intro/scene.js) draws a moment of the intro, for the videos and for the homepage.
- [clock.js](public/intro/clock.js) keeps the picture and the sound together.
- [sound.js](intro/sound.js) makes the music and the sound effects.
- [still.js](intro/still.js) writes the house and shadow that the homepage rests on.
- [render.js](intro/render.js) writes the videos, the pictures and the other sounds. `npm run render -- quick` leaves out the videos.

## Homepage

[home.js](public/home.js) plays the intro on a first visit, without sound, and when someone presses Replay. It draws the scene live over the page, and the light from the door reveals the page.

While it plays, there are Mute and Skip buttons. M mutes and unmutes it too. Pressing Escape or scrolling down skips it. People who prefer reduced motion go straight to the page.

Add `?intro` to the address to see it as a first-time visitor.

Each game has a silent [demo video](#demo-videos) and a still. Describe the video in hidden text in [public/index.html](public/index.html). The video plays while someone points at the game, focuses one of the game's links, or scrolls it to the middle of a touch screen. It starts from the moment the still shows, set by `#t=` in its address when that isn't the first frame.

A game's name links to its home page and Play goes straight into the game. A game can have one quieter button for its other main feature, such as Book of Nope's level editor.

[AGENTS.md](AGENTS.md) has this site's rules for feel and accessibility. [GAMES.md](GAMES.md) is the guide to making a game.

## Count visits and play

[count.js](public/count.js) counts for every Stay Put Games site without cookies, and sends the counts to one [PostHog](https://us.posthog.com) project. Book of Nope and Bellamy have their own analytics, which send to the same project.

To add a site at `*.stayputgames.com`:

1. Put `<script async src="https://www.stayputgames.com/count.js"></script>` on its homepage, `/play` and `/privacy`. If it can't load, nothing is counted and the site works as usual.
2. Pass `/ingest` on to PostHog with this rewrite in its `vercel.json`: `{ "source": "/ingest/(.*)", "destination": "https://us.i.posthog.com/$1" }`.
3. Link `/privacy` from its homepage.

| Event | When | Tells you |
| --- | --- | --- |
| `$pageview` | A page opens | `$host` is the site, `$pathname` the page and `$referring_domain` where the visitor came from. A visit to `/play` means they went on to play. |
| `game_left` | Someone leaves `/play` or switches away from it | `seconds` they played since the last one, without pauses longer than 30 seconds. `input` is what they mostly used, `fps` the average frame rate and `slow_share` the share of the time below 30, both from one second in every ten. |
| `game_error` | Something fails on `/play` | `error` is its kind and `at` its place in the code. Its message isn't sent, because it could quote a save. |

A game adds its own events, and what it adds to `game_left`, without waiting for the script:

```js
(window.counts ??= []).push(['match_over', { won: true }])
window.counting = () => ({ phase: 4 })
```

Each says how many seconds had been `played` since the page opened. The game's README lists them: [Parallax Ascension](https://github.com/michaeldrotar/parallax-ascension#counting-visits-and-play), [Parallax Duel](https://github.com/michaeldrotar/parallax-duel#counting-visits-and-play), [Riftwright](https://github.com/michaeldrotar/riftwright#counting-visits-and-play).

A visitor has the same code on every site for one day, so PostHog can follow the way from this homepage into a game.

Only `*.stayputgames.com` counts, so local copies, previews and tests send nothing. Neither do admins’ [previews](#admin-pages), robots, browsers that send Do Not Track or Global Privacy Control, and people who once turned counting off. Never send anything that could identify a player, and list everything that is sent on the privacy pages.

PostHog needs **Cookieless tracking** turned on in the project's Web analytics settings, or it drops the counts. The project is on PostHog's free plan, with 1,000,000 events a month, and has no paid subscription.

## Keep saves in an account

A Stay Put Games account is one sign-in for every game. [account.js](public/account/account.js) lets a game keep its saves in it. The game saves in the browser as always, with or without an account, and the script keeps the account up to date: every 5 minutes, when the player leaves, and when they come back.

To add a game:

1. List it in [games.js](public/account/games.js) with its slots, and deploy the store.
2. Load the script once the game's own `visibilitychange` and `pagehide` listeners are in place, so that the game saves first. If it can't load, carry on without it.

   ```js
   const { available, openAccount, ACCOUNT_PAGE } = await import('https://www.stayputgames.com/account/account.js')
   if (available) account = openAccount(game, ({ signedIn, status }) => { /* redraw */ })
   ```

3. Give the player a button that calls `account.signIn()`, or a link to `ACCOUNT_PAGE` once they are signed in. It leaves for [the sign-in page](public/sign-in/index.html), which brings them back, so offer it where nothing can be lost.
4. Call `account.check()` when the game becomes idle, if `status` is `waiting`, also while nobody is signed in.
5. While `signedIn` is `false`, say what `account.left()` tells about the last player: `'out'` if they signed out and their saves wait on this device, `'ended'` if their sign-in ran out and they can play on with a save that isn't going online, or `null`.
6. Add the account to the game's privacy page.

`game` is an object with:

| | |
| --- | --- |
| `id`, `version` | Its name in `games.js`, and the number of its save format. An older version never replaces a newer save. |
| `read(slot)` | The save as text, `null` if there is none, or `undefined` if there is one that can't be read |
| `write(slot, text)` | Stores it on the device, or erases it for `null`. Gives `false` if that didn't work. |
| `idle()` | Whether saves can be replaced now, such as on the title screen. Then `read` has to give everything up to this moment. |
| `describe(text)` | A short line that tells the player which save it is |
| `progress(text)` | Optional. The part of a save that matters, such as everything except the play time. If only the rest differs, nothing is sent and nobody is asked. |
| `score(text)` | Optional. A number that only goes up as the player gets further, such as finished runs. Leave out what can be spent, and time. |
| `started(text)` | Optional. What tells one playthrough from every other, such as when it was started |
| `choose({ slot, here, online, savedAt, guest })` | Asks which of two versions to use. Gives `'here'`, `'online'`, or nothing to ask later. With `guest`, the one from here was played while signed out, and the other one is in the slot already. |

`status` is `saving`, `saved`, `offline`, `waiting`, `outdated` (the game has to be reloaded), `unreadable`, `large` (a save is over 200,000 characters, so it's only on the device) or `null`. For one that the game doesn't know, say the same as for `offline`. [Riftwright](https://github.com/michaeldrotar/riftwright/blob/main/src/ui/online.tsx) is an example.

The script's notes on what the account holds are in the JSON in `localStorage['stay-put-account']`. A game can delete a slot from its `saves`, before it calls `check()`:

- When a save was replaced by one that didn't grow out of it, such as an imported one. Then the player is asked before it replaces the one in the account.
- When the game emptied a slot that couldn't be read. Then the account's save comes back, instead of being erased too.

Nobody loses progress:

- A guest's save goes into the account of whoever signs in, and then the guest has none. If the account already has another one there, it moves to an empty slot. Without one, the player chooses.
- When two devices both moved on, the player chooses. The other version is kept, and can be restored from [the account page](public/account/index.html).
- When a save has a lower `score` than the one it replaces, or another `started`, the one it replaces is kept in the same way.
- Each account has its own saves on the device. They are put aside when their player signs out or someone else signs in, with what wasn't online yet, and come back when they sign in again. Nobody else is offered them.
- Someone whose sign-in ran out keeps their saves on screen and plays on with them, until someone signs out or someone else signs in.
- When an account is deleted, the saves it has on that device are a guest's.

Clerk can't tell whether someone signed out or their sign-in ran out. So [session.js](public/account/session.js) keeps a cookie for every `stayputgames.com` address that says when the browser last changed hands, and a second one says which of those times were of deleted accounts. Kids' games get these cookies too, so they never say who it was.

The store keeps the last 10 replaced versions of each save, and one earlier copy from each of the last 3 days it changed.

### Change the terms

People agree to the [terms of use](public/terms/index.html) and the [privacy page](public/privacy/index.html) together. The store keeps which version each player agreed to, and when. A version is named after its date.

A small change, such as clearer words, only needs the new date at the top of the page. Ask for a new yes when we want to do something new with what players make or with their information, or when it changes their rights. Gather those changes, so that players are rarely asked:

1. Change the page and its date. Under the date, say what’s new in a sentence or two of plain words, and when it starts for players who haven’t agreed: at least 30 days after this goes live. New players, and those who agree, have the new terms right away.
2. Put the same words in the question on [the sign-in page](public/sign-in/index.html) and [the account page](public/account/index.html).
3. In [terms.js](public/account/terms.js), set `TERMS` to the new date and `TERMS_SINCE` to when it goes live.
4. Deploy the store, and publish the site right after.
5. Email the same words and the start date to everyone with an account, from `hello@stayputgames.com`. Their addresses are in Clerk.

Players see the question the next time they sign in, at most 7 days later, and on the account page. They can keep playing and saving if they don’t agree.

Anything that uses what players made names the oldest version that allows it, and skips players whose `agreed` version in [saves.js](convex/saves.js) is older. `MAY_LOOK` does that for `browse`.

### Run accounts locally

```sh
npx convex dev --local-cloud-port 3230 --local-site-port 3231   # the save store, on this computer
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://usable-bengal-4902.clerk.accounts.dev
```

On `localhost`, sign-in uses Clerk's development copy. Use any address like `name+clerk_test@example.com` with the code `424242`.

### Deploy the store

[Clerk](https://dashboard.clerk.com/apps/app_3NuR2ptxjwBrH4dUVbICN6luRey) handles sign-in for every game, and shares its accounts with Book of Nope. [Convex](https://dashboard.convex.dev) holds the saves, in a project of their own, with the rules in [convex/saves.js](convex/saves.js). Run `npx convex deploy` before pushing a change to them.

The live store needs two settings: `CLERK_JWT_ISSUER_DOMAIN`, which is `https://clerk.stayputgames.com`, and `CLERK_WEBHOOK_SIGNING_SECRET`, from a [Clerk webhook](https://dashboard.clerk.com/~/webhooks) for `user.deleted` that points to `/clerk-events` at the store's HTTP actions address. That deletes the saves of an account that is deleted anywhere.

[Riftwright’s `/admin/best`](https://riftwright.stayputgames.com/admin/best) shows an admin the best mechs in players’ saves, through `browse` in [saves.js](convex/saves.js). It leaves out players who haven’t agreed to a version of the terms that allows it.

### Roles

Clerk keeps each account's roles, so they work on every site. In [its dashboard](https://dashboard.clerk.com/apps/app_3NuR2ptxjwBrH4dUVbICN6luRey), choose a user and set their public metadata to `{ "roles": ["admin"] }`. Players can't change it. `admin` is the only role, and opens the [admin pages](#admin-pages) and what they show in every game.

Clerk signs the roles into the pass that each database checks, once its [session token](https://dashboard.clerk.com/~/sessions) has the claim `"roles": "{{user.public_metadata.roles}}"`. A pass lasts a minute, so a change takes about that long. What a role allows is up to each database, in its own code.

## Admin pages

What is only for admins is under `/admin`, here and in each game. [This site’s](public/admin/index.html) links to all of them. The `X-Robots-Tag` header in `vercel.json` keeps everything there out of search.

[admin.js](public/admin/admin.js) shows a page while an admin is signed in. To anyone else, and to an admin while signed out, it looks like an address with nothing there, so sign in on [the account page](https://www.stayputgames.com/account) first. On `localhost` it opens without an account. To add one:

```html
<link rel="stylesheet" href="https://www.stayputgames.com/admin/admin.css">
<script type="module" src="https://www.stayputgames.com/admin/admin.js"></script>
<body class="admin"><main data-admin hidden>…</main></body>
```

A script can wait for `admin`, which it exports. The page’s own files are still public, so get anything private from a server that checks who is asking, as `browse` does. Book of Nope checks with its own database, and Bellamy has no accounts, so its stats are linked from this site’s page.

Developer features outside `/admin`, such as Parallax Ascension’s `?dev`, follow the same rule. Ask `isAdmin()` from [is-admin.js](public/admin/is-admin.js), and if the answer is no, carry on as if the address had nothing extra in it. A game without accounts has them only in local copies.

## Holidays

[holidays.js](public/holidays/holidays.js) tells every game which holidays are on. The game decides which of them it supports and what to show.

```js
const { holidays } = await import('https://www.stayputgames.com/holidays/holidays.js')

const now = Date.now()
const on = (await holidays()).filter(({ starts, ends }) => starts <= now && now < ends)
if (on.some(({ id }) => id === 'halloween')) showPumpkins()
```

It gives `{ id, name, day, starts, ends }` for each holiday that is on now or starts within the next year, sorted by `starts`. `day` is a date such as `'2027-10-31'`, and the times are in milliseconds. Two holidays can be on at once. The IDs are `new-year`, `valentines`, `st-patricks`, `easter` (the Western one), `perseids`, `halloween`, `thanksgiving` (the US one) and `christmas`. To preview another date, pass its moment in milliseconds, as in `holidays(Date.parse('2027-10-31'))`.

A holiday's days are whole days in UTC, so it starts and ends at the same moment for everybody: when its first day begins, and when its last day is over. Holidays are only for players who are online: the list is empty when [the store](#deploy-the-store) can't be reached. If the script can't load, carry on without it.

[`/admin/holidays`](https://www.stayputgames.com/admin/holidays) shows when each holiday comes and changes how many days it lasts. Games have a change within a minute, the next time they load. The store keeps those days, and `holidays.js` knows the dates.

On `localhost` the page uses [the store on this computer](#run-accounts-locally), which lets anyone make changes.

When a game needs another holiday, add it to `HOLIDAYS` in `holidays.js`, in its place in the year, with a function that gives its date in a year. Add its ID above, test a few of its dates, and [deploy the store](#deploy-the-store) before the site. Then set its days on `/admin/holidays`, because until then it's never on. If it follows the moon, list its dates from a published calendar, because browsers' own calendars can be a day off.

## Relay passes

[api/ice.js](api/ice.js) lets a game's online match use Cloudflare's relay when the players' browsers can't reach each other. It's the only place that gives out passes. Cloudflare charges after 1,000 GB a month and doesn't stop by itself, so passes stop at 800 GB, counted across every game, until the next month. The count is checked about once an hour, and a pass lasts an hour. Without a pass, players connect directly or through the game's own server.

To use it in a game, add this rewrite to its `vercel.json`: `{ "source": "/api/ice", "destination": "https://www.stayputgames.com/api/ice" }`. Then `POST` to `/api/ice` and hand its `iceServers` to `RTCPeerConnection`.

It needs these settings in Vercel, and gives out no passes without them:

| Setting | From Cloudflare |
| --- | --- |
| `CLOUDFLARE_TURN_KEY_ID`, `CLOUDFLARE_TURN_KEY_SECRET` | The TURN server's ID and API token |
| `CLOUDFLARE_ACCOUNT_ID` | The account's ID |
| `CLOUDFLARE_USAGE_TOKEN` | A token that can only read Account Analytics |

## Email

[Resend](https://resend.com) handles email for `hello@stayputgames.com` and `privacy@stayputgames.com`, and keeps a copy in its inboxes. What’s written to any other address is forwarded too, from `other@stayputgames.com`, and answered from `hello@`. Open it from the Resend integration in Vercel. When an email arrives, Resend calls [api/mail.js](api/mail.js), which forwards it to the owner's mailbox, addressed so that a reply comes from the studio's address. That also leaves a copy in the inbox, which it moves to the trash. The free plan covers 100 emails a day, and each forwarded one counts as four.

It needs these settings in Vercel, and forwards nothing without them:

| Setting | What it is |
| --- | --- |
| `RESEND_API_KEY` | The key called "Forwarding on stayputgames.com" in Resend, with full access so it can read what arrived |
| `RESEND_WEBHOOK_SECRET` | The signing secret of the webhook in Resend, for `inbox.email.received` and `email.received` |
| `MAIL_TO` | The mailbox to forward to |

## Workbench

[`/admin/workbench`](#admin-pages) steps through the intro frame by frame and compares versions of the intro, the game previews and the logo.

## Logo

| File | Use |
| --- | --- |
| [stay-put-games.svg](public/brand/stay-put-games.svg) | The full studio name |
| [stay-put.svg](public/brand/stay-put.svg) | Where GAMES would be too small to read |
| [icon.svg](public/brand/icon.svg) | Small sizes. It turns white in dark mode |
| [icon-tile.svg](public/brand/icon-tile.svg), [icon-tile.png](public/brand/icon-tile.png) | App and project icons |

Each SVG also has a version with a chimney, such as [stay-put-games-chimney.svg](public/brand/stay-put-games-chimney.svg).

Yellow `#ffc83d`, night `#15171c`, cream `#f4efe4`.

## Demo videos

Each game has one demo video. The game's own homepage, this one and michaeldrotar.com all play the same file, and nothing else does. A homepage that shows the game in another way, such as Parallax Ascension's, Book of Nope's and Bellamy's, needs no main video.

Each game's repo has the script that records it, `npm run media`. The videos and stills are 960 × 540, except Parallax Duel's, which are 1280 × 720. They are stored on Cloudflare and served by a [small Worker](media/worker.js) at `https://media.stayputgames.workers.dev/<repo name>/demo.mp4` and `demo.jpg`. The folders `parallax`, `opposition` and `margin-of-error` stay for pages that still use those older names, and get no new videos.

```sh
npm run videos                               # records every game whose main has something new
npm run videos -- parallax-ascension         # records this one now
npm run videos -- keep parallax-ascension    # puts the new video on the homepage
npm run videos -- skip parallax-ascension    # leaves the old one there until the game changes again
npm run usage                                # what Cloudflare has counted against its free amounts
```

After `keep`, run `npm run deploy`. It puts the version of each video in its address on the homepages, such as `demo.mp4?v=d03ccf47`, so browsers keep a video for good and still get a new one the next time the page is loaded. Write each address in full in a site's code, or it gets no version. A homepage without the current versions is published again, even when nothing else on it changed.

A game is recorded only when its code has changed. If the new video looks the same as the one on the homepage, nothing is replaced. If it looks different, the command makes a picture of both to compare, and waits for `keep` or `skip`.

Everything stays within Cloudflare's free amounts. The Worker stops for the day after 100,000 requests, and `keep` refuses once 5 of the free 10 GB are used. `npm run usage` marks anything past half with LOOK.

These commands need Node 22, Chrome, and `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in `.env`. To publish a change to the Worker, set both in your shell and run `npx wrangler deploy` in [media](media).

## Performance

`npm run perf` measures how hard the games work the computer, with [Stubworks](https://github.com/michaeldrotar/stubworks#measure-a-game). The nightly task runs it after it publishes.

```sh
npm run perf                            # every game whose main has changed since the last time, against that version
npm run perf -- parallax-ascension      # what is on main now
```

A line that ends in LOOK got clearly worse. [Stubworks's README](https://github.com/michaeldrotar/stubworks#measure-a-game) says how to find the cause: use `npx stubworks-perf` here for its commands. The first run for a game only records where it starts.

A new game needs a `perf/scenes.js` in its own repo.

What players get is in [PostHog](https://us.posthog.com/project/61509/dashboard/2571468): the frame rate (`fps`) and the share of time below 30 (`slow_share`) come with `game_left`, in Bellamy with `play_summary`, and in Book of Nope with `level_beaten`, `level_left` and `editor_left`. PostHog emails once a week if a game with 30 of these or more is that slow over a tenth of the time.

## How long browsers keep files

Vercel counts every request, also those that its own cache answers, so only what a browser keeps makes fewer of them. Each site's `vercel.json` has these rules:

| Files | Kept for |
| --- | --- |
| Pages | Checked every time, so that a new version shows at once |
| The games' `/assets`, which get a new name whenever they change | A week |
| Everything else, such as the strip, sign-in and pictures | A minute. After that and for a day, the browser still shows its copy right away and gets the new one for next time |

So a fix to the strip or sign-in can take one more page to reach someone who has just been here. The rules also count for a file that isn't there, which someone can run into in the seconds in which a site is published. That's why nothing is kept for longer than a week.

Each rule also sends `Age: 0`. Otherwise Vercel says how long its own copy has been there, browsers count that time too, and a minute after a site is published they would ask for everything on every page again.

## Publishing

Merging to `main` publishes nothing, here or in the games' repos and [michaeldrotar.com](https://github.com/michaeldrotar/michaeldrotar.com), so that a busy day stays within Vercel's 100 free deployments. A scheduled T3 Code task on Michael's PC publishes them at about 5 am Eastern every night, after it checks the [demo videos](#demo-videos). To publish sooner:

```sh
npm run deploy                           # every site whose main has something new
npm run deploy -- parallax-ascension     # only this one, by its repo's name
npm run deploy -- --check                # says what is waiting, and publishes nothing
```

It needs `npx vercel login` once. It publishes `main` from GitHub, not your local files. Then it checks the live site, and that the site's old addresses still send players to the new one. If either fails, it goes back to the version from before. This site goes first, because the games load things from it: if it fails, the others are left alone. A commit that failed or was rolled back is only published again by name. [sites.js](nightly/sites.js) lists the sites and their old addresses, and a new game goes there too.
