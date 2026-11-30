import { readFile, writeFile, copyFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
const root = resolve(import.meta.dir, '..');
const notices = join(root, 'viewer/vendor/notices');
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
for (const [source, target] of [
  ['node_modules/@openchamber/sdk/LICENSE', 'openchamber-sdk-LICENSE.txt'],
  ['node_modules/@xmldom/xmldom/LICENSE', 'xmldom-LICENSE.txt'],
  ['node_modules/fflate/LICENSE', 'fflate-LICENSE.txt'],
  ['node_modules/zod/LICENSE', 'zod-LICENSE.txt'],
] as const) await copyFile(join(root, source), join(notices, target));
const provenance = JSON.parse(await readFile(join(notices, 'provenance.json'), 'utf8'));
for (const [component, file, source] of [
  ['@openchamber/sdk 2.7.0', 'openchamber-sdk-LICENSE.txt', 'https://registry.npmjs.org/@openchamber/sdk/-/sdk-2.7.0.tgz'],
  ['@xmldom/xmldom 0.8.11', 'xmldom-LICENSE.txt', 'https://registry.npmjs.org/@xmldom/xmldom/-/xmldom-0.8.11.tgz'],
  ['fflate 0.8.2', 'fflate-LICENSE.txt', 'https://registry.npmjs.org/fflate/-/fflate-0.8.2.tgz'],
  ['zod 4.6.7', 'zod-LICENSE.txt', 'https://registry.npmjs.org/zod/-/zod-4.6.7.tgz'],
  ['Babel helpers', 'babel-helpers-LICENSE.txt', 'https://raw.githubusercontent.com/babel/babel/main/packages/babel-helpers/LICENSE'],
] as const) {
  if (!provenance.notices.some((item: { notice_file: string }) => item.notice_file === file)) provenance.notices.push({ component, license: 'MIT', notice_file: file, source_url: source, notice_sha256: sha(await readFile(join(notices, file))) });
}
await writeFile(join(notices, 'provenance.json'), JSON.stringify(provenance, null, 2) + '\n');
const hashes = [];
for (const file of (await readdir(notices)).sort()) {
  if (file === 'sha256.json') continue;
  const bytes = await readFile(join(notices, file));
  hashes.push({ file, sha256: sha(bytes), bytes: bytes.length });
}
await writeFile(join(notices, 'sha256.json'), JSON.stringify(hashes, null, 2) + '\n');
