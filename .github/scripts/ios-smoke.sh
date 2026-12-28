#!/bin/bash
# Starts the app in a simulator and fails unless its own screen appears.
# Usage: ios-smoke.sh <path to .app> <output folder>
set -euo pipefail
app=$1 out=$2 id=com.sakib.audioanalyzer
mkdir -p "$out"
device=$(xcrun simctl list devices available -j |
  jq -r '[.devices[][] | select(.name | startswith("iPhone"))][-1].udid')
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"
xcrun simctl privacy "$device" grant microphone $id

finish() {
  xcrun simctl io "$device" screenshot "$out/start.png" || true
  xcrun simctl spawn "$device" log show --last 5m --style compact \
    --predicate "processImagePath CONTAINS '$(basename "$app")'" > "$out/log.txt" || true
  find ~/Library/Logs/DiagnosticReports -name '*.ips' -exec cp {} "$out" \; || true
}
trap finish EXIT

xcrun simctl launch "$device" $id
for _ in $(seq 12); do
  sleep 5
  xcrun simctl io "$device" screenshot --type=bmp screen.bmp
  # A crashed or empty app is black or white. The app's background is colourful.
  if python3 .github/scripts/is-colourful.py screen.bmp; then
    xcrun simctl spawn "$device" launchctl list | grep $id
    exit 0
  fi
done
echo "The app's screen did not appear"
exit 1
