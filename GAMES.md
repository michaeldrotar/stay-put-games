# Making a Stay Put Games game

What the games' sites share. A rule that only one game needs goes in that game's AGENTS.md. Add a rule only when agents have got something wrong without it.

- **Pages:** `/` is the homepage. It markets the game and links to Play. The game is at `/play`. Add other pages when people need to link to them or come back to them, such as Book of Nope's `/editor` or a leaderboard.
- **Links:** every page links to the game's homepage, and the homepage links to https://www.stayputgames.com, with the [strip](README.md#add-the-strip-to-a-game) that the sites share, to its [terms](https://www.stayputgames.com/terms) and to the game's own privacy page. Kids' games link to the studio in the footer instead of the strip.
- **Main video:** a homepage with a main video plays the game's shared [demo video](README.md#demo-videos), never one of its own.
- **Accessibility:** homepages follow [this site's rules](AGENTS.md#accessibility).
- **Accounts:** every game can be played without one, and saves in the browser. A Stay Put Games account is optional, shared by all the games except kids' games, and lets players keep their things online. What someone does while signed out joins their account when they sign in, without asking unless only one of two can stay. What they did while signed in is theirs alone: it's put away when they sign out, comes back when they sign in again, and is never offered to anyone else. Someone whose sign-in ran out plays on with their own save, and the title screen says to sign in to save it online. When their account can't be reached, the title screen says so, and that their progress is safe on the device. Settings such as volume and controls stay on each device.
- **Kids' games:** no accounts, public names, online play or chat. They save only on the device, and have their own privacy page and terms, like [Bellamy's](https://github.com/michaeldrotar/bellamys-big-adventure/blob/main/privacy.html).
- **Admin:** every game has an admin page at `/admin`. It links to a page that shows everything the game is made of, drawn and played by the game's own code: characters and all their moves, things, colors, music and sounds, like Riftwright's [`/admin/dev`](https://riftwright.stayputgames.com/admin/dev). Anything that is only for admins goes under `/admin`, which [opens only for them](README.md#admin-pages) and stays out of search. Developer features, such as an address that previews a level, also [work only for them](README.md#admin-pages) or on `localhost`, and to anyone else they mean nothing. Kids' games have no accounts, so their admin page and developer features work only on `localhost`.
- **Visit counts:** every site [counts visits](README.md#count-visits-and-play) without cookies. Never send anything that could identify a player.
- **Holidays:** ask the shared [holiday schedule](README.md#holidays) what's on, and show something for the ones the game supports. They show only when the server answers.
- **Offline:** after one visit, every game opens and plays without internet, with the [copy that Stubworks keeps](https://github.com/michaeldrotar/stubworks#play-without-internet). Only its online features need a connection. They say so plainly, and come back by themselves. Progress made offline on several devices is kept.
- **Online matches:** use the shared [relay passes](README.md#relay-passes), and work without one too. Never give a game a Cloudflare key of its own, because the relay costs money past its free amount.
- **Typing with a controller:** a game that can be played with a controller opens the shared [keyboard](README.md#type-with-a-controller) for its text fields, in its own look.
- **Testing:** tests, recordings, measurements and development never ask a live site for anything. The studio's shared files come from [a local server](README.md#test-a-game-without-the-live-site).
- **Requests:** every file that a page asks for counts against the 1,000,000 a month that all the sites share. Scripts that several pages use go in one file, and the game's `vercel.json` says [how long browsers keep files](README.md#how-long-browsers-keep-files).
- **Publishing:** merging to `main` publishes nothing. Changes go out [overnight](README.md#publishing). Publish sooner only when asked to.
- **Price:** everything is in beta. Copy may say that something is free now, but never promise that it will stay free.

## Add a new game

1. Start its AGENTS.md from [Parallax Ascension's](https://github.com/michaeldrotar/parallax-ascension/blob/main/AGENTS.md).
2. Add its repo and Vercel project to [sites.js](nightly/sites.js), and put `"git": { "deploymentEnabled": false }` in its `vercel.json`.
3. Add the [local copy of the shared files](README.md#test-a-game-without-the-live-site) to its Vite settings.
4. Copy the `Cache-Control` rules from another game's `vercel.json`, which say [how long browsers keep files](README.md#how-long-browsers-keep-files).
5. Make `npm run media` in its repo record its [demo video](README.md#demo-videos) and still, the same way every time.
6. Add it to the [homepage](README.md#homepage).
