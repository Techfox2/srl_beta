# Technical overview

TypeScript, Three.js (WebGL 2), Vite. The server runs in Node with `ws` and the built-in SQLite, or in a Cloudflare Durable Object. No game engine, no physics library.

```
src/sim/      Physics, AI, race rules, career, netcode. No browser code. Server and client run the same files.
src/client/   gfx (cars, worlds, light), audio, ui, game (screens and flow)
server/       hub (people, lobbies, queues), room (one race), db; main, files and sqlite for Node
cloudflare/   The same hub inside a Worker with a Durable Object. Has its own package.json.
deploy/       What `npm run deploy` puts on a server over SSH
tools/        bench, reference laps, real circuits from open maps, browser playthroughs, voices, deploy
tests/        Vitest
```

## Physics (`src/sim/vehicle.ts`)

240 steps a second. A rigid body on four sprung wheels, a slip-based tyre model with load sensitivity, temperature and wear, plus downforce, drag, wake and tow, gears and brakes. The weight you feel is real load transfer: brake, and the front tyres gain grip. The same start and the same inputs always give the same race on the same machine.

How the car is kept calm, in this order:

- The slip angle of a tyre follows the wheel over 24 cm of road. That is real, and it takes the twitch out.
- The nose and the path want to turn together. Swinging that has nothing to do with the bend dies down by itself, but slowly (`SETTLE.own`): a tail that has come loose comes round unless somebody catches it. With the stability help it dies down at once (`SETTLE.help`).
- The stability help also asks how fast the front tyres could bend the path, and holds the body back when it turns faster than that. It never helps the car to turn in.
- Traction control looks at both directions of a tyre together. Grip goes sideways first and the engine gets the rest, so full gas in a bend holds the line instead of pushing the car wide.
- `src/client/hands.ts` turns keys into a wheel. Full lock on a key means "as far as the front tyres can use right now", and letting go straightens at once.

`npm run feel` measures all this with a pretend keyboard driver: how often a car spins, how far it swings back, and how wide it runs under power.

### Driving aids

The rule: an aid does what its name says, and it costs a little speed. Without it the car is harder to hold and quicker. `COST` in `vehicle.ts` has the numbers.

| Aid | What it does | What it costs |
| --- | --- | --- |
| Anti-lock brakes | Holds the wheels at seven tenths of the slip where they brake best, axle by axle, and earlier while the car turns. Without them a wheel can lock: it no longer steers, and it loses grip on top | Up to 7 per cent more braking distance than a good foot needs |
| Traction control | Cuts the engine before the driven wheels spin, earlier in a bend | Drive on the way out of a corner |
| Stability | Damps the swinging and catches a tail that is out, by braking the wheel outside | Speed whenever it has to catch the car. With it at 0 a car can spin |
| Automatic gears | Changes gear | Each change takes 1.8 times as long |
| Steering help | For keys and controllers: opposite lock, and never more lock than the tyres can use. At 0 the rack goes where the key or stick says | It stops a little short of the best angle |

- Rivals drive with all of it, so they pay for it too.
- `npm run aids` measures each aid for every car with two pretend drivers: one that knows only "to the floor", and one with a good foot who learns every bend. In the GT and the Cup the good foot is 1 to 1.5 per cent quicker round a lap without any aid (`tests/aids.test.ts` keeps it so). In the Stock, Formula, Prototype, Zenith and Shadow the two are level. The Volt depends on the circuit: half a per cent quicker at Fernhallow, 2 per cent slower at Port Vellamy. The pretend driver has one plan for the pedals and never gets better, so people may find more. Whether they do has to be tried by people.
- The balance of the brakes (`bias`) is set so that without ABS the front wheels lock a little before the rear ones.
- The drag for catching a slide counts only then. Charged on every small correction it cost a keyboard driver up to ten seconds a lap on an oval.
- The kart settles faster than the cars (`settle`), so that the lesson about the tail can be learned.
- A steering wheel turns the car's wheel by the same angle (`wheelRack` in `src/client/hands.ts`): 540 degrees from lock to lock, or as far as a smaller wheel goes.

Units are metres, seconds and kilograms. `x` is east, `y` up, `z` south. A car looks along `-z`.

## Rivals (`src/sim/ai.ts`)

They steer and brake a car with the same physics as yours and see the same state of the race. Skill is only how close they get to the limit.

- `line.ts` works out the racing line and two speeds for every metre of it. `v` is what the car reaches with its own engine, `m` is what corners and brakes would allow. With a tow or a boost they follow `m`, otherwise the extra power would be wasted on them.
- **In the rain** it matters where on the road a tyre is (`damp` in `track.ts`): the groove of rubber that dry races leave (`groove`, the same for every car) has about a fifth less grip than the wet road on average, the tarmac beside it a tenth more. `makeLine` therefore tries four ways round, from the dry line to 4.2 m outside it, and lets every bend take the one that suits it best. The physics confirms it: on twelve combinations of circuit and car the driven lap is up to six seconds quicker on the wet line than on the dry one, and never slower.
- To pass, they take a lane beside the line. First they look two seconds ahead: is the road wide enough there for line and lane together? On an oval the line runs out to the wall by itself.
- **Fighting** (`duel.ts`, only in a race of several: `AiView.prog`). `bendsOf()` lists the bends that need the brakes. Before each of them a driver makes up their mind once: `GUARD` closes the inside, `DIVE` goes for it and brakes later, `ROUND` tries the outside. A dive is only tried when the gap at the brakes will be small enough, and given up when the door closes. `nerve` decides how often, and every level adds to it (`nerveOf` in `career.ts`).
- `urge()` moves the pace by one or two per cent: more with somebody within 3.6 s in front, less when nobody is near, and up and down with good and bad spells. It never goes past what the tyres hold.
- Wheel to wheel everybody drives their lane instead of the line, at the speed that such a lane allows (`tight`). A car on its way to the pits lets go of somebody who is in the way of the entry.
- Somebody who still slides on the way out of a corner stays off the gas until the front tyres hold again. Without that, half a grid leans on the wall of a short oval.
- Worn tyres, bent bodywork and lost wings make them slower (`fit`).
- In the Volt they decide once per lap whether to fetch a surge, so that everyone gets theirs, but not all at once. They lift early when the battery is behind plan. The plan is counted in seconds of full race power, and only what reaches the road is taken off (`Vehicle.power`).

`npm run bench -- grid` races whole grids and counts passes, touches and hard hits against walls.

## Car models (`tools/cars/`)

Every car is modelled in Python, one file per car (`gt.py`, `volt.py` and so on) on top of a small kit: lofted body skins, real cut-outs for windows, grilles and wheel wells, panel gaps, cabin, wings, wheels with lettering in the tyre wall. `tools/cars/all.sh` rebuilds all of them in about three minutes and writes one compact file per car to `src/client/assets/cars/`. The browser unpacks it in `gfx/carfile.ts`.

- **The shapes follow real cars of each class**, the way the Volt always has: proportions, lamps, grilles, wings. Names, badges and logos stay out, also in file names, comments and commits.
- **Closed cars** are built with `coach.py`: `hull()` lofts a body whose lines have no kink anywhere (`flow()`), `House` lofts windscreen, roof and rear window along the car and knows where the pillars are, so every pane keeps the same distance from them. Splitters, sills and dive planes are cut from the outline of the body they are bolted to (`ground()`, `skirt()`, `canard()`), and `zone()` gives a part of the skin another material.
- **Wheels** (`wheels.py`) are forged ones: forked, straight, paired or leaning spokes, a stepped rim, a drilled disc, one nut. The Formula wears closed lids (`cover`) with slits through which the disc glows. A car that names `spokes` in `WHEELS` gets one, the others keep the wheel in `parts.py`.
- **Nothing may touch a tyre.** `python tools/cars/clear.py gt proto …` puts every car on its wheels, turns the front ones to 20 degrees and says how much of the car lies inside a tyre, and which part. `swing()` makes the room where a body needs it.
- **Lamps** have a tub, something that shines, and glass over it: `lamp()`, `inlay()`, `projector()`. Red and amber glass (`redglass`, `amberglass`) let the light behind them through and glow with the brakes. Honeycomb (`comb`) and the prisms in the bottom of a lamp (`optic`) are drawn by the shader (`FINE` in `gfx/carmat.ts`): they cost no triangles and turn into their own average far away instead of flickering.
- Wheel positions and sizes come from `src/sim/cars.ts`, so the model always fits the physics.
- Each car has three levels of detail: about 74,000 triangles up close, 17,000 at racing distance, 4,600 far away. While a car is thinned, a bend in the light counts up to forty times as much on painted panels as elsewhere (`shine` in `pack.py`). Without that a door mirrors the world like crumpled foil. After thinning, `pure()` gives every triangle one material again: a mixed one would run through all the glowing kinds between its corners and flicker.
- Soft shading in corners and gaps is baked into the model. Steps of less than half a centimetre are left out of it: on big triangles they turned into dark stars.
- **Paint** (`paintMaterial` in `gfx/carmat.ts`) is colour under lacquer. Seen from the side the colour gets darker and fuller, so a curve looks round. The lacquer mirrors a dark line along the horizon, as trees and stands draw it on a real door. On the full path a reflection also swings a little over a panel, and from less than a metre away the lacquer has a fine grain.
- **The driver** has to fit: the helmet under the roof, the shoes inside the nose, the cage behind the glass. The wheel may stand a little nearer or further than the pose was made for (`HELD` in `gfx/driver3d.ts`), the hands go with it. The Zenith is driven lying down, like the single-seaters.
- Numbers and brands are stored as distances to their outline, so they stay sharp at any size.
- `preview.py` renders a car without the game. After a new shape, take the pictures behind "Tonight" again (`tools/postcards.mjs`).
- Everyone else's screens show the league's name.

Numbers and sponsor names are drawn by the paint shader from the lists in `src/client/gfx/carfile.ts`. On closed cars the marks for the flanks only land on surfaces at least 0.55 m out from the middle, so that fins and wing mounts don't pick up slices of a number.

**Other bodies** (`proto_b.py`, `gt_c.py`, `stock_b.py` and so on) say `BODY = True`: they bring no wheels, those come from the first body of the class. `BODIES` in `src/sim/cars.ts` names them, `bodyOf` turns a choice into a file, `loadBodies` fetches what a grid needs, and `Fleet` gives every car its own. If a body has not arrived yet, the car wears the first one. A body may put the driver somewhere else (the mid-engined GT sits 42 cm further forward), then the whole cockpit moves along. The prototypes' windscreen lies as flat as the nose in front of it and runs round to the doors. `/dev.html?car=gt-b&az=0.7` shows a body by itself.

The wet road reflects the same surroundings as the cars, with the bright lamps turned down. Lamps have a small glow but no light cone: over a road a cone reads as a stray beam.

Lamps (`gfx/lamps.ts`) stand in a row round the lap, left and right in turn. The road and the barriers know the row as a formula, so a hundred lamps cost one line of shader. A car only ever sees two of them, the one behind and the one ahead: `PASSING` in `gfx/carmat.ts` adds those to paint, trim and glass, and `Inside` lets them into the cockpit.

## From one place to another

