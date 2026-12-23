# Rules for AI sessions

SRL is a story-driven racing game: TypeScript, Three.js, a Node server. Start with `docs/design.md` and `docs/technical.md`.

- `src/sim/` must stay free of browser and Node code. Client and server both run it, and online play breaks if it is not deterministic: no `Math.random`, no clock, no `Date` in there.
- The server decides results. Never add a message where a client reports a time, position, penalty or rating.
- Level and rank stay separate.
- After changes to physics, cars or built-in circuits, run `npm run reflaps`.
- Before a commit: `npm run typecheck`, `npm test`, `npm run build`. For interface changes also play it with `tools/play.mjs` and look at the pictures. Check the finished build too, not only the dev server.
- Text from other players goes on the page as text, never as HTML. Foreign tracks go through `cleanTrack()`.
- No names, logos, shapes, layouts, sounds or texts from other games or real series. Third-party material needs a row in `CREDITS.md` first.
  Two exceptions the owner asked for: the layouts of real circuits, named after the place they are in and never after a brand, an event or a sponsor; and the shape of the Volt, after the owner's photos of the Gen4 car, without any names or logos.
- No secrets in the repository.
- Update the matching file in `docs/` in the same change.
- TypeScript runs unbuilt in Node: use `.ts` in imports, no enums, no parameter properties.
