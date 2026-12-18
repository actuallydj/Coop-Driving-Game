# I don't think Kay Rottmann can beat me in this game

Cyberpunk 3D street racing game (third-person chase camera). Runs fully offline in any modern browser (WebGL): no server, no build step, no downloads. [Three.js](https://threejs.org) r128 (MIT) is included locally in `js/lib/`.

**Play:** open `index.html` (double-click it).

- **Solo:** race against 3 CPU drivers. Finish 1st to win, anything else is a loss.
- **2 Players:** split screen, 2 humans + 2 CPU drivers. Player 1 = `W A S D`, Player 2 = arrow keys.
- 3 laps, 3 tracks, 5 cars with 4 skins each (3 colourways + an HdM Stuttgart skin). `Esc`/`P` pauses, `M` mutes.
- Best race time and best lap are stored per track in the browser (`localStorage`). Races themselves are not saved.

## Cars
| Car | Strength |
|---|---|
| Hypercar | highest top speed |
| Sports Car | best acceleration |
| SUV | tough, barely slowed off-road |
| Motorbike | best cornering, light |
| Truck | heavy, bulldozes others |

## Files
- `index.html`, `css/style.css`: menus and styling
- `fonts/Orbitron.ttf`: title/HUD font (SIL Open Font License, see `fonts/OFL.txt`)
- `js/lib/three.min.js`: Three.js r128 (local copy, MIT licence)
- `js/cars.js`: car stats + 2D fallback art
- `js/cars3d.js`: the 3D car models
- `js/world3d.js`: 3D roads, bridges, tunnels, scenery, camera, effects
- `js/tracks.js`: the 3 track layouts (with height) + scenery placement
- `js/game.js`: physics, AI, split screen, HUD
- `js/audio.js`: all sound/music synthesised with Web Audio (no audio files)
- `js/ui.js`: menus, best-time storage