`gfx/ink.ts` is the paint: one picture of bristles, 512 by 128, worked out when the game starts, and the pieces of shader that make strokes with torn edges, flat colours in two tones and a star out of it. Its values are spread evenly, so a threshold of 0.7 covers exactly three tenths of a stroke.

`gfx/swarm.ts` covers the picture with it: `form` runs from nothing to nothing else, `gone` tears it open. A dark ground, three to five dozen strokes (each a band of 32 pieces whose way the vertex shader works out from a middle, a direction, a bend and perhaps a hook), chips, and a few flares: four draw calls. They are painted over the finished scene but before the glow is made (`Film.over`), so they work on both graphics paths and don't care which scene lies under them. `dissolve()` closes them, `clearLens()` opens them, and `cover()` lays a still picture of them over everything while something heavy is built: the browser moves that by itself, even while the game is busy (`ui/cover.css`). It is one picture that comes a little closer and then goes round in a small circle at an even speed, so it looks the same after a minute as after a second. There used to be two copies that drifted apart, and after a few seconds every stroke was there twice. How far it goes and how close it comes belong together, or an edge shows; `tests/curtain.test.ts` works it out for every moment.

**When the curtain opens, everything is there.** Whoever puts something up that still comes over the line (the wheels on the wall, the helmet on the rig, a picture in its frame, the street outside) says so with `late(promise)` from `gfx/late.ts`. After building a place, `cover()` waits for all of that, for nine seconds at most, and draws nothing in the meantime, which leaves the machine to the work. Then `introduce()` has the shaders of the whole place built side by side and draws all of it once, wherever the camera looks, so nothing stops when somebody turns round for the first time. New sets need no more than `late()`, and a `scene` and a `cam` that can be read from outside.

`gfx/arrival.ts` brings a car onto the road: the beam (one upright picture that always faces you) strikes the middle of the car's floor, and everything spreads from there, upwards and to all sides. Ribbons run down the beam and out round the car, a chip of paint flies to each place on its skin, others skid away, and there are the star and the rings on the road. `awayFrom` in `carmat.ts` measures how far a place on the car is from that point, `frontAt` how far the outlines or the finished car have got. The shaders use the same numbers (`SPREADS`). Wheels are drawn apart from the car, so `wheelReveal` tells each one when its turn has come. `reveal(s)` says how far the car has come `s` seconds after the beam was called. `Session.stand()` holds the camera at the car's rear corner meanwhile, and `besideAt` keeps it out of barriers and the pit wall. `/?dev=race&arrive=1000000&came=2.4` stops the clock 2.4 seconds in.

**The camera behind the car** (`Rig` in `gfx/camera.ts`) follows its height a little late, which is what makes a crest feel like one. It may only be late while the slope changes: a plain delay grows with speed and slope, and on the ski slope it used to sink the camera to 44 cm over the road. Now it keeps up on a long climb, is never more than 30 cm too low, and `behind()` tells it how high the road under it is, for hollows. `tests/hills.test.ts` measures it over whole laps of the steepest circuits.

**Looking around with the other stick.** `Slot.gaze` is the stick that doesn't steer, with a round dead centre, and `Rig.look` takes it. From outside, position and aim turn together round the car, as high above the road there as they were behind it. `near()` asks the road for its height and for the barrier: where there is no room the camera comes closer and higher instead of going through. `tests/look.test.ts` tries it all the way round on every circuit.

`gfx/guide.ts` paints the arrows on the road. It drives ahead in the mind from the car's real speed and brakes a tenth of a second earlier than the best in the league would.

### A new guest car

Cars outside the classes live in `GUESTS` in `src/sim/cars.ts`. The server lets them into private lobbies (`raceable`) and nowhere else. For another one:

1. Its numbers in `GUESTS`, with an `id` of its own. `npm run figures` for the line in `src/sim/figures.ts`, `node … tools/calibrate.ts <id>` for the share of grip the computer drivers can use.
2. The model: `tools/cars/<id>.py`, built with `tools/cars/all.sh <id>`, and its eye, lamps and stickers in `EXTRA` in `gfx/carfile.ts`.
3. The cockpit: a function in `tools/cars/inside.py`, and a page in `gfx/dash.ts` if none of the others fits.
4. A voice in `audio/synth.ts`, its engine in `game/sheet.ts`, its name and a sentence in `GUEST` in `game/menu.ts`.

`tests/guests.test.ts`, `cars`, `inside` and `figures` pick it up by themselves.

## The view from the seat (`tools/cars/inside.py`)

What other people see through the glass is a rough cabin. Whoever sits in it gets another model, about 140 to 360 KB per series: wheel, switches, gauges, cage, cables. `/?dev=race&car=gt&cam=cockpit&skip=24` shows it.

- **One mould instead of many boxes** (`tools/cars/moulded.py`): `Dash` is a dashboard in one piece from door to door. The hood over the display and the console that turns to the driver grow out of it, and `on(x, v)` gives the place on it where a field of keys is let in. `door()` has an arm rest, `tunnel()` runs back between the seats, `pillar()` follows the real windscreen of the car (`glass()` in its model) and turns its narrow side to the eye. `frame_of()` in `inside.py` lays the cage against the same line. Nothing may hide the lights over the display: it stands at the front edge of its hood.
- `gfx/inside.ts` puts it together. Carbon, suede, rubber and brushed metal are drawn by the shader from where a point lies on the part, so no pictures are needed. Labels are printed onto one sheet when the car is loaded.
- **Light** (`gfx/cabin.ts`): the file knows how much open sky every point sees through the windows, plus what the lit parts around it throw back. The sun gets a small shadow picture of its own that covers only the car, so patches of light move across the dashboard and the hands in a bend.
- **Hands** (`tools/people/grip.py`, `gfx/hands.ts`): the MakeHuman hand closes round the grip joint by joint until it touches. The cuff bends after the arm, and shoulder and elbow are solved every frame.
- **Display** (`gfx/dash.ts`): a page of its own for every series, a dozen times a second: revs, speed, gear, lap times, the gap to the best lap at a hundred points of the circuit, tyre temperatures, and what the series needs, from boost to battery. While it is on, the race display hides its own speed and gear.
- **Mirrors** (`gfx/rear.ts`): the scene behind the car is drawn small, one mirror per frame, and only those whose glass is on the screen. Grass and other small things stay out of them (`World.small`), and cars behind the camera are drawn in their simplest version (`Fleet.look`).
- **No waiting for the first look.** A shader is built when something is drawn with it for the first time, and with the cockpit that stopped the picture. So `Session.prime()` shows everything once while the curtain is still closed: the seat with its mirrors, the pit crew, the safety car. Sessions are opened with `openSession()`, which waits for it. A race into which the cars are beamed is opened with `openSeated()` from `game/play.ts`: as long as the car is on its way nobody sits in it, so `prime()` alone left the cockpit out, and the first press of the camera key stopped the race (3 shaders, some 40 models and 7 pictures were missing; `tools/frames.mjs` did not see it because its cars stand there from the start). For those few pictures `openSeated()` says that everybody has arrived.
- **The seat costs more than the view from behind**, about 1.4 times as much (it was 1.9). The resolution that holds the frame rate is remembered for each of the two (`engine.view`), so changing places doesn't mean finding it again. The menu with one car in the light has a third one and draws finer than a race (`engine.fine`). `node tools/frames.mjs` measures every view: the first picture after changing, new shaders, draw calls and time.

- **Turning the head** (`Rig.aside`) lets the roof slide shut from behind (`lid` in `session.ts`, `uLid` in the shader), because beside the door one would look into the sky.
- **The side mirrors** of closed cars are drawn somewhere else for whoever sits in the car (`MIRRORS` in `session.ts`): on some bodies a pillar stood in front of them. The right one is far away, so it is a little larger and faces the driver. Everybody else sees them where they are.
- **What is left out from the seat:** the roof and everything over the belt line of a closed car (`ROOFLESS` in `gfx/carmat.ts`), because the eye of a game sits further back than a head and would look at the ceiling. The cockpit brings a dark edge of its own instead (`brow`). Paint inside `box` counts as the inside of the car and is dark, and the skin is drawn from both sides, so that nobody sees through the floor.
- **The helmet** is another file from the same workshop (`python tools/cars/inside.py helmet …`), seen from the eyes at the origin. Only what those eyes can ever see is stored. `gfx/helm.ts` moves it and draws the visor.

`PY=… tools/cars/all.sh` builds the cars, `python tools/cars/inside.py gt src/client/assets/inside` one cockpit.

## The safety car

`src/sim/pace.ts` holds the rules, `Race.caution()` runs them, and only the server (or the single-player race) decides when. The car runs on rails: its place on the racing line and its speed are all there is to know, so eighteen bytes at the end of a snapshot carry it, and nothing can push it off. `capFor()` says how fast each car may drive, `rein()` keeps it there, and `AiView.hold` tells the AI, which stops overtaking and weaves to keep its tyres warm. `Race.fate` is the breakdown that some races have, drawn from the seed.

`src/client/gfx/pacecar.ts` draws car and gate. The model is `tools/cars/safety.py`, the GT without its racing parts. In development `/?dev=race&car=gt&track=fernhallow-park&n=12&skip=45&sc=2&film=1&az=150` breaks a car and puts a camera beside the safety car, `sc=in` waits until it goes home.

## The opening

`src/client/gfx/showroom.ts` is the title and the floor of the menus. `restart()` puts three cars into the dark, `fire()` turns the key, `act(i)` says what each engine does from then on, and `audio.perform()` plays it, with every loop an engine has, a place in space and the Doppler shift. The sign it ends on is also the logo: `tools/logo.py` draws `src/client/assets/logo.svg` from the same curve, lanes and letters, and the class `mini-logo` puts it on the page. In development: `/?dev=title&key=1.2` shows the picture 1.2 seconds after the key, `/?dev=title&t=3` three seconds after the start.

**The menu doesn't stop.** While the title waits for the first press nothing in it moves, so the work for the next seconds is done there: the sounds of the three engines and of the crashes (`audio.ahead()`, one at a time), the driver beside the car (`people()`) and the studio for the photograph in the corner (`pressStart()`). Whoever presses at once still waits for the sounds that are missing. How the shaders are built beside the running picture is told under the drivers (`meet()`).

On a PC the floor is the dearest surface of the menu, because every dot of it looks into the reflection. So it is drawn after everything solid (`renderOrder`) and looks three times instead of five (`three` in `gfx/mirror.ts`), and smoke, sparks and rubber are hidden once the start is over. A simpler car or a smaller picture in the floor would save more, but you can see both: small lights on paint and helmet go missing.

## The film before the career (`src/client/game/opening.ts`)

`opening()` plays the scenes one after the other with a `Reel`: it waits, lets people speak, and knows whether somebody has skipped a scene or paused. Its time is real time, so a slow computer doesn't stretch it.

- **Pausing and skipping.** `Reel.pause()` ends the line that is being spoken and counts `cuts` up; `say()` and `gusSays()` see that and begin the line again. `next()` counts `part` up, and whatever a skipped scene has left running (`over(n)`) stops with it. Speak with `reel.say()`, not with `narrate()`, or a pause swallows the line. A skipped crash still takes its picture and lets the wreck come to rest, because the papers and the helicopter need both.

