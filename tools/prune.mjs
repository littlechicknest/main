// Deletes files in public/a that no page, stylesheet or seed row refers to.
import fs from 'fs';
let text = '';
for (const f of fs.readdirSync('src/pages')) text += fs.readFileSync('src/pages/' + f, 'utf8');
for (const f of fs.readdirSync('public/a')) if (f.endsWith('.css')) text += fs.readFileSync('public/a/' + f, 'utf8');
if (fs.existsSync('supabase/seed.sql')) text += fs.readFileSync('supabase/seed.sql', 'utf8');
let removed = 0, kept = 0, freed = 0;
for (const f of fs.readdirSync('public/a', { withFileTypes: true })) {
  if (!f.isFile() || f.name.endsWith('.css')) continue;
  if (text.includes(f.name)) { kept++; continue; }
  freed += fs.statSync('public/a/' + f.name).size; fs.unlinkSync('public/a/' + f.name); removed++;
}
console.log(`kept ${kept}, removed ${removed}, freed ${(freed / 1048576).toFixed(1)} MB`);
