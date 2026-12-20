"""Build editable Sherpa SVG floor plans from the local tile masks prepared by stylemaps.
Run from the repo root with Python, numpy and opencv-python-headless.
Only the resulting SVGs ship with the app. Geometry is in decimetres.
"""
import json
from pathlib import Path

import cv2 as cv
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "src" / "maps"
OUT.mkdir(exist_ok=True)
INDEX = json.loads((ROOT / "public/maps/styled/index.json").read_text("utf8"))
STYLE = """<style>
  .building { fill:none; stroke:#13232e; stroke-width:6; stroke-linejoin:round }
  .floor { fill:#788791; stroke:none; stroke-linejoin:round; fill-rule:evenodd }
  .equipment { fill:#304251; stroke:#1b2e3d; stroke-width:1; stroke-linejoin:round; fill-rule:evenodd }
  .wall { fill:none; stroke:#253342; stroke-width:3.5; stroke-linejoin:round }
  .steel { fill:#c2cdd1; stroke:#53616f; stroke-width:1; fill-rule:evenodd }
  .marking { fill:none; stroke:#deecea; stroke-width:1.6 }
  .stairs { fill:#eabc70; stroke:#493e31; stroke-width:1.6; stroke-linejoin:round }
  .steps { stroke:#604a30; fill:none; stroke-width:1.1 }
  .gate { stroke:#91ffe3; stroke-width:3; fill:none }
  .lab-zone { fill:#44969d; fill-opacity:.36 }
  .storage { fill:#c99256; fill-opacity:.33 }
  .medical { fill:#7999bd; fill-opacity:.53 }
  .deck { fill:#698996 }
  .maze { fill:#8c8c86 }
</style>"""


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
            if area > w * h * .65:
                points = cv.boxPoints(rect)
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


def stair(x, y, width, height, angle=0):
    steps = "".join(f"M0 {j}h{width}" for j in range(4, height, 4))
    return (f'<g class="stairs" transform="translate({x} {y}) rotate({angle}) translate({-width/2} {-height/2})">'
            f'<rect width="{width}" height="{height}"/><path class="steps" d="{steps}"/></g>')