- **The living room** (`gfx/parlour.ts`) is a set like the kitchen. It and the two booths are shown to the graphics driver behind the curtain (`introduce()` in `gfx/late.ts`). The race on its television is a real `Session`, drawn small by a second `Film` every other picture and copied to the screen (`catch()`). When the camera has arrived, the same session is drawn for the whole window, so nothing jumps.
  - `enter()` opens that picture over the last 40 percent of the way in (`in`, 0 to 1). The film goes on once it is 1.
- **The race** is an ordinary race at Spielberg, put into place on lap 50 of 52. `lead()` sets the skill of Henrik Vale from the gap and the time, and keeps the others behind.
  - Until time stops an AI drives her, and `op-watch` hides the thumbs. `sign()` says so on the display. `drive()` and `yours()` are the only two places where the car changes hands. While she drives, `Session.hold` is a function that does nothing: the session writes what the slot reads into `race.ctl`, and that is the very object the AI steers with. Without `hold` a controller that nobody touches overrules her in up to three of four steps, depending on how the pictures fall, and she leaves the road at 60 pictures a second though never on a slow computer.
  - The lesson asks the slot what the hands do (`Slot.asks`) and not the car: at 260 km/h it hardly turns its wheels, and while the world stands still no pedal of the car moves. `Touch.update` gets `still` for the same reason.
  - Once she is past him (`ahead`), he is told to stay behind. The tyre waits for `FAST`, because the commentator speaks of almost three hundred, and for a `calm()` place without a braking board in front of the picture. `Guard` in `game/burst.ts` looks at her after every step of the physics. It takes back an `out` before anybody sees it, because a race holds the brakes of such a car and lets it fade, and says `lost` when she is broken, on her roof, the wrong way round, off the road for more than two seconds, over the barrier, in the pits, or put back and held by the race itself. `rescue()` then puts a whole car on the road, and the hands count from that moment. `tests/burst.test.ts` goes through all of these. From the crash on there is no guard, and `onFrame` keeps the wreck from fading.
  - The helicopter films from over the road, because the advertising boards stand at the barrier.
- **The crash** (`game/burst.ts`) only pushes: one rear corner loses its tyre, digs in and lifts the car, and for a second it is turned round its own length, so that it goes over whatever it touches first. After that it is the physics everybody else has, and only near the ground something holds on to the wreck until it lies still. `tests/burst.test.ts` lets it happen in ten places and wants the car to turn over and come to rest.
- **Its sound.** An engine loop holds its last note until somebody tells it something else, so `audio.frame()` is silent for a picture that takes no time (everything the session draws behind the curtain), while the world stands still, and behind the pause menu. While the commentator is on the television nobody draws the race, and the film calls `audio.frame(s, 0)` itself. `telly()` puts engines, effects and their echo through one small loudspeaker, and her engine is as loud there as it is far from the camera. `audio.dead` is for cars whose engine has stopped: hers once she takes off, all of them under the red flag.
- **The hospital** is `gfx/ward.ts` with its script in `game/ward.ts`; eyelids and blurred sight are CSS. **The newspapers** are `game/edition.ts`, plain text on a page. **The people in the small windows** (Gus, the commentator) are `gfx/booth.ts`.
  - `gfx/morning.ts` is its window. `casement()` builds it into the wall, `view()` paints the town behind it on a canvas: sky, hills, houses row by row, trees, haze by distance, and at the end every dot becomes a small disc, because the eye looks at the doctor. It is one picture on a piece of a cylinder round the pillow. The head moves only two or three centimetres in this scene, so layers would not shift against each other, and the frame shifts against the picture by itself. Another number in `rng(34)` is another town.
  - The sun comes in through the window and nowhere else: an outer wall that nobody sees throws the shadow. Quality "Low" has no shadows, so `step()` turns the sun down there.
  - `audio.leaf()` is the sound of a page, worked out anew for each one (`sheet()`): fingers, the sweep, and a clap after 0.6 seconds. That is when a turned page has come over (`turned` in `opening.css`) and when the first one lies on the table, so change them together. It is some 7 dB below the narrator.
  - The blur lies on the canvas of the whole game (`#view`). Once the scene is over nothing may set it any more, and `opening()` ends the last picture and takes the filter off. Otherwise everything after the film stays blurred.
- **To look at it:** `/?dev=scene&set=film&from=tyre` begins with a scene (`sofa car tyre air ward paper`), `set=parlour&v=dad`, `set=ward&v=doctor` and `set=booth&who=gus` show one set. `FROM=car node tools/play.mjs <folder> opening` takes a picture every three seconds.

## The kart track (`src/sim/school.ts`, `src/client/game/school.ts`)

The kart is a car like any other for the physics, but it is not in `CARS`: the server, the online menus and the tests that go through every series don't know it. `specOf()` finds it by name. The track is one constant in `src/sim/kart.ts` with a kind of its own, and `gfx/kartpark.ts` builds tyres, blocks, hut and birches where other circuits get steel and grandstands.

`Pupil` watches one lesson: once per physics step it looks at the kart and says `done`, `part`, or what went wrong. It has no browser in it, so `tests/school.test.ts` drives every lesson three ways: as the teacher does it (`teach()`, which is also the "Show me" button), wrongly on purpose, and with a late, clumsy keyboard that has to get through all of them. Words, cones and pictures are the client's part.

Lessons that need the tyres to give up switch the steering help off (`Slot.raw`). The wet bend swaps the kart's grip for a slipperier one while it is in the puddle.

## Circuits (`src/sim/track.ts`)

A circuit is a closed loop of nodes: position, height, banking, width. Everything else is worked out from them when it is loaded: the smooth line, kerbs, run-off, barriers, pit lane, racing line. Two optional marks turn a road course into a speedway for a while: `o` puts the wall right beside the road, with a wide apron on the other side, and `m` changes the room to the barrier at one node.

**The real ones** (`src/sim/real.data.ts`) are written by the scripts in `tools/places/`, from open map data. The README there explains each step and how to add another circuit. Heights are fitted: close to the terrain model, with the local ups and downs made stronger (`gain` in `conf.py`), but no crest or dip may push a car harder than the speed there allows. Where a famous climb is too coarse in the model, its heights are given by hand (`known`).

**Kerbs** (`src/sim/kerbs.ts`): `bends()` finds every stretch that turns one way, `layKerbs()` writes strength and width for both sides (`kerbL`, `wideL` and so on). `REAL` has the measures of each real circuit: at the apex, on the way out, and the strip behind. Colours are in `LOOKS` in `gfx/real.ts` (`kerb`, `block`, `rim`, `run`). A circuit from the track builder can set `kerb`, the width at the apex.

**Run-off** (`src/sim/runoff.ts`): `AREAS` lists where a real circuit has tarmac, stones, grass or painted stripes beside the road and how far away the barrier stands there. Every other corner of a road course gets a strip of tarmac. `locate()` turns it into a surface, the road shader into a picture.

**Braking boards**: `brakingMarks()` in `src/sim/brakes.ts` works out where they stand, from the speed profile and the point where the road begins to turn. `gfx/marks.ts` draws them, all of a circuit in four draw calls.

**Hills**: `src/sim/hills.ts` has what the track builder uses to raise, spread and flatten. `tools/heights.ts` wrote the hills of the league's circuits. Steeper than 25 per cent is refused (`LIMITS.steep`).

**What stands around them** is one file of 5 to 52 KB per place in `src/client/assets/places/`: ground heights near and far, a map of what covers the ground, buildings with their real outline and height, single trees. It holds only what can be seen from the road. In `src/client/gfx/`:

- `real.ts` reads the file and knows how each place looks: stone, roofs, haze, kerbs.
- `ground.ts` builds the land and its waters, `town.ts` the houses, `stands.ts` grandstands, `bridge.ts` bridges and tunnels, `boats.ts` the yachts in a harbour.
- `place.ts` decides where trees and grandstands may stand: clear of every barrier, of the garages and of each other. It is free of browser code, so the tests check every circuit.
- `venue.ts` plans everything else, for the league's circuits and the real ones alike: banks of grass, people at the fence, marshals, towers, screens, bridges, camps, car parks, the fair, the paddock, stalls. It asks what is free, so nothing stands on the circuit, in water or in a house, and `tests/scenery.test.ts` checks that for every circuit. Then the others build it:
  - `banks.ts` lays the banks as strips along the barrier and puts people on them. `crowd.ts` draws the people: small pictures that turn towards the camera, from one sheet of 126. Each one is calm or loud. How loud comes from the race (`Session.audience()`): the start, a pass for the lead, a car close by. Far away the stands show rows made from the same sheet.
  - `trees.ts` grows eight kinds from clusters of leaves. The nearest few hundred are models that move in the wind, all others are pictures of the same models, painted when the game loads. `turf.ts` sows the grass, see below.
  - `trackside.ts` has the marshals, cameras that follow the cars, screens and bridges; `signage.ts` everything with writing, and the flags and lamps. What they show is decided in `src/client/direction.ts` from the state of the race. It tells the player nothing the race doesn't know, and changes nothing.
  - `fields.ts` fills camps, car parks, paddock and fair, `air.ts` the sky (helicopter in the real world, drones in the league, balloons, an airship, birds, rockets), `afar.ts` hamlets, herds, wind turbines, banners on house fronts and the big car made of light.
  - `props.ts` holds the shapes. A shape is put together once from boxes, tubes and cloth, then stamped into one mesh for every 230 m square: a whole camp is one draw call.
- `near.ts` finds the road next to any point of the land. `shade.ts` holds what all surfaces share: noise, the grain of tarmac, soft glows.

**Nothing lies on the road.** The land is drawn in squares of 9 m (streets) or 13 m, so where a lap runs along a slope above another piece of itself, one square would carry the hill across the lower road. `buildGround` looks for such squares between the barriers and lowers their corners until the land lies under the road. The barrier above then reaches down to the new ground as a retaining wall (`foot`). A banking that passes over another road ends at a wall there (`over` in `track.ts`), and the concrete below it follows its curve. The sea is a plane of 80 km: it is divided into squares, because the depth of two such large triangles is so coarse that the water came out in front of the road. `tests/ground.test.ts` checks all of it on every circuit.

**Grass** (`gfx/turf.ts`). From the seat you look at grass from the side: a blade thirty metres away hides three metres of what is behind it. So close to the camera there are up to 440 narrow blades to the square metre, and with the distance they get fewer and wider in the same measure (`THIN`). Together with the barriers below, a phone at medium quality draws 60,000 to 80,000 triangles more than without any grass, and a PC at high quality 170,000 fewer than with the sparse tufts there were before. Four things keep it from looking like hair on a carpet:

- Blades and ground take their colour from one formula, `verge()`: mown lanes along the road, dust beside it, long dry grass at the foot of the barrier. The ground is darker where blades stand on it.
- The verge is cut into tiles of five or six metres, each side of the road on its own, because most of what grows right beside the camera is not in the picture. Every tile deals its clumps in order of how long they stay, so thinning out is only a smaller `instanceCount`, and each blade shrinks into the ground instead of vanishing.
- Blades turn towards the camera, bend in the wind, light up against the sun and get the light of the lamps like the road.
- Grown ground doesn't shine (`DULL` in `gfx/shade.ts`). A plain surface does when the light comes in flat, and that turned grass into sand every evening.

