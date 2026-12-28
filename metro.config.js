const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push("tflite"); // the sound classification model

// Skia lists Reanimated as optional, but on Android and iOS it fails to load
// without it
config.resolver.resolveRequest = (context, moduleName, platform) =>
  moduleName === "react-native-reanimated" && platform !== "web"
    ? { type: "sourceFile", filePath: path.join(__dirname, "lib/noReanimated.js") }
    : context.resolveRequest(context, moduleName, platform);

module.exports = config;
