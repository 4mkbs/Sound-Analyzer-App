// YAMNet on the phone with TensorFlow Lite. Nothing is sent to a server.
import { loadTensorflowModel } from "react-native-fast-tflite";

let modelPromise;

async function loadModel() {
  const model = await loadTensorflowModel(
    require("../assets/yamnet.tflite"),
    []
  );
  return async (clip) => {
    const [output] = await model.run([clip.buffer]);
    return new Float32Array(output);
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
