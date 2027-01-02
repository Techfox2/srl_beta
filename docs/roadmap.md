# Roadmap

## Needs a real test first

These parts were built without the hardware to check them.

- Frame rate on real graphics cards, and the automatic quality setting
- Phones and tablets. Touch, layout and offline start were checked on pretend devices in a desktop browser. The lean graphics path needs about a third of the work there, but frame rate, heat, tilt steering, vibration and full screen need real ones.
- Wheels, pedals and force feedback. Browsers only pass simple forces to a wheel, and some pass none.
- Controllers. The whole game was played with pretend ones; real sticks, triggers and vibration are still to be felt.
- How the engines, music and voices sound on speakers and headphones. The voices were chosen by measurement and by a speech recogniser, not by ear.
- How the leaning, pulling views of the finished rig feel to a stomach after an hour. One switch turns them off.
- Online races over the real internet, with a full grid of people
- Hosting. The game runs on a real Cloudflare account, and a race with two pretend players over the internet went well. The server script ran on a fresh Ubuntu 24.04. Building from GitHub, a rented server, Debian and ARM are still to come.
- Kerb colours and run-off beside the real circuits. Only Francorchamps was compared with photos. São Paulo, Concord and Zandvoort follow descriptions, most others have the usual red and white, and the run-off of the fifteen newest race tracks was worked out from the speed at each corner.
- The ten places of the last series and the new grass on real graphics hardware. They were only seen in a slow software renderer, and the lean path for phones has more to draw there than on other circuits.
- The new light, sky and distance on real phones and PCs. They were judged by pictures from a slow software renderer, where they cost about a tenth more than before.
- The real circuits as the people who know them see them. Layout and heights come from open map data, and nobody has driven them against a video yet.
- The film before the career: whether faces, light and the crash hold up on a big screen, and whether two laps of overtaking feel right in a person's hands. It was only seen in a slow software renderer.
- Rivals that fight each other: how it feels to be in the middle of it for twenty laps, on every level. The number of overtakings was counted, the fun wasn't.
- Long races on a PC with two graphics chips, and online races for everybody who isn't the host. The causes that could be measured are gone, but nobody has driven an hour on such a machine since.
- Balance: how hard each series feels to a person, and whether the marks of the licence tests are fair. They were set with robots, one of them with a slow and clumsy keyboard.

## Next

- Landmarks beside the real circuits that aren't houses, such as the big wheels in Singapore and Las Vegas
- Clubs and seasons for ranked play, built on the existing rating
- Codes for lost passwords by e-mail: built, but it needs a domain of our own to send from
- A browser for tracks other players share
- German texts and voices

## Ideas from playing the opening

The owner played the career from the first scene on 30 December 2026 and said these things on the way. They are not built yet. The story and the look are for both owners to decide.

- **People like cartoon figures everywhere.** The five people of the film got that look first. The twelve drivers' faces, Arno, Mika, the pit crew, the stands and Tilda's portrait in the paper are still the realistic ones.
- **The third newspaper** could say more than who gets seat 21: who else is in, what TFX Labs wants, what the old league thinks of it.
- **A narrator for the papers.** Today the commentator reads two or three sentences for each page. Somebody could read the whole article.
- **The land round Spielberg looks edgy,** with too many hard corners. It needs a picture of the spot: the hills, the edge of the road, or the kerbs.
- **A line under the wheels** when the car is seen from the side, where they touch the ground. It belongs to the shadow under the car in `gfx/fx.ts`, and the branch `srl_beta_Timo` changes that file, also to make the car sit firmer. Look again once it is merged.
- **The main menu stuttered** on the owner's computer. What could be measured is gone: shaders, sounds and the photograph in the corner were made while the camera was already flying to the car, and the longest picture took more than a second. It was only measured in a software renderer, so it has to be looked at again on that computer. If it still isn't smooth there, these are next, all in files the branch `srl_beta_Timo` changes too:
  - `steady.ts`, `step()`: a computer that is only just too slow (18 to 20 ms for a picture at 60 Hz) misses a few refreshes every second for good, because resolution is only given up when more than three pictures in ten are late.
  - `engine.ts`, `resize()`: on a PC nothing limits the dots of the menu, which asks for more of them than a race. At 4K and 150 per cent that is about eight million.
  - `fx.ts`: smoke and sparks are sent to the chip with every picture, also when there are none. In the menu they are hidden now, in a race they are not.

Found on the way, in files the branch `srl_beta_Timo` changes too. They wait until it is in `main`:

- `session.ts`, `frame()`: a slot whose car has an AI in it (`race.ai[p.car]`) should read into `SPARE`. Otherwise an untouched controller overrules the AI. The film gets round it with `hold`.
- `session.ts`, `prime()`: it should prepare the seat although the car is still coming down the beam. Then `openSeated()` in `play.ts` can go.
- `session.ts`, `aboard()`: in split screen the second player's cockpit has no dashboard and no wheel, because `beat` is one counter for both and the shadow of the second one is never painted.
- `school.ts`, `lessons()`: the yard and the cones are built after the curtain has opened. They belong into `furnish` of `openSession`.
- `style.css`: the keyframes `adrift` and `adrift2` aren't used any more.

## Later

- An iPhone app, and a Windows program with full force feedback. [docs/apps.md](apps.md) compares the ways to get there and says what comes first.
- More stories from the same world, together with the book idea
