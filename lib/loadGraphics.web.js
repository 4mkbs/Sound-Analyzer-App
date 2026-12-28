import { LoadSkiaWeb } from "@shopify/react-native-skia/lib/module/web";
import { loadAsync } from "expo-font";
import { wasmUrl } from "./wasmUrl";

// Icons use this font when it is loaded before them. The app works without it.
const loadIcons = () =>
  loadAsync({ ionicons: wasmUrl("Ionicons.ttf") }).catch((error) =>
    console.error("Could not load the icons", error)
  );

export function loadGraphics(onReady) {
  Promise.all([LoadSkiaWeb({ locateFile: (file) => wasmUrl(file) }), loadIcons()]).then(onReady, (error) => {
    console.error("Could not load the drawing library", error);
    document.querySelector(".loading").textContent =
      "Could not load the app. Check your connection and reload.";
  });
}
