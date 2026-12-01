# Pegfall

Browser peg-shooting game. Static files, no build step, no backend.

## Host it

Copy `index.html`, `game.js`, `art.js` and `audio.js` into any folder your web server serves.
All art is drawn in code and all sound is synthesised.
Use HTTPS so the "Share score" button can copy to the clipboard.

## Background images (optional)

Put images named `1.jpg` to `6.jpg` in a `backgrounds/` folder and upload it with the rest.
Each level picks one; any that are missing fall back to the drawn scenery.
Only use images whose licence allows redistribution on a public website.

## Run locally

    python -m http.server 8000

Then open http://localhost:8000. Tests: `node test.js`.

## Notes

- The daily level is derived from the UTC date. Editing level generation or physics
  changes daily boards, so avoid deploying such changes mid-day.
- Browsers can differ in the last decimal of `Math.sin`/`cos`, so identical shots
  may not play out identically across devices. The board layout is the same in practice.
- Scores are stored in the player's browser and are not verified.

Current images: resized from "Hand Painted Nature Backgrounds Pack" by Heartpunch
(https://heartpunchstudio.itch.io/hand-painted-nature-backgrounds-pack). The page says the
assets may be used any way you like, with no credit required.
