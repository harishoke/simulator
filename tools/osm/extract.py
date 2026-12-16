#!/usr/bin/env python3
"""Extract a driving-game-ready slice of Sri Lanka from an OpenStreetMap PBF.

Source data: OpenStreetMap contributors, ODbL 1.0.
Geofabrik mirror: https://download.geofabrik.de/asia/sri-lanka-latest.osm.pbf

Usage:
    python3 tools/osm/extract.py --pbf sri-lanka.osm.pbf \
        --bbox 79.800,6.790,79.960,6.960 --origin 79.86,6.92 \
        --out data/colombo.osm.json.gz

Requires: pip install osmium
"""
import argparse
import gzip
import json
import math

import osmium

ROAD_HIGHWAY = {
    'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link',
    'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified',
    'residential', 'living_street', 'service', 'road',
}
DEFAULT_LANES = {
    'motorway': 3, 'trunk': 3, 'primary': 3, 'secondary': 2, 'tertiary': 2,
    'unclassified': 2, 'residential': 2, 'living_street': 1, 'service': 1, 'road': 2,
    'motorway_link': 1, 'trunk_link': 1, 'primary_link': 1, 'secondary_link': 1, 'tertiary_link': 1,
}
DEFAULT_SPEED = {
    'motorway': 100, 'trunk': 72, 'primary': 56, 'secondary': 56, 'tertiary': 40,
    'unclassified': 40, 'residential': 30, 'living_street': 20, 'service': 20, 'road': 30,
    'motorway_link': 60, 'trunk_link': 50, 'primary_link': 40, 'secondary_link': 40, 'tertiary_link': 30,
}
TALL_BUILDINGS = {'apartments', 'hotel', 'office', 'commercial', 'retail'}
SACRED_BUILDINGS = {'church', 'cathedral', 'temple', 'mosque', 'shrine', 'religious'}


def to_local(lon, lat, origin):
    meters_per_deg_lon = 111320.0 * math.cos(math.radians(origin[1]))
    return [round((lon - origin[0]) * meters_per_deg_lon, 1), round(-(lat - origin[1]) * 110540.0, 1)]


def parse_speed(value):
    if not value:
        return None
    cleaned = value.split(';')[0].strip().lower().replace('km/h', '').replace('kmh', '').strip()
    try:
        speed = float(cleaned)
        return int(speed) if speed > 0 else None
    except ValueError:
        return None


def parse_levels(tags):
    for key in ('building:levels', 'levels'):
        raw = tags.get(key)
        if raw:
            try:
                return float(raw.split(';')[0])
            except ValueError:
                pass
    return None


class Collector(osmium.SimpleHandler):
    def __init__(self, bbox, origin):
        super().__init__()
        self.bbox = bbox
        self.origin = origin
        self.roads, self.buildings, self.water, self.parks = [], [], [], []
        self.stats = {'roads': 0, 'buildings': 0, 'water': 0, 'parks': 0, 'skipped': 0}

    def inside(self, lon, lat):
        return self.bbox[0] <= lon <= self.bbox[2] and self.bbox[1] <= lat <= self.bbox[3]

    def way(self, w):
        tags = w.tags
        highway = tags.get('highway')
        is_building = 'building' in tags or 'building:part' in tags
        is_water = (
            tags.get('natural') == 'water'
            or tags.get('waterway') in ('river', 'lake', 'canal', 'stream')
            or tags.get('landuse') == 'reservoir'
        )
        is_park = (
            tags.get('leisure') in ('park', 'garden', 'pitch', 'playground')
            or tags.get('landuse') in ('grass', 'recreation_ground', 'forest')
        )
        if not (highway in ROAD_HIGHWAY or is_building or is_water or is_park):
            return
        try:
            coords = [(node.lon, node.lat) for node in w.nodes]
        except osmium.InvalidLocationError:
            self.stats['skipped'] += 1
            return
        if len(coords) < 2 or not self.inside(coords[0][0], coords[0][1]):
            return
        points = [to_local(lon, lat, self.origin) for lon, lat in coords]

        if highway in ROAD_HIGHWAY:
            lanes = tags.get('lanes')
            try:
                lanes = int(float(lanes.split(';')[0])) if lanes else None
            except ValueError:
                lanes = None
            oneway = tags.get('oneway', '')
            self.roads.append({
                'c': highway,
                'n': tags.get('name') or tags.get('ref') or '',
                'sd': tags.get('name:si') or '',
                'l': lanes or DEFAULT_LANES.get(highway, 2),
                's': parse_speed(tags.get('maxspeed')) or DEFAULT_SPEED.get(highway, 40),
                'o': 1 if oneway in ('yes', 'true', '1', '-1') else 0,
                'b': 1 if tags.get('bridge') else 0,
                'p': points,
            })
            self.stats['roads'] += 1
        elif is_building:
            levels = parse_levels(tags)
            height = (levels * 3.2 + 3.0) if levels else 8.0
            kind = tags.get('building')
            if kind in TALL_BUILDINGS:
                height = max(height, 16.0)
            if kind in SACRED_BUILDINGS:
                height = max(height, 12.0)
            self.buildings.append({'p': points, 'h': round(min(height, 120.0), 1), 'k': kind or 'yes'})
            self.stats['buildings'] += 1
        elif is_water:
            self.water.append({'p': points})
            self.stats['water'] += 1
        else:
            self.parks.append({'p': points, 'k': tags.get('leisure') or tags.get('landuse') or ''})
            self.stats['parks'] += 1


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--pbf', required=True)
    parser.add_argument('--bbox', required=True, help='minLon,minLat,maxLon,maxLat')
    parser.add_argument('--origin', required=True, help='lon,lat that maps to world 0,0')
    parser.add_argument('--out', required=True)
    args = parser.parse_args()

    bbox = tuple(float(v) for v in args.bbox.split(','))
    origin = tuple(float(v) for v in args.origin.split(','))
    collector = Collector(bbox, origin)
    collector.apply_file(args.pbf, locations=True, idx='flex_mem')

    payload = {
        'meta': {'bbox': list(bbox), 'origin': list(origin), 'source': 'OpenStreetMap ODbL 1.0 via Geofabrik'},
        'roads': collector.roads,
        'buildings': collector.buildings,
        'water': collector.water,
        'parks': collector.parks,
    }
    with gzip.open(args.out, 'wt') as handle:
        json.dump(payload, handle, separators=(',', ':'))
    print(json.dumps(collector.stats))


if __name__ == '__main__':
    main()
