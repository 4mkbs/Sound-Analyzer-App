// YAMNet in the browser with LiteRT.js. Nothing is sent to a server.
import { Asset } from "expo-asset";
import { wasmUrl } from "./wasmUrl";

let modelPromise;

async function loadModel() {
  const { loadLiteRt, loadAndCompile, Tensor } = await import("@litertjs/core");
  await loadLiteRt(wasmUrl(""));
  const { uri } = Asset.fromModule(require("../assets/yamnet.tflite"));
  const model = await loadAndCompile(uri, { accelerator: "wasm" });

  return async (clip) => {
    const input = new Tensor(clip, [clip.length]);
    const outputs = await model.run(input);
    const scores = Float32Array.from(await outputs[0].data());
    input.delete();
    outputs.forEach((output) => output.delete());
    return scores;
  };
}

/** Resolves to classify(clip), which gives one score per label. */
export function loadClassifier() {
  modelPromise ??= loadModel().catch((error) => {
    modelPromise = undefined; // allow another try
    throw error;
  });
  return modelPromise;
}