**Barriers** (`gfx/barrier.ts`) are built in pieces of 240 m, inner face exactly where the physics has its wall: three corrugated rails on posts, concrete blocks of four metres that never stand quite in line, stacks of tyres where the map of run-offs says so, and boards as panels of their own in front. A phone gets profiles with fewer corners and no posts, and stains, rust and bolts are only worked out close to the camera. `wall()` makes the pit wall out of the same blocks.

**From the barrier to the horizon.** `ground.ts` has the land up to 620 m beyond a circuit, `country()` in it the coarse land up to 5 km, and `distance.ts` everything else up to 36 km:

- Mountains in fourteen rings. Real places have their own: `tools/places/wide.py` reads the heights from the same terrain tiles and packs all of them into one small picture (`horizon.webp`, `horizon.data.ts`). The league's circuits get some that suit their setting (`NATURE`).
- `LAND` colours fields, woods and rock. `wooded()` says where the woods are, once in the shader and once in TypeScript with the same dice (`vn` in `shade.ts`), so that the rows of trees stand on dark ground.
- Rows of trees one behind the other, villages, pylons, towers on the horizon of a town, wind turbines, ships. Each kind is one mesh.
- Everything out there fades into exactly the piece of sky behind it (`HAZE` in `env.ts`), not into one grey.

**The sky.** `tools/sky/clouds.py` works out clouds as volumes, with light going through them, and keeps the result as three grey pictures in one: sunlight, light of the sky, and how much is hidden. There are three kinds (fair, low sun, grey), `skyMaterial` gives them the colours of the hour and turns them so that they are lit from where the sun is. The same clouds are in the reflections, above a dark treeline: that edge is what makes lacquer look like lacquer.

**Places where nobody builds roads** (`theme.realm`) are drawn as corners in `tools/realms.ts`: where, how tight, how high, how steep, and what the road after it runs on. `node tools/realms.ts write` checks them and writes `src/sim/realms.data.ts`. For the physics they are circuits like any other. `leaning()` gives each bend its banking from its radius, `gap()` takes some away where the next bend leans the other way, and the change from one to the other is spread over 7.5 m for every degree. A driver simulated with a thumb stick, 0.17 s late and a little shaky, spends half as long beside the road as on the narrow flat ones before, at the same lap time. `calm` in `cars.ts` makes the middle of keys, sticks and thumbs softer in the Zenith cars (`calmed()` in `hands.ts`). A bridge is a stretch where the barrier stands right beside the road (`m` under 2.6 m), nothing else marks it. In `src/client/gfx/`:

- `realm.ts` makes the land, in one of three ways: islands with a cut edge and an underside, built platforms with straight sides, or country that goes on to the horizon and falls away under the bridges. It answers the same questions as `ground.ts` (`land`, `taken`, `drawn`), so stands, crowds, camps and trees find their places by themselves. `SCAPES` has the measures and colours of each, `airOver()` its sky and light.
- `beyond.ts` has what lies below and around: clouds, lava, sea, city, planets, and what moves there. Things in the sky go along with the camera (`heaven`). Where the sea would cut through a tube, a small picture of distances keeps it out (`Dry` in `ground.ts`).
- `earth.ts` is the same for the three places that could exist: the lighthouse and the windmills, the walls and waterfalls of the fjord, the lift, the gates and the snow guns. Mountains further out are one mesh round the land (`peaks`), wooden houses one shape in many colours (`huts`). `SCAPES[...].verge` says what lies beside the road if it isn't grass: snow has no blades, but ribs from the machine.
- `spans.ts` builds what carries the road: decks, cables, arches, piers, hoops, the tube of glass, the cave, the tunnel through the rock and the way through a house.
- Under water `World.deep` tells the session how to change the haze.

`tests/realms.test.ts` drives over all of them on paper: ground under every piece of road that isn't a bridge, none under those that are, and no hill through the tarmac.

`/dev.html?track=monaco&s=1200&car=formula&time=dusk` shows a circuit at a given metre; `src/client/devworld.ts` lists the options. `&at=camps.0&far=60&h=20` looks at something from the plan, and so does `/?dev=race&track=…&see=screens.0` in the middle of a race. The pictures behind it are made by `tools/people/crowd.py` and `tools/scenery/leaves.py`.

## Drivers (`tools/people/`)

People are built once, in Python, and stored as small files in `src/client/assets/people/`. `gfx/bag.ts` unpacks them, `gfx/people.ts` puts them together.

- **Faces:** twelve, blended from the free MakeHuman head. They share all points, so every hair style, cap and expression fits every face.
- **Suits:** our own sewing pattern, dropped on a body by a cloth simulation. That is where the folds come from. Three builds standing, two seating positions with belts and neck brace.
- **Colours:** drawn by the shader from where a point lay on the flat pattern. Stripes, numbers and names stay in place in any pose, and changing a colour costs nothing.
- **Levels of detail:** 36,000 triangles in the menu, 9,500 in the cockpit, 700 in the pack.
- In a car the hands hold the wheel: shoulder, elbow and wrist are solved each frame (`gfx/driver3d.ts`). A hand that comes over the top rolls round the rim (`rolled`), and a shoulder comes forward when the arm is too short for the way. `Torso` lets the upper body lean out of a bend and fall forward under the brakes: freely in a kart, a fifth as much under belts. `Pose.ay` and `Pose.ax` say what pulls, in a replay they come from speed and yaw.
- In a kart the wheel sits on the column itself. Most of a lap needs less than a tenth of the lock, so there `turned()` shows small corrections larger than elsewhere. It only changes the picture, a real wheel and the physics know nothing of it. The driver you are yourself has five times the detail of the others.
- **Somebody who speaks** (`gfx/cast.ts`): Mum, Dad, Gus, the commentator and the doctor are cartoon figures, modelled, dressed and posed as one by `tools/people/toon.py`. Each has a small skeleton and a face that can blink, smile, worry, lift its brows, open its mouth and make it round. `/dev.html?person=cast&who=dad,mum` shows them side by side.
  - They are drawn with formulas, not with a modelling program and not from a scan. A shape is a function that says how far a point is from its surface (`solid.py`). Shapes melt into each other and are cut, and the result becomes a closed net of triangles, thinned by `thin.mjs`. It needs numpy and Node, and the same files come out every time.
  - **Nothing is see-through.** Hair is one solid body with furrows the way it is combed (`combed`). Every colour comes with the points, there is no picture at all, and one shader draws skin, hair and cloth. `tests/people.test.ts` looks for holes in the hair and for materials one can see through.
  - **The face** (`toonhead.py`) is built with eyes and mouth shut and then cut open where the lids and the lips meet, so they always close without a gap. Lids slide round the ball of the eye. A straight line from open to shut would cut through it, so there is a state halfway (`half`). The mouth opens like water flowing round a plank: an oval hole at the lips, nothing at all further away.
  - Iris, pupil and the one highlight are painted by angle in the shader (`eyes`), and the gaze turns them.
  - Heads are about half again as large as in life. The light that comes back from the walls of the living room is warmer than the picture on the television, otherwise faces look ill in it.
  - A new person is one function in `toon.py` with its joints in `JOINTS`: face, brows, hair, clothes, hands.
- `tools/people/talk.py` gives the twelve drivers' faces a mouth as well, with teeth and tongue; `Person.talks` switches it on. `gfx/speech.ts` turns a line and its length into lips: the letters say which shapes come, and the sound (`audio.mouth()`) says how wide and when.
- `gfx/portrait.ts` photographs the same model for the account box, the league app and the face picker.
- **Nobody waits for them in the menu.** A person brings a dozen shaders, and the portrait studio has other lamps and needs a dozen of its own. Built at first sight they stopped the picture for a second and more. `meet()` in `gfx/late.ts` has the driver build the shaders of somebody new beside the running picture, a little with each picture, and comes back when they can be shown. `Person.first` is where it hooks in: a person puts on a new head or body in one go, once it is ready, and throws the old one away only then, so that shaders both of them need stay. The showroom does the same with the car after its first picture, and the car begins to come down the beam when it is known, a second and a half later at the most. Portraits are fetched from the graphics chip with `readRenderTargetPixelsAsync`; asking for them at once waited for everything the chip still had to do. `tests/meet.test.ts` holds on to that.
- `tools/people/all.sh` rebuilds everything. `/dev.html?person=1` shows a driver on their own (options in `src/client/devperson.ts`).

## The feed (`src/client/game/feed.ts`)

- The photos are real, with a free licence, and named in `CREDITS.md` and in the game (Settings, Credits). `tests/credits.test.ts` fails if a picture has no entry.
- The advert is a film of the game's own cars and helmet, ray-traced with Blender: `tools/feed/advert.py`, cut to the speaker's words by `tools/feed/all.sh`. If a browser won't play it, the last picture stays. After new car models it has to be rendered again: `tools/cars/build.py` makes the car files it reads, `tools/people/suit.py medium sit` the driver's suit.
- Wren's laptop comes from `tools/feed/laptop.py`.

## Crashes

Cars collide as oriented boxes with real impulses. Each hit then does three things: it bends the body mesh around the contact point, it damages the parts behind it (suspension, wings, engine), and it can tear wheels and wings off. Damage changes how the car drives.

`tough` and `spare` on a vehicle say how much more it takes than usual and how many wheels it may lose. `RaceConfig.gentle` sets them for races on your own device and softens the Steward; the server never sets it. `RaceConfig.real` keeps a lost wheel lost until the pits. `condition()` is the one place that puts a word on the state of a car, and everything that talks about damage asks it.

## Career, home and the professional season

- `src/sim/career.ts` has the rules of the league: rounds, points, what a place is worth (`verdict`), the last race (`chanceField`), the five levels (`LEVELS`) and when to ask about them (`mismatch`). `src/client/game/story.ts` walks through a night, `league.ts` draws the season, the explanation, the board and the way up, `level.ts` the choice of level.
- `/?dev=league&show=board` shows one of these screens on its own, only in development; `src/client/devscene.ts` lists the others.
- `src/client/game/life.ts` holds the people, their messages and the knocks on the door. Each message is a small script with answers. An answer can set a flag, and later scripts ask for it.
- `src/client/gfx/kitchen.ts` is the kitchen, `src/client/gfx/garage.ts` the garage. In development: `/?dev=kitchen&meal=soup&on=1` and `/?dev=title&menu=gt&real=1`.
- `src/sim/pro.ts` has the rules of the professional season: dates, sponsors, wishes, trust, money. Pure functions without storage. `src/client/game/pro.ts` is the garage around it.

## Voices (`tools/voice.py`)

All lines are in `src/client/audio/lines.json`, the recordings next to it. `id~2`, `id~3` and so on are other wordings of the same line. `audio/said.ts` picks one that was never heard, or the one from longest ago; `save.heard` remembers that from one evening to the next. The script records them with VoxCPM2 on an ordinary processor.

