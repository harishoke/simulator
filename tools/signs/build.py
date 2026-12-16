#!/usr/bin/env python3
"""Build the in-game road sign set from two Sri Lankan driving-school sources.

Sources:
  https://lankadrivingschool.lk/road-signal-marga-sangna/  (sign faces + Sinhala captions)
  https://pereradrivingschoolsl.com/tutorials              (English-named warning signs)

Pipeline: scrape -> dedupe by perceptual hash -> keep only sign faces
(transparent corners, flat colours, roughly square) -> 192px transparent
squares -> WebP q90 -> manifest with kind.

Usage:
    pip install pillow
    python3 tools/signs/build.py --out public/assets/signs
"""
import argparse
import concurrent.futures as cf
import hashlib
import html
import io
import json
import os
import re
import unicodedata
import urllib.parse
import urllib.request

from PIL import Image

PAGES = [
    ('https://pereradrivingschoolsl.com/tutorials', 'https://pereradrivingschoolsl.com/tutorials'),
    (
        'https://lankadrivingschool.lk/road-signal-%E0%B6%B8%E0%B7%8F%E0%B6%BB%E0%B7%8A%E0%B6%9C-%E0%B7%83%E0%B6%82%E0%B6%A5%E0%B7%8F/',
        'https://lankadrivingschool.lk/',
    ),
]
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36'}
JUNK = ('loading=', 'srcset', 'app name', 'call us', '<', '>', 'http', 'wp-content', 'menu', 'home', 'search', '\u00a9')
WARNING_WORDS = ('ahead', 'bend', 'narrows', 'slippery', 'crossing', 'junction', 'ascent', 'rocks', 'merges', 'signal', 'bridge')
SINHALA_REGULATORY = ('\u0dad\u0dc4\u0db1\u0db8\u0dca', '\u0dc0\u0dc3\u0dcf', '\u0dc3\u0dd3\u0db8\u0dcf\u0dc0', '\u0db4\u0dca\u200d\u0dbb\u0db8\u0dd4\u0d9b\u0dad\u0dcf', '\u0db1\u0dc0\u0dad\u0dd2\u0db1\u0dd4')


def fetch(url):
    request = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def parse_page(page_url, base_url):
    body = re.sub(r'<script.*?</script>|<style.*?</style>', '', fetch(page_url).decode('utf-8', 'ignore'), flags=re.S)
    found = []
    for match in re.finditer(r'<img[^>]+src="([^"]+)"[^>]*>', body):
        src = html.unescape(match.group(1))
        if src.startswith('data:'):
            continue
        pre = body[max(0, match.start() - 900):match.start()]
        chunks = [html.unescape(c).strip() for c in re.split(r'<[^>]+>', pre) if c.strip()]
        found.append((urllib.parse.urljoin(base_url, src), chunks[-1] if chunks else ''))
    return found


def clean_name(text):
    text = (text or '').strip()
    if not text or len(text) > 70 or any(j in text.lower() for j in JUNK):
        return ''
    return text


def slugify(text):
    return re.sub(r'[^A-Za-z0-9]+', '-', unicodedata.normalize('NFKD', text)).strip('-').lower()


def average_hash(image):
    grey = image.convert('L').resize((9, 8), Image.LANCZOS)
    pixels = list(grey.getdata())
    return [1 if pixels[y * 9 + x] > pixels[y * 9 + x + 1] else 0 for y in range(8) for x in range(8)]


def kind_of(record):
    english = (record['en'] or '').lower()
    sinhala = record['si'] or ''
    if record['cat'] == 'Danger Warning Signs':
        return 'warning'
    if any(w in english for w in WARNING_WORDS) and 'no ' not in english:
        return 'warning'
    if any(t in sinhala for t in SINHALA_REGULATORY):
        return 'regulatory'
    return 'info'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', default='public/assets/signs')
    args = parser.parse_args()

    entries = {}
    for page, base in PAGES:
        for url, caption in parse_page(page, base):
            if 'logo' in url.lower() or url.lower().endswith('.webp'):
                continue
            entries.setdefault(url, caption)

    def download(item):
        url, caption = item
        try:
            image = Image.open(io.BytesIO(fetch(url))).convert('RGBA')
        except Exception:
            return None
        path = urllib.parse.unquote(urllib.parse.urlparse(url).path)
        if '/img/' in path:
            name = path.split('/img/')[1].rsplit('.', 1)[0].split('/', 1)[-1]
            category = path.split('/img/')[1].split('/')[0]
        else:
            name, category = '', 'lanka'
        return {'url': url, 'img': image, 'en': clean_name(name), 'si': clean_name(caption),
                'cat': category, 'hash': average_hash(image)}

    with cf.ThreadPoolExecutor(max_workers=16) as pool:
        items = [i for i in pool.map(download, entries.items()) if i]

    items.sort(key=lambda i: (0 if (i['en'] or i['si']) else 1, -i['img'].width * i['img'].height))
    unique = []
    for item in items:
        if all(sum(x != y for x, y in zip(item['hash'], other['hash'])) > 4 for other in unique):
            unique.append(item)

    os.makedirs(args.out, exist_ok=True)
    records, seen = [], set()
    for item in unique:
        if not (item['en'] or item['si']):
            continue
        image = item['img']
        width, height = image.size
        if width < 28 or height < 28 or not (0.55 <= width / height <= 1.8):
            continue
        alpha = image.getchannel('A')
        if max(alpha.getpixel(p) for p in ((0, 0), (width - 1, 0), (0, height - 1), (width - 1, height - 1))) > 20:
            continue
        box = image.getbbox()
        if not box:
            continue
        image = image.crop(box)
        side = max(image.size)
        square = Image.new('RGBA', (side, side), (0, 0, 0, 0))
        square.paste(image, ((side - image.size[0]) // 2, (side - image.size[1]) // 2))
        square.resize((192, 192), Image.LANCZOS).save(
            os.path.join(args.out, 'pending.webp'), 'WEBP', quality=90, method=6)
        base = slugify(item['en']) or 'sign-' + hashlib.md5(item['url'].encode()).hexdigest()[:10]
        slug, index = base, 2
        while slug in seen:
            slug, index = '%s-%d' % (base, index), index + 1
        seen.add(slug)
        os.replace(os.path.join(args.out, 'pending.webp'), os.path.join(args.out, '%s.webp' % slug))
        record = {'slug': slug, 'en': item['en'], 'si': item['si'], 'cat': item['cat'], 'source': item['url']}
        record['kind'] = kind_of(record)
        records.append(record)

    with open(os.path.join(args.out, 'signs.json'), 'w') as handle:
        json.dump(records, handle, ensure_ascii=False, indent=1)
    counts = {}
    for record in records:
        counts[record['kind']] = counts.get(record['kind'], 0) + 1
    print('wrote %d signs to %s %s' % (len(records), args.out, counts))


if __name__ == '__main__':
    main()
