# CLAUDE.md

Guidance for Claude Code (and other AI assistants) when working in this repository. It holds what cannot be read
from the code: what the adapter is meant to be, the decisions behind it and the traps already stepped into.

## What this adapter is

`ioBroker.sun-shading` answers one question per window: *does the sun shine through this window onto a place the
user cares about?* It takes the house from the floor plan of the adapter `home3d` (3D Home) or from a simple plan
drawn in its own settings, follows rays of the sun through it and reports the result per window.

Decisions of the author that shape everything:

- **Not another shutter control.** The adapter delivers the signal that shutter controls lack; driving shutters is
  the job of adapters like `shuttercontrol`. The built-in direct control (`src/lib/control.ts`) stays small and
  optional. Do not grow it into a scheduler (no astro times, holidays, window contacts …).
- **The ray tracing is the one thing this adapter does, so it has to be exact.** Walls are bodies with the depth of
  their reveals, the roof has a thickness, hits are computed, not guessed. Only the points on a zone are a grid.
- **The 3D view stays plain.** It shows what the adapter computes (the same bodies), no textures, no shadow maps,
  furniture only as boxes. It must not turn the adapter into a 3D viewer.
- **It is for end users.** Texts in the settings and both manuals must work for someone who has never seen the code.
- The name is deliberately not `home3d-…`: it is no plugin of home3d and works without it.

## Layout

- `src/main.ts` – the adapter: reads the settings and the plan, follows the sun in an interval, looks at the
  sensors and the waiting times in between (`rhythm()`: every 60 s at the latest), writes the states. The timer counts
  from the start of the adapter, on purpose: no cron, the full minute stays free.
- `src/lib/` – pure logic without ioBroker, **also imported by the admin page in the browser** (`../../src/lib/…`),
  so both compute the same. Nothing in here may depend on Node or on adapter-core.
  - `plan-read.ts` – reads and checks a project file of home3d (`<project>/data.json` in the files of `home3d.0`).
    The format is internal to home3d and may change: take nothing over unchecked.
  - `own-plan.ts` – the plan without home3d (walls, windows, slabs on the one floor `own`).
  - `scene.ts` – the house as bodies: `prisms` (upright bodies over a polygon: walls, floors, ceilings, balconies,
    slabs) and `panels` (flat pieces of roof and gable with holes for roof windows), plus `windows`, `mirrors`.
  - `doors.ts` – the leaf of a shut door and its glass, with the sizes home3d draws (`viewer/openings.ts` there).
  - `trace.ts` – `trace()` (is a point lit, through which windows), `traceMirror()` (one bounce), `landing()` (where
    a ray lands, for drawing).
  - `zones.ts` – points on the boxes of the user and what the sun does on them.
  - `obstacles.ts` – the boxes of the user that let no sun through; `withObstacles()` puts them into the scene as
    prisms, in the adapter and in the admin page alike.
  - `mirrors.ts`, `sun.ts`, `settings.ts` (types, defaults and the check of what is stored in `native`).
  - `sensor-light.ts` – a light sensor with a place in the plan: `sensorSun()` says whether it sees the sun and what its
    value counts as (value / cosine of the sun on it). In the shade its last decision holds: there sun and clouds look
    the same to it (checked with measured values of 20 days). Bright always counts (so much light is the sun), dark only
    from a sensor that would see the sun, never from one behind a blind. One light sensor that sees the sun is enough,
    all other sensors must agree. The margin of 15 minutes covers an inexact plan.
  - `control.ts` – the state machine of a shutter that is moved directly.
  - `home3d/walls.ts`, `home3d/roof-sections.ts` – **taken over unchanged from home3d (MIT)** so that the house is
    the one home3d draws. Do not edit them: replace them with the newer files of home3d and adapt only the import
    paths. `home3d/model.ts` is the part of home3d's types this adapter reads.
- `src-admin/` – the admin page: React components loaded by jsonConfig through module federation
  (`ShadingEditor`, `WindowTable`, `SensorTable`). Logic without React lives in files of its own with
  `*.test.ts` (`node --test`). `npm run build:admin` writes `admin/custom/`, which is committed.
- `docs/de/README.md` – the German manual, without changelog. Keep it in step with `README.md`.

## Coordinates and conventions