What Tilda says before a session and what she notices in a race is decided in `game/tilda.ts`, without the browser: `wayOut()`, `onTheGrid()` and the class `Watch`, which gets one look at the race per picture. `tests/tilda.test.ts` plays whole careers and checks that nothing returns within six nights.

- **The cast.** Every person was invented once from a description in words, such as "a man in his fifties, British, warm and slightly hoarse, slow, amused by everything". The sample that won lies in `tools/voices`, and every line is spoken in that voice, so a line added next year still sounds like the same person. `--cast dad --seed 3` tries out others.
- **The take.** Each line is spoken three or four times. A take is measured: does it stay near the voice, is the pace right for this person, does it stumble into long silences, does it break off? The best one is played to a speech recogniser and only counts if the words come out right. What fails is spoken again.
- **The mood** is taken from the words. A few lines get a hint, for example that somebody is calling up the stairs.
- **The room.** The voice stays as the model speaks it. Then every speaker gets a room: radio, loudspeaker, telephone, the other side of a door.

A line without a recording shows its caption for as long as it would take to say. Radio lines get the click and hiss of a channel in the browser (`audio.channel`).

## Music (`src/client/audio/music.ts`)

No recordings: the browser plays every note itself, a tenth of a second ahead of time. Nine pieces are programmed in `Music.beat`. Twelve more are written down in `audio/pieces.ts`, with one sign for every sixteenth of a bar, and `Music.read` plays them; the comment at the top of that file explains the signs.

- `audio.score(scene, car)` asks for the music of a place, and `SETS` says which pieces take turns there. For a race `Session` hands over the night and the rain through `audio.enter`, and `stats.races` decides which piece begins, so whoever starts a race again hears the same one. `audio.tune()` plays a single piece, for the phone.
- In a race `audio.tighten` measures from 0 to 1 how much is at stake. The number opens filters and lets instruments in. The key and the pace are in `SERIES`, one row for each car.
- A new piece needs an entry in `PIECES`, a place in `SETS`, and a name and a line in `SONGS` in `game/apps.ts`. `tests/music.test.ts` looks for bars that are too long, for notes outside the key and for melodies that rub against their chord, and lets all scenes play for minutes to see that no piece is left out. Loudness it can't judge: `ebur128` in ffmpeg can, and neighbours should stay within two or three units.

## The Steward's rules (`src/sim/race.ts`)

Every touch between cars gets a share of blame from positions and speeds. Blame adds up and fades with clean distance: warning, 5 seconds, 10 seconds, disqualification. Repeated deliberate hits go straight there.

**Corner cuts.** `Status.cut` is open from the moment the whole car is over the white line until five seconds after it is back (`CUT`). `gained()` compares the time with `ideal()`, what the racing line needs for the same metres. Time won by not braking on the way in, and with the speed afterwards, counts up to as much again. Slower driving afterwards is taken off, measured against how fast this driver usually is (`form`). Cars passed out there count with their gap, if they were driving normally. `settle()` turns the result into a penalty (`cutCost`), always more than the gain. `contact()` notes who was pushed, when and to which side; two seconds later it no longer excuses anybody. The AI is not watched. `limits` events tell the player: `gain`, `even`, `small`, and `lap` outside a race.

**Back on track.** `stranded()` is the one place that says whether a car may be put back and why. The key, the button on a phone and the server all ask it. `callRescue()` is the request of a player, `rescue()` the act itself, which AI cars and a car on its roof use too. `ghostUntil` holds the whole story: `held()` keeps the car on its brakes until `BACK.air` seconds before it, and it travels in every snapshot, so a client needs nothing else. A second of standing alone would make it as quick to miss a hairpin and ask for help as to brake for it, so in a race `rescue()` also takes the car `BACK.run` metres further back for every m/s above `BACK.slow`. `meets()` keeps such a car solid for whatever is slower in front of it. Online the client only sends "rescue"; the server decides. A client is always a little ahead of the server, so `Room` keeps the wish for 0.6 seconds, or a press at the very moment of leaving the road would be lost.

**The order at the end** (`rank()`): laps first, then the time with penalties. Laps (`Status.lap`) stop at the flag. The metres (`prog`) go on while a car rolls home, so nothing may be decided by them any more. A lapped car would win its lap back.

`tests/rules.test.ts` cuts the second chicane at Monza at many speeds and angles, with four cars, and fails if one of them pays.

## Pit lane (`src/sim/pit.ts`)

The lane is worked out from the shape of a circuit, so home-made tracks get one too. `findPit` looks for a straight at the start line with room beside it and otherwise says why there is none. A track can ask for a side, or for no pits (`TrackSpec.pit`).

- Positions in the lane are `u` (metres since it left the road) and `o` (metres from the edge of the road). `pathO` gives the way through.
- `race.ts` moves each car through four states: road, lane, service, leaving. Cars in the lane pass through each other, except for keeping their distance.
- An order is part of the controls (two bits), so online the server hears it like any other input. State, work left, tyres and stops made are in every snapshot.
- `drivePit` in `ai.ts` drives the lane for the AI and for players who want that. It only looks at the state of the race, so client and server agree.
- With stops to make, tyres wear faster, scaled to the length of the race. A hard set is about 40 per cent gone when it is due.
- `gfx/pits.ts` builds garages, wall, signs and paint. `gfx/crew.ts` draws the crew.
- The rules only know how long a stop takes (`stopTime`) and mend everything at its end. What is seen is worked out from the damage when the car stands: `planStop()` in `gfx/stop.ts` gives every broken part its share of the time, by the same weights as `fixTime`. `Session.work()` shows the step that is due: `uFix` and `uFixR` in `gfx/carmat.ts` make one place or one part of the car less there than the rest, `Fleet.renew()` takes the dents out of it.

## Online play

- The server runs the whole race. Clients send controls, never positions, times or results.
- The client drives a little ahead of the server. Each correct state (20 a second) rewinds it, replays the remembered inputs and smooths the difference (`src/sim/predict.ts`). With a full field that was the most expensive thing a PC did in an online race, 20 times a second, and the longer the line the worse. So only our own car and whoever is within 25 metres goes back every time. The others take turns, a quarter of them with each state (`Race.rest`), and are a few centimetres off for it (`tests/rewind.test.ts`).
- Rating is Weng-Lin (Plackett-Luce), one per car class, shown after five placement races.
- Conduct is the racing licence (`src/sim/licence.ts`): points for contact, suspension at twelve, a letter that caps the tier (`Store.tier`). Disqualification and ramming in public races also shut an account out: 10 minutes, then an hour, a day, a week, a month. A strike is forgiven after two clean weeks. For somebody whose licence is already gone, two contacts in a race are enough for one.
- A report counts only if the Steward blamed that driver for a contact with you. It adds one point.

### Licence tests

`src/sim/licence.ts` holds the tests, the letters and the `Examiner`, who looks at a race after every step and writes down what happened. He runs on the server and nowhere else, because a licence belongs to an account: `{type: "exam", id}` opens a room with one driver (`Hub.examine`), and what comes back is the verdict. The client never says how it went. Whoever leaves has not passed, because an autopilot would drive it to the end.

**The test waits for its driver.** Nobody else is held up in it, so the server steps only as far as it has inputs (`Room.waits()`) and catches up when they arrive. `RaceStart.waits` tells the client, whose clock then leads: `Predictor` skips nothing, hurries nothing and puts nothing back, and a line that falls silent for a moment costs nothing. Alone on the road the car drives on for five seconds without a word from the server. In traffic it is 1.2 seconds, because the others are only guessed at. After that it stands, the game says so, and it goes on from the same place. Half a minute without any input, or a minute behind the clock altogether, and the driver counts as gone. A line that breaks altogether is no different: the room keeps the place (`Room.drop()`), and the page dials again, also when the line only looks open and nothing has come for six seconds (`Net.again()`). `Room.resume()` then sends the state and everything the examiner has said (`events.from`), and the client sends its controls again from there. Until it does, the room takes none, because a hole in them would be driven through blindly. Only the window the test began in gets it back (`hello.back`). A verdict that found nobody at the other end is kept for a minute. It is still the server that drives and judges, and the client still sends nothing but controls. Somebody could stretch the time a little this way, but gains no more by it than by letting a program steer. `tests/line.test.ts` drives tests over a line that goes silent, in made-up time.

**The menu stops the race when nobody else is in it** (`RaceStart.alone`: one seat and nobody watching, so every licence test and a lobby with one person in it). The client says `{type: "pause", on}`, `Room.pause()` steps nothing until `on` is false or the next input comes, and sends a state four times a second so that the line stays warm. What stood still is taken out of the room's own clock (`Room.wake()`) and out of the client's (`Predictor.pause()` and `resume()`), so nothing has to be caught up and nothing jumps. A line that breaks in the meantime costs nothing. After a quarter of an hour (`REST`) the test is over, and in a race the autopilot takes the car. The server knows no more than that somebody wants a break: no time and no place comes from the client. With anybody else in the race it goes on, and the menu says so. In races on the device nothing moves behind the menu either, and what is waited for afterwards (`within` in `game/app.ts`) counts only while the race runs.

The cones are put on the road while the curtain is still closed (`furnish` in `openSession` and `openSeated`; `dress` in `RunOptions` is called there too). Whatever comes later has its shaders built in front of the player, and that stops the picture. `RaceConfig.lapless` says that nobody counts laps, so no lap is deleted among the cones.

His remarks travel as race events of the type `exam`, and `game/exam.ts` shows them as a strip. `raceOf` builds the same race on both ends: `RaceConfig.grid` and `gap` put the driver last with the others spread along the road, `hold` keeps the car on its brakes until it has arrived. `show()` drives a test the way it is meant, for the unit tests, for `/?menu&bot` and for a check over the line.
- Tracks from players are checked and rebuilt before use (`cleanTrack`).

### Two homes for the server

`server/hub.ts`, `room.ts`, `locker.ts`, `mailbox.ts`, `address.ts` and `db.ts` know neither files nor sockets. All they take from Node is its crypto module, which Workers have too. For each player they get a wire (`send`, `close`, the address), and for the accounts a small `Sql` interface. Two thin shells bring those:

- **Node:** `server/main.ts` serves files, health and WebSockets, `sqlite.ts` opens the accounts file, `start.ts` reads the settings. `npm run build:server` packs all of it into one file that needs nothing but Node.
- **Cloudflare:** `cloudflare/src/index.ts`. The Worker answers with files and passes `/ws` and `/api` on to one Durable Object, which holds the hub and its SQLite. The object runs only while someone is connected.

Rules that keep both healthy:

