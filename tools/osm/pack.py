#!/usr/bin/env python3
"""Pack the OSM extract JSON into the compact binary the game loads.

Shipping a 5.9 MB .json.gz meant the browser had to inflate it and some
Windows setups refuse the request outright. The binary is a plain .bin:
no gzip, no DecompressionStream, roughly the same size, and about 10x
faster to parse.

Layout (little endian):
  "SDM1"
  u32 stringCount, then each: u16 byteLength + utf8
  u32 roadCount, each: u8 klass, u16 name, u8 lanes, u8 speed, u8 flags,
       u16 pointCount, i32 x0, i32 z0, then (pointCount-1) x i16 dx, i16 dz
  u32 buildingCount, each: u8 heightUnits (0.5 m), u16 pointCount, points...
  u32 waterCount, each: u16 pointCount, points...
  u32 parkCount, each: u16 pointCount, points...
Coordinates are quarter metres, first point absolute, the rest deltas.

Usage:
    python3 tools/osm/pack.py assets/maps/colombo.osm.json.gz assets/maps/colombo.osm.bin
"""
import gzip
import json
import struct
import sys

KLASS = {
    'motorway': 0, 'motorway_link': 0, 'trunk': 0, 'trunk_link': 0,
    'primary': 1, 'primary_link': 1, 'secondary': 1, 'secondary_link': 1,
    'tertiary': 2, 'tertiary_link': 2, 'unclassified': 2, 'residential': 2,
    'living_street': 2, 'road': 2, 'service': 3,
}
SCALE = 4.0


def points(payload, pts):
    out = bytearray(struct.pack('<H', len(pts)))
    x0 = int(round(pts[0][0] * SCALE))
    z0 = int(round(pts[0][1] * SCALE))
    out += struct.pack('<ii', x0, z0)
    px, pz = x0, z0
    for x, z in pts[1:]:
        cx = int(round(x * SCALE))
        cz = int(round(z * SCALE))
        dx = max(-32768, min(32767, cx - px))
        dz = max(-32768, min(32767, cz - pz))
        out += struct.pack('<hh', dx, dz)
        px += dx
        pz += dz
    payload += out


def main():
    source, target = sys.argv[1], sys.argv[2]
    data = json.load(gzip.open(source, 'rt'))
    roads = [w for w in data['roads'] if w['c'] in KLASS]

    names = {}
    for way in roads:
        label = way.get('n') or ''
        if label not in names:
            names[label] = len(names)
    table = [None] * len(names)
    for label, index in names.items():
        table[index] = label.encode('utf-8')

    body = bytearray(b'SDM1')
    body += struct.pack('<I', len(table))
    for label_bytes in table:
        body += struct.pack('<H', len(label_bytes)) + label_bytes

    body += struct.pack('<I', len(roads))
    for way in roads:
        flags = 1 if way.get('o') else 0
        if way.get('b'):
            flags |= 2
        body += struct.pack('<BHBBBH', KLASS[way['c']], names[way.get('n') or ''], min(255, way.get('l', 2)),
                            min(255, way.get('s', 40)), flags, len(way['p']))
        body += struct.pack('<ii', 0, 0)[:0]
        pts = way['p']
        x0 = int(round(pts[0][0] * SCALE))
        z0 = int(round(pts[0][1] * SCALE))
        body += struct.pack('<ii', x0, z0)
        px, pz = x0, z0
        for x, z in pts[1:]:
            cx = int(round(x * SCALE))
            cz = int(round(z * SCALE))
            dx = max(-32768, min(32767, cx - px))
            dz = max(-32768, min(32767, cz - pz))
            body += struct.pack('<hh', dx, dz)
            px += dx
            pz += dz

    body += struct.pack('<I', len(data['buildings']))
    for way in data['buildings']:
        body += struct.pack('<BH', min(255, int(round(way.get('h', 8) * 2))), len(way['p']))
        pts = way['p']
        x0 = int(round(pts[0][0] * SCALE))
        z0 = int(round(pts[0][1] * SCALE))
        body += struct.pack('<ii', x0, z0)
        px, pz = x0, z0
        for x, z in pts[1:]:
            cx = int(round(x * SCALE))
            cz = int(round(z * SCALE))
            dx = max(-32768, min(32767, cx - px))
            dz = max(-32768, min(32767, cz - pz))
            body += struct.pack('<hh', dx, dz)
            px += dx
            pz += dz

    for key in ('water', 'parks'):
        body += struct.pack('<I', len(data[key]))
        for way in data[key]:
            pts = way['p']
            body += struct.pack('<H', len(pts))
            x0 = int(round(pts[0][0] * SCALE))
            z0 = int(round(pts[0][1] * SCALE))
            body += struct.pack('<ii', x0, z0)
            px, pz = x0, z0
            for x, z in pts[1:]:
                cx = int(round(x * SCALE))
                cz = int(round(z * SCALE))
                dx = max(-32768, min(32767, cx - px))
                dz = max(-32768, min(32767, cz - pz))
                body += struct.pack('<hh', dx, dz)
                px += dx
                pz += dz

    open(target, 'wb').write(body)
    print('packed %d roads, %d buildings, %d water, %d parks -> %s (%.1f MB)'
          % (len(roads), len(data['buildings']), len(data['water']), len(data['parks']), target, len(body) / 1048576))


if __name__ == '__main__':
    main()
