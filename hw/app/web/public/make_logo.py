#!/usr/bin/env python3
"""Draw the InvoiceFlow navigation logo as a transparent 256x256 PNG."""
import struct
import zlib

W = H = 256
pixels = bytearray(W * H * 4)


def blend(x, y, color):
    if not (0 <= x < W and 0 <= y < H):
        return
    i = (y * W + x) * 4
    r, g, b, a = color
    old_a = pixels[i + 3]
    out_a = a + (old_a * (255 - a) + 127) // 255
    if out_a:
        pixels[i] = (r * a + pixels[i] * old_a * (255 - a) // 255 + out_a // 2) // out_a
        pixels[i + 1] = (g * a + pixels[i + 1] * old_a * (255 - a) // 255 + out_a // 2) // out_a
        pixels[i + 2] = (b * a + pixels[i + 2] * old_a * (255 - a) // 255 + out_a // 2) // out_a
    pixels[i + 3] = out_a


def rounded_rect(x0, y0, x1, y1, radius, color):
    for y in range(y0, y1):
        for x in range(x0, x1):
            dx = max(x0 + radius - x, 0, x - (x1 - radius - 1))
            dy = max(y0 + radius - y, 0, y - (y1 - radius - 1))
            if dx * dx + dy * dy <= radius * radius:
                blend(x, y, color)


def line(x0, y0, x1, y1, width, color):
    dx, dy = x1 - x0, y1 - y0
    steps = max(abs(dx), abs(dy)) * 2
    for n in range(steps + 1):
        x = x0 + dx * n / steps
        y = y0 + dy * n / steps
        rad = width / 2
        for py in range(int(y - rad - 1), int(y + rad + 2)):
            for px in range(int(x - rad - 1), int(x + rad + 2)):
                d = ((px + .5 - x) ** 2 + (py + .5 - y) ** 2) ** .5
                if d <= rad:
                    blend(px, py, color)


# A soft blue rounded tile anchors the icon while remaining distinct on a nav bar.
rounded_rect(12, 12, 244, 244, 48, (235, 244, 255, 255))
# Invoice sheet: blue outline, folded corner, and a few bold, legible rules.
paper = (255, 255, 255, 255)
blue = (39, 105, 214, 255)
rounded_rect(59, 43, 193, 212, 17, blue)
rounded_rect(66, 50, 186, 205, 12, paper)
# Folded top-right corner
line(151, 51, 151, 82, 4, blue)
line(151, 82, 183, 82, 4, blue)
line(153, 53, 181, 80, 3, (119, 164, 235, 255))
# Invoice rows
rounded_rect(84, 102, 155, 110, 4, (78, 135, 226, 255))
rounded_rect(84, 121, 167, 128, 3, (178, 204, 244, 255))
rounded_rect(84, 139, 157, 146, 3, (178, 204, 244, 255))
rounded_rect(84, 157, 145, 164, 3, (178, 204, 244, 255))
# Green verification badge and check, placed prominently over the lower-right edge.
green = (28, 174, 116, 255)
for y in range(144, 221):
    for x in range(138, 215):
        if (x - 176) ** 2 + (y - 182) ** 2 <= 38 ** 2:
            blend(x, y, green)
line(157, 182, 171, 196, 9, (255, 255, 255, 255))
line(171, 196, 197, 166, 9, (255, 255, 255, 255))


def chunk(kind, data):
    body = kind + data
    return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xffffffff)


raw = b"".join(b"\x00" + bytes(pixels[y * W * 4:(y + 1) * W * 4]) for y in range(H))
png = b"\x89PNG\r\n\x1a\n"
png += chunk(b"IHDR", struct.pack(">2I5B", W, H, 8, 6, 0, 0, 0))
png += chunk(b"IDAT", zlib.compress(raw, 9))
png += chunk(b"IEND", b"")
with open(__file__.replace("make_logo.py", "logo.png"), "wb") as f:
    f.write(png)
