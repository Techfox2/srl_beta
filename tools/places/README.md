# Real circuits from open map data

These scripts turn open maps into the circuits in `src/sim/real.data.ts` and the scenery in `src/client/assets/places/`. The game does not need them; they are here so that a circuit can be corrected or a new one added.

```sh
cd tools/places
python3 -m venv venv && venv/bin/pip install -r requirements.txt
sh all.sh                  # everything, about five minutes the first time
sh all.sh monaco pau       # only these
```

Without changes you get the circuits that are in the repository, as long as the map release in `overture.py` is still online. Heights can move by a few centimetres, in places by two or three decimetres, when the cars have changed since: the height fit goes by their speed.

## What happens

| Step | Does |
| --- | --- |
| `lines.py` | Joins the pieces of road in `ways.json.gz` to one closed line per circuit, in racing direction, from the start line. `python lines.py picture.png` draws them all. |
| `make.py` | Makes a road out of the line: smooth curves, room between neighbouring parts, square street corners rounded, banking, bridges. Then the heights: from the terrain model, with the local relief made stronger, because a camera behind a car flattens everything, and so that no crest or dip is worse than the speed there allows. `conf.py` has the strength for each circuit (`gain`, `ride`), heights that are known better than the model has them (`known`), and `zero.json` the height each map calls zero. |
| `export.py` | Writes `src/sim/real.data.ts`. |
| `game.ts` | Asks the game how fast its cars are at each point (the height fit needs it) and where road, barriers and garages are (scenery keeps clear of them). |
| `overture.py` | Reads buildings, water, woods and fields around each circuit from the Overture map, a few map tiles at a time. |
| `place.py` | Packs what can be seen from the road into one small file per place, and a picture to check it by into `out/place`. |
| `wide.py` | Writes the mountains on the horizon of every place, 5 to 36 km away, into `src/client/assets/scenery/horizon.webp` and `src/client/gfx/horizon.data.ts`. Run it again after adding a circuit. |

`cache/` and `out/` are not kept in git.

## Adding a circuit

1. Find it on openstreetmap.org. Most circuits are a relation of type "circuit" or "route"; its number is in the address bar. Then `python planet.py mycircuit=1234567`.
2. Add it to `C` in `conf.py` (which pieces, direction, start line, official length), then look at `python lines.py out.png mycircuit`. If the pieces do not form one ring, leave some out with `skip` or name the way with `via`. A lap over public roads, like Le Mans, needs a group instead of a relation: `python planet.py 9101=w123,w456`.
3. Add it to `K` (width, room to the barrier, run-off, time of day, setting) and to `P` (how high houses usually are, sea or no sea).
4. `sh all.sh mycircuit`, then the game's own checks: `npm test`, `npm run bench -- grid gt@mycircuit`.
5. Put it in a group and give it a country in `src/client/game/circuits.ts`.

Name it after the place. Circuit companies, events and sponsors own their names.

## Whose data it is

The lines come from OpenStreetMap, © OpenStreetMap contributors, under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). `ways.json.gz`, `real.data.ts` and the files in `places/` are databases derived from it, so the same licence covers them: whoever gets the game may ask for them, and changed versions have to stay under it. The rest of the game is not affected. Every source, with buildings, heights and land cover, is listed in `CREDITS.md`.
