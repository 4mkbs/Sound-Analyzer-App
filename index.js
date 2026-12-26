import { registerRootComponent } from "expo";
import { loadGraphics } from "./lib/loadGraphics";

// On web the drawing library must be ready before any screen is imported
loadGraphics(() => registerRootComponent(require("./App").default));
