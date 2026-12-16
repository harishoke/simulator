# Road signs

`public/assets/signs/` holds 79 Sri Lankan road signs as 192 px WebP crops plus `signs.json`, a manifest with the
English name, the Sinhala name and a `kind` (`warning`, `regulatory`, `info`).

| Source | What it provides |
| --- | --- |
| `https://lankadrivingschool.lk/road-signal-මාර්ග-සංඥා/` | Sign faces with Sinhala captions, which become the `si` names |
| `https://pereradrivingschoolsl.com/tutorials` | Warning signs with English file names, which become the `en` names |

Rebuild:

```bash
pip install pillow
python3 tools/signs/build.py --out public/assets/signs
```

The pipeline scrapes both pages, dedupes by perceptual hash, keeps only real sign faces (transparent corners, flat
colours, roughly square), crops each to a transparent square and writes WebP at quality 90.

`npm run test:signs` verifies the manifest and the images agree, that kinds are valid, that every entry has a source
URL, and that no orphan images are left behind.

`docs/signs-catalogue.png` is a contact sheet of the whole set.
