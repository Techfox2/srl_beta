# Technical overview

TypeScript, Three.js (WebGL 2), Vite. The server is Node with `ws` and the built-in SQLite. No game engine, no physics library.

```
src/sim/      Physics, AI, race rules, career, netcode. No browser code. Server and client run the same files.
src/client/   gfx (cars, worlds, light), audio, ui, game (screens and flow)
server/       main (HTTP and WebSocket), hub (people, lobbies, queues), room (one race), db
tools/        bench, reference laps, circuit drafting, browser playthroughs, voices
tests/        Vitest
```

## Physics (`src/sim/vehicle.ts`)

240 steps a second. A rigid body on four sprung wheels, a slip-based tyre model with load sensitivity, temperature and wear, plus downforce, drag, wake and tow, gears and brakes. The weight you feel is real load transfer: brake, and the front tyres gain grip. The same start and the same inputs always give the same race on the same machine.

Units are metres, seconds and kilograms. `x` is east, `y` up, `z` south. A car looks along `-z`.

## Car models (`tools/cars/`)

Every car is modelled in Python, one file per car (`gt.py`, `volt.py` and so on) on top of a small kit: lofted body skins, real cut-outs for windows, grilles and wheel wells, panel gaps, cabin, wings, wheels with lettering in the tyre wall. `tools/cars/all.sh` rebuilds all of them in about half a minute and writes one compact file per car to `src/client/assets/cars/`. The browser unpacks it in `gfx/carfile.ts`.

- Wheel positions and sizes come from `src/sim/cars.ts`, so the model always fits the physics.
- Each car has three levels of detail: about 62,000 triangles up close, 17,000 at racing distance, 4,600 far away.
- Soft shading in corners and gaps is baked into the model.
- Numbers and brands are stored as distances to their outline, so they stay sharp at any size.
- `preview.py` renders a car without the game.

## Drivers (`tools/people/`)

People are built once, in Python, and stored as small files in `src/client/assets/people/`. `gfx/bag.ts` unpacks them, `gfx/people.ts` puts them together.

- **Faces:** twelve, blended from the free MakeHuman head. They share all points, so every hair style, cap and expression fits every face.
- **Suits:** our own sewing pattern, dropped on a body by a cloth simulation. That is where the folds come from. Three builds standing, two seating positions with belts and neck brace.
- **Colours:** drawn by the shader from where a point lay on the flat pattern. Stripes, numbers and names stay in place in any pose, and changing a colour costs nothing.
- **Levels of detail:** 36,000 triangles in the menu, 9,500 in the cockpit, 700 in the pack.
- In a car the hands hold the wheel: shoulder, elbow and wrist are solved each frame (`gfx/driver3d.ts`).
- `gfx/portrait.ts` photographs the same model for the account box, the league app and the face picker.
- `tools/people/all.sh` rebuilds everything. `/dev.html?person=1` shows a driver on their own (options in `src/client/devperson.ts`).

## Crashes

Cars collide as oriented boxes with real impulses. Each hit then does three things: it bends the body mesh around the contact point, it damages the parts behind it (suspension, wings, engine), and it can tear wheels and wings off. Damage changes how the car drives.

## The Steward's rules (`src/sim/race.ts`)

Every touch between cars gets a share of blame from positions and speeds. Blame adds up and fades with clean distance: warning, 5 seconds, 10 seconds, disqualification. Repeated deliberate hits go straight there.

## Online play

- The server runs the whole race. Clients send controls, never positions, times or results.
- The client drives a little ahead of the server. Each correct state (20 a second) rewinds it, replays the remembered inputs and smooths the difference (`src/sim/predict.ts`).
- Rating is Weng-Lin (Plackett-Luce), one per car class, shown after five placement races.
- Safety starts at 70. Clean distance raises it, contact you cause lowers it. Below 45, ranked is closed. Disqualification and ramming in public races suspend the account: 10 minutes, then an hour, a day, a week, a month. A strike is forgiven after two clean weeks.
- A report counts only if the Steward blamed that driver for a contact with you.
- Tracks from players are checked and rebuilt before use (`cleanTrack`).

**Known gap:** the career runs on the player's device, so the server believes the stage a client claims when it joins a queue. Cheating there only opens a car class. It gives no rating, level or advantage.

## Working on it

Before a commit: `npm run typecheck`, `npm test`, `npm run build`. After changes to physics, cars or built-in circuits: `npm run reflaps`, then check `npm run bench`.

`node tools/play.mjs <folder> <script>` plays the real game in a browser and saves pictures. Scripts: `menus driver first race builder split ending wet online smoke`. In development, `?menu` skips the title, `?bot` drives for you and `?speed=4` speeds up time.

`cssMinify` is off on purpose: the minifier writes `font-stretch` percentages into `font`, and browsers then drop the whole rule.
