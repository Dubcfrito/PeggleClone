# Pegfall

Browser peg-shooting game with a small ASP.NET Core server (.NET 10).

- The server builds every level from a seed with a shape generator (14 shapes, three mixed per level),
  so Daily, Random and the endless Challenge ladder never run out.
- The server keeps the shared scoreboard (`data/scores.jsonl`).
- The browser runs the game itself: physics, powers, sound and art are in `wwwroot/`.

## Run

    dotnet run --urls http://127.0.0.1:8080

Open http://127.0.0.1:8080. Publish for a server with `dotnet publish -c Release -o out`, then run
`dotnet out/Pegfall.dll --urls http://127.0.0.1:8080` from a folder where it can write `data/`
(or set `DataDir`, e.g. `DataDir=/var/lib/pegfall`). Serve over HTTPS (a Cloudflare Tunnel does)
so the "Share score" button can copy to the clipboard.

## Tests

    node test.js              # game logic
    dotnet run -- selftest    # level generator: bounds, overlaps, determinism

## Notes

- Levels come from `GET /api/level/{daily-YYYY-MM-DD | level-SEED | challenge-N}`; future dates are refused.
  Editing `LevelGenerator.cs` or the physics in `wwwroot/game.js` changes daily boards, so deploy such changes between days.
- Scores are posted by the browser and are not verified; the server only validates names, boards and ranges,
  and rate-limits posting (30 per minute per client).
- Scoring follows Peggle: peg points (10 / 100 / 500, times x1-x10 as oranges fall; 1,000 / 10,000 in fever), shot = style + pegs hit x peg points,
  free balls at 25k / 75k / 125k in one shot, fever holes 10k / 50k / 100k / 50k / 10k (100k each if every peg is lit), 10,000 per unused ball.
  Style shots and their values are in `STYLES` in `wwwroot/game.js`.
- Sounds are synthesised in `wwwroot/audio.js`, except the Sick Shot guitar, `wwwroot/sounds/sick-riff.mp3`:
  cut from a recording by Skimel on Wikimedia Commons, CC BY-SA 4.0 (details in `wwwroot/sounds/CREDITS.txt`).
  Flower Fever plays `wwwroot/sounds/fever-ode.mp3`, Beethoven's Ode to Joy cut from a public-domain
  US Navy Band recording (also in `CREDITS.txt`).
- Level shapes 21+ (Hourglass, Infinity, Fish, Crown, Smile) only appear in dailies after 2026-12-05, so earlier daily boards never change.
- Moving pegs: on about a third of boards (most stand still) a whole shape at a time circles a small
  circle (`orbit`) or slides back and forth (`sweep`); the Conveyor feature adds a row that slides
  right across the board and comes back on the other edge (`drift`).
  Each peg carries the motion in `m`; the shape moves as one piece, so the gaps inside it never change, and
  the generator keeps a candidate motion only if the shape clears every other peg by a ball's width through
  its whole cycle. The ball is solved in a moving peg's own frame, as it is for the moving bucket. Dailies up
  to 2026-12-06 have no moving pegs, so earlier daily boards never change.
- Players are just names kept in each browser; anyone can use any name.
- Browsers can differ in the last decimal of `Math.sin`/`cos`, so identical shots may not play out identically across devices.
- Backgrounds in `wwwroot/backgrounds/` are `1.jpg` to `14.jpg` (`BACKGROUND_COUNT` in `index.html`);
  missing ones fall back to drawn scenery. 1-6 come from "Hand Painted Nature Backgrounds Pack" by Heartpunch;
  7-14 are public-domain landscape paintings from Wikimedia Commons (Bierstadt, Cole, Levitan, Church, Monet,
  Shishkin, van Gogh), scaled and centre-cropped to 1067x600. Every source, with its link, is in
  `wwwroot/backgrounds/CREDITS.txt` - keep it in step when the pool changes.

## All levels page

`/levels.html` lists every daily so far, the challenges (to one past the furthest scored), and every
random level someone has scored on, with the best score and player for each of the ten characters
(`GET /api/levels`). Any level can be played as any character with `&as=<power>` (e.g. `?daily=2026-12-04&as=zap`);
scores are kept per level and character. Scores saved before this count for the level's own character.
