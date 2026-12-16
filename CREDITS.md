# Credits and data sources

## World geometry

Road network, building footprints, water and park outlines are derived from **OpenStreetMap**:

> Data © OpenStreetMap contributors, available under the [Open Database License](https://www.openstreetmap.org/copyright).

Extracted with `tools/osm/extract.py` from a Geofabrik mirror of the Sri Lanka extract.

## Road signs

The 79 sign faces in `public/assets/signs/` come from two Sri Lankan driving-school references:

- <https://lankadrivingschool.lk/road-signal-මාර්ග-සංඥා/> — sign faces and the Sinhala names
- <https://pereradrivingschoolsl.com/tutorials> — warning signs with English names

They are used in a personal, non-commercial project as reference material for real Sri Lankan signage. The individual
sign designs follow the national traffic sign standards; the scanned artwork belongs to the sources above. If this ever
ships publicly, replace them with official RDA artwork or redraw them.

## Software

- [Three.js](https://threejs.org) — MIT
- [Vite](https://vite.dev), [esbuild](https://esbuild.github.io), [TypeScript](https://www.typescriptlang.org) — MIT/Apache-2.0
