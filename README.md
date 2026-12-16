# Serendib Drive

An open-world 3D driving simulator set in Sri Lanka, built with Three.js and TypeScript. It runs entirely in the
browser, generates its whole island procedurally at load, and enforces **Sri Lankan road rules** — left-hand traffic,
local speed limits, signal phases, one-way streets, no-overtaking hill roads and pedestrians with right of way.

Everything you see is generated from code: there are no model files, no textures and no image downloads.

## Rebuild in progress: real Sri Lanka

The world is now **real Colombo**, generated from OpenStreetMap: 16,000 road ways with their real names and speed
limits, 4,614 junctions (348 signalised), 24,644 extruded building footprints, the real coastline and Beira Lake.
The plan and status live in `docs/REBUILD.md`.

![Colombo from OpenStreetMap](docs/osm-colombo-preview.png)

The preview above is *real* OpenStreetMap data of Colombo — 22,026 road ways, 164,899 building footprints with heights,
the real coastline, Beira Lake and Galle Face Green — extracted with `tools/osm/extract.py` into
`data/colombo.osm.json.gz` (5.7 MB) and rendered by `tools/osm/preview.py`.


### Road signs are real Sri Lankan signs

79 sign faces scraped from two Sri Lankan driving-school references, deduped, cropped and served as 192 px WebP with
`signs.json` (English name, Sinhala name, kind). They are placed along the roads by `src/world/signage.ts`: warnings on
rural and hill roads, regulatory signs in town. Catalogue: `docs/signs-catalogue.png`.

![sign catalogue](docs/signs-catalogue.png)

## Quick start

```bash
npm install
npm run dev          # http://127.0.0.1:5173
```

Production build (static, `base: './'`, works from any sub-path):

```bash
npm run build
npm run preview      # http://127.0.0.1:4173
```

Requirements: **Node 20.17+** (Node 22 LTS recommended) and a browser with WebGL 2 (current Chrome, Edge, Firefox
or Safari). The toolchain is plain Vite 6 with esbuild and TypeScript, so it does not need a C++ toolchain or any
platform-specific post-install step beyond npm's normal optional binaries.

### Windows: "Cannot find native binding"

