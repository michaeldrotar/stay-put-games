# Stay Put Games

This section is the same, word for word, in every Stay Put Games repo, so change it in all of them together. [stay-put-games](https://github.com/michaeldrotar/stay-put-games/blob/main/AGENTS.md#new-games) lists the repos.

These rules say how every game's site should work. Check what a site already has before relying on it.

- `/` is the game's homepage. It introduces the game and links to Play. The game itself is at `/play`.
- Give a page its own address when people need to link to it or come back to it, such as Margin of Error's `/editor` or a leaderboard. A game that runs in one place, such as Parallax, only needs `/play`.
- Every page of a game links to that game's homepage. The homepage links to https://www.stayputgames.com.
- Every game can be played without an account, and saves in the browser. A Stay Put Games account is optional, shared by all the games, and lets players keep their things online.
- Every site counts visits with cookieless analytics. Never send anything that could identify a player.
- Online matches get their passes to Cloudflare's paid relay only from https://www.stayputgames.com/api/ice, as [Opposition](https://github.com/michaeldrotar/opposition/blob/main/vercel.json) does. It stops giving them out before the free amount runs out, so a match must also work without one. No game has a Cloudflare key of its own.
- Merging to `main` publishes nothing. Each site that changed is published at about 5 am Eastern every night, by [stay-put-games](https://github.com/michaeldrotar/stay-put-games#publishing). Publish at another time only when asked to, with `npm run deploy -- <repo name>` there.
- Everything is in beta. Copy may say that something is free now, but never promise that it will stay free.
- Game homepages follow the [accessibility rules in stay-put-games](https://github.com/michaeldrotar/stay-put-games/blob/main/AGENTS.md#accessibility).

# New games

The games' repos are [margin-of-error](https://github.com/michaeldrotar/margin-of-error), [bellamys-big-adventure](https://github.com/michaeldrotar/bellamys-big-adventure), [riftwright](https://github.com/michaeldrotar/riftwright), [parallax](https://github.com/michaeldrotar/parallax) and [opposition](https://github.com/michaeldrotar/opposition).

Before a new game is added to the homepage:

- Its repo is in the list above, and its AGENTS.md has the Stay Put Games section.
- Its repo and its Vercel project are in [sites.js](nightly/sites.js), and its `vercel.json` has `"git": { "deploymentEnabled": false }`.
- Its site has a homepage at `/`, the game at `/play`, and the links between them and this site.
- It can be played without an account, saves in the browser and counts visits.
- `npm run media` in its repo records its demo video and still, the same way every time, and they are on the [homepage](README.md#demo-videos).

# Feel

This is a game studio's site, so it should feel like a game. Small, playful touches matter as much as the layout.

- Give each part of the page one playful thing to do. In the intro it's the buttons. In a game's banner it's the video, which plays and tilts when you point anywhere in the banner. Its name and buttons have no hover effects.
- Buttons react when you press them.
- Everything is flat, like the logo. No raised buttons, shadows or other 3D effects.
- React with movement, not color: a small zoom, a nudge, an icon that acts out what the button does.
- Fit the movement to the action: Replay winds back, and Skip sends its buttons zipping off the screen.
- Keep it quick and springy, and never make someone wait for it.
- Things look still until someone shows interest in them. Game previews play only while their banner is pointed at, while one of its links has focus, or in the middle of a touch screen.
- Controls sit with the thing they control, and go away when they have nothing to do.

# Accessibility

Everyone gets the same content, whatever device or assistive technology they use. These rules apply to every game's homepage too.

- Put words in the page as real text. If a design shows words as a picture or an icon, add the text visually hidden, with the `hidden` class on this site, and give the picture `alt=""`. Real text can be translated, searched and read aloud. Use `alt` for pictures that show something the text doesn't say, and `aria-label` only where text can't go, such as a canvas.
- Never use browser tooltips: no `title` attributes, and no `<title>` in inline SVG.
- Hover may add an effect, inside `@media (hover: hover)`. It must never be needed to see content or find out what something does. Give keyboard focus the same effect.
- Everything works with a keyboard, in an order that makes sense, with focus you can see. When a focused control disappears, move focus to the one that takes its place.
- Describe what a video shows in hidden text, unless the text next to it already does.
- Anything that moves for more than 5 seconds can be stopped. With reduced motion on, the intro waits for Replay and everything else stays still.
- Sound starts off. Only a press turns it on, and it can be turned off while it plays.
- Name a button for what pressing it does, such as Mute or Unmute.
- Buttons and links are at least 44 × 44 pixels. Text contrast is at least 4.5:1. Pages work at 320 pixels wide.
- Check every page change with [axe](https://github.com/dequelabs/axe-core), in each state the page can be in.
