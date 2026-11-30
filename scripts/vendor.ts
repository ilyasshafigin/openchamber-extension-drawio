import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile, copyFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';

const root = resolve(import.meta.dir, '..');
const work = await mkdtemp(join(tmpdir(), 'drawio-vendor-'));
const SHA = (data: Uint8Array | string) => createHash('sha256').update(data).digest('hex');
const sources = [
  ['drawio.tar.gz', 'https://github.com/jgraph/drawio/archive/refs/tags/v32.6.10.tar.gz', 'b83e3d92c44bc18c3829a9b3005c89221acaadc824f2901246f2a071856468a0'],
  ['ant.jar', 'https://repo.maven.apache.org/maven2/org/apache/ant/ant/1.10.15/ant-1.10.15.jar', '763acda4a69588c9ea8817a952851ff0c2fc4bffa1d081c2565dc407f29d5794'],
  ['ant-launcher.jar', 'https://repo.maven.apache.org/maven2/org/apache/ant/ant-launcher/1.10.15/ant-launcher-1.10.15.jar', '5c8551990307a032336d98ddaed549a39a689f07d4d4c6b950601bf22b3d6a1b'],
] as const;
for (const [name, url, checksum] of sources) {
  const path = join(work, name);
  let bytes: Uint8Array;
  try { bytes = await readFile(name === 'drawio.tar.gz' && process.env.DRAWIO_VENDOR_ARCHIVE ? process.env.DRAWIO_VENDOR_ARCHIVE : path); }
  catch {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Failed to fetch ${name}: ${response.status}`);
    bytes = new Uint8Array(await response.arrayBuffer());
    await writeFile(path, bytes);
  }
  if (SHA(bytes) !== checksum) throw new Error(`Invalid checksum for ${name}`);
  await writeFile(path, bytes);
}
async function run(args: string[]) {
  const child = Bun.spawn(args, { cwd: root, stdout: 'inherit', stderr: 'inherit' });
  if (await child.exited !== 0) throw new Error(`Command failed: ${args[0]}`);
}
await run(['tar', '-xzf', join(work, 'drawio.tar.gz'), '-C', work]);
const upstream = join(work, 'drawio-32.6.10');
const buildFile = join(upstream, 'etc/build/build.xml');
const originalBuild = await readFile(buildFile, 'utf8');
const start = originalBuild.indexOf('\t\t<echo file="${basedir}/.tmp3.js">', originalBuild.indexOf('<!-- Build viewer-static.min.js'));
const end = originalBuild.indexOf('</echo>', start) + '</echo>'.length;
if (start < 0 || end < start || !originalBuild.slice(start, end).includes("navigator.serviceWorker.register('/service-worker.js')")) throw new Error('Upstream init structure changed');
const modificationNotice = 'draw.io modified by the OpenChamber draw.io extension: service-worker initialization replaced with mxStencilRegistry.allowEval = false; Editor.initMath() initialization removed. See LICENSE.drawio (Apache-2.0).';
const transformed = (originalBuild.slice(0, start) + `\t\t<!-- ${modificationNotice} -->\n\t\t<echo file="\${basedir}/.tmp3.js">mxStencilRegistry.allowEval = false;</echo>` + originalBuild.slice(end))
  .replace('Editor.initMath();', '/* OpenChamber: math loader disabled. */');
await writeFile(buildFile, transformed);
if (SHA(await readFile(join(upstream, 'etc/build/compiler.jar'))) !== '85ad32fefa2a9d8a59ed598091f67faff230eca015fb610b39f582a458ce75de') throw new Error('Closure compiler changed');
await run(['java', '-cp', `${join(work, 'ant.jar')}:${join(work, 'ant-launcher.jar')}`, 'org.apache.tools.ant.Main', '-f', buildFile, 'app']);
const vendor = join(root, 'viewer/vendor');
await mkdir(vendor, { recursive: true });
const bundle = await readFile(join(upstream, 'src/main/webapp/js/viewer-static.min.js'));
await writeFile(join(vendor, 'viewer-static.min.js'), Buffer.concat([Buffer.from(`/*! ${modificationNotice} */\n`), bundle]));
const files: Record<string, string> = {};
for (const [source, output] of [
  ['LICENSE', 'LICENSE.drawio'], ['src/main/webapp/shapes/LICENSE', 'LICENSE.shapes'], ['src/main/webapp/stencils/LICENSE', 'LICENSE.stencils'],
] as const) { await copyFile(join(upstream, source), join(vendor, output)); }
for (const name of ['viewer-static.min.js', 'LICENSE.drawio', 'LICENSE.shapes', 'LICENSE.stencils']) files[name] = SHA(await readFile(join(vendor, name)));
await writeFile(join(vendor, 'provenance.json'), JSON.stringify({ version: '32.6.10', commit: 'c72c9a98b7a6ce392556ed04c05e0ff19f43f5c3', sources, target: 'app', compilerSha256: '85ad32fefa2a9d8a59ed598091f67faff230eca015fb610b39f582a458ce75de', buildXmlSha256: SHA(transformed), transforms: ['service-worker init replaced with mxStencilRegistry.allowEval=false', 'Editor.initMath() initialization removed'], assets: files }, null, 2) + '\n');
