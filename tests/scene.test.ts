import { expect, it } from "vitest";
import { browser, chapter, moment } from "../src/client/scene.ts";
import { newCareer } from "../src/client/store.ts";
import { note, short, troubles } from "../src/client/trouble.ts";
import { getTrack } from "../src/sim/catalog.ts";
import { Race } from "../src/sim/race.ts";
import { DT } from "../src/sim/vehicle.ts";

it("a report says where the race stood", () => {
  const t = getTrack("fernhallow-park"), r = new Race(t, { car: "gt", laps: 3, seed: 7, mode: "race", damage: 0, wet: true, rolling: false, steward: true }, [0, 1].map((i) => ({ id: `d${i}`, name: `Driver ${i}`, num: i + 1, look: i, ai: { skill: 0.9 } })) as never);
  expect(moment(r, 1)).toMatch(/^Fernhallow Park, gt, race, wet, seed 7, on the grid, lap 1 of 3, place 2, metre \d+ of \d+, 0 km\/h$/); r.start(); for (let i = 0; i < 20 / DT; i++) r.step();
  expect(moment(r, 0)).toMatch(/^Fernhallow Park, gt, race, wet, seed 7, lap 1 of 3, place [12], metre \d+ of \d+, \d+ km\/h, \d+ s in$/); r.remote = true; expect(moment(r, -1)).toMatch(/^Fernhallow Park, gt, race, wet, online, watching, \d+ s in$/);
});
it("a report says how far the career is", () => { const c = newCareer(); expect(chapter(c)).toBe("no career yet"); expect(chapter({ ...c, begun: true, stage: 2, league: 3, round: 1 })).toBe("career 3/3/2"); });
it("browsers that claim to be each other are told apart", () => {
  const like = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36", iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
  expect(browser(like)).toBe("Chrome 150, Windows"); expect(browser(`${like} Edg/150.0.0.0`)).toBe("Edge 150, Windows"); expect(browser(`${iphone} Version/26.1 Mobile/15E148 Safari/604.1`)).toBe("Safari 26, iOS 26.1"); expect(browser(`${iphone} CriOS/149.0.1 Mobile/15E148 Safari/604.1`)).toBe("Chrome 149, iOS 26.1");
  expect(browser("Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/140.0.0.0 Mobile Safari/537.36")).toBe("Samsung 29, Android 16"); expect(browser("Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0")).toBe("Firefox 146, Linux"); expect(browser("")).toBe("another browser, another system");
});
it("the last three complaints of the browser are kept, without addresses", () => {
  expect(short("TypeError: x is not a function (https://game.example.org/assets/main-B1.js?v=2:10:5)")).toBe("TypeError: x is not a function (main-B1.js:10:5)"); expect(short("a".repeat(400))).toHaveLength(150);
  for (const s of ["one", "two", "two", " ", "three", "four"]) note(s); expect(troubles()).toEqual(["two", "three", "four"]);
});
