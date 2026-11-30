# Third-party notices

The bundled viewer is based on `jgraph/drawio@v32.6.10`, commit
`c72c9a98b7a6ce392556ed04c05e0ff19f43f5c3`. Source checksums, build transformations
and the viewer hash are recorded in `../provenance.json`. Original license texts
are included unchanged. Notice sources and hashes are recorded in this folder's
`provenance.json` and `sha256.json`.

## Viewer bundle

- **draw.io and its bundled mxGraph-derived client:** Apache-2.0,
  `../LICENSE.drawio`. The client comes from the same pinned source tree, not a
  separately versioned npm mxGraph dependency.
- **Shape and stencil libraries:** `../LICENSE.shapes` and
  `../LICENSE.stencils`. These include separate restrictions on use as software
  assets in Atlassian products and its marketplace/plugin ecosystem without
  written permission. Do not treat these assets as covered solely by Apache-2.0.
- **Rough.js 4.6.6:** MIT, `roughjs-4.6.6-LICENSE`, from
  `https://registry.npmjs.org/roughjs/-/roughjs-4.6.6.tgz`, `package/LICENSE`.
- **spin.js 2.0.0:** MIT, `spin-js-2.0.0-LICENSE.txt`, from
  `https://registry.npmjs.org/spin.js/-/spin.js-2.0.0.tgz`, `package/LICENSE.txt`.
- **DOMPurify 3.4.17:** Apache-2.0 or MPL-2.0,
  `dompurify-3.4.17-LICENSE` and `dompurify-3.4.17-LICENSE-MPL-2.0.txt`, from
  `https://registry.npmjs.org/dompurify/-/dompurify-3.4.17.tgz` and
  `https://raw.githubusercontent.com/cure53/DOMPurify/3.4.17/LICENSE-MPL`.
- **Bundled regenerator-runtime helper:** MIT, `babel-helpers-LICENSE.txt`.
  The viewer preserves the Facebook copyright notice and reference to
  `https://raw.githubusercontent.com/babel/babel/main/packages/babel-helpers/LICENSE`.
- **pako 2.2.0:** MIT and Zlib, `pako-2.2.0-LICENSE` and `zlib-LICENSE.txt`, from
  `https://registry.npmjs.org/pako/-/pako-2.2.0.tgz` and
  `https://raw.githubusercontent.com/madler/zlib/v1.3.1/LICENSE`.

## Extension runtime dependencies

License texts are copied from the installed packages. Resolved versions are
recorded in `bun.lock`.

- `@openchamber/sdk@2.7.0`: MIT, `openchamber-sdk-LICENSE.txt`.
- `@xmldom/xmldom@0.8.11`: MIT, `xmldom-LICENSE.txt`.
- `fflate@0.8.2`: MIT, `fflate-LICENSE.txt`.
- SDK transitive dependency `zod`: MIT, `zod-LICENSE.txt`.

Editor extensions such as JSZip, ELK, Mermaid, OrgChart and libavoid are not
included. No separate draw.io image, font or stylesheet directories are shipped:
standard stencils are bundled in JavaScript, and the viewer creates its styles
locally.
