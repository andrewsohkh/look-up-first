// Builds the website from the files folder. Run: node build.mjs [output folder] [--preview]
// Any file dropped into files/videos, audio, reading or pictures appears by itself.
// A name ending in -EN or -ZH marks its language, and the two are shown as one item.
// catalogue.json gives an item its titles, description, order and "new": true (also shown first, under New); without an entry the file name is the title.
// Videos are shown in three sections: a title starting "Song: " is a modern song, "Hymn: " a hymn, anything else a compass clip.
// Within a section the highest order comes first, so give newer items a higher number than older ones of the same section.
// X, X-Song and X-Hymn come from the same message and link to each other. Where the names differ, "set" in catalogue.json joins them.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const args = process.argv.slice(2);
const preview = args.includes('--preview');
const out = args.find(a => !a.startsWith('--')) || '_site';
const root = import.meta.dirname;
const kinds = {
  videos: ['.mp4', '.webm', '.mov', '.m4v'],
  audio: ['.mp3', '.m4a', '.wav'],
  reading: ['.pdf', '.docx', '.pptx', '.xlsx', '.txt', '.epub'],
  pictures: ['.jpg', '.jpeg', '.png', '.webp', '.gif'],
};
const catalogue = JSON.parse(fs.readFileSync(path.join(root, 'catalogue.json'), 'utf8'));
const items = new Map();
const ids = new Set();

for (const [kind, allowed] of Object.entries(kinds)) {
  const dir = path.join(root, 'files', kind);
  if (!fs.existsSync(dir)) continue;
  for (const name of fs.readdirSync(dir).sort()) {
    if (name.startsWith('.')) continue;
    const ext = path.extname(name).toLowerCase();
    if (!allowed.includes(ext)) {
      console.warn(`Skipped files/${kind}/${name}: this folder takes ${allowed.join(' ')}`);
      continue;
    }
    const stem = path.basename(name, path.extname(name));
    const m = stem.match(/^(.*?)[-_ ](EN|ZH)$/i);
    const base = m ? m[1] : stem;
    const lang = m ? m[2].toLowerCase() : 'both';
    const key = `${kind}/${base}`;
    if (!items.has(key)) {
      const c = catalogue[base] || {};
      const plain = base.replace(/[-_]+/g, ' ').trim();
      let id = base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
      for (let i = 2, start = id; ids.has(id); i++) id = `${start}-${i}`;
      ids.add(id);
      items.set(key, {
        id, kind, order: c.order ?? 1000,
        section: kind !== 'videos' ? kind : /^Song: /.test(c.title?.en) || /-Song$/.test(base) ? 'songs' : /^Hymn: /.test(c.title?.en) || /-Hymn$/.test(base) ? 'hymns' : 'clips',
        set: c.set || base.replace(/-(Song|Hymn)$/, ''), ...(c.new && { fresh: true }),
        title: { en: c.title?.en || plain, zh: c.title?.zh || c.title?.en || plain },
        about: { en: c.about?.en || '', zh: c.about?.zh || c.about?.en || '' },
        files: {},
      });
    }
    const poster = `posters/${stem}.jpg`;
    items.get(key).files[lang] = {
      url: ['files', kind, name].map(encodeURIComponent).join('/'),
      name,
      size: fs.statSync(path.join(dir, name)).size,
      ...(fs.existsSync(path.join(root, poster)) && { poster: poster.split('/').map(encodeURIComponent).join('/') }),
    };
  }
}

const order = ['clips', 'songs', 'hymns', 'audio', 'reading', 'pictures'];
const list = [...items.values()].sort((a, b) =>
  order.indexOf(a.section) - order.indexOf(b.section) || b.order - a.order || a.title.en.localeCompare(b.title.en));
const template = fs.readFileSync(path.join(root, 'template.html'), 'utf8');
// The stamp changes with the content, so a page left open on a phone can tell that it is out of date.
const stamp = createHash('sha256').update(template + JSON.stringify(list)).digest('hex').slice(0, 12);
const page = template
  .replace('/*STAMP*/', stamp)
  .replace('/*ITEMS*/[]', () => JSON.stringify(list, null, 1).replace(/</g, '\\u003c'))
  .replace('/*PREVIEW*/false', String(preview));
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), page);
fs.writeFileSync(path.join(out, '.nojekyll'), '');
for (const d of ['files', 'posters', 'about']) {
  if (fs.existsSync(path.join(root, d))) fs.cpSync(path.join(root, d), path.join(out, d), { recursive: true });
}
console.log(`${list.length} items written to ${out}`);
