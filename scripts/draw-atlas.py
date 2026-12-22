"""Build editable Sherpa SVG floor plans from the local tile masks prepared by stylemaps.
Run from the repo root with Python, numpy, opencv-python-headless, shapely and svg.path.
Only the resulting SVGs ship with the app. Geometry is in decimetres.
"""
import json
from pathlib import Path

import shapely as sh
from svg.path import parse_path, Move, Line, Close
import cv2 as cv
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "src" / "maps"
OUT.mkdir(exist_ok=True)
INDEX = json.loads((ROOT / "public/maps/styled/index.json").read_text("utf8"))
STYLE = """<style>
  .building { fill:none; stroke:#1a2632; stroke-width:6; stroke-linejoin:round }
  .floor { fill:#70777f; fill-rule:evenodd }
  .equipment { display:none }
  .wall { fill:none; stroke:#0e161e; stroke-width:2.4; stroke-linejoin:round }
  .hull { fill:#1a2632; fill-opacity:.82; stroke:#37414c; stroke-width:3 }
  .rail { fill:none; stroke:#465564; stroke-width:1.8; stroke-linecap:round }
  .stairs { fill:#FFD700; stroke:#1a2632; stroke-width:1.6; stroke-linejoin:round }
  .steps { stroke:#1a2632; fill:none; stroke-width:1.2 }
  .gate { stroke:#91ffe3; stroke-width:3; fill:none }
</style>"""


def outline(d):
    points = []
    for cmd in parse_path(d):
        samples = 1 if isinstance(cmd, (Move, Line, Close)) else 12
        for i in range(1, samples + 1):
            point = cmd.point(i / samples)
            points.append((point.real, point.imag))
    return sh.Polygon(points)


def validate_rings(paths):
    """Resolve crossed outlines from corner fitting using SVG even-odd parity."""
    rings = [outline(d) for d in paths]
    if all(r.is_valid for r in rings) and not any(
            a.overlaps(b) for i, a in enumerate(rings) for b in rings[:i]):
        return paths

    def polygons(shape):
        if isinstance(shape, sh.Polygon):
            if shape.area >= 8:
                yield shape
        elif hasattr(shape, 'geoms'):
            for child in shape.geoms:
                yield from polygons(child)

    region = sh.Polygon()
    for ring in rings:
        for poly in polygons(sh.make_valid(ring)):
            region = region.symmetric_difference(poly)
    region = sh.set_precision(region, .1).simplify(.15)
    result = []
    for poly in polygons(region):
        for loop in [poly.exterior, *poly.interiors]:
            if sh.Polygon(loop).area < 8:
                continue
            x, y = loop.coords[0]
            d = f"M{x:g} {y:g}"
            for a, b in loop.coords[1:-1]:
                d += f"H{a:g}" if y == b else f"V{b:g}" if x == a else f"L{a:g} {b:g}"
                x, y = a, b
            result.append(d + "Z")
    return result



