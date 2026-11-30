# Draw.io Viewer for OpenChamber

[Русская версия](README.ru.md)

A local, read-only file viewer for OpenChamber 2.7.0 or later. Opens `*.drawio`
files directly in Files without claiming unrelated XML files. This is an unofficial
extension, not an official draw.io product.

![Example diagram open in the OpenChamber Files view](assets/drawio-viewer.png)

## Install

Install the extension in **Settings → Extensions** using its Git repository URL:

<https://github.com/ilyasshafigin/openchamber-extension-drawio>

To install from a local checkout instead, add the extension directory—the folder
containing `package.json`—in **Settings → Extensions**. Then open a `.drawio` file
in Files. Built JavaScript and the local viewer are included; installation does not
require a build.

## Controls

- Select a page from the page menu.
- Drag with the left mouse button or scroll with a mouse wheel or trackpad to pan.
- Use Shift+wheel to pan horizontally and Ctrl/⌘+wheel to zoom around the pointer.
- Use **+** and **−** to zoom, **Fit** to show the entire current diagram with
  padding, and **100%** to reset the scale.
- Use OpenChamber's native source view to inspect the original document.

The toolbar follows the host theme. The diagram uses a white backing unless the
page specifies a supported background color. Transparent backgrounds are composed
over white; diagram colors are not automatically inverted. The last selected page
is remembered per file and project on this device when the host supports device
storage and the page has a unique stable ID. Otherwise the first page is used.
Zoom is reset when changing pages or recreating the file view.

## Supported content

- Uncompressed and compressed pages, including multi-page documents.
- Embedded static PNG, JPEG and WebP images.
- Safe HTML labels: bold, italic, underline, paragraphs, line breaks, lists and a
  restricted set of text styles. Plain-text labels remain literal text.

SVG, GIF, animated images, custom embedded stencils, HTML tables and images inside
HTML labels are not supported. Unsupported content produces an error or warning.
Procedural `comic` and `sketch` rendering modes are disabled. Full visual parity
with the draw.io editor is not guaranteed.

## Privacy and safety

The extension receives the open document from OpenChamber. It does not scan the
project, request filesystem permissions, or save changes. The page preference is
stored locally through host device storage, not in the diagram. Source handoff
returns the original text rather than a serialized diagram.

The viewer, shapes and stencils are bundled locally. No service or external
network origins are requested. External and relative document resources, active
links, scripts and resource-loading HTML/CSS are blocked. Sandboxing, CSP and the
bundled viewer sanitizer provide additional isolation.

Resource limits are defined in `src/limits.ts`. They include 4 million input
characters, 8 million decoded bytes, 50 pages and 10,000 cells. HTML labels and
images have additional complexity and size limits. Parsing runs in a worker with
an 8-second timeout. The render-initialization timeout cannot interrupt synchronous
rendering; input limits reduce risk but do not guarantee bounded rendering cost
for every procedural shape. Documents over the host's 20-million-character limit
remain in its default viewer.

## Development

Requirements: Bun. Run these commands from this folder:

```bash
bun install --frozen-lockfile
bun run build
bun run typecheck
bun run test
bun run check
```

- `src/`: host integration, UI, parsing, sanitization and viewer adapter.
- `viewer/`: installable HTML, CSS and classic JavaScript bundles.
- `tests/`: synthetic parser, lifecycle, navigation, security and packaging tests.
- `scripts/`: viewer rebuild and third-party notice maintenance.

This extension is maintained as a standalone project. Keep the source, lockfile,
scripts, tests, built viewer assets and license notices in the repository. Do not
distribute `node_modules` or temporary build output.

Tests use synthetic documents and mocked browser/host APIs. They do not establish
pixel-level rendering or complete browser network behavior. Test the actual
OpenChamber file view separately when changing rendering or interaction behavior.

## Rebuilding the bundled viewer

The viewer is pinned to draw.io `v32.6.10`, commit
`c72c9a98b7a6ce392556ed04c05e0ff19f43f5c3`. Rebuilding it also requires Java and
`tar`, and downloads checksum-verified draw.io sources and Ant build tools:

```bash
bun run vendor
bun run build
```

Optionally set `DRAWIO_VENDOR_ARCHIVE` to a readable local draw.io source archive;
its checksum is still verified. Ant build tools are downloaded and verified on
every rebuild, including when using a local archive. Build workspaces are outside
the package folder. Source checksums, build transformations and output hashes are
recorded in `viewer/vendor/provenance.json`. The build removes service-worker
registration and network math initialization, and includes the standard stencil
bundle.

## License

The root [MIT License](LICENSE) applies only to the original extension code and
documentation; it does not apply to bundled third-party components. The draw.io
and mxGraph-derived code in the bundled viewer is under Apache-2.0
([license text](viewer/vendor/LICENSE.drawio)). Shape and stencil assets have
separate terms, including restrictions on use in Atlassian products and its
marketplace/plugin ecosystem ([shape terms](viewer/vendor/LICENSE.shapes),
[stencil terms](viewer/vendor/LICENSE.stencils)). Other bundled components and
dependencies have their own licenses; see
[Third-party notices](viewer/vendor/notices/THIRD_PARTY_NOTICES.md) and the
included license texts.