Older npm versions can silently skip platform-specific optional dependencies
([npm/cli#4828](https://github.com/npm/cli/issues/4828)). This repo pins the Windows binaries in
`optionalDependencies`, so a clean install works, but if you have an existing `node_modules` from an older checkout:

```bat
rmdir /s /q node_modules
del package-lock.json
npm cache clean --force
npm install
npm run dev
```

CI runs the full suite on **Windows and Linux** with Node **20.17.0 and 22**, so a toolchain break shows up in Actions
rather than on your machine.

## Controls

| Action | Key |
| --- | --- |
| Throttle / brake | `W` / `S` or `↑` / `↓` |
| Steer | `A` / `D` or `←` / `→` |
| Handbrake | `Space` |
| Gear up / down | `E` / `Q` |
| Camera (chase, far chase, hood, cinematic) | `C` |
| Look back | `B` |
| Indicators | `Z` / `X` |
| Hazard lights | `J` |
| Headlights | `L` |
| Horn | `H` |
| Reset to start point | `R` |
| New job (free roam) | `Tab` |
| Pause / menu | `Esc` |

A gamepad works too: left stick steers, triggers drive, `A` handbrake, shoulder buttons change gear.

## Game modes

- **Free Roam** — the whole island with no clock. Press `Tab` for a delivery job anywhere.
- **Delivery Run** — collect a tea consignment and deliver it before the timer runs out. Fines come out of your pay.
- **Time Trial** — ten checkpoints across the city against the clock.
- **Tea Crate Hunt** — gather crates scattered along the roads for cash.

## Sri Lankan road rules that are actually enforced

| Rule | What the game checks | Fine |
| --- | --- | --- |
| Keep left | Your lane offset against the direction of travel on a two-way road | Rs 3,500 |
| One-way streets | Heading against the permitted direction of a one-way road | Rs 4,000 |
| Speed limits | 40 km/h city, 56 km/h arterial, 72 km/h rural, 100 km/h expressway, 30 km/h lanes and hill towns | Rs 1,500–12,000 scaled by how far over |
| Signals | Crossing the stop line on red or amber | Rs 5,000 |
| No overtaking | Crossing the continuous yellow line on hatched hill roads | Rs 3,000 |
| Pedestrian priority | Striking a pedestrian (they walk the pavements) | Rs 10,000 |
| Collisions | Hitting traffic or buildings | Rs 2,500+ |

Signals run a full green → amber → all-red → green cycle per junction axis and switch to **flashing amber** between
22:30 and 05:30, like Sri Lankan junctions at night. Traffic AI obeys the same signals: buses and tuk-tuks stop, queue
and pull away on their own.

## The map

- **8 km × 8 km** (64 km²) of continuous terrain, chunked into 64 meshes with vertex-coloured biomes.
- **25 authored roads** totalling roughly 40 km: Galle Road, Marine Drive, Baseline Road, High Level Road, Kandy Road
  (A1), the Kandy–Nuwara Eliya switchbacks (A5), the Outer Circular (E02), the Colombo–Katunayake Expressway (E03) and
  the Southern Expressway (E01), plus Pettah lanes and the Kandy Lake loop.
- **27 junctions** auto-detected from the geometry, 23 of them signalised, with stop lines, junction pads and
  lane-accurate geometry.
- **~4,500 buildings** across 16 districts, instanced by facade type: Colombo Fort and Pettah towers, Kollupitiya and
  Borella mid-rise, Nugegoda suburbs, Kelaniya industry, Kandy, Peradeniya and Nuwara Eliya villages.
- **Landmarks**: Lotus Tower, Kelaniya Raja Maha Viharaya dagoba, the Temple of the Tooth, the Nuwara Eliya hotel,
  Galle Face Green, Independence Square, the Fort clock tower, Katunayake runway with a parked aircraft, and the
  coastal railway.
- Sea, Beira Lake, Kandy Lake and a paddy reservoir, a full day/night cycle with sun, stars, fog and streetlights, and
  ~450 instanced lamp posts that glow after dark.
- Traffic: cars, vans, three-wheelers, CTB buses, lorries and motorcycles, plus pedestrians walking the pavements.

## Architecture

```
src/
  core/      engine (renderer), input (keyboard + gamepad), audio (synthesised), procedural textures, RNG/noise
  world/     config (map data), heightfield, roads (network + cut-and-fill heights), signals, terrain, road mesh,
             buildings, props, landmarks, sky, world facade
  vehicle/   player car mesh, bicycle-model physics, chase camera
  traffic/   road-following traffic agents and pedestrians
  rules/     Sri Lankan traffic law engine: detection, fines, licence points
  game/      mode orchestration, jobs, collectibles, HUD wiring
  ui/        HUD, menus, rotating minimap
scripts/     headless checks: road-network invariants, simulation soak test, top-down map render
```

Notable implementation details:

- **Road elevation** is solved with a constrained Laplace relaxation: junction pads pin a flat disc of samples, and the
  rest of each road relaxes between them, so every junction meets flush at drivable grades (max 16%).
- **Vehicle physics** is a bicycle model with slip-angle lateral forces, load transfer, a torque-curve engine, a
  six-speed gearbox with automatic shifting, ABS, handbrake grip loss, aero drag and slope gravity.
- **Collision** uses an oriented-box spatial hash of building footprints, pushing the car out along the shortest axis.
- **The minimap** pre-projects road polylines and draws them rotated to the car's heading every frame.

## Verification

```bash
npm test              # typecheck + road-network checks + 30 s simulation soak test
npm run map           # writes .tmp/map-preview.png, a top-down render of the island
npm run build         # production bundle
```

Every push and pull request runs `.github/workflows/ci.yml`, which repeats the typecheck, both test suites and the
production build on a **4-way matrix**: Ubuntu and Windows, each on Node 20.17.0 and Node 22. The workflow also
uploads the built `dist/` as an artifact, so you can download a working build straight from a green run without
installing anything.

To play it in a browser with no local toolchain at all, enable Pages for the repository
(*Settings → Pages → Build and deployment → Source: GitHub Actions*) and run the **Deploy playable build** workflow,
which publishes the same `dist/` to `https://<owner>.github.io/simulator/`.

`npm test` checks the generated network (junction detection, shared junction elevations, drivable grades, lane-offset
signs, speed-limit lookup), then builds the whole world headlessly and simulates 30 seconds of driving, traffic and
law enforcement — asserting finite state, real driving speeds, the car staying on the surface, traffic staying in lane,
and the signal cycle including the night-time flashing phase.

## Performance notes

The island builds in well under a second and stays cheap to draw: instanced buildings, props, tea bushes and
pedestrians, merged road and marking geometry (four draw calls for the entire road network), one terrain material,
and a shadow map that follows the car. It targets 60 fps at 1080p on integrated graphics; drop the pixel ratio in
`src/core/engine.ts` if you need more headroom.

## Known limits

- No physics-engine dependency: the car collides with buildings and road traffic but not with kerbs, poles or signs.
- The map is a stylised island rather than a surveyed reproduction; district positions are geographically inspired.
- Pedestrians are decorative walkers, not full crossing agents.
