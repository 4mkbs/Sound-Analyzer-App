"""Installs the APK on the running emulator and uses every tab."""
import pathlib
import re
import subprocess
import sys
import time

APP = "com.sakib.audioanalyzer"
apk, out = sys.argv[1], pathlib.Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)


def adb(*args, check=True):
    return subprocess.run(["adb", *args], check=check, capture_output=True, timeout=180).stdout


def picture(name):
    (out / f"{name}.png").write_bytes(adb("exec-out", "screencap", "-p"))


def places():
    """Centre of everything with a label. Needs a screen that stands still."""
    adb("shell", "uiautomator", "dump", "/sdcard/ui.xml", check=False)
    xml = adb("exec-out", "cat", "/sdcard/ui.xml", check=False).decode(errors="replace")
    found = {}
    for node in re.findall(r"<node [^>]*>", xml):
        get = lambda key: re.search(rf'\b{key}="([^"]*)"', node)[1]
        box = list(map(int, re.findall(r"\d+", get("bounds"))))
        for label in (get("text"), get("content-desc")):
            if label:
                found.setdefault(label, ((box[0] + box[2]) // 2, (box[1] + box[3]) // 2))
    return found


def wait_for(label, seconds=90):
    end = time.time() + seconds
    while time.time() < end:
        found = places()
        if label in found:
            return found
        if "Wait" in found:  # the emulator's own "isn't responding" message
            tap(found["Wait"])
        time.sleep(2)
    picture("missing")
    sys.exit(f"'{label}' did not appear. Visible: {sorted(found)}")


def tap(place, pause=4):
    adb("shell", "input", "tap", *map(str, place))
    time.sleep(pause)


def check_alive(step):
    if not adb("shell", "pidof", APP, check=False).strip():
        print(adb("logcat", "-d", "-b", "crash").decode(errors="replace")[-6000:])
        sys.exit(f"The app stopped at: {step}")
    if f"ANR in {APP}" in adb("logcat", "-d", "-b", "all").decode(errors="replace"):
        sys.exit(f"The app stopped responding at: {step}")
    print("ok:", step)


# The emulator's own apps sometimes hang, and their message covers the screen.
# check_alive finds the same problem in this app from the log.
adb("shell", "settings", "put", "global", "hide_error_dialogs", "1")
adb("install", "-r", apk)
adb("shell", "pm", "grant", APP, "android.permission.RECORD_AUDIO")
adb("logcat", "-c")
adb("shell", "am", "start", "-W", "-n", f"{APP}/.MainActivity")
try:
    found = wait_for("Sound Level")
    check_alive("start")
    tap(found["Start"], 8)
    picture("meter")
    check_alive("measuring")
    tap(found["Spectrum"])
    picture("spectrum")
    check_alive("spectrum")
    tap(found["Tone"])
    picture("tone")
    check_alive("tone")
    tap(found["Studio"])
    picture("studio")
    tap(found["Meter"])
    tap(found["Start"])  # the Stop button is in the same place, a little to the right
    tap(found["Studio"])
    found = wait_for("Record", 40)
    tap(found["Record"], 4)
    # The plot moves while recording, so wait for the end by finding the button again
    picture("recording")
    check_alive("recording")
    tap(found["Record"], 6)
    picture("editor")
    check_alive("editor")
    found = wait_for("Equalizer", 40)
    tap(found["Play"], 2)
    picture("playing")
    check_alive("playing")
    tap(found["History"])
    picture("history")
    check_alive("history")
finally:
    log = adb("logcat", "-d", check=False).decode(errors="replace")
    lines = [l for l in log.splitlines() if re.search(r"ReactNativeJS|AndroidRuntime|FATAL|libc  |DEBUG  ", l)]
    (out / "log.txt").write_text("\n".join(lines))
    print("\n".join(lines[-40:]))