def architecture(key, layer):
    """Fixed landmarks in projected game coordinates. This layer does not define walkability."""
    if key == "Labyrinth":
        # Pipes along the central hall, sumps, drain grates and the southern tracks.
        yield '<path fill="#547780" d="M-240 -190H-8V-106H-40V-12H-240ZM-30 -218H483V-187H-30ZM471 -131H760V311H480V274H599V-49H470Z"/>'
        yield '<path fill="#ad966f" d="M-90 -95H526V42H-90ZM-70 -520H-200V-244H-70Z"/>'
        yield '<path fill="#657687" d="M30 247H682V561H30ZM384 -496H800V-215H384Z"/>'
        yield '<path fill="url(#plate)" d="M-90 -95H526V42H-90ZM30 247H682V561H30Z"/>'
        yield '<path fill="#95be54" d="M488 -411h98v51h-98zM394 277h22v24h-22z"/>'
        yield '<path stroke="#3f5935" stroke-width="3" fill="none" d="M503 -400l14 27 14 -27zM540 -400l14 27 14 -27z"/>'
        for x, y in [(198, -16), (443, 19), (102, 209), (-55, -77), (412, -144), (113, 110), (198, 162)]:
            yield f'<rect x="{x-11}" y="{y-11}" width="22" height="22" fill="url(#grille)" stroke="#465261" stroke-width="2"/>'
        for d in ("M-65 -102H167L259 -10H380", "M-54 -10H142L211 59H382",
                  "M160 -99V-65L254 30H431V-18", "M-33 132H150V216", "M98 482L345 235M215 490L402 303"):
            yield f'<path d="{d}" fill="none" stroke="#435263" stroke-width="6"/><path d="{d}" fill="none" stroke="#93a6ac" stroke-width="2"/>'
        yield '<circle cx="279" cy="6" r="16" fill="none" stroke="#ccde82" stroke-width="3"/>'
        yield '<path d="M269 -4l20 20m-20 0 20 -20" stroke="#ccde82" stroke-width="3"/>'
        return
    if key == "Icebreaker":
        n = int(layer[:2])
        if n <= 4:
            yield '<path fill="url(#plate)" d="M-240 -880h480v1760h-480z"/>'
        if n in (5, 6):
            yield '<path stroke="#cedad7" stroke-width="1.5" stroke-dasharray="13 8" fill="none" d="M-158 -445V513M158 -445V513"/>'
        if n == 6:
            yield '<path class="marking" d="M-142 574H142L0 827ZM0 574V821M-36 751H36" opacity=".6"/>'
            yield '<path fill="#bac7c9" stroke="#364655" stroke-width="2" d="M-34 598h68v24h-68zM-60 554h15v18h-15zM45 554h15v18H45z"/>'
        if n == 7:
            yield '<path d="M-140 -535H140M-132 -747H132" class="marking" stroke-dasharray="9 6"/>'
        if n in (9, 10, 11):
            yield '<path fill="#656d86" d="M-154 108h63v417h-63zM91 108h63v417H91z"/>'
        return
    if layer == "technical":
        yield '<path fill="url(#plate)" d="M-4800 -2990h3000v2300h-3000z"/>'
        yield '<circle cx="-3440" cy="-1630" r="31" fill="#b0c779" stroke="#364451" stroke-width="7"/>'
        yield '<path stroke="#49576a" stroke-width="6" d="M-3440 -1960v315m-40 -40h85"/>'
        return
    if layer != "1st":
        yield '<rect x="-3455" y="-1735" width="22" height="66" rx="11" fill="#455b69" stroke="#d3d9d6" stroke-width="2"/>'
        return
    # Bays, cars and crossing on the west side.
    yield '<path class="marking" d="M-4780 -2370h540M-4780 -2260h540M-4190 -2420h304M-4190 -2200h304" stroke-dasharray="26 13"/>'
    for y in (-2505, -2178):
        slots = "".join(f"M{x} {y}v60" for x in range(-4250, -3930, 30))
        yield f'<path class="marking" d="{slots}"/>'
    for x, y, a in [(-4490,-2336,-13),(-4437,-2282,-70),(-4382,-2340,14),(-4040,-2470,0),(-3980,-2470,-8),
                    (-4097,-2146,3),(-4167,-2262,-29),(-4037,-2263,0),(-4000,-2263,0),(-3878,-2255,20),(-3981,-2350,90)]:
        yield f'<g transform="translate({x} {y}) rotate({a})"><rect x="-10" y="-22" width="20" height="44" rx="5" fill="#33475b" stroke="#172d3c" stroke-width="2"/><path fill="#8fa4b1" d="M-8 -13h16l-2 7h-12zM-8 14h16l-2 -6h-12z"/></g>'
    yield '<path fill="url(#hazard)" d="M-4110 -2340h115v47h-115z"/>'
    # Atrium, planters, reception and server racks.
    yield '<path fill="#536778" d="M-3910 -1940h940v33h-940zM-3900 -1514h895v37h-895zM-3460 -1950h33v544h-33z"/>'
    yield '<g stroke="#3c564f" stroke-width="3" fill="#73a58b">'
    for x in (-3650, -3340):
        for y in (-2410,-2265):
            yield f'<path d="M{x} {y}h92l-46 89z"/>'
    yield '</g>'
    yield '<path fill="#446776" stroke="#b1cdc8" stroke-width="3" d="M-3480 -1785h80v137h-80zM-3750 -1850h34v46h-34zM-3215 -1850h34v46h-34z"/>'
    yield '<path fill="#2a3e50" d="M-3447 -1770h27v101h-27z"/>'
    yield '<circle cx="-3430" cy="-2317" r="54" fill="none" stroke="#354757" stroke-width="8"/>'
    for y in (-1338, -1235):
        for x in (-3250, -3067):
            yield f'<rect x="{x}" y="{y}" width="136" height="64" fill="#627584"/>'
            for i in range(4):
                yield f'<path fill="url(#grille)" stroke="#37495b" stroke-width="2" d="M{x+12+i*32} {y+10}h14v44h-14z"/>'
    yield '<path fill="#4a677b" stroke="#cfddd9" stroke-width="4" d="M-3120 -2490h180v235h-180zM-3120 -2373h180"/>'
    yield '<circle cx="-3030" cy="-2373" r="27" class="marking"/>'
    yield '<path class="marking" stroke-dasharray="15 7" d="M-2880 -2010v625M-2490 -2010v625M-2870 -1760h895M-2870 -1630h895"/>'
    for x in (-2770, -2690, -2605):
        for y in (-1990, -1580):
            yield f'<path stroke="#efd190" stroke-width="3" fill="none" d="M{x} {y}h55v160h-55z"/>'
    yield '<path fill="url(#hazard)" d="M-4010 -2340h190v45h-190z"/>'



def landmarks(key, layer):
    if key == "Icebreaker":
        n = int(layer[:2])
        if n == 7:
            yield '<g class="marking" transform="translate(0 -660)"><circle r="63" stroke-width="4"/><path stroke-width="11" d="M-22 -32v64M22 -32v64M-22 0h44"/></g>'
        if n in (6, 7):
            for x in (-90, 90):
                yield stair(x, -254, 10, 24)
        if 5 <= n < 12:
            yield stair(-13, 406, 15, 48, 90)
        return
    if key != "Lab":
        return
    yield stair(-4190, -1100, 17, 36)
    yield stair(-4168, -1075, 17, 32, 90)
    yield '<path class="gate" d="M-4171 -1136h10"/>'
    if layer != "technical":
        for z in (-3506, -3364):
            for x in (-1854, -1545):
                yield stair(z, x, 24, 100)


