"""Writes src/ui/icons/*.xml. Strokes unless the path starts with '#', which means filled."""
import math, pathlib
C = lambda x, y, r: f"M{x-r},{y} a{r},{r} 0 1 1 {2*r},0 a{r},{r} 0 1 1 {-2*r},0 Z"
REPEAT = "M17,3 L20,6 L17,9 M20,6 H7 a3,3 0 0 0 -3,3 V11 M7,21 L4,18 L7,15 M4,18 H17 a3,3 0 0 0 3,-3 V13"
EYE = "M2.5,12 C5,7.5 8.3,5.5 12,5.5 C15.7,5.5 19,7.5 21.5,12 C19,16.5 15.7,18.5 12,18.5 C8.3,18.5 5,16.5 2.5,12 Z " + C(12, 12, 3)
BOOKMARK = "M8.5,4 H15.5 a1.5,1.5 0 0 1 1.5,1.5 V20 L12,16 L7,20 V5.5 a1.5,1.5 0 0 1 1.5,-1.5 Z"
# A rosette with a star cut out of it, which is drawn the other way round.
at = lambda r, a: f"{12 + r * math.sin(math.radians(a)):.2f},{12 - r * math.cos(math.radians(a)):.2f}"
ROSETTE = f"M{at(9, 0)} " + " ".join(f"A3.9,3.9 0 0 1 {at(9, 45 * k)}" for k in range(1, 9)) + " Z " + " ".join(
    "ML"[i > 0] + at(2.5 if i % 2 else 5.6, -36 * i) for i in range(10)) + " Z"
# A tick, and the same cut out of a disc: its outline, drawn the other way round.
def outline(points, half):
    (ax, ay), (bx, by), (cx, cy) = points
    unit = lambda x, y: (x / math.hypot(x, y), y / math.hypot(x, y))
    (ux, uy), (vx, vy) = unit(bx - ax, by - ay), unit(cx - bx, cy - by)
    turn = half / (1 + ux * vx + uy * vy)
    joint = (turn * (uy + vy), -turn * (ux + vx))
    side = lambda x, y, dx, dy: f"{x + dx:.2f},{y + dy:.2f}"
    arc = f"A{half},{half} 0 0 0 "
    return " ".join([
        "M" + side(ax, ay, half * uy, -half * ux), arc + side(ax, ay, -half * uy, half * ux),
        "L" + side(bx, by, -joint[0], -joint[1]), "L" + side(cx, cy, -half * vy, half * vx),
        arc + side(cx, cy, half * vy, -half * vx), "L" + side(bx, by, *joint), "Z"])
