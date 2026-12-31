"""Writes src/ui/drawings/*.xml: for each subject of the articles a sign, in one colour, and the drawing on its cards."""
import pathlib


def n(value):
    return f"{value:.2f}".rstrip("0").rstrip(".")


def disc(x, y, r):
    return f"M{n(x - r)},{n(y)} a{n(r)},{n(r)} 0 1 0 {n(2 * r)},0 a{n(r)},{n(r)} 0 1 0 {n(-2 * r)},0 Z"


def box(x, y, side):
    return f"M{n(x)},{n(y)} h{n(side)} v{n(side)} h{n(-side)} Z"


def dia(x, y, r):
    return f"M{n(x)},{n(y - r)} l{n(r)},{n(r)} l{n(-r)},{n(r)} l{n(-r)},{n(-r)} Z"


# A shape inside a shape is a hole in it.
SIGNS = {
    "philosophy": disc(12, 12, 10.5) + " " + disc(12, 12, 4.8),
    "science": disc(12, 12, 10.5),
    "technology": box(2.5, 2.5, 19),
    "history": "M12,1.8 L23.6,21.8 H0.4 Z",
    "culture": box(2.5, 2.5, 19) + " " + box(7.8, 7.8, 8.4),
    "psychology": dia(12, 12, 11.8) + " " + dia(12, 12, 5),
    "society": dia(12, 12, 11.8),
    "politics": "M12,1.8 L23.6,21.8 H0.4 Z M12,10.6 L16.1,17.6 H7.9 Z",
}
# Diamonds that stand in rows, like a woven cloth. One of them has a colour of its own.
CLOTH = [(43, 179), (129, 179), (215, 179), (301, 179), (0, 222), (86, 222), (172, 222), (258, 222), (344, 222),
         (172, 136), (258, 136), (344, 136), (301, 93), (344, 50)]
ART = {
    "philosophy": [("#B9A4F7", disc(214, 186, 150) + " " + disc(214, 186, 84)), ("#F58CA8", disc(103, 148, 21))],
    "science": [("#9CC2FF", disc(246, 204, 146)), ("#F6B8D0", disc(62, 146, 30))],
    "technology": [("#E4572E", box(158, 76, 184)), ("#F2B134", box(66, 168, 92)), ("#F6F1E9", box(20, 214, 46))],
    "history": [("#C0492B", "M222,44 L394,260 H50 Z"), ("#1D2340", "M92,146 L196,260 H-12 Z")],
    "culture": [("#F0A35E", box(108, 50, 250) + " " + box(158, 100, 150)), ("#B8304A", box(158, 100, 150)),
                ("#F0A35E", box(34, 212, 48))],
    "psychology": [("#F29CB7", dia(216, 204, 166) + " " + dia(216, 204, 92)), ("#C2447E", dia(216, 204, 54))],
    "society": [("#F4C58A", " ".join(dia(x, y + 38, 38) for x, y in CLOTH)), ("#DB7440", dia(215, 131, 38))],
    "politics": [("#F2805E", "M222,40 L398,262 H46 Z M222,134 L292,222 H152 Z"), ("#F7C59B", "M18,172 H122 L70,262 Z")],
}


def vector(width, height, shown_at, paths):
    lines = "".join(f'    <path android:fillColor="{color}" android:fillType="evenOdd" android:pathData="{path}" />\n'
                    for color, path in paths)
    return (f'<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="{shown_at}dp" '
            f'android:height="{n(shown_at * height / width)}dp" android:viewportWidth="{width}" '
            f'android:viewportHeight="{height}">\n{lines}</vector>\n')


out = pathlib.Path(__file__).parent.parent / "src/ui/drawings"
out.mkdir(exist_ok=True)
for name, path in SIGNS.items():
    (out / f"{name}_sign.xml").write_text(vector(24, 24, 24, [("#000000", path)]))
    (out / f"{name}_art.xml").write_text(vector(342, 260, 342, ART[name]))
names = [name.capitalize() for name in SIGNS]
lines = ["import type { ImageRequireSource } from 'react-native';", "import type { Subject } from '../../theme/subjects';",
         "", "/** Written by scripts/subjects.py. */"]
for kind in ["sign", "art"]:
    lines += [f"export const {kind}s: Record<Subject, ImageRequireSource> = {{"]
    lines += [f"  {name}: require('./{name.lower()}_{kind}.xml')," for name in names] + ["};"]
(out / "index.ts").write_text("\n".join(lines) + "\n")
print(len(names), "subjects")
