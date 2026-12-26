import { getDocumentAsync } from "expo-document-picker";
import { decodeFile } from "./studioAudio";

/** Lets the user pick an audio file. Resolves to null when they cancel. */
export async function openAudio() {
  const { canceled, assets } = await getDocumentAsync({ type: "audio/*", base64: false });
  if (canceled) return null;
  const [{ uri, name, file }] = assets;
  const clip = await decodeFile(file ? await file.arrayBuffer() : uri);
  if (file) URL.revokeObjectURL(uri);
  return { ...clip, name: name.replace(/\.[^.]+$/, "") };
}
