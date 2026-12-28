// Stands in for react-native-reanimated on Android and iOS. Skia calls this one
// function while loading, for videos, and this app has neither videos nor
// Reanimated animations. See metro.config.js.
export const createWorkletRuntime = () => null;
