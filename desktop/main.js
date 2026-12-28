// Desktop window around the web build. The files come from the app itself, so
// it works without internet.
const { app, BrowserWindow, protocol, session, shell, systemPreferences } = require("electron");
const { readFile, writeFile } = require("node:fs/promises");
const path = require("node:path");

const ROOT = path.join(__dirname, "dist");
const BASE = "/Sound-Analyzer-App/"; // experiments.baseUrl in app.json
const ORIGIN = "app://sound-analyzer";
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".ttf": "font/ttf",
  ".png": "image/png",
  ".ico": "image/x-icon",
};
// --smoke-test=<folder> starts the app, uses it with a fake microphone, writes
// the result to the folder and quits
const smokeFolder = process.argv.find((a) => a.startsWith("--smoke-test="))?.split("=")[1];

// A secure origin is needed for the microphone, storage and WebAssembly
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);
if (smokeFolder) {
  app.commandLine.appendSwitch("use-fake-device-for-media-stream");
  app.commandLine.appendSwitch("enable-unsafe-swiftshader"); // build machines have no GPU
  app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
}

async function serve(request) {
  const { pathname } = new URL(request.url);
  const name = pathname.startsWith(BASE) ? decodeURIComponent(pathname.slice(BASE.length)) : "";
  const file = path.join(ROOT, name || "index.html");
  if (!file.startsWith(ROOT + path.sep)) return new Response(null, { status: 403 });
  try {
    const type = TYPES[path.extname(file)] ?? "application/octet-stream";
    return new Response(await readFile(file), { headers: { "content-type": type } });
  } catch {
    return new Response(null, { status: 404 });
  }
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1200,
    height: 860,
    minWidth: 360,
    minHeight: 560,
    backgroundColor: "#172650",
    autoHideMenuBar: true,
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(ORIGIN)) event.preventDefault();
  });
  window.loadURL(ORIGIN + BASE);
  return window;
}

async function smokeTest(window) {
  const errors = [];
  window.webContents.on("console-message", ({ level, message }) => {
    if (level === "error" && !/^(INFO|WARNING)/.test(message)) errors.push(message);
  });
  const run = (code) => window.webContents.executeJavaScript(code, true);
  const waitFor = async (what, code) => {
    for (let i = 0; i < 120; i++) {
      if (await run(code).catch(() => false)) return;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error(`${what} did not happen. ${errors.join(" | ")}`);
  };
  const click = (label) => run(`document.querySelector('[aria-label="${label}"]').click()`);
  const picture = async (name) =>
    writeFile(path.join(smokeFolder, `${name}.png`), (await window.webContents.capturePage()).toPNG());
  let result = "ok";
  try {
    await waitFor("Loading", `document.body.innerText.includes("Sound Level")`);
    await waitFor("Icons", `[...document.fonts].some((f) => f.family === "ionicons" && f.status === "loaded")`);
    await click("Start");
    await waitFor("Measuring", `/Average\\s+\\d+\\.\\d/.test(document.body.innerText)`);
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await picture("meter");
    await click("Studio");
    await click("Record");
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await click("Finish recording");
    await waitFor("Editing", `document.body.innerText.includes("Equalizer")`);
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await picture("studio");
    if (errors.length) throw new Error(errors.join(" | "));
  } catch (error) {
    result = `failed: ${error.message}`;
    await picture("failed").catch(() => {});
  }
  await writeFile(path.join(smokeFolder, "result.txt"), result);
  app.exit(result === "ok" ? 0 : 1);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
  app.whenReady().then(async () => {
    protocol.handle("app", serve);
    // Only this app's own page may use the microphone, and nothing else
    const allowed = (permission, origin) =>
      permission === "media" && (origin ?? "").startsWith(ORIGIN);
    session.defaultSession.setPermissionRequestHandler((contents, permission, done, details) =>
      done(allowed(permission, details.requestingUrl) && !details.mediaTypes?.includes("video"))
    );
    session.defaultSession.setPermissionCheckHandler((contents, permission, origin) =>
      allowed(permission, origin)
    );
    if (process.platform === "darwin" && !smokeFolder) {
      await systemPreferences.askForMediaAccess("microphone");
    }
    const window = createWindow();
    if (smokeFolder) smokeTest(window);
    app.on("activate", () => {
      if (!BrowserWindow.getAllWindows().length) createWindow();
    });
  });
}
