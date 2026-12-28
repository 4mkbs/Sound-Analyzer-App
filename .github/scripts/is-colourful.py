"""Succeeds if a third of an uncompressed BMP picture has a strong colour.

The dark blue start screen (#172650) must not count, only the app's own background."""
import struct
import sys

data = open(sys.argv[1], "rb").read()
start, width, height = struct.unpack_from("<I", data, 10)[0], *struct.unpack_from("<ii", data, 18)
size = struct.unpack_from("<H", data, 28)[0] // 8
row = (width * size + 3) // 4 * 4
colourful = total = 0
for y in range(0, abs(height), 20):
    for x in range(0, width, 20):
        at = start + y * row + x * size
        blue_green_red = data[at : at + 3]
        colourful += max(blue_green_red) - min(blue_green_red) > 75
        total += 1
print(f"{colourful}/{total} coloured samples")
sys.exit(colourful * 3 < total)
