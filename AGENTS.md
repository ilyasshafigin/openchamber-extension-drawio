# Draw.io extension

These instructions apply to the standalone Draw.io extension repository.

## Sources of truth

- Treat `package.json`, implementation, tests and bundled viewer provenance and
  notices as the sources of truth. Document only behavior confirmed by them.
- Keep `README.md` and `README.ru.md` aligned; each README links to the other
  language version. Preserve exact commands, UI labels, paths and identifiers.
- Keep this extension independent of any parent or host application repository.
  Do not rely on its scripts, conventions, paths or tooling.

## Safe maintenance

- Use synthetic documents and fixtures for parser and security checks. Do not
  dump Draw.io XML or base64 payloads into logs or context, and do not inspect
  embedded images that may contain private information.
- Preserve the offline boundary: the viewer and its assets are bundled locally;
  do not add network loading of document resources or active content.
- Preserve and accurately document the limits in `src/limits.ts`. Limits reduce
  exposure but do not guarantee bounded rendering cost for every procedural
  shape.
- Keep vendored viewer provenance, checksum verification and third-party license
  texts/notices intact. Shape and stencil terms include restrictions distinct
  from the draw.io source license.
- Tests use synthetic documents and mocks; they do not establish pixel-level
  rendering or complete browser network behavior. Changes to rendering or
  interaction need separate verification in the OpenChamber file view.

## Development

- Use Bun. From this directory, install locked dependencies with
  `bun install --frozen-lockfile`.
- Package scripts provide `bun run build`, `bun run typecheck`, `bun run test`,
  `bun run check` and `bun run vendor`.
- Rebuilding the vendored viewer requires Java and `tar`, and downloads
  checksum-verified draw.io sources unless a readable local archive is supplied
  through `DRAWIO_VENDOR_ARCHIVE`. Checksum-verified Ant build tools are obtained
  during every rebuild, including when a local archive is supplied.
- Keep the source, lockfile, scripts, tests, built viewer assets and license
  notices when packaging the extension. Do not include `node_modules` or
  temporary build output.
