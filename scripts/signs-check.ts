import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

interface SignRecord {
  slug: string;
  en: string;
  si: string;
  cat: string;
  kind: string;
  source: string;
}

const dir = 'public/assets/signs';
const manifestPath = join(dir, 'signs.json');
let failures = 0;

function check(name: string, condition: boolean, detail = ''): void {
  if (condition) console.log(`  ok   ${name}`);
  else {
    failures++;
    console.log(`  FAIL ${name} ${detail}`);
  }
}

const records = JSON.parse(readFileSync(manifestPath, 'utf8')) as SignRecord[];
check('manifest has signs', records.length >= 60, String(records.length));

const slugs = new Set<string>();
for (const record of records) slugs.add(record.slug);
check('slugs are unique', slugs.size === records.length);

const kinds = new Set(['warning', 'regulatory', 'info']);
check('every sign has a known kind', records.every((r) => kinds.has(r.kind)));

const missing = records.filter((r) => !existsSync(join(dir, `${r.slug}.webp`)));
check('every manifest entry has its image', missing.length === 0, missing.map((m) => m.slug).slice(0, 5).join(','));

const onDisk = new Set(readdirSync(dir).filter((f) => f.endsWith('.webp')).map((f) => f.replace(/\.webp$/, '')));
const orphans = [...onDisk].filter((slug) => !slugs.has(slug));
check('no orphan images', orphans.length === 0, orphans.slice(0, 5).join(','));

const counts: Record<string, number> = {};
for (const record of records) counts[record.kind] = (counts[record.kind] ?? 0) + 1;
check('covers warning signs', (counts.warning ?? 0) >= 20, String(counts.warning));
check('covers regulatory signs', (counts.regulatory ?? 0) >= 15, String(counts.regulatory));
check('has Sinhala names', records.filter((r) => r.si.length > 0).length >= 40, String(records.filter((r) => r.si).length));
check('every sign records its source', records.every((r) => r.source.startsWith('https://')));

console.log(`  signs: ${records.length} ${JSON.stringify(counts)}`);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall sign asset checks passed');
