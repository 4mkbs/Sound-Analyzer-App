// The web build serves these files itself, so no CDN is needed.
import { copyFileSync, mkdirSync } from "node:fs";

const from = (path) => new URL(`../node_modules/${path}`, import.meta.url);
const to = new URL("../public/wasm/", import.meta.url);

mkdirSync(to, { recursive: true });
copyFileSync(
  from("canvaskit-wasm/bin/full/canvaskit.wasm"),
  new URL("canvaskit.wasm", to)
);
// The export puts this font in a folder named node_modules, which Cloudflare
// Pages does not serve
copyFileSync(
  from("@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf"),
  new URL("Ionicons.ttf", to)
);
for (const name of ["litert_wasm_internal", "litert_wasm_compat_internal"]) {
  for (const type of ["js", "wasm"]) {
    const file = `${name}.${type}`;
    copyFileSync(from(`@litertjs/core/wasm/${file}`), new URL(file, to));
  }
}
