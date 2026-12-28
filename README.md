# Stay Put Games

The studio homepage, the logo, and the intro that every game can share.

```sh
npm install
npm run dev      # the homepage, at http://localhost:3000
npm test
npm run render   # redraws the intro videos and the homepage's pictures and sound, in about two minutes
```

## Use the intro in a game

```js
import { playIntro } from 'https://www.stayputgames.com/intro/intro.js'

startButton.addEventListener('click', async () => {
  await playIntro()
  startGame()
})
```

It covers the page, plays for 8 seconds, ends on white (`#fffaf0`) and fades away. Any press or key skips it. If it can't play, the game carries on.

- **Sound:** browsers only allow it after a press, so call `playIntro()` from one. Otherwise it plays silently.
- **Reduced motion:** the intro is skipped for players who have it turned on.
- **Offline or packaged games:** copy [public/intro](public/intro) into the game and import `intro.js` from there.

| Video | Size | For |
| --- | --- | --- |
| [stay-put-games.mp4](public/intro/stay-put-games.mp4) | 1920 × 1080 | Trailers and video sites |
| [stay-put-games-wide.mp4](public/intro/stay-put-games-wide.mp4) | 2340 × 1080 | `intro.js`, on landscape screens |
| [stay-put-games-tall.mp4](public/intro/stay-put-games-tall.mp4) | 1080 × 2340 | `intro.js`, on portrait screens |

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

While it plays, there are Mute and Skip buttons. Pressing Escape or scrolling down skips it too. People who prefer reduced motion go straight to the page.

Add `?intro` to the address to see it as a first-time visitor.

Each game keeps its own silent clip and still, both 960 × 540, in its repo's `public/media` as `demo.mp4` and `demo.jpg`. The homepage plays them from the game's site, so a new demo there shows up here too. Update the clip's hidden description in [public/index.html](public/index.html) when that happens. The clip plays while someone points at the game, focuses one of the game's links, or scrolls it to the middle of a touch screen. It starts from the moment the still shows, set by `#t=` in its address when that isn't the first frame.

A game's name links to its home page and Play goes straight into the game. A game can have one quieter button for its other main feature, such as Margin of Error's level editor.

[AGENTS.md](AGENTS.md) has the rules for every game's site, new games, feel and accessibility.

## Workbench

`/workbench` steps through the intro frame by frame and compares versions of the intro, the game previews and the logo. It isn't linked or indexed.

## Logo

| File | Use |
| --- | --- |
| [stay-put-games.svg](public/brand/stay-put-games.svg) | The full studio name |
| [stay-put.svg](public/brand/stay-put.svg) | Where GAMES would be too small to read |
| [icon.svg](public/brand/icon.svg) | Small sizes. It turns white in dark mode |
| [icon-tile.svg](public/brand/icon-tile.svg), [icon-tile.png](public/brand/icon-tile.png) | App and project icons |

Each SVG also has a version with a chimney, such as [stay-put-games-chimney.svg](public/brand/stay-put-games-chimney.svg).

Yellow `#ffc83d`, night `#15171c`, cream `#f4efe4`.

## Deploys

Pushing to `main` updates [www.stayputgames.com](https://www.stayputgames.com).