TICK = ((8, 12.3), (10.9, 15.2), (16.1, 9.3))
ICONS = {
  "home": "M4,11 L12,4 L20,11 V20 H14.5 V14.5 H9.5 V20 H4 Z",
  "search": C(10.5, 10.5, 6.5) + " M15.3,15.3 L20,20",
  "user": C(12, 8, 3.7) + " M5,20 C5.5,16 8.3,14.3 12,14.3 C15.7,14.3 18.5,16 19,20",
  "back": "M20,12 H4.5 M11,5.5 L4.5,12 L11,18.5",
  "close": "M6,6 L18,18 M18,6 L6,18",
  "chevron_down": "M5,9 L12,16 L19,9",
  "chevron_right": "M9,5 L16,12 L9,19",
  "chevron_left": "M15,5 L8,12 L15,19",
  "text": "M5,6 H19 M5,10.5 H19 M5,15 H19 M5,19.5 H13",
  "share": "M12,15 V4 M7.8,8 L12,3.8 L16.2,8 M5,12.5 V20 H19 V12.5",
  "download": "M12,4 V15 M7.5,10.5 L12,15 L16.5,10.5 M5,20 H19",
  "play": "#M8,5 L19,12 L8,19 Z",
  "pause": "#M7,5 H10.2 V19 H7 Z M13.8,5 H17 V19 H13.8 Z",
  "next": "#M6,6 L14.5,12 L6,18 Z M16,6 H18 V18 H16 Z",
  "previous": "#M18,6 L9.5,12 L18,18 Z M6,6 H8 V18 H6 Z",
  "rewind": "M12,5 A7.5,7.5 0 1 1 5.2,9.3 M12,1.8 L8.8,5 L12,8.2",
  "forward": "M12,5 A7.5,7.5 0 1 0 18.8,9.3 M12,1.8 L15.2,5 L12,8.2",
  "repeat": REPEAT, "repeat_one": REPEAT + " M10.8,10.9 L12.3,9.9 V14.3",
  "clock": C(12, 12, 8) + " M12,7.5 V12 L15,14",
  "mic": "M12,3.5 a2.8,2.8 0 0 1 2.8,2.8 V11 a2.8,2.8 0 0 1 -5.6,0 V6.3 A2.8,2.8 0 0 1 12,3.5 Z M5.5,11 a6.5,6.5 0 0 0 13,0 M12,17.5 V21",
  "voice": "M4.5,10 V14 M8.3,6.5 V17.5 M12,3.5 V20.5 M15.7,7.5 V16.5 M19.5,10 V14",
  "audio": "M4.5,14 V12 a7.5,7.5 0 0 1 15,0 V14 M4.5,14 h3 v5.5 h-1.5 a1.5,1.5 0 0 1 -1.5,-1.5 Z M19.5,14 h-3 v5.5 h1.5 a1.5,1.5 0 0 0 1.5,-1.5 Z",
  "book": "M12,6.5 C10,5 7,4.5 4,4.8 V18.3 C7,18 10,18.5 12,20 C14,18.5 17,18 20,18.3 V4.8 C17,4.5 14,5 12,6.5 Z M12,6.5 V20",
  "trash": "M5,7 H19 M9.5,7 V4.5 H14.5 V7 M7,7 L7.8,20 H16.2 L17,7 M10.5,11 V16 M13.5,11 V16",
  "folder": "M4,6.5 a1,1 0 0 1 1,-1 H9.5 L11.5,8 H19 a1,1 0 0 1 1,1 V17.5 a1,1 0 0 1 -1,1 H5 a1,1 0 0 1 -1,-1 Z",
  "list": "M4,6.5 H20 M4,12 H20 M4,17.5 H20",
  "files": "M6,3.5 H14 L18.5,8 V20.5 H6 Z M14,3.5 V8 H18.5",
  "check": "M5,12.5 L10,17.5 L19.5,7",
  "done": C(12, 12, 8.5) + " M" + " L".join(f"{x},{y}" for x, y in TICK),
  "done_filled": "#" + C(12, 12, 9.5) + " " + outline(TICK, 1),
  # Samsara: a butterfly whose wings are an open book. ui/Mark.tsx puts it together.
  "mark_page": "#M12.7,7.6 C14.6,5.4 17.6,4.3 21,4.4 a1,1 0 0 1 1,1 V13.6 a1,1 0 0 1 -1,1 C17.6,14.5 14.8,15 12.7,16.6 Z",
  "mark_tail": "#M12.7,17.6 C14.6,16.2 16.9,15.7 19.4,15.7 C20.3,18.4 18.4,21.2 15.8,21.2 C13.9,21.2 12.7,19.8 12.7,17.6 Z",
  "mark_feelers": "M12,7.4 C11.8,5.2 10.8,3.6 8.9,3 M12,7.4 C12.2,5.2 13.2,3.6 15.1,3",
  "bell": "M6,16.5 V11 a6,6 0 0 1 12,0 V16.5 L19.5,18.5 H4.5 Z M10,21 H14",
  "shield": "M12,3.5 L19,6 V11.5 C19,16 16,19.3 12,20.5 C8,19.3 5,16 5,11.5 V6 Z",
  "logout": "M10,4.5 H5 V19.5 H10 M14.5,7.5 L19,12 L14.5,16.5 M19,12 H9.5",
  "retry": "M19,12 a7,7 0 1 1 -2.2,-5.1 M19,3.8 V7.5 H15.3",
  "eye": EYE, "eye_off": EYE + " M4,4 L20,20",
  "pen": "M4.5,19.5 L5.6,15.2 L16.2,4.6 a1.7,1.7 0 0 1 2.4,0 L19.4,5.4 a1.7,1.7 0 0 1 0,2.4 L8.8,18.4 Z M13.9,6.9 L17.1,10.1",
  "copy": "M9,9 H19.5 V19.5 H9 Z M5.5,15 H4.5 V4.5 H15 V5.5",
  "article": "M6,3.5 H14.5 L19,8 V20.5 H6 Z M9.5,12 H15.5 M9.5,16 H15.5",
  "browser": "M13.5,4.5 H19.5 V10.5 M19.5,4.5 L11,13 M17.5,13.5 V19.5 H4.5 V6.5 H10.5",
  "sun": C(12, 12, 3.9) + " M12,3 V5 M12,19 V21 M3,12 H5 M19,12 H21 M5.6,5.6 L7.1,7.1 M16.9,16.9 L18.4,18.4 M18.4,5.6 L16.9,7.1 M7.1,16.9 L5.6,18.4",
  "watch": "M6,5 H18 a2.5,2.5 0 0 1 2.5,2.5 V16.5 a2.5,2.5 0 0 1 -2.5,2.5 H6 a2.5,2.5 0 0 1 -2.5,-2.5 V7.5 a2.5,2.5 0 0 1 2.5,-2.5 Z M10.2,9 L15,12 L10.2,15 Z",
  "bookmark": BOOKMARK, "bookmark_filled": "#" + BOOKMARK,
  "shuffle": "M4,7 H6 C10.8,7 12.2,17 17,17 H20 M17,14 L20,17 L17,20 M4,17 H6 C7.8,17 9.1,15.6 10.1,13.8 M12.9,10.2 C13.9,8.4 15.2,7 17,7 H20 M17,4 L20,7 L17,10",
  "star": "#M12,3.4 L14.7,9 L20.7,9.8 L16.3,14 L17.4,20.1 L12,17.2 L6.6,20.1 L7.7,14 L3.3,9.8 L9.3,9 Z",
  "gear": " ".join("ML"[i > 0] + f"{12 + r * math.cos(math.radians(a)):.2f},{12 + r * math.sin(math.radians(a)):.2f}" for i, (r, a) in enumerate((r, 45 * k + d) for k in range(8) for r, d in ((6.3, -13), (8.7, -9), (8.7, 9), (6.3, 13)))) + " Z " + C(12, 12, 2.9),
  "curated": "#" + ROSETTE,
  "sparkle": "M12,4 L13.8,10.2 L20,12 L13.8,13.8 L12,20 L10.2,13.8 L4,12 L10.2,10.2 Z",
}
out = pathlib.Path(__file__).parent.parent / "src/ui/icons"
for name, path in ICONS.items():
    paint = 'android:fillColor="#000000" android:pathData="%s"' % path[1:] if path[0] == "#" else (
        'android:strokeColor="#000000" android:strokeWidth="1.8" android:strokeLineCap="round" '
        'android:strokeLineJoin="round" android:pathData="%s"' % path)
    (out / f"{name}.xml").write_text(
        '<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp" '
        f'android:viewportWidth="24" android:viewportHeight="24">\n    <path {paint} />\n</vector>\n')

