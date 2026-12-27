# Stay Put Games

The studio homepage, the logo, and the intro that every game can share.

```sh
npm install
npm run dev      # the homepage, at http://localhost:3000
npm run render   # redraws the intro videos, in about two minutes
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

Everything is drawn and synthesized in code, in [intro](intro):

- [cues.js](intro/cues.js) sets when each thing happens. The picture and the sound both follow it.
- [scene.js](intro/scene.js) draws a moment of the intro.
- [sound.js](intro/sound.js) makes the music and the sound effects.
- [render.js](intro/render.js) writes the videos to [public/intro](public/intro).

## Logo

| File | Use |
| --- | --- |
| [stay-put-games.svg](public/brand/stay-put-games.svg) | The full studio name |
| [stay-put.svg](public/brand/stay-put.svg) | Where GAMES would be too small to read |
| [icon.svg](public/brand/icon.svg) | Small sizes. It turns white in dark mode |
| [icon-tile.svg](public/brand/icon-tile.svg), [icon-tile.png](public/brand/icon-tile.png) | App and project icons |

Yellow `#ffc83d`, night `#15171c`, cream `#f4efe4`.

## Deploys

Pushing to `main` updates [www.stayputgames.com](https://www.stayputgames.com).