- One clock moves all races. In the object it stops when nobody is connected and no race is on, so an empty game costs nothing.
- `hello.pace` tells a client how many groups of inputs to put into one message. Node asks for 1, Cloudflare for 2, because every message there is billed and takes processor time.
- `cars` and `people` are hard limits. When a race doesn't fit, it waits, and `status.full` lets the game say why. `server/measure.ts` finds a number for a machine: it races twelve cars in real rhythm and leaves a good third of one core free.
- A page that dials again after a dropped line says so (`hello.back`). The hub then hangs up the old line, which may look alive for a while, and the car, the seat in the private lobby or the guest's name are there again. Whoever left a race on purpose is not put back into it.
- Each connection may send only so many inputs, messages and chat lines. New tracks, sign-ins, new accounts and deletions are counted per address, because whoever hangs up and dials again would start a new count. So behind a proxy the server has to know the real address (`SRL_TRUST_PROXY`). The last few tracks that passed are remembered, and changing the laps costs nothing.
- An address is a house (`server/address.ts`): of an IPv6 address only the half counts that names the house, because everybody there has a whole block of them. One house gets 40 connections at once, as many as a lobby has seats, and never more than half of the server. Nobody is counted on the server's own machine and in its home network: there one address can be everybody, for example behind a proxy that doesn't say who comes.
- A line that hasn't said hello after ten seconds is hung up. Anything else it says doesn't help.
- Checking a foreign track means building it, and every race stands still for that long. So a track that would take seconds is refused before: when the straight way from node to node is longer than a lap may be (`trackProblems()`), when all nodes lie on one spot, or when so much road lies on one spot that looking for its neighbours takes more than `LOOKS` (`buildTrack()`). The longest and most tightly folded lap needs less than half of that, the Nordschleife a twentieth.
- While a password is being checked, nobody can open or join a lobby, queue or begin a test. Afterwards they have another number, and a lobby would have a host who no longer exists.
- A host whose line breaks hands the lobby to the next member only for the time being (`claim`). When they are back, in the race or with the code, they are the host again (`reclaim()`). Whoever leaves on purpose has given it up.
- Whatever takes a while can end in another world than it began in. Uploads ask who somebody is once more when they have arrived, and a request that goes wrong is one answer with the number 500 and not the end of the server.
- A track is built once and shared (`src/sim/catalog.ts` keeps the last 64). Building one takes a moment in which every race stands still, so Node does it for the public races right after the start, while nobody drives (`hub.warm()`).
- On the way out the server says goodbye (`farewell()`), and clients come back by themselves.

`npm run hostcheck -- <address>` drives a real race against any of the two with `tools/driver.ts`, a player without a screen.

**Known gap:** the career runs on the player's device, so the server believes the stage a client claims when it joins a queue. Cheating there only opens a car class. It gives no rating, level or advantage.

## What is kept where

- **In the browser** (`src/client/store.ts`): settings, driver, career, own tracks and the sign-in, as one JSON text in the browser's storage. The storage belongs to the web address, so a new address starts empty. With an account this is the copy that lets you play without a connection. `Settings.aids` says which driving aids the numbers were chosen for: `aidsFrom()` moves the exact numbers of the old "Sim driver" to the new ones, once.
- **Photographs** (`src/client/photos.ts`): up to twelve small pictures for each career, beside the save under a key of their own. `Session.photograph()` takes them after a race from the replay data: a long lens at the fence, three frames for the blur. They are not part of a packed save, and a post whose picture is gone shows its words.
- **One career** (`src/client/slots.ts`): it is `save.driver`, `save.career` and `save.stats`. There used to be several, and `save.parked` still holds the others of such a save. `single()` in `store.ts` decides which one goes on whenever a save is read, and nothing in the menus shows the rest. They count for one thing only: which cars are open (`reached()`).
- **When the browser has no room left**, the oldest photographs go first (`room.make`), then the save is written.
- **On the server** (`server/db.ts`): accounts, sign-ins, licences, ratings, results, reports, and one packed save for each account. The number of a deleted account goes to nobody else (`highest`), because a race that is still running, or a report, may yet ask for it.
- **A save to take along** (`src/client/pack.ts`): the browser's part without the sign-in, compressed into text. What comes back may be written by anybody, so every field is checked against its own rule and dropped if it doesn't fit; tracks go through `cleanTrack()`. A new field in the save needs a rule there too. `tests/save.test.ts` fails if one is forgotten.
- After "Erase everything" or loading a save, nothing more is written until the page is loaded anew. Otherwise the page would put the old state back on its way out.

### The career online

Creating a racing licence creates an account, and from then on driver, career, settings and tracks are saved online (`src/client/cloud.ts`, `server/locker.ts`).

- **What travels** is the packed save from `pack.ts`, over `GET` and `PUT /api/save` with the sign-in in the `Authorization` line. It does not use the game's connection, because a second one would throw another device of the same player out of a race. Photographs stay on the device.
- **Settings** go with the player, all but those in `FIXED` (`slots.ts`): how the picture is drawn, and a wheel or controller that was set up. A device remembers what the others looked like when it last agreed with the server (`Kept.set`). Unchanged since then, it takes what comes. Changed, it keeps its own and sends them. Without a common past, as at the first sign-in on a device with things of its own, whatever differs from the default wins over what doesn't, and the account wins where both do (`tune()` in `cloud.ts`).
- **The server never looks inside.** It checks who asks, the size and the first letters. Nothing in there counts for a rank, a level or the licence.
- **Versions have numbers.** A device sends its save as the successor of the version it knows. If another device was faster, the server says 409 and keeps what it has.
- **Joining** (`together()` in `slots.ts`) happens only while the main menu is open (`cloud.home`). A device without changes of its own simply takes the newer version. Otherwise a career that is on both sides goes on from where more time was spent at the wheel. If each side has begun one that the other has never heard of (`strangers()`), `visit()` changes nothing and hands both back. `arrive()` in `keeping.ts` asks the player, and `visit("here")` or `visit("there")` does it. The other one goes to `parked`, which holds eleven at the most.
- **When it is sent:** twenty seconds after a change, on the way back to the menu, and when the page is hidden. Without a connection it stays here and is tried again.
- **Signing out** sends the last version first. Only when that worked do driver, career, settings and tracks leave the device (`empty()`). If the sign-in has run out, they stay.
- The corner of the menu always says how it stands.

**Getting back in** (`Store.renew`): a new account asks for an e-mail address and gets a recovery code of sixteen letters. The code is shown once, only its fingerprint is stored, and it works once. With it, or with a code sent by e-mail that is good for half an hour, somebody sets a new password. All devices have to sign in again then, and a new recovery code is handed out. Letters go out only on a server that can send them (`Hub.post`). `lost` always gets the same answer, so that nobody learns who has an account. The profile holds the address with most of it hidden, and only your own.

## Words for the makers

The page behind the fox is `game/labs.ts`. The fox stands in the main menu and in every pause menu: `layer()` in `ui/kit.ts` puts whatever is in `corner.pause` into each layer called `pause`, so a new kind of race has it without doing anything. Over a race the page leaves the showroom alone, and Back leads into the same pause. The names on it come from the list `MAKERS` in there, which is empty until one of the makers wants to stand in it: this repository is public. The logo is `assets/tfxlabs.svg`, and the fox alone is the left end of the same file.

- **Sending** is `POST /api/feedback` (`src/client/feedback.ts`, `server/mailbox.ts`), beside the game's connection like the save. Anybody can do it, with an account or without. With one, the name is the one on the licence, whatever the message says.
- **What goes along** (`along()` in `labs.ts`, words from `scene.ts`): the version, the circuit, the car, the lap, the metre and the seed of the race, how far the career is, the device, the browser, and the last three errors it reported (`trouble.ts`). It is one line of at most 700 letters, and the player reads all of it on the page before anything is sent. The version is the commit the build was made from, with a plus if something was not committed (`tools/stamp.ts`).
- **The note at the beginning** tells everybody once per device what the fox is for. `srl.fox` in the browser's store remembers that. It lies beside the menu and never in the way of it.
- **Reading** is `GET /api/feedback`, a hundred at a time, and only for the accounts in `SRL_LABS` (the secret `LABS` on Cloudflare). The game asks for it whenever somebody with an account opens the page, and shows what comes. Who may read is decided by the server alone.
- **Limits:** 1500 letters, five at once and then one every three minutes, for each account or address. The newest five thousand stay, for a year at the most, and they go with the account.
- What players write is put on the page as text. A file with a single page has no server, so there the button copies the words instead, with all that would have gone along.
- A text box with a `maxlength` can be written in with a controller, and Enter starts a new line in it. One without is for codes to paste and stays as it was.

## Fast cars

A few things only show above 400 km/h, where a car moves 1.9 metres from one picture to the next. `tests/fast.test.ts` holds them.

- `Line.v` is how fast a car usually is, `Line.m` what bends and brakes allow. Whatever asks "is this too fast?" has to use `m`, because a tow or a trick beats `v` on a straight. The driving line does.
- The air presses a car up to twelve centimetres into its springs. Shadows and tyres have to follow the road (`floorUnder` in `gfx/fleet.ts`) and not the height a car stands at. Recordings don't know the springs, so `Session.stands` asks the road.
- A pattern that repeats every few metres seems to run backwards. The arrows of the line flow together from 200 km/h on.

### What speed looks and sounds like

- **The ground runs into streaks.** `rush` in `gfx/tiles.ts` is how many metres the ground moves while the picture is taken, a ninetieth of a second. Tarmac, grass, kerbs, rails and boards read it. Averaging over a metre would take a hundred looks at a photo, so the photo is drawn out along the road instead (`drawnOut`). This is what phones have in place of the streaks that `post.ts` makes on a PC. It is nought for cameras that stand still.
- **The road is not flat for the camera.** `tarmac(s)` in `gfx/camera.ts` depends on the place and not on the time, so bumps come faster the faster you go. The physics doesn't know about it. "Camera shake" in the settings turns it down.
- **Wind** grows without an end, a wall close by throws it back, chopped up by its posts, and passing cars push a gust at you.
- No coloured edges and hardly a darker rim: those belong to the simulation, not to speed.

**Smoke** comes from heat (`client/rubber.ts`). Sliding warms the skin of a tyre, and only above a threshold it smokes. A clean start and braking with ABS never do. `tests/rubber.test.ts` holds that.

## Two ways to draw

The game has two graphics paths and one set of places, cars and people. `src/client/path.ts` decides once, while the page opens: the full path for PCs and laptops, the lean one for phones, tablets and PCs that run on "Low". Settings, Picture can force either, `?gfx=lean` and `?gfx=full` do it for one visit.

Both are WebGL 2. A phone's time doesn't go into the driver but into dots, corners and work that nobody sees, so that is where the lean path saves:

- **Light at the corners** (`gfx/lean.ts`). `simple()` swaps the shader of a standard material for a short one: sun, sky (six colours of the surroundings) and lamps are worked out where the corners are, and only shadow, picture and paint for each dot. What a surface adds of its own still finds its places in it. In rooms `dull()` does the same for everything that doesn't shine, except for large flat faces, whose corners are too far from the lamp.
- **One picture instead of many** (`gfx/film.ts`): one HDR target, a glow at a quarter of the size, one closing pass. The canvas has the size of the picture, and the phone stretches it.
- **Shadows.** Things that stand still are drawn into the shadow map every 24 metres, cars throw a flat shadow in one go (`Flat` in `gfx/spare.ts`).
- **The sky** is painted onto six sides once. Noise comes from a small random picture instead of being rolled for every dot.
- **Less at a time:** simpler cars in a race, simple tyre stacks and barriers from 30 to 50 metres on (`row` in `gfx/kartpark.ts`), things in small groups that can be left out (`scatter`), signs, crowd and numbers at half the size. A whole picture has 0.8 to 4.2 million dots at most, depending on the quality, so that a tablet or a slow PC with a large window doesn't paint three times as much as a phone.
- **Pace** (`engine.ts`). 60 pictures a second at most, also on a screen that could show 120. If the resolution falls and it still doesn't get faster, dots weren't the reason: then the resolution comes back and the phone goes to 30 even pictures. Menus and the room behind the open laptop are drawn less often (`lazy`), and so is a race behind the pause menu (`veil`, until `wake()`).