def drafted_ring(points):
    """Square architectural corners. Only ease shallow turns along curved walls."""
    p = points.astype(np.float64)
    for axis in (0, 1):
        delta = abs(np.roll(p, -1, axis=0) - p)
        straight = (delta[:, axis] < 1.65) & (delta[:, 1-axis] > 2.5 * delta[:, axis])
        # Anchor consecutive, almost parallel segments on one shared coordinate.
        for i in np.flatnonzero(straight & ~np.roll(straight, 1)):
            run = [i]
            while straight[run[-1]]:
                run.append((run[-1] + 1) % len(p))
            values = p[run, axis]
            if np.ptp(values) < 2.5:
                p[run, axis] = np.median(values)
    p = np.rint(p)
    p = p[np.any(p != np.roll(p, 1, axis=0), axis=1)]
    if len(p) < 3:
        return ""
    v = p - np.roll(p, 1, axis=0)
    v /= np.linalg.norm(v, axis=1)[:, None]
    dot = (v * np.roll(v, -1, axis=0)).sum(axis=1)
    p = p[dot < .999]
    dot = dot[dot < .999]
    if len(p) < 3:
        return ""
    start = int(dot.argmin())
    p, dot = np.roll(p, -start, axis=0), np.roll(dot, -start)
    pair = lambda a: f"{a[0]:g} {a[1]:g}"
    d = "M" + pair(p[0])
    prev = p[0]
    for i in range(1, len(p)):
        corner = p[i]
        after = p[(i + 1) % len(p)]
        bend = dot[i] > .78 and (dot[i - 1] > .78 or dot[(i + 1) % len(p)] > .78)
        a = (corner + p[i-1]) / 2 if bend else corner
        if not np.array_equal(a, prev):
            d += f"H{a[0]:g}" if a[1] == prev[1] else f"V{a[1]:g}" if a[0] == prev[0] else "L" + pair(a)
        if bend:
            a = (corner + after) / 2
            d += "Q" + pair(corner) + " " + pair(a)
        prev = a
    return d + "Z"


def drawing(mask, origin, scale, layer):
    # Small bolts and rail posts are photographic details, not separate rooms.
    radius = max(1, round(1.35 / scale[0]))
    kernel = np.ones((2 * radius + 1, 2 * radius + 1), np.uint8)
    floor = cv.morphologyEx(mask, cv.MORPH_OPEN, kernel)
    rails = ""
    if layer[:2] in {"08", "09", "10", "11", "12"}:
        # Both external railings are straight runs, interrupted by cabin walls.
        u = np.abs(origin[0] + (np.arange(mask.shape[1]) + .5) * scale[0])
        v = origin[1] + (np.arange(mask.shape[0]) + .5) * scale[1]
        band = (v >= 204) & (v < 505)
        posts = mask[np.ix_(band, (u >= 129) & (u < 136))].any(axis=1)
        if posts.any():
            a, b = np.rint(v[band][posts][[0, -1]]).astype(int)
            floor[np.ix_(band, (u > 127) & (u < 138))] = 0
            rails = f'M-130 {a}V{b}M130 {a}V{b}'
    # Only major floor plates are visible. Never turn a discarded island's
    # inner rings into new islands. Retain the isolated stair landing on 07.
    count, labels, stats, _ = cv.connectedComponentsWithStats(floor)
    plates = 2 if layer[:2] in {"05", "08"} else 1
    keep = sorted(range(1, count), key=lambda i: -stats[i, cv.CC_STAT_AREA])[:plates]
    if layer.startswith("07_"):
        col, row = np.floor(([-13, 406] - origin) / scale).astype(int)
        if not labels[row, col]:
            raise ValueError("Missing stair landing on deck 07")
        keep.append(labels[row, col])
    floor = np.isin(labels, keep).astype(np.uint8)
    paths = []
    for c in cv.findContours(floor, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE)[0]:
        area = cv.contourArea(c) * scale.prod()
        if area < 45:
            continue
        p = (c[:, 0].astype(np.float32) + .5) * scale + origin
        (x, y), r = cv.minEnclosingCircle(p)
        if r >= 7 and area > .925 * np.pi * r**2:
            x, y, r = round(x), round(y), round(r)
            paths.append(f"M{x-r} {y}a{r} {r} 0 1 0 {2*r} 0a{r} {r} 0 1 0 {-2*r} 0Z")
            continue
        poly = cv.approxPolyDP(p, 1.65, True)[:, 0]
        ring = drafted_ring(poly)
        if ring:
            paths.append(ring)
    cleaned = validate_rings(paths)
    # Checking the fitted curves catches islands introduced after component filtering.
    outlines = [outline(d) for d in cleaned]
    plates = [r for r in outlines if not any(q.contains(r) for q in outlines if q is not r)]
    if len(plates) != len(set(keep)) or any(not r.is_valid for r in outlines):
        raise ValueError(f"{layer}: unexpected floor fragments or invalid outline")
    if any(r.area < 3000 for r in plates):
        raise ValueError(f"{layer}: isolated floor smaller than 30 square metres")
    return "\n      ".join(cleaned), rails



