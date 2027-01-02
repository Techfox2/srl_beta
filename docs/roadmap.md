# Roadmap

## Needs a real test first

These parts were built without the hardware to check them.

- Frame rate on real graphics cards, and the automatic quality setting
- Phones and tablets. Touch, layout and offline start were checked on pretend devices in a desktop browser. The lean graphics path needs about a third of the work there, but frame rate, heat, tilt steering, vibration and full screen need real ones.
- Wheels, pedals and force feedback. All of it was built against pretend wheels. [What to try](#a-wheel-that-pulls-and-a-road-one-can-feel) is below.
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

## A wheel that pulls, and a road one can feel

The owner drove with a steering wheel and with a controller on 30 December 2026: no resistance on the wheel at all, and roads that feel too smooth on both. Since 31 December the game can move wheels, and the patches on the road can be felt. How it works is in [technical.md](technical.md#a-steering-wheel-that-pulls-srcclientwheel). **No real wheel has been near it yet.**

**What somebody with a wheel should try,** hands loose, thumbs out, the strength low in the wheel's own software:

1. Settings, Controls, Wheel and pedals: does "Let the wheel pull" find it, and does the test go through? Which wheel, which browser?
2. Did it have to turn the direction round? Then the sign is wrong for that wheel, and the makers should know which one it is.
3. A long bend at a steady speed: does the pull stay even? A slow pulsing, two or three times a second, means that the wheel doesn't renew its force the way we think (`FUSE` in `hidpp.ts` and `pid.ts`).
4. Let go on a straight, gently at first: does the rim come to rest in a second or two?
5. The pause menu, another tab, closing the page: is it still at once?
6. Reload the page and drive off: does it pull again by itself?
7. Is it too strong, too weak, too nervous? The numbers are in `PULL` in `pull.ts`.

**What is still missing:**

- **Fanatec and Thrustmaster.** Each has a language of its own, and each needs somebody who owns one. [webhid-wheels](https://github.com/librecorsa/webhid-wheels) has some of them, but it would be a new dependency with a credit that players can see, so both owners have to want it.
- **All other wheels, and all other browsers:** the Windows program, see [apps.md](apps.md).
- **The old Logitechs** hold their last force if the page hangs. They know no force that ends by itself.
- **The picture, the camera and the sound** don't ask `ground.ts` yet. The shader throws the same dice, but a graphics chip that rounds differently could show about one patch in ten somewhere else. A small texture filled by `patch()` would end that. `gfx/world.ts` and `session.ts` are changed by the branch `srl_beta_Timo` too, so it waits until that is in `main`.
- **The bumps for real:** a few millimetres high in `sim/`, so that the springs work and the tyres lose load. That changes every lap time, the rivals and the online game (`npm run reflaps`, `PROTOCOL`), so both owners have to want it.

## Next for beginners, and one look for everybody

The owner played the opening again on 30 December 2026, after the update of that day, and wants these four things. They are written down and not built. The way into the game, the story and the look are for both owners to decide.

- **The lesson with Gus is over too fast.** One push of the stick past a quarter counts as "steer", and "go" and "slow down" are ticked off in the same way, even while he is still speaking. Somebody new has not learned anything by then. It needs another way to say "I have got it".
  - Where: the three cards in `race()` in `game/opening.ts` (steer 0.25, throttle 0.4, brake 0.35, each on for a single moment, or 14 seconds without anything).
  - A suggestion: hold each one for about a second while the card fills up, steer to both sides, see the wheels or the pedals answer, and only go on with a button once all three are done. Whoever knows how to drive can still skip it.
- **Overtaking Henrik Vale may be too hard for a beginner.** The owner managed it, with ten to fifteen hours in the game.
  - Where: `lead()` in `game/opening.ts`. He is 1.15 seconds ahead at first, 0.4 after 70 seconds, and lets her past after 95, but his skill has a floor (-4.6). Somebody slow enough never gets to him, and after about three minutes Tilda drives to the end by herself.
  - A suggestion: let him wait for whoever is far behind or has been put back on the road, and try it with the slow and clumsy keyboard that the licence tests use. It needs somebody who has never played.
- **A straight way in.** Whoever starts the game with nothing saved goes into the opening at once, then through the karting, and only then the rest of the menu opens: multiplayer, time attack, races, the track builder.
  - Where: `game/menu.ts` (the branch `srl_beta_Timo` changes it too), and `career()` in `game/story.ts`, which already knows `opening` and `school`.
  - To decide: does it open after the karting or after the first night? What about somebody who skips the film and the lessons?
  - These must not be locked out: old saves, an account from another device, a friend who comes with a code for a lobby, and Settings.
- **The cartoon look for everybody in the game,** not only for the five people of the film. The owner likes them and wants them in the newspaper (Tilda's portrait) and where you choose your own driver first, then everywhere: Arno and Mika, the feed, the messages, the licence, the pit crew, the stands.
  - Where: `gfx/people.ts` and `gfx/portrait.ts` show all of them except the film's, which come from `gfx/cast.ts` and `tools/people/toon.py`.
  - A driver is put together from twelve faces, sixteen hair styles, eyes, skin and build, and these numbers are in every save. They have to go on meaning the same person as nearly as possible.

## Ideas from playing the opening

The owner played the career from the first scene on 30 December 2026 and said these things on the way. They are not built yet. The story and the look are for both owners to decide.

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