Measured on a pretend iPhone with a software renderer, before and after, on medium:

| | Milliseconds for a picture | Triangles |
| --- | --- | --- |
| Fernhallow Park, 21 GT cars | 672 → 250 | 897,000 → 141,000 |
| Port Vellamy, 21 Volts | 696 → 238 | 747,000 → 132,000 |
| The kart track | 783 → 231 | 788,000 → 90,000 |

Only the relation means something, the numbers themselves don't. A processor that paints is also bad at looking up pictures, which a graphics chip does on the side. So whatever saves pictures looks better in these numbers than it is, and whatever adds them looks worse: the ground on the full path takes longer here than it used to, although it asks for less.

**What is fetched, and when.** The title needs three cars. A PC then fetches the others while somebody watches it, a phone only when one is chosen, because that is two and a half megabytes. If something is missing on the way into a race, `fetched()` in `game/app.ts` says so and tries again. Another body, scenery or the cockpit stops nobody: then the race goes on with what is there.

**Before a race** most of the waiting is work that can be avoided or done side by side. `Session` puts everything in its place without drawing it, `prime()` then lets the graphics driver build all shaders at the same time, and only after that comes the first picture. Finished builds don't ask the driver whether each shader is all right, because every such question makes the page wait. The voices of the crowd are a recording that `node tools/crowd.ts` makes from vowels. Text on signs is measured once and then scaled (`fit` in `gfx/bits.ts`).

`npm test` checks that the lean shaders still fit the version of three.js (`tests/lean.test.ts`). To compare the two, open the same address with both values of `gfx`.

**Photographs.** Some things are built once, photographed by the graphics chip and thrown away (`gfx/photo.ts`). Nothing of that has to be downloaded:

- **The ground** (`gfx/tiles.ts`): 25,000 blades of grass, 5,000 stones and 9,000 grains of tarmac, seen from above. The photo says how a surface differs from its plain colour and how high it is, so one photo serves every circuit. It is looked at only where it shows: tarmac on the road, grass beside it, stones in the gravel, and none of them from 26 to 90 metres on, where nobody could tell. The full path turns the photo here and there so that it doesn't repeat, and takes a second look only where the two meet. The lean path looks once, without the filter for slanted views.
- **The street outside the bedroom** (`gfx/street.ts`, cars in `gfx/streetcar.ts`): houses, shops, the bus stop, the town behind. It is taken in three layers, and the window looks at each of them at its own distance, so they shift as you move. Rain bends the view, and now and then somebody drives past, photographed from five sides. It is done in pieces beside the running picture and kept for the same hour. `/dev.html?street=22&no=27&by=-3` shows it alone, `/dev.html?tiles=1.3` the ground.

## The phone in the bedroom

`src/client/game/phone.ts` is the shell: home screen, status bar, one screen at a time with a way back (`Ui`). `life.ts` has the conversations and decides who writes after a race, `social.ts` draws the feed, `apps.ts` the smaller things. The words are in `wall.ts` and `life.ts`, the rules of the feed (followers, who answers, the bet with Casimir) in `fame.ts`, which needs no browser: `tests/social.test.ts` posts forty times and checks that nobody repeats themselves. `/?dev=league&show=phone&app=feed&nights=12` opens it as it is after twelve races; `&tap=Post something` presses buttons.

## The laptop in the bedroom

`src/client/game/desk.ts` lays the interface over the laptop's screen in the 3D room and has one function for each page. The rules and words live apart from it and need no browser: `post.ts` (letters, who writes when, what the league pays), `paper.ts` (the paper), `attic.ts` (things and prices), `cash.ts` (the one account). A save keeps the league's pay (`career.purse`) and the sponsors' money (`career.pro.money`) apart, because saves from before must load. Nobody else has to know: whoever shows money or takes it uses `cash()`, `euro()` and `spend()`. `tests/desk.test.ts` plays 33 nights and checks that every letter arrives.

- **Laps.** While you drive alone, `LapLog` in `laps.ts` notes speed and pedals at 120 places round the circuit. Your best lap for each circuit and car is kept in `stats.laps`, 48 at most, about 600 bytes each. `Example` lets the AI at full skill drive three laps with the same physics, a few milliseconds per picture, and `compare()` finds the bends and what you lose in each.
- **Things** are built in `src/client/gfx/things.ts`, each with its place in the room and a place to look at it from. The product photos come from `node tools/thumbs.mjs <python>`.
- **Pictures behind "Tonight"** are taken by the game: `node tools/postcards.mjs <python>` drives all 66 combinations of circuit and car to the same spot and photographs them. Run it again when a circuit changes its looks. Both tools need the development server and a Python with Pillow.
- **To look at a page:** `/?dev=league&show=data` (or `news mail live attic tonight`), with `&nights=12&stage=2`, and `&tap=Emil|trolley` to press buttons. `show=room` is the room with everything in it, `show=thing&id=fish` one of the things.
- **On a phone** the laptop has five entries: Tonight, League, Phone, Mail and More. Everything else stands behind the last one, and `l.back` finds the way from there.

## The menus

`src/client/game/menu.ts` has every page of the main menu. `PAGES` says what a page is called and where Back leads, and `pages` inside `mainMenu()` says what is on it. One layer stays open and only its list changes, so the car behind it never blinks. A choice that leaves the menu is a `Go`, and one line at the end of the loop says what it starts. Whoever comes back lands on the page they left, with the finger on what they chose there.

- **Career** is a page of the menu like the others. What stands on it depends on the story and comes from `around()`. If that is only one thing, Play starts it at once.
- **You** (`identity.ts`) is behind the face in the corner: the licence as a card, and the ways to licence, profile, career and settings. `you()` in `menu.ts` opens what was chosen and comes back to the page.
- **Online** (`online.ts`) begins at the place the menu asked for (`Place`): `private`, `public`, `ranked`, or `licence` from the laptop.
- **Choosing a race** is one page, `choose()`, for a race of your own, time attack, split screen and a lobby.
- **While the menu is open** the career from another device may move in (`cloud.home`). The online pages belong to it, everything where somebody drives does not (`NEAR`).

**Time attack** (`attack.ts`) is a practice session with `RunOptions.attack`. The lap to beat comes from `record()` in `laps.ts`: the driver's own list of laps, or the older list of times, which knows no rain. `passing()` turns the 120 places of a kept lap into the time at every ten metres, and the display compares you with that from the first metre on. The hologram drives an ideal line in that time (`SessionOptions.target`), and `Session.chase()` makes it faster when you were. A circuit of your own forgets its laps when its shape changes (`forget()`, called by `store()` in `builder.ts`).

## Things you do by hand

- **Sets.** Everything away from the desk is a `Stage` (`src/client/gfx/stage.ts`): its own scene, light and camera, the same picture pipeline. A shot can say how many metres have to fit across the picture (`wide`); on a narrow screen the lens gets wider first, then the camera steps back. `drawers.ts`, `cables.ts`, `bins.ts` and `fair.ts` build one each. What happens in them is in `src/client/game/chores.ts`, which also has the race clock.
- **Pins.** Objects in a 3D picture get real buttons that follow them on the screen (`src/client/ui/pins.ts`). So a mouse, a finger, the keyboard, a controller and a screen reader all work without extra code.
- **The cans** (`gfx/cans.ts`) are rigid bodies with eight contact points and no drawing, so that `tests/fair.test.ts` can throw at them. A can sleeps until something hits it or what it stands on is gone.
- **The room** (`game/around.ts`): four views and the marks in them, `lieDown()` for the bed, and `idle()`, which counts the seconds since anybody touched anything. The hand is made by `tools/people/palm.py`, open and closed round a ball, and goes from one to the other in the vertex shader.
- **The rig** (`gfx/simrig.ts`): every part is modelled where it sits once it is mounted, and has a handle, a place on the floor and a way of lying there. `k` runs from the floor to the rig. `gfx/crate.ts` is the box whose walls fall open, `gfx/helm.ts` the helmet from inside, which hangs in front of the room's camera. The wheel is `wheelModel()` from `gfx/inside.ts`, the one from the cockpit. `src/client/kit.ts` has the manual, the later parts and what needs what, without the browser (`tests/kit.test.ts`); `game/rig.ts` the delivery, `board()` before every session and `wake()` after it. `career.kit` is what is mounted, `career.parcels` what waits in a box.
- **What the rig does in a race** is in `Rig.feel` (`gfx/camera.ts`), `audio.fans`, `audio.shaker` and `Slot.shaker`. It only touches picture, sound and rumble, never the car, and moves the eye by less than a hand's width (`tests/feel.test.ts`). `Session` switches everything on when `real` is set.
- **The road** is a track like any other (`src/sim/road.ts`), built by `buildWorld` with `lonely`: no stands, lamps or boards, and a function that shapes the land. `gfx/roadside.ts` has the lake, the hut, the street and the headlights, `game/road.ts` the drive.
- **To look at them:** `/?dev=league&show=chore&id=searchDrawers` (or `plugCables sortBins throwCans`), `show=around&side=2`, `show=room&v=lie&ball=1.3&still`, `show=road&from=700`, `show=rig&do=delivery` (or `late board wake shaker wheel:gt`), `show=room&v=rig&kit=all&lamp`. `HOUR=23` before `node tools/shot.mjs` makes it night. `node tools/play.mjs <folder> chores`, `room`, `rig` and `road` play them to the end.

## Phones and tablets

