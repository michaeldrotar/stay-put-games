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

Everyone gets the same content, whatever device or assistive technology they use.

- Put words in the page as real text. If a design shows words as a picture or an icon, add the text visually hidden, with the `hidden` class on this site, and give the picture `alt=""`. Real text can be translated, searched and read aloud. Use `alt` for pictures that show something the text doesn't say, and `aria-label` only where text can't go, such as a canvas.
- Never use browser tooltips: no `title` attributes, and no `<title>` in inline SVG.
- Hover may add an effect, inside `@media (hover: hover)`. It must never be needed to see content or find out what something does. Give keyboard focus the same effect.
- Everything works with a keyboard, in an order that makes sense, with focus you can see. When a focused control disappears, move focus to the one that takes its place.
- Describe what a video shows in hidden text, unless the text next to it already does.
- Anything that moves for more than 5 seconds can be stopped. Something that looks like a video, but not every animation, pauses and plays when it's clicked, without a separate button. With reduced motion on, the intro waits for Replay and everything else stays still.
- Sound starts off. Only a press turns it on, and it can be turned off while it plays.
- Name a button for what pressing it does, such as Mute or Unmute.
- Buttons and links are at least 44 × 44 pixels. Text contrast is at least 4.5:1. Pages work at 320 pixels wide.
- Check every page change with [axe](https://github.com/dequelabs/axe-core), in each state the page can be in.