# The dial of voices: a piece of its ring, and the marks below it. ui/VoiceDial.tsx turns them around the same middle.
import math
RIM, STOP = 318, 18
def on(r, degrees):
    a = math.radians(degrees)
    return f"{60 + r * math.sin(a):.2f},{RIM + 6 - r * math.cos(a):.2f}"
def drawing(name, height, paths):
    (out.parent / "drawings" / f"{name}.xml").write_text(
        '<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="120dp" '
        f'android:height="{height}dp" android:viewportWidth="120" android:viewportHeight="{height}">\n{paths}</vector>\n')
line = ('    <path android:strokeColor="#FFFFFF" android:strokeWidth="%s" android:strokeLineCap="round" '
        'android:strokeLineJoin="round" %sandroid:pathData="%s" />\n')
top, foot, side = RIM - 4, RIM - 74, STOP / 2 - 2.1
drawing("dial_piece", 120, line % (20, 'android:fillColor="#FFFFFF" ',
    f"M{on(top, -side)} A{top},{top} 0 0 1 {on(top, side)} L{on(foot, side)} A{foot},{foot} 0 0 0 {on(foot, -side)} Z"))
drawing("dial_marks", 120, "".join(
    line % ("1.8" if n else "2.4", "", f"M{on(RIM - 92, n * STOP / 8)} L{on(RIM - (101 if n else 109), n * STOP / 8)}")
    for n in range(-4, 4)))

lines = ["/** Written by scripts/icons.py. */", "export const icons = {"]
lines += [f"  {n}: require('./{n}.xml')," for n in ICONS] + ["} as const;", "", "export type IconName = keyof typeof icons;", ""]
(out / "index.ts").write_text("\n".join(lines))
print(len(ICONS), "icons")