- `src/client/ui/touch.ts` lays the controls over the race display and writes to `finger` in `input.ts`. From there on, touch is a device like any other, so physics and server see no difference. `ui/thumb.ts` and `tilt.ts` hold the arithmetic, tested in `tests/touch.test.ts`.
- **Turning the phone** (`tilt.ts`). `heldAs` makes "up" as the picture sees it out of the browser's angles, `turnFrom` says how far that is from straight ahead, `bend` turns it into steering. Once a phone has spoken, silence only means that nothing has changed: Android reports an angle when it is a tenth of a degree off the last one. `Middle` learns straight ahead from a phone that is held still: `Session.lean()` calls it as long as there is nothing to steer, before a start and in a pause. The same function rolls the camera against the phone. A phone that lies flat hardly shows gravity its turning, so `turnFrom` stops dividing by the little that is left and counts how far one side dips. A person simulated in the tests (looks down the road, reacts after 0.16 s, trembles by a degree) stays within about a metre of the line at Fernhallow Park and Monza however the phone is held. Before, 8 degrees askew cost them 18 of 55 seconds on the grass at Monza.
- **One tap** (`Latch` in `ui/thumb.ts`) keeps a power on that works for as long as a button is held. The race only ever sees a held button, on both ends of the line.
- Alone at the wheel, the device you touched last drives. Connecting a controller to a phone swaps the display at once.
- `src/client/pads.ts` decides what is a controller and what a wheel: by name first, then by shape. Two sticks and 10 to 20 buttons are a controller, even without a name, which is common on Windows. In menus a stick counts only after it has been seen at rest, because other devices can pass for a controller there and hold an axis at its end.
- `device.ts` asks for full screen, a sideways picture and a screen that stays on. Each is refused somewhere, and nothing depends on it. iPhones ask before giving tilt data, and only after a tap.
- Quality (`engine.ts`) starts at low or medium on touch devices, on the lean path (see "Two ways to draw"). If the frame rate stays low at the smallest resolution for 8 seconds, quality drops a step there. The rules are in `steady.ts` and are tested without a browser. Resolution is only given up below 60 pictures a second: before, a PC with a screen for 144 lost resolution and then quality during a race because it did not reach 144. A size that has failed is tried again less and less often, because every change of size is a jolt.
- **A PC keeps the quality its driver chose**, however slow it is, and says once what can be done (`engine.onHeavy`). Lower quality also switched the shadows off, and then every surface was built anew in the middle of the race. `chip.ts` names the graphics chip under Settings, Picture. Browsers on laptops with two chips often take the small one, and only the computer's own settings change that.
- What grows with a race: the replay is kept in pieces of one minute, so the browser has less to go through when it tidies up, and only new tyre marks are sent to the graphics chip.
- **A layout of its own.** `device.ts` gives the page the class `small` when the shorter side has less than 520 units, and `upright` when it is held upright; `tiny` is the smallest phone held sideways, 620 units wide or less. `ui/phone.css` has the layouts for both, and `ui/style.css` stays what it is for a desk. Where a page needs other content and not only another shape, the code asks `small()`: the laptop (`desk.ts`), the choice of a race (`menu.ts`) and the page for ranked races (`online.ts`).
- **The race display** writes to the page thirty times a second instead of sixty, and only what has changed. The board and the map of the whole lap are filled in while they are open. `ui/map.ts` draws both maps, `ui/ahead.ts` knows the corners of a lap and which one is next (tested in `tests/ahead.test.ts`). The road ahead is drawn 18 times a second on a phone and 30 times elsewhere, at about a tenth of a millisecond each. Tap your position to open them. Looking back and the camera have buttons of their own.
- **Overtaking on the board** (`ui/swap.ts`): the rows belong to the places, and only what is written in them changes. `trade()` notes where every car stood, lets the new names be written and has each row glide from the old spot to the new one, with `Element.animate` and nothing left behind. Who gains goes over the other in green, who loses goes underneath in red. With *Calm the light* only the colour comes. The board of the broadcast and the two lines on a phone use the same (`tests/swap.test.ts`).
- **From page to page** (`ui/sweep.ts`): `layer()` calls `enter()` and `leave()`, the main menu `turn()`, and a click on a tab `tab()`. Only layers whose class is in `PAGE` take part. `heading()` hears of every press which way it goes. All of it are animations the page itself knows nothing about (`Element.animate`, transform and opacity only): they leave no style behind, and without them everything is where it belongs.
- **Car data** (`ui/cardata.ts`): `CarData` is what the action `data` opens (Tab, F3, the left stick pressed, `.t-car` under thumbs). It stands above the speed. Where that leaves no room below the lap times, because the window is low or the display is set large, it lies flat at the top as in split screen (`cd-flat`). What the race has to say lies over it. The car in it is the real one from above (`gfx/plan.ts`): `sketch()` takes the model a car wears, with its paint, its number and its dents, and draws it once into a small picture of its own, in the light of a studio. It is read back without holding up the race and says for every dot which part of the car it belongs to, so `painted()` can turn the part that is hurt yellow or red. After a hit it is drawn again. Wheels, brakes, engine and driver are drawn over it where the class has them; the front wheels turn with the steering. `wearColour()` colours the wheels there and in the small car of the race display. The simulation knows no brake temperature, so `Brakes` works one out for the display: what the brakes take out of the car goes into four discs, and the air takes it out again. It runs on race time and stands still in a pause. Nothing of it goes back into the physics or to the server (`tests/cardata.test.ts`).
- The back gesture means "back" in a menu and "pause" in a race.
- **On the home screen of an iPhone, held upright,** the page starts behind the status bar, but the height it is told leaves the bar out: the bottom of the screen stays empty for as much as the bar is high. The block after `:root` in `style.css` makes the page that much taller and moves everything 22 points down, away from the edge that the system blurs, and `device.ts` watches the box of the page, because no `resize` may come. No browser on a desk does any of this, so changes there need a look on a real iPhone.
- `public/manifest.webmanifest` and `public/sw.js` let the built game go on the home screen and start without a connection. The page is asked for first, files with a hash in the name come from the copy, and copies of older builds are deleted. `node tools/icons.mjs` draws the icons from the logo, also the one of the iPhone app. The single-file build has none of this.

## A steering wheel that pulls (`src/client/wheel/`)

A page may speak to a wheel in Chrome and Edge on a computer (WebHID), and nowhere else. Nobody who built this owns a wheel: everything here is tested against pretend ones (`tests/fake/`) that were written from the same sources as the code. What only a real one can answer is in [roadmap.md](roadmap.md).

- **`force.ts`** finds the wheel, opens it, feeds it and watches over it. `ask()` needs a press and shows the browser's list. `wake()` needs none: it opens a wheel that was allowed before, when the page loads, when a wheel is plugged in and whenever somebody drives off.
- **Three languages.** `logitech.ts` is the old one (Driving Force GT and Pro, G25, G27, G29, the PlayStation G923), `hidpp.ts` the newer one (G920, G923 for Xbox), `pid.ts` the USB standard that most strong wheels speak. That one finds everything in the reports the wheel describes, because no two makers lay them out alike, and Chrome on Windows describes them with less than elsewhere. A new language is an object with `fits` and `speak` (`hid.ts`) in the list in `around()`. Fanatec and Thrustmaster have languages of their own, which nobody has written yet. The numbers come from the Linux drivers and SDL, as facts: no code was taken over.
- **The sign.** Above 0 turns the rim clockwise, everywhere. The three languages turn it over themselves where a wheel wants it the other way. A wrong sign makes a rim run away, so the test page finds it out. On the road, before the test, `Rim` notices a rim that runs off exactly against its orders: then it gets no force until the test is done (`astray`).
- **`pull.ts`** is what the rim feels: `ffb` from the physics, evened out between the cars, softer at the limit of the wheel, lighter when the front tyres slide, and kerbs, grass, hits and the road on top. A force is about 70 ms old, and one picture more, before it moves the rim, and that alone sets a wheel swinging that nobody holds. So the pull is worked out for the place where the rim will be by then, and `Rim` takes the pull back when it swings all the same, and gives it back to hands that hold it. A strong wheel (20 Nm) that nobody holds can still swing hard for a second or two, and by about ten degrees for longer. `tests/wheel-pull.test.ts` lets rims of several strengths go on a straight. **Whoever changes the formula has to run it**: the one before this swung from lock to lock, and nobody knew, because no wheel ever got it.
- **Safety.** A force lives only as long as somebody asks for it, 150 ms (`GUARD`). "Off" overtakes everything that still waits. After every rest the force fades in over a second, and it grows no faster than a hand can follow (`PACE`, `BAND`). A wheel that hasn't passed the test gets a quarter of its strength at most (`LOW`), and one that is felt at the first steps of the test is a strong one and begins with 35 per cent (`begins`). It goes off when the page is hidden, loses the focus or closes, and while a menu is open, somebody else drives or an online race waits for the server (`handsOff` in `session.ts`). If the page itself hangs, only the wheel can let go: G920, G923 for Xbox and the USB standard get forces that end by themselves after half a second at most. The old Logitechs know nothing like it.
- **`game/wheelforce.ts`** has the line in Settings, the test and the one hint. Whether a wheel has passed the test and which way it turns is in `srl.wheel` in this browser, by maker and product. It belongs to the thing on the desk, so it is no part of the save.
- `node tools/wheel.mjs <folder> [scene…]` plays all of it with a pretend G29 whose rim turns when it gets a force.

**The road under it** (`ground.ts`). The patches one sees on the road are paint, thrown by dice in the shader of `gfx/world.ts`. `patch()` throws the same dice with the precision of a graphics chip, so a hand feels an edge exactly where the eye sees it. If that line of the shader changes, `tests/wheel-ground.test.ts` turns red. `Ground` follows each of the four wheels from edge to edge and gives a knock and a fine grain. `roughness()` says how rough a circuit is, from what the track says about itself: the Nordschleife is 1, Monaco 0.86, Bathurst 0.49, Silverstone 0.08. Wheels and controllers feel it, the physics knows nothing about it, and no lap time depends on it.

## Working on it

Before a commit: `npm run typecheck`, `npm test`, `npm run build`. After changes to physics, cars or built-in circuits: `npm run reflaps`, then check `npm run bench`. After changes to physics or cars also `npm run figures`: the table in `src/sim/figures.ts` is what the data sheet in the game shows, and it is driven, not claimed.

`node tools/play.mjs <folder> <script>` plays the real game in a browser and saves pictures. Scripts: `menus circuits driver opening school first race attack league retire pause pit builder copy split ending wet online smoke pad life desk room chores road you labs bug finished pro finale skip ranked licence rig chip`. `node tools/phone.mjs <folder> <script>` does the same with real touch events on a pretend iPhone, Pixel or iPad (`DEV=pixel`, `UP=1` for upright, `DEV=se` for the smallest screen there is), and lists buttons that are too small, stick out at the side or lie below the edge where no scrolling brings them up. Scripts: `menus race thumbs guest school first night builder circuits data you labs licence rig online pro`. `thumbs` tries every way of steering by touch on both sides and says which buttons cover each other. `URL=http://localhost:8787/` plays another address, for example a finished build; there nothing drives by itself, so `menus`, `smoke` and `finished` are the ones to use. Where there is no graphics chip the scripts paint 60 percent of the width and height (`DOTS=1` for all of it). In development, `?menu` skips the title, `?bot` drives for you and `?speed=4` speeds up time.

`node tools/leaks.mjs` drives several races in a row and says whether one of them left shapes or pictures on the graphics chip. What a scene builds has to be disposed of by name: a texture made by `PMREMGenerator` goes with its target (`blurred` in `gfx/env.ts`), a lamp with its shadow picture, a skeleton with its bones, and a room through `clearOut` in `gfx/bits.ts`.

**When the graphics chip is gone.** A phone may take it away from a game that lies in the background. Three.js then sends over again whatever came from the page, but pictures that the chip painted itself exist nowhere else: reflections, the sky of a phone, the ground from close up, the street outside the window. Whoever paints one leaves word with `again()` in `gfx/photo.ts` how that is done, and `repaint()` goes through the list when the chip is back. Anything new that is painted once needs that too. `engine.away()` pauses a race when the page is put away or the picture is gone. If nobody brings it back within a few seconds, the game says so and offers to load again. `node tools/play.mjs <folder> chip` takes the chip away in the menu, at the desk and in a race (`GFX=lean` for the way of a phone).

`cssMinify` is off on purpose: the minifier writes `font-stretch` percentages into `font`, and browsers then drop the whole rule.
