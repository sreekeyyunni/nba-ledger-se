# Vendored libraries

Served as they are (no build step). Don't edit these files; replace them whole when upgrading.

| File | Source | License |
|---|---|---|
| `preact-htm.js` | npm `htm@3.1.1`, file `preact/standalone.module.js`, unchanged (sha256 `72284e8e9079c87817145df1110f74e8a2aa040b2fc384922e18dfcb46fc1fd7`). Preact 10 + hooks + htm in one ES module | htm: Apache-2.0 (Jason Miller); Preact: MIT (Jason Miller) |

Use: `import {html, render, useState, useEffect, useMemo, useRef} from "../vendor/preact-htm.js";` from a `<script type="module">` file.