- Plan: x to the right, **z downwards**, y upwards in metres above the ground floor. home3d stores north as degrees
  clockwise from "up" in the plan; `sunVector()` turns the sun into these coordinates.
- A window has the key `<floor id>/<opening id>`, a roof window `roof/<id>`, a mirror of home3d
  `<floor id>/<furniture id>`, a mirror of the user `own/<id>`.
- Doors between rooms count as open by default (option), passages without a door always are, doors of glass always let
  the sun through. A door in an outer wall is always shut: a glass or sliding door there is a window, a front door
  lets the sun in through the panes in and beside its leaf (`doors.ts`) and is a window by them. A passage in an outer
  wall is in `scene.passages`: the sun comes in, but there is no key to ask a blind for.
- A floor fills the space down to the rooms below and its outer walls reach down with it: the plans leave a gap
  between the floors that must not show and must let no ray through.
- Mirrors throw the sun on **once**. No mirror in mirror, also not as an option.
- Comments and identifiers are English; comments say what something is for, not how it came about.

## States a user relies on

Per window (for every window of the plan that is not switched off, with or without a shutter behind it):
`sunlit`, `share` (plain geometry in percent), `demand` (0/100, with the sensors, without waiting times – the
trigger for a shutter control), `shading` and `position` (after waiting times, what a shutter does or would do).
Renaming or changing the meaning of these breaks installations and the manuals.

## Build, test, lint

```bash
npm run check            # tsc --noEmit
npm run lint             # oxlint (also src-admin, type-aware) and oxfmt --check; `npm run format` fixes the format
npm run test:ts          # unit tests of src/lib (mocha)
npm run test:package
npm run build            # → build/ (committed)
npm run test:integration # needs the build; real js-controller, moves a blind end to end
npm run build:admin      # → admin/custom/ (committed)
npm run lint:admin       # tsc --noEmit of the admin page
npm run test:admin       # logic of the admin page
```

The integration test picks a place on earth where the sun stands in the south right now, so it does not depend on
the time of day. When it waits for a result, it must wait for the state that is written **last** in a look
(`position`), otherwise it races on slow runners.

## Trying it in a real admin

`dev-server watch` (profile `.dev-server/default`, ignored by git). The custom components only show what was built:
stop the watch before `npm run build:admin` (a build while it runs crashes dev-server and leaves watch processes
behind), then upload and start again.

## Traps already stepped into

- The latitude and longitude come from `system.config` read by the adapter itself; the properties of the adapter
  object were empty in the test environment.
- A prettier or JSON rewrite of `io-package.json` with another indentation turns a small change into a diff of the
  whole file: keep the two spaces.
- TypeScript 7 has no compiler API: tools that `require('typescript')` (ts-node, typescript-eslint) do not work,
  the tests run with `tsx`. Oxlint is always started in the root directory; for `src-admin` it needs the
  `node_modules` of `src-admin`, otherwise the type-aware rules report errors that are none (the CI installs both).
- Light that hits the reveal of a roof window lands on the reveal, between the two faces of the roof, not on the
  underside of the roof next to the window (`panelStops`).
- A real floor plan is private data: never put a user's `data.json` into the repository, a test fixture or an
  issue. The tests use the made-up houses in `src/lib/test-house.test.ts`.

## Releases

`npm run release <patch|minor>` (release script: tests, version, changelog, news, build, commit, tag, push). The unit
tests and those of the admin page only run here (`npm run test:release`), not on GitHub: it runs check, lint, the
package test and the integration test. GitHub
Actions then tests and publishes to npm by trusted publishing. Changes belong under `### **WORK IN PROGRESS**` in
the changelog of `README.md` when they are made, so the next release picks them up. Commit and push only when the
author asks for it; never rewrite history that was pushed.

## Not known to the adapter (by decision or not yet)

Neighbouring houses, trees and terrain (the user can put them in as obstacles, in a plan of his own also as slabs),
stairwells, leaning mirrors of home3d, light from one mirror to the next. Shadows of the furniture of home3d are left
out by decision: the project file only holds the frame of a piece, its shape is drawn by home3d from packs, code, a
kit and glTF models. The user puts an obstacle where it matters. The coupling with shuttercontrol is described after
its documentation and was not tried on a running installation when this was written.