def contours(mask, origin, scale, minimum, tolerance, rectangular=False):
    """Vector rings, including courtyards and narrow gaps. Ignore sub-grid debris."""
    # Contours follow pixel centres. Subdivide before tracing to reduce the
    # half-pixel bias at both sides of a narrow doorway, without joining regions.
    if not rectangular:
        mask = cv.resize(mask, None, fx=2, fy=2, interpolation=cv.INTER_NEAREST)
        scale = scale / 2
    result = []
    for curve in cv.findContours(mask, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE)[0]:
        area = cv.contourArea(curve) * scale[0] * scale[1]
        if area < minimum:
            continue
        points = (curve[:, 0].astype(np.float32) + .5) * scale + origin
        points = cv.approxPolyDP(points, tolerance, True)[:, 0]
        if len(points) < 3:
            continue
        if rectangular:
            rect = cv.minAreaRect(points)
            w, h = rect[1]
            if min(w, h) < 3 or max(w, h) > 120:
                continue
            if area < w * h * .48 or min(w, h) < 5:
                continue
            centre, dims, angle = rect
            nearest = round(angle / 45) * 45
            points = cv.boxPoints((centre, dims, nearest if abs(nearest - angle) < 12 else angle))
        points = np.rint(points * (1 if rectangular else 10)).astype(int)
        if not rectangular:
            points = [[format(v / 10, ".1f").removesuffix(".0") for v in point] for point in points]
        x, y = points[0]
        d = f"M{x} {y}"
        for a, b in points[1:]:
            if a != x or b != y:
                d += f"H{a}" if y == b else f"V{b}" if x == a else f"L{a} {b}"
            x, y = a, b
        result.append(d + "Z")
    return "\n      ".join(result)


def stair(x, y, width, height, angle=0, both=False):
    mid = width / 2
    steps = "".join(f"M1 {j}H{width-1}" for j in range(4, height - 2, 4))
    arrows = f"M{mid-4} 8l4 -5 4 5"
    if both:
        arrows += f"M{mid-4} {height-8}l4 5 4 -5"
    return (f'<g class="stairs" transform="translate({x} {y}) rotate({angle}) translate({-mid} {-height/2})">'
            f'<rect width="{width}" height="{height}" rx="1"/><path class="steps" d="{steps}"/>'
            f'<path stroke="#FFD700" fill="none" stroke-width="5" d="{arrows}"/>'
            f'<path class="steps" style="stroke-width:2" d="{arrows}"/></g>')


def details(key, layer):
    if key == "Labyrinth":
        pits = json.loads((ROOT / "src/lib/pits.json").read_text("utf8"))
        for x, z in pits:
            yield (f'<g transform="translate({round(z*10)} {round(x*10)})" stroke="#ff6753" stroke-width="1.5">'
                   '<rect x="-17" y="-17" width="34" height="34" fill="#2c171b"/>'
                   '<path fill="none" d="M-10 8l5 -12 5 12 5 -12 5 12"/></g>')
    if key != "Icebreaker":
        return
    n = int(layer[:2])
    if n == 12:
        yield '<path class="gate" d="M-73 230H-60M60 230H73"/>'
    if n in (12,13):
        for x in (-86, 86):
            yield stair(x, 212 if n == 12 else 243, 12, 25, 180 if n == 12 else 0)
    if n in (13,14):
        for x in (-92, 92):
            yield stair(x, 344, 12, 26, 180 if n == 13 else 0)
    if n in (14,15):
        yield stair(-69 if n == 14 else -46, 349 if n == 14 else 330, 11, 24, 0 if n == 14 else 180)
    if n == 14:
        yield '<path fill="none" stroke="#0e161e" stroke-width="3" d="M-166 388H-82M-69 388H-59V348H59V388H166M-166 438H166"/>'
        yield '<path class="gate" d="M-82 388H-69"/>'
    if n == 15:
        yield '<rect x="9" y="361" width="13" height="13" rx="2" fill="#142329" stroke="#91ffe3" stroke-width="2"/>'