def zones(key, layer):
    if key == "Lab" and layer != "technical":
        yield '<path class="lab-zone" d="M-3920 -1980h980v590h-980z"/>'
        yield '<path class="storage" d="M-2930 -2000h450v140h530v195h-530v270h-450zM-4900 -2510h1100v400h-1100z"/>'
        yield '<path class="medical" d="M-4210 -1400h420v210h-420z"/>'
    if key == "Icebreaker" and layer[:2] in ("05", "06", "07"):
        yield '<path class="lab-zone" d="M-210 -900h420V190h-420z"/>'
    if key == "Icebreaker" and layer[:2] == "06":
        yield '<path class="medical" d="M-130 200h260v340h-260z"/>'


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
    rings = contours(solid, origin, pixel, 8, .36)
    extra = {"Lab": "", "Icebreaker": " deck", "Labyrinth": " maze"}[key]
    yield f'    <defs><path id="plan-{layer}" fill-rule="evenodd" d="{rings}"/>'
    yield f'      <clipPath id="inside-{layer}"><use href="#plan-{layer}" clip-rule="evenodd"/></clipPath></defs>'
    yield f'    <use class="building" href="#plan-{layer}"/>'
    yield f'    <use class="floor{extra}" href="#plan-{layer}"/>'
    yield f'    <g clip-path="url(#inside-{layer})">'
    yield '      <g class="art">'
    yield '        <defs>'
    for name, color, base, step, angle in [
        ("grille", "#304251", "#8395a5", 4, 0),
        ("plate", "#1b35431f", "none", 8, 45),
        ("hazard", "#695940", "#e9c777", 10, 45),
    ]:
        yield f'          <pattern id="{name}-{layer}" width="{step}" height="{step}" patternUnits="userSpaceOnUse" patternTransform="rotate({angle})"><rect width="{step}" height="{step}" fill="{base}"/><rect width="{step/2}" height="{step}" fill="{color}"/></pattern>'
    yield '        </defs>'
    for mark in zones(key, layer):
        yield "      " + mark
    for mark in architecture(key, layer):
        yield "        " + mark.replace("url(#plate)", f"url(#plate-{layer})").replace("url(#hazard)", f"url(#hazard-{layer})").replace("url(#grille)", f"url(#grille-{layer})")
    yield '      </g>'
    radius = max(1, round(2.0 / pixel[0]))
    kernel = cv.getStructuringElement(cv.MORPH_RECT, (radius, radius))
    for cls, sample, area in [("equipment", green < 59, 30), ("steel", green > 175, 27)]:
        mask = cv.erode(solid, kernel, iterations=3) & sample.astype(np.uint8)
        mask = cv.morphologyEx(mask, cv.MORPH_CLOSE, kernel)
        mask = cv.morphologyEx(mask, cv.MORPH_OPEN, kernel)
        data = contours(mask, origin, pixel, area, 1.6, True)
        if data:
            yield f'      <path class="{cls}" d="{data}"/>'
    yield f'      <use class="wall" href="#plan-{layer}"/>'
    for mark in landmarks(key, layer):
        yield "      " + mark
    yield '    </g>'
    # On the officers' deck the flight is visible through a stair opening.
    # Its symbol lies over the void and must not extend the walkable polygon.
    if key == "Icebreaker" and layer.startswith("12_"):
        yield "    " + stair(-13, 406, 15, 48, 90)
    yield '  </g>'


def build(key, slug, scale, offset, view, default, count):
    entries = sorted((url, v) for url, v in INDEX.items() if f"/maps/{slug}/" in url)
    if len(entries) != count:
        raise ValueError(f"{key}: expected {count} floor masks, found {len(entries)}")
    source = "TarkovBOT.eu via Tarkov.dev" if key == "Icebreaker" else "Tarkov.dev"
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view}">',
             f'  <title>Sherpa · {key}</title>',
             f'  <desc>Vector plan by Sherpa. Floor outlines derived from {source} map tiles. 10 units per metre.</desc>', STYLE]
    for url, entry in entries:
        parts.extend(floor(key, url, entry, f"/{default}/" in url, scale, np.array(offset)))
    parts.append('</svg>')
    (OUT / f"{key}.svg").write_text("\n".join(parts) + "\n", encoding="utf8", newline="\n")


if __name__ == "__main__":
    build("Lab", "labs_v4", .575, (281.2, 193.7), "-4800 -2950 2950 2250", "1st", 3)
    build("Labyrinth", "labyrinth", 2.115, (85.5, 128), "-380 -540 1160 1100", "main", 1)
    build("Icebreaker", "icebreaker", 1.45, (128, 128), "-210 -890 420 1780", "06_infirmary", 16)
