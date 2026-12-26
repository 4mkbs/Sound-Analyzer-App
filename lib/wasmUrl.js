// The development server ignores the subfolder that the built site uses
const BASE = __DEV__ ? "" : (process.env.EXPO_BASE_URL ?? "");

/** Address of a file from public/wasm. */
export const wasmUrl = (file) => `${BASE}/wasm/${file}`;