def landmarks(key, layer):
    if key == "Icebreaker":
        n = int(layer[:2])
        if n == 7:
            yield '<g transform="translate(0 -660)" fill="none" stroke="#c6c2c2"><circle r="63" stroke-width="3"/><path stroke-width="10" d="M-22 -32v64M22 -32v64M-22 0h44"/></g>'
        if n in (6, 7):
            for x in (-90, 90):
                yield stair(x, -254, 14, 24, 0 if n == 6 else 180)
        if 5 <= n < 12:
            yield stair(-13, 406, 15, 48, 90, n > 5)
        if n in (0, 1):
            yield stair(0, -198, 10, 22, 90 if n == 0 else -90)
        if n in (1, 2):
            for x in (-72, 78):
                for z in (-157, -10):
                    yield stair(x, z, 11, 26, 0 if n == 1 else 180)
        if n in (2, 3):
            for x in (-95, 96):
                yield stair(x, -70, 12, 25, 180 if n == 2 else 0)
        if 1 <= n <= 6:
            yield stair(10 if n == 4 else 0, -236 if n == 4 else -220, 10, 23,
                        90 if n % 2 else -90, 1 < n < 6)
    if key == "Lab":
        for z, x in [(-3358, -1215), (-3055, -2520)]:
            yield stair(z, x, 16, 25, 180 if layer == "2nd" else 0, layer == "1st")
        if layer != "technical":
            for z, x, angle in [(-3805,-2540,0), (-3805,-2080,180), (-4130,-1860,180), (-4130,-1550,0)]:
                yield stair(z, x, 15, 29, angle if layer == "1st" else angle+180)
        yield stair(-4166, -1126, 20, 26, 180 if layer == "2nd" else 0, layer == "1st")
        yield '<path class="gate" d="M-4171 -1136h10"/>'
        if layer != "technical":
            for z in (-3506, -3350, -3828, -3042):
                for x in (-1854, -1545):
                    yield stair(z, x, 26, 100, 180 if (x == -1545) != (layer == "2nd") else 0)


# Same hull on all decks. Never part of the routing mask.
HULL = ('M-178 -500Q-178 -780 -112 -863Q-99 -881 -68 -881H68Q99 -881 112 -863'
        'Q178 -780 178 -500V488C178 655 58 881 0 881C-58 881 -178 655 -178 488Z')


