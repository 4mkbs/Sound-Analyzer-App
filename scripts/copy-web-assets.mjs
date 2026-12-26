// The web build serves these WebAssembly files itself, so no CDN is needed.
import { copyFileSync, mkdirSync } from "node:fs";

const from = (path) => new URL(`../node_modules/${path}`, import.meta.url);
const to = new URL("../public/wasm/", import.meta.url);

mkdirSync(to, { recursive: true });
copyFileSync(
  from("canvaskit-wasm/bin/full/canvaskit.wasm"),
  new URL("canvaskit.wasm", to)
);
for (const name of ["litert_wasm_internal", "litert_wasm_compat_internal"]) {
  for (const type of ["js", "wasm"]) {
    const file = `${name}.${type}`;
    copyFileSync(from(`@litertjs/core/wasm/${file}`), new URL(file, to));
  }
}
