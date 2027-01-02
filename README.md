# SRL: Simulated Racing League

You are lying in bed, scrolling. An advert offers 21 seats in a simulation. You enter the draw, and you get in.

SRL is a racing game with a story. You climb the series, from stock cars to prototypes, against drivers who get better as you do. The Steward runs the league. It sees everything you do on track, and it remembers.

It runs in the browser (Chrome, Edge, Firefox or Safari with WebGL 2). There is no install for players.

## Start it

You need Node 22.13 or newer.

```
npm install
npm start
```

Then open http://localhost:8787. That one command builds the game and starts the server, so online play works too. Friends on the same network can open `http://<your computer's address>:8787`.

| Command | What it does |
| --- | --- |
| `npm run dev` | The game with live reload on port 5173. Run `npm run server` next to it for online play. |
| `npm test` | All tests (about three minutes) |
| `npm run build:single` | The whole game in one HTML file, `dist-single/index.html`, without online play |
| `npm run build:page` | The same with voices and models in files beside it, `dist-page/`: opens sooner, and fits where a file may not be larger than 32 MB |
| `npm run deploy -- user@server` | Puts the game on your own Linux server over SSH, or updates it there |
| `npm run build:app` | The files for the iPhone app, see [docs/apps.md](docs/apps.md) |
| `npm run hostcheck -- <address>` | Tries a running server from outside: page, files, accounts, one race |
| `npm run reflaps` | Measures the reference laps again. Needed after any change to physics, cars or built-in circuits. |
| `npm run figures` | Measures power, acceleration, top speed and braking of every car again, for the data sheet in the game. Needed after any change to physics or cars. |
| `npm run bench` | Lap times, braking distances and race statistics for every car |
| `npm run feel` | How calm every car is with a keyboard: spins, swing-back, line under power |
| `npm run aids` | What each driving aid does and costs, for every car |

## What is in it

- **The opening:** a film you drive the middle of yourself. A Sunday in front of an old television, the last two laps of Tilda Marlow, a hospital, three newspapers. The career begins with it, and it can be skipped.
- **Karting:** nine lessons at a small kart track, from the first metre to catching a slide, with a teacher who shows it first if you like. You say who you are here, and it can be skipped.
- **Career:** the first night, qualifying against a hologram, six series with eight leagues each, eight to ten nights a season, on the league's own circuits and on real ones that suit the cars. The top three of 21 go up, and seven more get a last race for it. It has an ending, and a family downstairs that knows nothing about any of it. A player has one career, one licence, one profile and one set of settings, all on one page.
- **The rig:** it comes in a box, you put it together by hand, and its helmet is the door into every race. Each series brings a new wheel, and parts for it can be bought with what you earn.
- **A life around it:** a phone and a laptop that work, letters, a local paper, things for your room, chores while the race clock runs, a fair, a tennis ball, and a road that is on no map.
- **After the ending:** professional seasons in real cars, with sponsors you choose, their names on the car and their wishes to meet.
- **Six series, seven cars**, each with its own trick: slingshot, push, redline, DRS, override, surge, hybrid. The Volt and the Prototype drive with the figures of the fastest real cars of their kind. (If you want to know what comes after them, play, or read the design notes.)
- **Guest cars** outside the classes, for races of your own and lobbies among friends. The first one is a wide wedge from the eighties with twelve cylinders.
- **52 circuits:** nine of the league's own, and 43 from the real world with their hills, houses and trees, all with crowds on the banks, marshals with flags, campsites and a sky with something in it: 26 race tracks from Le Mans to Kyalami, nine street circuits, two ovals and six speedways with a road course inside. Each one by day, at dusk, at night, at dawn or in the rain. Hills you can feel, kerbs in the colours of the place, and braking boards that light up when it rains. Plus the ones you build.
- **A horizon:** fields, woods, villages and real mountains up to 36 kilometres away, under clouds that were worked out as volumes.
- **Pit stops** in which every broken part is taken off and replaced in front of your eyes.
- **Track builder** with hills, kerbs, banking, width, checks, test drives and share codes.
- **The SRL racing licence:** three tests for every class of car, a letter that grows with clean races, and points for hitting people. A card with your face on it.
- **Your career online:** the licence is also an account. Driver, career, settings and tracks are saved with it, and every device you sign in on has them.
- **Time attack** against the best lap you have ever driven there, with a hologram that drives it.
- **Ranked:** six tiers per series, five placement races. The licence opens it, and its letter says how high you can go.
- **Online:** private lobbies with a code, public races, events with spectators and a results export.
- **A map that looks ahead:** the next stretch of road, turned the way you drive, with the next corner announced in metres.
- **Split screen** for two.
- **Input:** keyboard, controllers, wheels with separate pedals and shifters. Settings has a guide that maps any wheel. Many wheels pull back in Chrome and Edge, and rough roads can be felt.
- **A save you can take along** to another browser, device or address, as a file or as text.
- **Phones and tablets:** steer with a thumb, by turning the phone or with arrows. Pedals with pressure, an interface of their own for both ways of holding them, graphics that need about a third of the work, home-screen install, starts without a connection.

## Read more

- [docs/design.md](docs/design.md): the story, the look, the rules of the career
- [docs/technical.md](docs/technical.md): how the code is laid out, physics, crashes, online play
- [docs/working-together.md](docs/working-together.md): the rules for two people and two Claudes
- [docs/hosting.md](docs/hosting.md): putting the game on Cloudflare or on your own server, and running an event
- [docs/roadmap.md](docs/roadmap.md): what is missing and what comes next
- [docs/apps.md](docs/apps.md): how the game could become an iPhone app and a Windows program, and what comes first
- [CREDITS.md](CREDITS.md): everything that was not made for this game