def floor(key, url, info, default, scale, offset):
    layer = url.split("/")[-4]
    name = "floor-" + layer
    image = cv.imread(str(ROOT / "public" / info["file"]), cv.IMREAD_UNCHANGED)
    h, w = image.shape[:2]
    tile = info["ts"] / 2 ** info["z"]
    origin = ((np.array([info["x0"], info["y0"]]) * tile - offset) * 10 / scale).astype(np.float32)
    size = np.array([info["nx"], info["ny"]]) * tile * 10 / scale
    pixel = (size / [w, h]).astype(np.float32)
    frame = " ".join(f"{v:.5f}" for v in [*origin, *size])
    grid = " ".join(str(info[k]) for k in ("x0", "y0", "nx", "ny", "ts", "z"))
    visible = '' if default else ' display="none"'
    if layer.startswith("07_"):
        visible += ' data-hull-frame="true"'
    solid = (image[:, :, 3] > 127).astype(np.uint8)
    # Focus the initial view on substantial parts of the floor, ignoring
    # distant railing fragments. All geometry remains available by zooming out.
    stats = cv.connectedComponentsWithStats(solid)[2][1:]
    large = stats[stats[:, 4] >= stats[:, 4].max() * (.05 if layer.startswith("12_") else .015)]
    start = large[:, :2].min(axis=0)
    end = (large[:, :2] + large[:, 2:4]).max(axis=0)
    focus = " ".join(f"{v:.2f}" for v in [*(origin + start * pixel), *((end - start) * pixel)])
    yield f'  <g id="{name}" data-tiles="{url}" data-grid="{grid}" data-box="{frame}" data-focus="{focus}"{visible}>'
    green = image[:, :, 1]
    # Remove isolated specks; do not dilate the floor across wall gaps.
    walk = contours(solid, origin, pixel, 8, .36)
    rings, rails = drawing(solid, origin, pixel, layer)
    yield f'    <defs><path id="plan-{layer}" fill-rule="evenodd" d="{rings}"/>'
    yield f'      <path id="walk-{layer}" fill-rule="evenodd" d="{walk}"/>'
    yield f'      <clipPath id="inside-{layer}"><use href="#plan-{layer}" clip-rule="evenodd"/></clipPath></defs>'
    if key == "Icebreaker":
        yield f'    <path class="hull" d="{HULL}"/>'
        if 7 <= int(layer[:2]) <= 12:
            yield '    <path fill="#263441" stroke="#37414c" stroke-width="2" d="M-130 128H130V505H-130Z"/>'
    yield f'    <use class="building" href="#plan-{layer}"/>'
    yield f'    <use class="floor" href="#plan-{layer}"/>'
    yield f'    <g clip-path="url(#inside-{layer})">'
    if key == "Labyrinth":
        yield '      <path fill="#a45750" opacity=".46" d="M67 -94H368V-112H457V-58H504V42H122V-4H67Z"/>'
    radius = max(1, round(2.0 / pixel[0]))
    kernel = cv.getStructuringElement(cv.MORPH_RECT, (radius, radius))
    # Equipment affects route cost only. atlas.ts replaces the plan style for navigation.
    mask = cv.erode(solid, kernel, iterations=3) & (green < 59).astype(np.uint8)
    mask = cv.morphologyEx(mask, cv.MORPH_CLOSE, kernel)
    mask = cv.morphologyEx(mask, cv.MORPH_OPEN, kernel)
    data = contours(mask, origin, pixel, 65, 1.6, True)
    if data:
        yield f'      <path class="equipment" d="{data}"/>'
    yield f'      <use class="wall" href="#plan-{layer}"/>'
    for mark in landmarks(key, layer):
        yield "      " + mark
    yield '    </g>'
    if rails:
        yield f'    <path class="rail" d="{rails}"/>'
    # On the officers' deck the flight is visible through a stair opening.
    # Its symbol lies over the void and must not extend the walkable polygon.
    if key == "Icebreaker" and layer.startswith("12_"):
        yield "    " + stair(-13, 406, 15, 48, -90)
    for mark in details(key, layer):
        yield "    " + mark
    yield '  </g>'


def build(key, slug, scale, offset, view, default, count):
    entries = sorted((url, v) for url, v in INDEX.items() if f"/maps/{slug}/" in url)
    if len(entries) != count:
        raise ValueError(f"{key}: expected {count} floor masks, found {len(entries)}")
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view}">',
             f'  <title>Sherpa · {key}</title>',
             f'  <desc>Sherpa · 10 units per metre.</desc>', STYLE]
    for url, entry in entries:
        parts.extend(floor(key, url, entry, f"/{default}/" in url, scale, np.array(offset)))
    parts.append('</svg>')
    (OUT / f"{key}.svg").write_text("\n".join(parts) + "\n", encoding="utf8", newline="\n")


if __name__ == "__main__":
    build("Lab", "labs_v4", .575, (281.2, 193.7), "-4800 -2950 2950 2250", "1st", 3)
    build("Labyrinth", "labyrinth", 2.115, (85.5, 128), "-380 -540 1160 1100", "main", 1)
    build("Icebreaker", "icebreaker", 1.45, (128, 128), "-210 -890 420 1780", "06_infirmary", 16)
