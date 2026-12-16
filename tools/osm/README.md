# OpenStreetMap pipeline

The world is built from real OpenStreetMap data, so Colombo has the real street network, the real coastline and the
real building footprints.

## Regenerate the extract

```bash
pip install osmium
curl -L -o sri-lanka.osm.pbf https://download.geofabrik.de/asia/sri-lanka-latest.osm.pbf

# Colombo core (17.7 x 18.8 km), origin at Fort
python3 tools/osm/extract.py \
  --pbf sri-lanka.osm.pbf \
  --bbox 79.800,6.790,79.960,6.960 \
  --origin 79.86,6.92 \
  --out .tmp/colombo.osm.json.gz

# Optional sanity render (writes docs/osm-colombo-preview.png)
python3 tools/osm/preview.py .tmp/colombo.osm.json.gz docs/osm-colombo-preview.png

# Pack into the binary the game loads (5.5 MB, no gzip)
python3 tools/osm/pack.py .tmp/colombo.osm.json.gz assets/maps/colombo.osm.bin
```

Other areas use the same command with a different `--bbox` and `--origin`, for example:

| Area | bbox | origin |
| --- | --- | --- |
| Kandy | `80.590,7.250,80.680,7.330` | `80.635,7.290` |
| Galle | `80.180,6.010,80.260,6.070` | `80.217,6.030` |
| Jaffna | `80.000,9.630,80.050,9.700` | `80.010,9.670` |

## Shipped format

`assets/maps/colombo.osm.bin` is what the game fetches: a plain little-endian binary (magic `SDM1`) with a string
table, quantised geometry (quarter-metre units, first point absolute, the rest `int16` deltas) and a class code per
road. No gzip and no `DecompressionStream`, so no browser or antivirus can refuse it, and it decodes in about 450 ms
instead of 800 ms for the JSON.

## JSON output format

```jsonc
{
  "meta": { "bbox": [...], "origin": [lon, lat], "source": "OpenStreetMap ODbL 1.0" },
  "roads":     [{ "c": "primary", "n": "Galle Road", "sd": "ගාලු පාර", "l": 4, "s": 56, "o": 0, "b": 0, "p": [[x, z], ...] }],
  "buildings": [{ "p": [[x, z], ...], "h": 22.4, "k": "apartments" }],
  "water":     [{ "p": [[x, z], ...] }],
  "parks":     [{ "p": [[x, z], ...], "k": "park" }]
}
```

Coordinates are metres in a local tangent plane: `x` east of the origin, `z` south of the origin.

## Attribution

Data © OpenStreetMap contributors, available under the [Open Database License](https://www.openstreetmap.org/copyright).
