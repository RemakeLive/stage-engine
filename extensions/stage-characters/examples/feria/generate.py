# MIT. Original Stage 3D scene recipes. All times in milliseconds.
from pathlib import Path
import base64, sys, json, math, random, copy
from math import sin, cos, pi

root = Path(__file__).resolve().parent
catalog = Path(sys.argv[1])
d = json.loads((root / "scene.json").read_text())
d["components"] = {"Characters": {"source": (root / "../../src/Characters.vue").read_text()}}
p = d["scenes"][0]["layers"][0]["props"]
o = p["objects"] = json.loads((root / "layout.json").read_text())
# The movie uses standard object keys for the hero props. Animate the
# background houses using the new single-row voxel construction track.
for row in o:
    asset = row.pop("asset", None)
    if not asset:
        continue
    if asset in ["cottage", "lodge"]:
        plan = json.loads((catalog / f"voxel-{asset}.stage-voxels.json").read_text())
        row["glb"] = plan.pop("glb")
        row["voxel"] = dict(plan=plan, start=10000 + int(row["id"][-1]) * 320, duration=3600)
    else:
        row["glb"] = base64.b64encode((catalog / f"voxel-{asset}.glb").read_bytes()).decode()
Z = [0, 0, 0]
U = [1, 1, 1]


def obj(i, kind, pos, s=U, c=None, g=None, r=Z, name=None):
    a = dict(id=i, name=name or i, kind=kind, position=pos, scale=s, rotation=r)
    if c:
        a.update(color=c)
    if g:
        a.update(parent=g)
    o.append(a)
    return a


def group(id, pos, g=None, **kw):
    return obj(id, "group", pos, g=g, **kw)


def key(a, t, y=0, sz=1, r=None, hold=False, dx=0, dz=0):
    x, h, z = a["position"]
    a.setdefault("keys", []).append(
        dict(
            at=int(t),
            position=[x + dx, h + y, z + dz],
            scale=[max(0.001, v * sz) for v in a["scale"]],
            rotation=r or a["rotation"],
            interpolation="hold" if hold else "linear",
        )
    )


def drop(a, t, fall=0.82):
    key(a, 0, -70, hold=True)
    key(a, t - 182, fall, 0.74)
    key(a, t - 85, fall * 0.75, 0.97)
    key(a, t)
    key(a, t + 43, 0.045)
    key(a, t + 96)
    return a


def box(i, x, y, z, w, h, b, c, g=None, t=None, r=Z, em=0):
    a = obj(i, "box", [x, y, z], [w, h, b], c, g, r)
    if em:
        a.update(material={"emissive": c, "emissiveIntensity": em})
    return drop(a, t) if t else a


def b(g, n, xyz, size, c, t=0, r=Z, em=0):
    return box(g + "-" + str(n), *xyz, *size, c, g, t, r, em)


# Four tiny landscape prints built entirely from primitives.
for i, c in enumerate(["#d84633", "#1c9994", "#f0a020", "#93549a"]):
    g = "card-" + str(i)
    b(g, "paper", [0, 0, 0], [0.98, 0.035, 1.33], "#ffebae")
    b(g, "sky", [0, 0.022, -0.09], [0.886, 0.02, 0.99], ["#ef9642", "#74c7db", "#50396f", "#2464a9"][i])
    b(g, "sun", [0.22 * (-1) ** i, 0.04, -0.358], [0.215, 0.016, 0.215], "#ffad25", em=0.6)
    b(g, "grass", [0, 0.048, 0.289], [0.89, 0.02, 0.235], "#12867c")
    b(g, "tower", [0, 0.06, 0.056], [0.45, 0.02, 0.41], "#ffebae")
    b(g, "door", [0, 0.085, 0.155], [0.1, 0.02, 0.196], "#3a2731")
    for j in range(4):
        b(g, "roof" + str(j), [0, 0.079, -0.13 - 0.056 * j], [0.63 - 0.15 * j, 0.02, 0.059], c)
    for j in range(i + 1):
        b(g, "dot" + str(j), [-0.31 + 0.16 * j, 0.03, 0.525], [0.112, 0.02, 0.064], c)

random.seed(9)
first = len(o)


def dust(i, x, y, z, t, g, n=7):
    for j in range(n):
        u = random.uniform(0.055, 0.145)
        a = box(f"polvo-{i}-{j}", x, y, z, u, u, u, random.choice(["#edc490", "#bda48a", "#fff1c8"]), g)
        dx = random.uniform(-0.61, 0.61)
        dz = random.uniform(-0.5, 0.5)
        key(a, 0, -72, hold=True)
        key(a, t, 0, 0.42)
        key(a, t + 145, random.uniform(0.18, 0.51), 1, [30, 55, 41], dx=dx * 0.76, dz=dz * 0.7)
        key(a, t + 387, 0.07, 0.011, [90, 130, 55], dx=dx, dz=dz)
        key(a, t + 399, -72)


# Mill house, local axes with southern facade toward the camera
M = "molino"
group(M, [0, 0, -5], name="Molino de la plaza")
wood = "#583122"
oak = "#925137"
pale = "#ffdfa2"
gold = "#ed992c"
stone = ["#837976", "#afa192", "#97897d", "#c3ad91"]
for id, label in [
    ("base", "01 · Cimientos"),
    ("wall", "02 · Muros y vigas"),
    ("roof", "03 · Tejado"),
    ("front", "04 · Carpintería"),
    ("wings", "05 · Aspas"),
]:
    group(id, Z, M, name=label)
for j in range(5):
    for i in range(7):
        at = 18630 + j * 240 + i * 43
        box(
            f"piedra-{j}-{i}",
            (i - 3) * 0.82,
            0.31,
            (j - 2) * 0.96,
            0.814,
            0.62,
            0.958,
            random.choice(stone),
            "base",
            at,
        )
        if j == 4 and i % 2 == 0:
            dust(i, (i - 3) * 0.82, 0.5, 2.45, at, "base")
for j in range(2):
    box(
        "peldaño" + str(j),
        0,
        0.16 * (2 - j),
        2.67 + j * 0.44,
        2.1,
        0.31 * (2 - j),
        0.48,
        stone[1],
        "base",
        20010 + 110 * j,
    )
