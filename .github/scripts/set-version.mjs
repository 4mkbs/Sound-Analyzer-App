// Gives the stores a build number that follows from the version in app.json
import { readFileSync, writeFileSync } from "node:fs";

const file = new URL("../../app.json", import.meta.url);
const config = JSON.parse(readFileSync(file, "utf8"));
const [major, minor, patch] = config.expo.version.split(".").map(Number);
const build = major * 10000 + minor * 100 + patch;
config.expo.android.versionCode = build;
config.expo.ios.buildNumber = String(build);
writeFileSync(file, JSON.stringify(config, null, 2) + "\n");
console.log(`${config.expo.version} is build ${build}`);
