# Rebuild plan

Rebuilding Serendib Drive as a realistic Sri Lanka driving simulator. Decisions come from a 26-question interview.

## Decisions

| # | Area | Decision |
| --- | --- | --- |
| 1 | Focus | Visuals **and** realism/accuracy |
| 2 | Visuals | Ready-made realistic models; nothing modelled from scratch |
| 3 | Assets | Best assets available (personal project; no ripped commercial game content) |
| 4 | Driving | Full simulation feel |
| 5 | Physics | Rapier (`@dimforge/rapier3d`) raycast vehicle |
| 6 | Player vehicles | Car, tuk-tuk, motorcycle, bus/lorry |
| 7 | Law | Full legal system: chase, court, licence points, suspension, impound |
| 8 | Content | Jobs, races, exploration (no story mode) |
| 9 | Economy | Realistic: fuel, repairs, insurance, garage |
| 10 | World | Larger island **and** denser detail in Colombo/Kandy |
| 11 | Roads | Real OpenStreetMap geometry |
| 12 | Weather | Rain, fog, wet grip, wipers, lightning, monsoon |
| 13 | Traffic | Smarter AI (lane change, overtake, honk, bus halts) + more density |
| 14 | People | AI pedestrians, no on-foot player |
| 15 | Audio | Real recorded SFX, no music |
| 16 | Language | Sinhala + English, switchable |
| 17 | HUD | Minimal sim style |
| 18 | Navigation | Full map screen + GPS routing |
| 19 | Platform | Desktop browsers only |
| 20 | Quality | Low/Medium/High/Ultra presets with auto-detect |
| 21 | Saves | Three manual save slots |
| 22 | Extras | No photo mode, no replay |
| 23 | Settings | Full assists toggles (ABS, TC, gearbox, damage, fuel) |
| 24 | Delivery | Localhost + CI artifact |
| 26 | Signs | Every sign family: warning, regulatory, place names (Sinhala/Tamil/English), signals, zebra |

## Phases

1. **Real map** — OSM roads, building footprints, water and parks; terrain derived from them.
2. **Assets** — realistic vehicle, building, vegetation and character models; PBR textures and HDRI lighting.
3. **Physics** — Rapier vehicle controller, manual gearbox, suspension, wet grip.
4. **Law** — police AI, wanted level, pull-overs, court flow, impound.
5. **Economy and jobs** — garage, fuel, insurance, taxi/bus/delivery jobs, races.
6. **Atmosphere** — weather, signage, SFX, GPS, localisation.

## Status

- [x] OSM pipeline: extract, preview, committed Colombo dataset
- [x] OSM roads driving the live world (16,000 roads, 4,614 junctions, 348 signals)
- [x] OSM building footprints extruded in 3D (24,644 buildings)
- [x] Terrain and coastline derived from the OSM data (flat coastal plain, sea and lake masks)
- [x] Real road signs placed along the network
- [ ] Vehicles and physics (Rapier)
- [ ] Landmarks rebuilt at their real coordinates
- [ ] Everything else

### Driving the real map today

`npm run dev` loads `assets/maps/colombo.osm.bin` (5.5 MB, plain binary — no gzip) and builds:

- 16,000 road ways at 9 m sample spacing, keeping real names (`Galle Road`, `Vauxhall Street`), lane counts,
  maxspeed limits and one-way flags
- 4,614 junctions from shared OSM endpoints, 348 of them signalised
- 24,644 extruded building footprints with heights from `building:levels`
- a flat coastal plain with the real coastline and Beira Lake carved out of the terrain
- 79 real Sri Lankan road signs

The old handcrafted island and its landmarks are no longer loaded; landmarks come back at their real coordinates in a
later phase.
