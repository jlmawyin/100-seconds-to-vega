# Changelog

## v1.02 dic11

Packet 2: instrument layout, mission clock and labels. Gameplay and simulation are unchanged; only the VERSION constant changed in `game.mjs`.

- HUD gauges and clock are drawn from the one `hudModel` built per frame (the same frame as the radar and edge arrows), so no element recomputes the model.
- Left, cyan: STABILITY bar and SHIELD absorption ring. Right, amber: HOSTILES count and LASER CELL (shots left, or reload countdown). Labels follow the EN/ES string tables.
- Compact mission time and remaining km sit top centre above the compass, taken from `hudClock` (whole seconds, so 42 s = 420,000 km; ES uses a dot separator). The compass moved down to make room and stops short of the rear visor on narrow screens.
- Left gauges shrink to the free width beside the radar so they do not cover it on small screens.
- `?test=1`: `window.__vega.hud()` returns a read-only deep copy of the last drawn HUD model (compass, radar blips, arrows, zones, gauges, clock). `__vega.version` now reports the version shown on screen.

## v1.01 dic10

First playable vertical slice of 100 SECONDS TO VEGA (milestone 1). Booth version unchanged: v1.01 dic10.

- Offline Canvas 2D game, no dependencies, no remote assets. Serve the folder with any static HTTP server (ES modules need HTTP), e.g. `python -m http.server` or any Node static server. `index.html` carries an inline SVG icon, so browsers no longer request `/favicon.ico` (it returned 404 on plain static hosting).
- Pure simulation in `game.mjs` (seeded mulberry32 RNG, fixed 1/60 s step); canvas, input, WebAudio, storage and loop in `render.mjs`.
- Heading clamps to 90..270 (centre 180) from mouse X, 60 degree FOV, parallax star layers (0.15, 0.35, 0.60) and nebula (0.08). Mouse Y moves the reticle.
- AR instruments: compass, rear semicircular radar with 60 degree wedge, edge arrows with metres, segmented cyan stability bar, shield absorption gauge, amber laser cell, hostile count, time and km (42 s = 420,000 km), rear visor with Vega arrival.
- Timeline by total match time: 0-10 wake-up (demo of both clicks, no damage), 10-40 adaptation, 40-80 pressure, 80-110 chase. Skip of the wake-up only on a rematch from second 2.
- Radio subtitles at match time 0:00, 0:10 and 1:30 in EN and ES (three GDD lines).
- Distance zones apply to every missile whatever its spawn subtype, on the radar, edge arrows, reticle text, glow and sprite: green circle > 350 m, yellow triangle (200, 350] m, red alert (diamond) <= 200 m.
- Laser: discrete shots. One click fires immediately when ready (a tap shorter than one frame still fires). Holding the button fires one shot every 0.1 s, never per frame. Each shot removes one whole hit point (missile 1, fighter 4) and costs one cell unit even on a miss. 20 shots, then an automatic 3 s reload. The reload is armed at 3 s at the instant of the 20th shot and counts down from the next tick, in parallel with that shot's 0.1 s cooldown. The next shot is allowed exactly 3 s after the 20th (180 ticks at 1/60 s), on the same tick the reload ends and the cell is refilled; no shot can fire while the reload is running.
- Laser kills: a missile is classified by its actual distance at the kill, regardless of spawn subtype. At 200 m or less the laser gives 0 points and the explosion leaks `100 * (1 - 0.004 * d)` to the player (absorption zero). Beyond 200 m the missile is safe: +100 points and no explosion damage to the player. Fighter +500.
- Shield: only a live non-demo missile at current range <= 200 m qualifies, whatever its spawn subtype. The lowest time to impact is chosen. A right click with no eligible missile is ignored and does not use or fatigue a charge. Pair absorption (100, 100, 95, 95 ... floor 50, reset after 5 s), leak damage, direct hit -35, scoring, fighters, arrival and clear-all bonuses, ranks S/A/B/C, Black Box, initials by mouse, Top 10 in localStorage (`vega.top10.v1`), 20 s idle return to title, language selector EN/ES.
- Test hooks only with `?test=1&seed=N&speed=K`: `window.__vega` (state, project, perf, version, listeners, audio).

Assumptions (not specified by the brief):

- Laser cell: 20 units counted in shots, 1 unit per shot (hit or miss), 0.1 s between shots, 3 s reload when empty. This replaces the earlier assumption of a cell that drained 10 units per second while the button was held.
- Laser missile reward is computed from the range at the kill through `laserScore(distM)`: 100 beyond 200 m, 0 at 200 m or less (the red zone).
- Rank thresholds S >= 6000, A >= 4000, B >= 2000 (exported `RANK_THRESHOLDS`).
- Clear-all: once every scheduled wave has spawned and no hostile is left, the round ends as a win with stability x 10 plus remaining seconds x 25. Never between waves.
- Radio lines are keyed to match time 0, 10 and 90 s (0:00, 0:10 and 1:30), which fits their text (`radio0`, `radio10`, `radio90`).
- Mouse X turns the view, the reticle sits at screen centre horizontally. `__vega.project(id)` returns the pointer position (`x`, `y`) that aims at the target plus its screen position (`sx`, `sy`).