for i, x in enumerate([-2.45, 2.45]):
    for j, z in enumerate([-2, 2]):
        for s in range(4):
            box(
                f"pilar{i}-{j}-{s}",
                x,
                1.12 + s,
                z,
                0.41,
                1,
                0.42,
                wood,
                "wall",
                20260 + s * 360 + j * 108 + i * 70,
            )
for k in range(5):
    y = 0.99 + 0.74 * k
    for j, z in enumerate([-2, 2]):
        for i, x in enumerate([-1.65, -0.825, 0, 0.825, 1.65]):
            if j == 1 and k < 3 and i == 2:
                continue
            glass = j and (k == 1 or k == 2) and i in (0, 4)
            box(
                f"cal-{k}-{j}-{i}",
                x,
                y,
                z,
                0.828,
                0.741,
                0.28,
                "#73afb3" if glass else random.choice([pale, "#ffe6b3", "#f6cf90"]),
                "wall",
                20250 + k * 345 + i * 48 + 80 * j,
                em=0.21 if glass else 0,
            )
    for x in [-2.45, 2.45]:
        for i in range(4):
            box(
                f"costado{x}-{k}-{i}",
                x,
                y,
                -1.4 + i * 0.93,
                0.28,
                0.743,
                0.938,
                pale if k != 2 or i % 2 == 0 else "#528e96",
                "wall",
                20255 + k * 345 + i * 54,
            )
    if k % 2 == 0:
        dust("v" + str(k), (-1) ** (k // 2) * 2.35, y + 0.2, 2.24, 20500 + k * 345, "wall")
for i, x in enumerate([-0.64, 0.64]):
    box("marco" + str(i), x, 2.47, 2.15, 0.23, 3.75, 0.25, wood, "wall", 21850 + i * 74)
for j, z in enumerate([-2, 2]):
    box("travesaño" + str(j), 0, 4.46, z, 5.66, 0.33, 0.56, wood, "wall", 22210 + j * 131)
for i in range(7):
    w = 5.35 - 0.76 * i
    for j, z in enumerate([-2, 2]):
        box(
            f"fronton{i}-{j}",
            0,
            4.87 + i * 0.392,
            z,
            w,
            0.4,
            0.32,
            pale if i != 0 else oak,
            "wall",
            22400 + i * 170 + j * 90,
        )
for i in range(8):
    for side in [-1, 1]:
        x = side * (2.89 - i * 0.381)
        y = 4.59 + i * 0.399
        for j in range(5):
            tx = 22510 + i * 244 + 42 * j + (45 if side == 1 else 0)
            box(
                f"teja{i}-{side}-{j}",
                x,
                y,
                (j - 2) * 1.18,
                0.69,
                0.405,
                1.175,
                random.choice(["#b9391b", "#c34a20", "#df5825", "#b84322"]),
                "roof",
                tx,
            )
        box(f"alero{i}-{side}", x, y, 3.04, 0.7, 0.435, 0.22, wood, "roof", tx + 54)
        if i in [1, 5]:
            dust("r" + str(i) + str(side), x, y + 0.16, 3.17, tx, "roof", 5)
box("cumbrera", 0, 7.78, 0, 0.72, 0.29, 6.42, "#713523", "roof", 24543)
for i in range(5):
    box(
        "chimenea" + str(i),
        1.8,
        5.53 + 0.41 * i,
        -1.35,
        0.69 if i < 4 else 0.91,
        0.412,
        0.69 if i < 4 else 0.91,
        stone[i % 3],
        "roof",
        23600 + i * 136,
    )
for i in range(4):
    box(
        "puerta" + str(i),
        -0.36 + 0.24 * i,
        1.72,
        2.135,
        0.235,
        2.2,
        0.19,
        "#1f746e" if i % 2 else "#2c8b80",
        "front",
        24380 + i * 42,
    )
box("cerradura", 0.26, 1.61, 2.29, 0.165, 0.175, 0.13, gold, "front", 24650)
for s in [-1, 1]:
    for i in range(2):
        box(
            f"ventana{s}-{i}",
            s * 1.65,
            2.12,
            2.2,
            0.1 if i == 0 else 1.12,
            1.5 if i == 0 else 0.115,
            0.12,
            wood,
            "front",
            24520 + i * 77,
        )
        box(
            f"contraventana{s}-{i}",
            s * 1.65 + 0.57 * (-1) ** i,
            2.12,
            2.205,
            0.26,
            1.63,
            0.19,
            "#267674",
            "front",
            24610 + i * 81,
        )
    box(f"jardinera{s}", s * 1.65, 1.29, 2.39, 1.48, 0.27, 0.46, oak, "front", 24730)
    for j in range(5):
        box(
            f"mata{s}-{j}",
            s * 1.65 + (j - 2) * 0.258,
            1.53,
            2.39,
            0.29,
            0.29,
            0.36,
            "#568236",
            "front",
            24797 + j * 49,
        )
        box(
            f"flor{s}-{j}",
            s * 1.65 + (j - 2) * 0.258,
            1.78 + random.random() * 0.09,
            2.39,
            0.164,
            0.19,
            0.2,
            random.choice([gold, "#d93d30", "#ffedc3"]),
            "front",
            24845 + j * 55,
        )
    box(f"luz{s}", s * 1.02, 3.49, 2.31, 0.33, 0.46, 0.36, "#ffb641", "front", 24986, em=1.45)
box("eje", 0, 5.49, 2.74, 0.6, 0.63, 1.57, wood, "front", 24812)
rot = group("rotor", [0, 5.49, 3.67], "wings", name="Rotor · Giro continuo")
key(rot, 0, r=[0, 0, 24], hold=True)
key(rot, 26200, r=[0, 0, 24])
key(rot, 27200, r=[0, 0, 5])
key(rot, 42750, r=[0, 0, -592])
for i in range(4):
    g = "pala" + str(i)
    a = group(g, Z, "rotor", r=[0, 0, 90 * i])
    drop(a, 25206 + i * 246, 0.48)
    box(g + "-viga", 0, 1.56, 0, 0.19, 3.12, 0.18, wood, g)
    for j in range(6):
        box(
            g + "-lona" + str(j),
            0.39,
            1.16 + j * 0.35,
            0,
            0.66,
            0.341,
            0.11,
            "#22a199" if j == 4 else "#fff2c6",
            g,
        )
    box(g + "-punta", 0.36, 3.17, 0, 0.93, 0.132, 0.19, oak, g)
    box(g + "-borde", 0.735, 2.07, 0, 0.086, 2.22, 0.18, oak, g)
box("tuerca", 0, 0, 0.118, 0.66, 0.66, 0.33, oak, "rotor", 26208)
box("oro", 0, 0, 0.34, 0.315, 0.32, 0.16, gold, "rotor", 26342)

# Fit the mill's original keyframes to the 26–32 s shot.
for a in o[first:]:
    keys = a.get("keys", [])
    if a["id"] == "rotor":
        keys[-1].update(at=46000, rotation=[0, 0, -783])
        keys = keys[:-1]
    for k in keys:
        if k["at"] > 0:
            k["at"] = round(26000 + (k["at"] - 18400) * 0.65)
random.seed(72)
wood = "#643429"
ink = "#3a2731"
cedar = "#a5572b"
light = "#e29945"
ivory = "#ffebae"
jade = "#12867c"
ruby = "#df3b32"
gold = "#ffad25"
iron = "#354256"
blue = "#17496b"
mint = "#53e6cb"


def spark(g, n, x, y, z, t, c, count=7, force=0.65):
    for i in range(count):
        a = b(g, n + str(i), [x, y, z], [0.098, 0.11, 0.107], random.choice(c), em=0.63)
        u = force * random.uniform(-1, 1)
        w = force * random.uniform(-1, 1)
        key(a, 0, -70, hold=True)
        key(a, t, 0, 0.28)
        key(a, t + 150, force * random.uniform(0.4, 1.55), 1, [47, 39, 45], dx=u * 0.7, dz=w * 0.7)
        key(a, t + 465, 0, 0.012, [112, 86, 113], dx=u, dz=w)
        key(a, t + 470, -70)


# Strawberry-red market with striped canvas, scallops, marquetry, produce and scale
group("fruta", [-5.1, 0, 0.04], name="Puesto de fruta", r=[0, 17, 0])
for tag, name in [
    ("tarima", "01 · Suelo de madera"),
    ("postes", "02 · Postes y travesaños"),
    ("lona", "03 · Toldo de rayas"),
    ("mostrador", "04 · Fruta y balanza"),
]:
    group(tag, Z, "fruta", name=name)
for j in range(8):
    b(
        "tarima",
        j,
        [-2.1 + 0.6 * j, 0.19, 0],
        [0.593, 0.38, 3.12],
        cedar if j % 2 else "#b56a39",
        16180 + j * 64,
    )
for i, x in enumerate([-2.09, 2.09]):
    for j, z in enumerate([-1.21, 1.21]):
        t = 16725 + i * 119 + j * 140
        for k in range(3):
            b("postes", f"p{i}{j}{k}", [x, 0.85 + k * 0.94, z], [0.208, 0.945, 0.208], wood, t + k * 154)
        for k, y in enumerate([0.55, 3.05]):
            b("postes", f"anillo{i}{j}{k}", [x, y, z], [0.311, 0.21, 0.311], jade, t + 311 + k * 69)
    b("postes", "larguero" + str(i), [x, 3.3, 0], [0.21, 0.22, 3.2], wood, 17406 + i * 62)
    b(
        "postes",
        "frente" + str(i),
        [0, 3.39, (i - 0.5) * 2.66],
        [4.55, 0.245, 0.21],
        cedar,
        17520 + i * 67,
    )
for j in range(11):
    x = (j - 5) * 0.46
    c = ruby if j % 2 == 0 else ivory
    for k in range(7):
        b(
            "lona",
            f"l{j}{k}",
            [x, 3.55 + 0.202 * (3 - abs(k - 3)), (k - 3) * 0.509],
            [0.462, 0.25, 0.515],
            c,
            17705 + j * 66 + k * 50,
        )
    b("lona", "volante" + str(j), [x, 3.282, 1.74], [0.455, 0.43, 0.11], c, 18055 + j * 66)
    b("lona", "pico" + str(j), [x, 3.052, 1.74], [0.276, 0.124, 0.11], c, 18110 + j * 66)
for k in range(3):
    b(
        "mostrador",
        "friso" + str(k),
        [0, 0.55 + 0.236 * k, 1.1],
        [4, 0.23, 0.62],
        [wood, jade, cedar][k],
        18835 + k * 80,
    )
for j in range(3):
    x = -1.42 + j * 1.213
    b("mostrador", "caja" + str(j), [x, 1.19, 1.165], [1.13, 0.2, 0.87], light, 19090 + j * 86)
    for k in range(7):
        a = x + ((k % 3) - 1) * 0.319
        z = 1.041 + (k // 3) * 0.314
        y = 1.434
        if k == 6:
            a = x
            z = 1.21
            y = 1.72
        c = [["#b90e29", "#f73e27"], ["#729e26", "#acdb41"], ["#ff9515", "#ffcb3d"]][j][k % 2]
        name = f"fruto{j}{k}"
        at = 19310 + 63 * j + k * 61
        b("mostrador", name, [a, y, z], [0.308, 0.309, 0.31], c, at, [0, k * 7, 0])
        b(
            "mostrador",
            name + "hoja",
            [a + 0.033, y + 0.18, z],
            [0.135, 0.069, 0.121],
            "#306d29",
            at,
            [0, 0, 30],
        )
for i, (y, w, col) in enumerate([(1.25, 0.39, iron), (1.42, 0.2, ivory), (1.58, 0.61, gold)]):
    b("mostrador", "báscula" + str(i), [1.65, y, 1.1], [w, 0.14, w], col, 19300 + 153 * i)
spark("tarima", "polvo", 0, 0.42, 1.51, 16668, [ivory, light])
# Open-front blacksmith, coursed sandstone, roof brass ridge, fire and anvil
group("fragua", [5.15, 0, -0.07], name="Forja del barrio", r=[0, -18, 0])
for tag, name in [
    ("piso", "01 · Zócalo"),
    ("piedra", "02 · Ladrillo"),
    ("pizarra", "03 · Pizarra"),
    ("horno", "04 · Horno y yunque"),
]:
    group(tag, Z, "fragua", name=name)
red = ["#95462b", "#b9502a", "#cb7040", "#9c5036"]
for j in range(4):
    for i in range(5):
        b(
            "piso",
            f"{i}{j}",
            [(i - 2) * 0.932, 0.23, (j - 1.5) * 0.98],
            [0.924, 0.46, 0.97],
            random.choice([iron, "#656373", "#77686a"]),
            21195 + i * 50 + j * 104,
        )
for j in range(6):
    y = 0.718 + j * 0.516
    t = 21788 + j * 188
    for i in range(5):
        b(
            "piedra",
            f"f{i}{j}",
            [(i - 2) * 0.89, y, -1.53],
            [0.885, 0.51, 0.48],
            random.choice(red),
            t + i * 43,
        )
    for i, x in enumerate([-1.997, 1.997]):
        for k in range(3):
            if 1 < j < 4 and k == 1:
                continue
            b(
                "piedra",
                f"c{i}{j}{k}",
                [x, y, -0.91 + 0.77 * k],
                [0.48, 0.51, 0.764],
                random.choice(red),
                t + 39 * k + i * 37,
            )
        b(
            "piedra",
            f"col{i}{j}",
            [x, y, 1.51],
            [0.37, 0.516, 0.37],
            wood if j not in [0, 5] else iron,
            t + 86 + i * 60,
        )
for j in range(2):
    b("piedra", "viga" + str(j), [0, 3.73, j * 3.13 - 1.53], [4.65, 0.36, 0.52], wood, 22925 + j * 88)
for j in range(6):
    for side in [-1, 1]:
        x = side * (2.48 - j * 0.44)
        for k in range(3):
            b(
                "pizarra",
                f"t{j}{side}{k}",
                [x, 3.943 + j * 0.266, (k - 1) * 1.6],
                [0.7, 0.323, 1.596],
                ["#1f4358", "#305577", "#296771"][(j + k) % 3],
                23160 + j * 138 + k * 33 + side * 39,
            )
        b(
            "pizarra",
            f"c{j}{side}",
            [x, 3.94 + j * 0.266, 2.455],
            [0.71, 0.326, 0.14],
            light,
            23245 + j * 138 + side * 38,
        )
    b(
        "pizarra",
        "dintel" + str(j),
        [0, 3.95 + j * 0.246, 1.55],
        [max(0.4, 4.56 - 0.78 * j), 0.27, 0.25],
        cedar,
        23184 + j * 130,
    )
b("pizarra", "cresta", [0, 5.48, 0], [0.49, 0.27, 5.12], gold, 24070)
for i in range(6):
    b(
        "pizarra",
        "chimenea" + str(i),
        [1.26, 4.79 + i * 0.342, -0.476],
        [0.86 if i != 5 else 1.18, 0.34, 0.94],
        red[i % 4] if i < 5 else iron,
        23820 + i * 103,
    )
for i in range(2):
    for j in range(4):
        b(
            "horno",
            f"h{i}{j}",
            [0.7 + (i - 0.5) * 1.84, 0.7 + 0.48 * j, -0.33],
            [0.44, 0.48, 1.61],
            iron if j == 0 else red[2],
            24225 + j * 115 + i * 48,
        )
b("horno", "boca", [0.7, 2.64, -0.33], [2.33, 0.52, 1.65], iron, 24790)
b("horno", "carbón", [0.7, 0.64, -0.217], [1.68, 0.38, 1.44], ink, 24444)
for j in range(7):
    x = 0.69 + (j % 4 - 1.5) * 0.294
    a = b(
        "horno",
        "llama" + str(j),
        [x, 1.15, 0.017 + j * 0.052],
        [0.27, 0.93 if j % 2 else 0.666, 0.41],
        [ruby, gold, "#ff6d1f"][j % 3],
        em=1.15,
    )
    key(a, 0, -70, hold=True)
    for k in range(0, 204):
        key(a, 24940 + 99 * k + j * 20, 0.09 * sin(k + j), 0.91 + 0.29 * cos(3 * j + k * 1.41))
for i, (w, h, y, c) in enumerate(
    [
        (0.81, 0.56, 0.74, cedar),
        (0.78, 0.158, 1.1, iron),
        (0.42, 0.26, 1.3, iron),
        (1.12, 0.236, 1.53, iron),
        (0.4, 0.12, 1.59, "#66727e"),
    ]
):
    b(
        "horno",
        "yunque" + str(i),
        [-0.98 - (0.67 if i == 4 else 0), y, 1.194],
        [w, h, 0.54],
        c,
        24100 + i * 105,
    )
for i in range(4):
    spark(
        "horno",
        "chispa" + str(i) + "-",
        0.65,
        1.18,
        0.85,
        25060 + i * 225,
        [ivory, gold, "#ff6726"],
        8,
        0.83,
    )
for i in range(6):
    a = b("horno", "humo" + str(i), [1.26, 6.78, -0.47], [0.391, 0.395, 0.39], "#d7c3b6")
    key(a, 0, -70, hold=True)
    for k in range(8):
        t = 25111 + i * 301 + k * 2200
        key(a, t, 0, 0.25)
        key(a, t + 822, 1.16, 1.27, [23, 27, 35], dx=0.34)
        key(a, t + 2015, 2.78, 0.021, [78, 145, 45], dx=1.16)
# Plaza inlay and fairground
group("pista", [0, 0, 5.65], name="Plaza de las estrellas")
for j in range(11):
    for i in range(11):
        x = i - 5
        z = j - 5
        l = abs(x) + abs(z)
        if max(abs(x), abs(z)) == 5 and min(abs(x), abs(z)) > 3:
            continue
        c = (
            ("#2c716d" if (i + j) % 2 == 0 else "#34877a")
            if max(abs(x), abs(z)) == 5
            else ("#d09561" if (i + j) % 2 else "#e0ac7a")
        )
        if l in [3, 4]:
            c = ivory if l == 3 else "#a84628"
        if (x == 0 or z == 0) and l < 4 or l == 2:
            c = "#2b7375"
        if l == 1 or l == 0:
            c = gold
        b("pista", f"{i}-{j}", [x * 0.669, 0.205, z * 0.669], [0.666, 0.226, 0.665], c)
# multi-tier flags + hanging lanterns
group("verbena", Z, name="Faroles de papel")
palette = ["#ffad38", "#ff6456", "#21cec4", "#fff0a6", "#fd7643"]
for h, (z, y, w) in enumerate([(1.53, 4.23, 3.21), (8.76, 5.73, 3.98), (-8, 5.16, 6.9)]):
    if h == 1:
        continue
    for i in [-1, 1]:
        b("verbena", f"poste{h}{i}", [w * i, (y + 0.23) / 2, z], [0.138, y + 0.23, 0.16], wood)
        for k, (hh, c) in enumerate([(0.28, jade), (0.63, light), (y - 0.17, jade), (y + 0.13, gold)]):
            b("verbena", f"aro{h}{i}-{k}", [w * i, hh, z], [0.256, 0.18, 0.25], c)
    for j in range(13):
        x = (j - 6) * w / 6
        yy = y - 0.67 + 0.67 * (x / w) ** 2
        n = f"f{h}-{j}"
        col = palette[(j + h * 2) % 5]
        t = 31900 + (h * 13 + j) * 39
        if j < 12:
            b(
                "verbena",
                n + "hilo",
                [x + w / 12, y - 0.67 + 0.67 * ((x + w / 12) / w) ** 2, z],
                [w / 5.72, 0.026, 0.037],
                ink,
                r=[0, 0, math.degrees(math.atan(1.34 * (x + w / 12) / w**2))],
            )
        if j in [0, 12]:
            continue
        b("verbena", n + "cabo", [x, yy - 0.09, z], [0.036, 0.17, 0.037], ink)
        if j % 2 == 0:
            b("verbena", n + "bandera", [x, yy - 0.225, z], [0.281, 0.32, 0.057], col, r=[0, 5 * j, 3])
            b("verbena", n + "borla", [x, yy - 0.416, z], [0.153, 0.073, 0.057], light, r=[0, 5 * j, 3])
            continue
        for k, (v, sz, ht, c) in enumerate(
            [
                (0.16, 0.251, 0.087, wood),
                (0.364, 0.354, 0.343, col),
                (0.56, 0.254, 0.078, gold),
                (0.68, 0.067, 0.18, ruby),
            ]
        ):
            a = b(
                "verbena",
                n + str(k),
                [x, yy - v, z],
                [sz, ht, sz],
                c,
                r=[0, 24, 0],
                em=1.48 if k == 1 else 0,
            )
            key(a, 0, -70, hold=True)
            key(a, t, 0.38, 0.15)
            key(a, t + 167, -0.042, 1.08)
            key(a, t + 275)
# brass stars in the dark, rising lanterns
group("cielo", Z, name="Día y noche · linternas")
for j in range(24):
    x = random.uniform(-18, 18)
    z = random.uniform(-19, -7)
    y = random.uniform(3, 9)
    if abs(x) < 2:
        x += 4
    t = 33100 + j * 325
    for k, (v, c, w, ht) in enumerate(
        [(0, palette[j % 5], 0.66, 0.79), (-0.45, wood, 0.538, 0.14), (0.44, gold, 0.56, 0.115)]
    ):
        a = b(
            "cielo",
            f"globo{j}-{k}",
            [x, y + v, z],
            [w, ht, w],
            c,
            r=[0, j * 21, 0],
            em=1.68 if k == 0 else 0.11,
        )
        key(a, 0, -70, hold=True)
        key(a, t, 0, 0.05)
        key(a, t + 510, 0.5, 1)
        key(a, 46000, (46000 - t) * 0.00093, 1, dx=2.32)
for j in range(78):
    a = b(
        "cielo",
        "estrella" + str(j),
        [random.uniform(-35, 35), random.uniform(6, 26), -31],
        [0.075, 0.086, 0.07],
        ivory,
        em=2,
    )
    key(a, 0, -70, hold=True)
    key(a, 34200 + random.randrange(800))
# layered clouds
for i, (x, y, z) in enumerate([(-8, 10, -25), (15, 12, -31), (-25, 9, -12), (26, 10, -12)]):
    for j in range(5):
        a = b(
            "cielo",
            f"nube{i}-{j}",
            [x + 2 * j, y + random.random() * 1.4, z],
            [random.uniform(3, 5), random.uniform(0.5, 1.9), 2.6],
            "#ffe8ca",
        )
        key(a, 0)
        key(a, 34000, 0, dx=4)
        key(a, 34500, 0, 0.005, dx=5)
# decorative confetti. Only two launches.
group("papel", Z, name="Lluvia de confeti")
for j in range(74):
    x = random.uniform(-3.2, 3.2)
    z = random.uniform(2.31, 5.09)
    a = b("papel", "c" + str(j), [x, 0.33, z], [0.085, 0.18, 0.061], palette[j % 5], em=0.43)
    key(a, 0, -69, hold=True)
    for start in (9080, 38720, 40460):
        t = start + random.randrange(210)
        key(a, t, 0, 0.1, dx=0.2)
        key(a, t + 308, random.uniform(1.8, 3.84), 1, [127, 81, 42], dx=0.38)
        key(a, t + 697, random.uniform(0.8, 1.72), 0.92, [249, 124, 183], dx=0.52)
        key(a, t + 1016, 0, 0.005, [313, 208, 292], dx=0.79)
        key(a, t + 1037, -69, hold=True)
for i, (x, y, z, c, power, t) in enumerate(
    [
        (-2.5, 3.45, 7.3, "#ffad58", 18, 32410),
        (3.25, 3.58, 3.27, "#5de6fa", 12, 32870),
        (0, 3.25, 0.8, "#fc8e5e", 25, 33020),
        (-5, 2.5, 2.58, "#ffc673", 26, 32250),
        (5.61, 2.44, 1.76, "#ff591e", 9, 25000),
        (0, 4.42, 8.9, "#ffd78d", 19, 32880),
    ]
):
    a = obj("foco" + str(i), "light", [x, y, z], c=c)
    a.update(intensity=power)
    key(a, 0, -70, hold=True)
    key(a, t, -4)
    key(a, t + 115)
# Later blue hour
p["atmosphereKeys"] = []
for t, sky, horiz, shade, power in [
    (0, "#3184be", "#badfe8", "#ffeab7", 3.1),
    (10600, "#408cca", "#bcdef2", "#fff1d3", 3.25),
    (22500, "#538ed3", "#ffd694", "#ffe5bb", 3.29),
    (28000, "#85659b", "#ffbd76", "#ffcc85", 2.98),
    (32000, "#6c427d", "#ff855c", "#ffb475", 1.57),
    (34450, "#100e39", "#492e62", "#8a90ec", 0.41),
    (46000, "#070f30", "#223772", "#8b90f3", 0.25),
]:
    p["atmosphereKeys"].append(
        dict(p["atmosphere"], at=t, sky=sky, horizon=horiz, sunColor=shade, sunPower=power)
    )
p["atmosphere"] = {k: v for k, v in p["atmosphereKeys"][0].items() if k != "at"}
for a in o:
    if a.get("parent") == "verbena" and not a.get("keys") and a["position"][2] > -2:
        if a["position"][2] > 4:
            # the foreground string stays out of the overhead closing camera
            a["position"][2] = 11.92
        key(a, 0, -70, hold=True)
        key(a, 31740, 0, 0.05)
        key(a, 31927)
    if a.get("parent") == "verbena" and a["position"][2] == 8.76:
        a["position"][2] = 11.92
        for k in a["keys"]:
            k["position"][2] = 11.92
    if a["id"] == "house-0":
        a["position"][0] = -15.8
    if a["id"] == "house-1":
        a["position"][0] = 15.75
    if a["id"] == "tree-2":
        a["position"][0] = -21.2
# voxel firework heart over the roofs, with a glint
group("me-gusta", [0, 10.95, -8.75], name="Dos vistas · corazón de luz")
for j, row in enumerate(
    [
        ".RRR.RRR.",
        "RWWRRRRRR",
        "RWRRRRRRR",
        "RRRRRRRRR",
        ".RRRRRRR.",
        "..RRRRR..",
        "...RRR...",
        "....R....",
    ]
):
    for i, q in enumerate(row):
        if q == ".":
            continue
        a = b(
            "me-gusta",
            f"{i}{j}",
            [(i - 4) * 0.576, (3.5 - j) * 0.576, 0],
            [0.557, 0.56, 0.39],
            "#fff9bd" if q == "W" else "#ff1845" if j < 5 else "#e61648",
            em=1.75,
        )
        t = 44690 + round((7 - j) * 66 + abs(i - 4) * 38)
        key(a, 0, -68, hold=True)
        key(a, t, -1.37, 0.015)
        key(a, t + 149, 0.08, 1.05)
        key(a, t + 206)


# Author original poses with a shared 20-frame rhythmic grid at 24 fps
def pose(a1, a2, r1, r2, lr, ll, k1, k2, w1, w2, bank=0, turn=0, tilt=0, h=0, swing=0, el=0):
    return dict(
        joints=dict(
            root=[0, turn, bank],
            torso=[tilt, turn * 0.4, -bank * 0.42],
            head=[-tilt * 0.7, -turn * 0.64, -bank * 0.35],
            armR=[a1, 0, r1],
            armL=[a2, 0, -r2],
            foreR=[el, 0, 0],
            foreL=[el, 0, 0],
            legR=[lr, 0, w1],
            legL=[ll, 0, -w2],
            shinR=[-k1, 0, 0],
            shinL=[-k2, 0, 0],
        ),
        move=[swing, h, 0],
    )


def mirror(v):
    q = copy.deepcopy(v)
    for n, (x, y, z) in v["joints"].items():
        k = n[:-1] + ("L" if n[-1] == "R" else "R") if n[-1] in "RL" else n
        q["joints"][k] = [x, -y, -z]
    q["move"][0] *= -1
    return q


prep = pose(-0.64, -0.6, 0.38, 0.38, 0.57, 0.57, 0.97, 0.96, 0.19, 0.18, 0, 0.03, -0.29)
clamp = pose(0.67, 0.66, 0.23, 0.25, 0.48, 0.37, 0.64, 0.56, 0.09, 0.17, 0.1, -0.13, -0.09, 0, 0, 0.77)
cross = pose(
    1.14, 0.25, -0.54, 1.33, 0.52, -0.17, 0.55, 0.09, -0.41, 0.12, -0.16, 0.45, -0.18, 0, 0.33, 0.27
)
kick = pose(-0.33, 1.52, 1.43, 0.68, 1.44, 0.14, 0.23, 0.22, 0.18, 0.08, 0.23, -0.19, 0.1, 0.12, 0.16)
air = pose(0.32, -0.27, 2.4, 2.18, 0.63, 0.97, 1.47, 0.44, 0.88, 0.42, -0.24, 0.22, -0.16, 1.63)
strike = pose(0.1, 1.13, 2.54, 0.4, 0.19, 0.65, 0.33, 0.74, 0.56, 0.32, 0.27, 0.43, -0.21, 0, 0.2, 0.29)
side = pose(0.29, 0.57, 1.46, 1.42, 0.58, 0.35, 0.66, 0.13, 0.38, 0.93, -0.28, -0.32, -0.24, 0, -0.2)
turn = pose(
    1.03, 1.13, -0.4, -0.4, 0.92, -0.25, 1.64, 0.15, 0.01, 0.19, 0.03, 0.1, 0.02, 0.32, 0.05, 0.73
)
victory = pose(0.14, 0.16, 2.52, 2.58, 0.35, 0.12, 0.45, 0.2, 0.53, 0.43, 0.0, 0.08, 0.06)
lean = pose(0.43, -0.26, 1.39, 0.64, 0.95, 0.1, 1.14, 0.41, 0.41, 0.56, 0.55, -0.25, -0.36, 0, 0.32, 0.59)
p["actors"] += [copy.deepcopy(p["actors"][1]) for i in range(2)]
for i, a in enumerate(p["actors"]):
    sign = [0, -1, 1, -2, 2][i]
    st = abs(sign)
    if i >= 3:
        a.update(id=["coral", "jade"][i - 3], height=[1.69, 1.94][i - 3])
        a["look"]["colors"].update(
            skin=["#874637", "#bc8052"][i - 3],
            shirt=["#d7424e", "#34bda7"][i - 3],
            pants=["#402651", "#483754"][i - 3],
        )
    a["clips"] = {n: c for n, c in a["clips"].items() if n in ("martillo", "build")}
    a["path"] = []
    a["cues"] = []

    def path(at, x, z, yaw=0, h=0.319):
        a["path"].append(dict(at=at, x=x, z=z, y=h, yaw=yaw))

    def cue(at, n, fade=0, speed=1):
        a["cues"].append(dict(at=at, play=n, fade=fade, speed=speed))

    def line(t, x=0, z=6, yaw=0):
        path(t, x + 1.32 * sign, z - 0.83 * st, yaw - sign * 10)

    line(0, 0, 2.55)
    line(2170)
    line(7499)
    cue(0, "run", speed=1.13)
    cue(2080, "idle", 160)
    cue(6500, "idle")
    for start, seq in [
        (7500, [cross, air, strike]),
        (36500, [kick, side, turn, air, mirror(strike), victory]),
    ]:
        dur = round(len(seq) * 2500 / 3)
        seqname = "tres-golpes" if start < 10000 else "gran-final"
        keys = []
        for j, hero in enumerate(seq):
            if i and j == 0 and start == 7500:
                hero = lean
            if i and j == 5:
                hero = side if st == 1 else strike
            if i and j == 1 and start > 10000:
                hero = strike if st == 1 else lean
            if i and j == 4:
                hero = lean if st == 1 else victory
            for u, ph in [
                (0, prep),
                (97, clamp),
                (252, hero),
                (396, hero),
                (534, hero),
                (683, clamp),
                (805, prep),
            ]:
                ph = copy.deepcopy(ph)
                if u in (252, 534):
                    ph["move"][1] *= 0.54
                if u == 534:
                    ph["joints"]["head"][0] -= 0.22
                if u == 396:
                    ph["joints"]["head"][0] += 0.12
                if sign > 0 or sign == -2:
                    ph = mirror(ph)
                keys.append(dict(at=round(j * 2500 / 3) + u, pose=ph))
        a["clips"][seqname] = dict(duration=dur, loop=False, keys=keys)
        cue(start, seqname)
        for j in range(len(seq)):
            for k in [0, 212, 412, 618, 788]:
                at = start + round(j * 2500 / 3) + k
                v = sin(k / 788 * pi)
                yaw = -sign * 8
                if j == 2 and start > 10000:
                    yaw += 360 * k / 789
                elif j == 1 and start < 10000:
                    yaw += v * 29
                else:
                    yaw += (-1) ** j * 22 * v
                path(
                    at,
                    sign * (1.29 + 0.19 * v) + (0.37 if j % 2 else -0.37) * v,
                    6 - 0.86 * st + 0.25 * v * (-1) ** j,
                    yaw,
                )
    line(10000)
    cue(10000, "idle")
    cue(10760, "point", 90)
    line(11100)
    cue(11200, "run", 130)
    for t in [13370, 15990, 20300]:
        x, z, yaw = [
            (-4.24, 3.34, 211),
            (-7.73, 0.81, 99),
            (-2.39, 1.33, -105),
            (3.03, -1, -62),
            (7.48, 0.9, -112),
        ][i]
        path(t, x + (0.36 if t == 20300 else 0), z, yaw, 0.15)
    cue(13370, "idle")
    cue(15800, "martillo", 95)
    cue(18900, "point", 70)
    cue(20380, "run", 60)
    for t in [21000, 25200]:
        x, z, yaw = [
            (4.02, 3.6, 150),
            (2.2, 1.33, 68),
            (7.95, 1.21, -103),
            (-5.06, 0.72, 10),
            (-2.12, -1, 85),
        ][i]
        path(t, x + (0.39 if t == 25200 else 0), z, yaw, 0.12)
    cue(21000, "martillo", 80)
    cue(24080, "point", 90)
    cue(25250, "run")
    for t in [26000, 28700, 31400]:
        x, z, yaw = [
            (-1.72, 0.28, 150),
            (-3.73, -3.24, 94),
            (3.76, -3.52, -76),
            (-5, 0.76, 0),
            (4.05, 2.5, 177),
        ][i]
        path(t, x + ((t - 26000) / 1566 if not i else 0), z, yaw, 0.21)
    cue(26000, "martillo", 100)
    cue(28600, "point", 120)
    cue(31400, "run")
    line(33360)
    cue(33400, "idle")
    line(36495)
    line(41500)
    line(46000)
    cue(41500, "idle")
    cue(43000, "wave", 115)
    cue(44600, "idle", 80)
    for k in ("cues", "path"):
        a[k].sort(key=lambda q: q["at"])


# Each setup has exact cut and end keys. Additional orbits use intermediate aim points.
def cam(t, eye, target, f=47, cut=False):
    p["shots"].append(dict(at=t, **{"from": eye}, to=target, fov=f, cut=cut))


def move(t, end, eye, last, target, f=47, f2=None, to=None):
    cam(t, eye, target, f, True)
    cam(end, last, to or target, f2 or f)


move(0, 828, [5.8, 12, 18], [1.6, 5, 12], [0, 1, 2], 51, 45, [0, 1.2, 4.5])
move(833, 1849, [-1.22, 1.33, 8.2], [0.41, 1.85, 9.36], [0, 1.56, 3.8], 43, 39, [0, 1.53, 5.64])
move(1850, 2622, [1.51, 2.53, 9.29], [-0.64, 2.06, 8.21], [0, 1.65, 6], 40)
move(2625, 5200, [3.8, 7.35, 11.56], [3.8, 6.13, 10.84], [3.8, 1.11, 10.5], 45, 47)
cam(6620, [3.8, 6.37, 10.88], [3.8, 1.11, 10.5], 46)
move(6625, 7499, [0.9, 2.05, 8.72], [0.03, 1.96, 7.74], [0, 1.81, 6], 39, 34)
move(7500, 8332, [-1.3, 0.68, 9.42], [0.41, 1.02, 9.06], [0, 1.23, 6], 51, 50)
move(8333, 9165, [2.06, 1.23, 9.49], [0.35, 1.74, 10.27], [0, 1.43, 5.9], 51, 45)
move(9166, 9999, [0.21, 5.46, 10.34], [-1.05, 2.18, 10.94], [0, 1.2, 5.51], 58, 60)
move(10000, 11499, [-3.52, 2.15, 8.37], [-2, 2.37, 8.64], [-1.15, 1.56, 5.21], 42, 39)
move(11500, 13499, [-9.66, 9.86, 8.3], [-3.91, 14.1, 15.1], [-9.86, 0.69, 3.48], 52, 54, [-2, 0.12, 2])
move(13500, 15999, [7, 13, 17], [-1.7, 10, 15], [-2, 0, 1], 53)
move(16000, 17699, [-9.35, 4.59, 7.73], [-4.8, 5, 8.84], [-5.09, 0.847, 0], 55, 57, [-5.1, 1.6, 0.1])
move(17700, 19049, [-0.83, 5.6, 7.15], [-3.17, 4.28, 8.41], [-5.1, 2.15, 0.21], 59, 56)
move(19050, 20249, [-4.75, 2.42, 4.34], [-3, 2.46, 4.1], [-5.1, 1.51, 1.21], 51, 47)
move(20250, 20999, [-5.46, 6, 12], [4.8, 7.9, 13.66], [-4.84, 1.8, 0.7], 53, 51, [4.95, 0.81, 0.2])
move(21000, 22999, [0.83, 5.95, 7.3], [5.82, 4.6, 9.39], [5.21, 0.8, 0], 58, 55, [5.1, 1.69, 0.1])
move(23000, 24369, [8.64, 8.93, 7.25], [6.64, 7.14, 9.56], [5.15, 2.96, 0], 55, 54)
move(24370, 25999, [1.92, 2.35, 5.48], [4.73, 2.19, 3.98], [5.03, 1.4, 0.86], 53, 46, [5.48, 1.55, 0.28])
move(26000, 27199, [-1.23, 6.61, 6.24], [2.3, 5.65, 6.91], [0, 0.66, -4.61], 55, 57)
move(27200, 28649, [5.9, 6.53, 7.22], [-0.75, 4.2, 8.21], [0, 1.9, -4.47], 59, 56, [0, 2.56, -4.42])
move(28650, 30049, [-6.2, 9.32, 6.25], [-2.8, 8.91, 7.93], [0, 3.7, -4.72], 57, 53)
move(30050, 31899, [2.86, 4.82, 7.14], [-1.27, 4.38, 6.64], [0, 4.44, -3.16], 63, 64)
move(31900, 33599, [-7.3, 11.48, 20.11], [2.48, 9.24, 19.37], [0, 2.1, -1.46], 56, 57)
move(33600, 34849, [-3.4, 3.28, 6.6], [1.2, 2.85, 7.59], [0, 3.35, 1.48], 56, 49)
move(34850, 36499, [-2.13, 2.05, 9.88], [0.47, 2.08, 9.71], [0, 1.42, 5.44], 49, 44)
move(36500, 37333, [1.95, 0.62, 8.97], [-0.29, 0.71, 9.29], [0, 1.14, 6.12], 56, 53)
move(37334, 38166, [0.02, 3.01, 14.12], [-1.91, 2.07, 14.56], [0, 1.25, 5.38], 63, 61)
move(38167, 38999, [0.32, 10.4, 7.33], [-2.3, 8.73, 8.89], [0, 0.62, 5.49], 57, 64)
move(39000, 39833, [-3, 0.89, 10.44], [0.62, 1.35, 10.52], [0, 1.51, 5.91], 57, 53)
move(39834, 40666, [2.76, 3.12, 8.93], [1.33, 1.82, 10.42], [0.62, 1.37, 5.58], 50, 53)
move(40667, 41499, [-0.43, 2.11, 13.74], [0.39, 3.48, 15.18], [0, 1.36, 5.42], 62, 63)
move(41500, 42999, [-2.54, 1.99, 8.12], [-1.83, 2.17, 8.33], [-1.23, 1.42, 5.12], 44, 38)
move(43000, 44650, [0.39, 1.85, 8.39], [-0.66, 2.31, 9.05], [0, 1.58, 6], 40, 44)
move(44651, 46000, [0.68, 4.12, 14.02], [4.66, 17.58, 29.81], [0, 1.44, 4.1], 56, 57, [0, 2.39, -0.3])
for i, a in enumerate(p["actors"]):
    if not i:
        a["path"] += [
            dict(at=18310, x=-4.25, y=0.13, z=3.1, yaw=200),
            dict(at=19020, x=-6.96, y=0.12, z=2.17, yaw=128),
            dict(at=20244, x=-6.94, y=0.12, z=2.17, yaw=124),
        ]
        a["path"] = [k for k in a["path"] if k["at"] != 20300]
    for k in a["path"]:
        if k["at"] == 25200:
            k["at"] = 25970
    a["path"].sort(key=lambda k: k["at"])
# Let the hot coals and the anvil read cleanly after the shot change
for a in p["actors"]:
    if a["id"] == "creator":
        for k in a["path"]:
            if k["at"] == 25970:
                k.update(x=6.81, z=2.98, yaw=211)
        a["path"].append(dict(at=24352, x=6.81, z=2.98, y=0.12, yaw=211))
        a["path"].sort(key=lambda x: x["at"])

assert len(o) <= 2048
assert len(set(row["id"] for row in o)) == len(o)
output = Path(sys.argv[2])
output.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")) + "\n")
print(output, len(o), "objects", len(p["shots"]), "camera keys")
