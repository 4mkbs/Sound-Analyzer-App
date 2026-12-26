// Used on web, where Analyzer reads the microphone through the browser instead.
// Metro picks nativeMicrophone.native.js on Android and iOS.
export async function startNativeMicrophone() {
  throw new Error("Not available on web");
}
