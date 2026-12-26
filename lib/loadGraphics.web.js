import { LoadSkiaWeb } from "@shopify/react-native-skia/lib/module/web";
import { wasmUrl } from "./wasmUrl";

export function loadGraphics(onReady) {
  LoadSkiaWeb({ locateFile: (file) => wasmUrl(file) }).then(onReady, (error) => {
    console.error("Could not load the drawing library", error);
    document.querySelector(".loading").textContent =
      "Could not load the app. Check your connection and reload.";
  });
}
