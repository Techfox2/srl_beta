"""Materials: colour (sRGB hex), livery slot (0 none, 1 A, 2 B, 3 C, 4 the painted pattern), roughness, metalness, glow kind.

Glow: 1 tail lamp, 2 headlamp, 3 rain light, 4 always on, 5 brake disc heat, 6 daytime strip, 7 the glass of a side mirror, 8 the amber lamps of the safety car, 9 a line of light in the colour of the car, 10 honeycomb drawn by the shader.
"""
M = {
    "paint": (0xFFFFFF, 4, 0.3, 0.2, 0), "acc_a": (0xFFFFFF, 1, 0.3, 0.1, 0), "acc_b": (0xFFFFFF, 2, 0.3, 0.1, 0), "acc_c": (0xFFFFFF, 3, 0.35, 0.1, 0),
    "gap": (0x030304, 0, 0.9, 0, 0), "well": (0x08080A, 0, 0.95, 0, 0), "black": (0x0C0D10, 0, 0.62, 0, 0), "gloss": (0x050608, 0, 0.12, 0, 0), "carbon": (0x15171B, 0, 0.34, 0.15, 0), "floor": (0x111216, 0, 0.55, 0.1, 0),
    "rubber": (0x121213, 0, 0.88, 0, 0), "tread": (0x0D0D0E, 0, 0.97, 0, 0), "band": (0xF2C230, 0, 0.75, 0, 0), "letter": (0xE9E6DC, 0, 0.75, 0, 0),
    "rim": (0x50535B, 0, 0.30, 0.9, 0), "rimlight": (0xB9BDC4, 0, 0.26, 0.95, 0), "rimgold": (0x9C7A34, 0, 0.3, 0.95, 0), "disc": (0x6A655E, 0, 0.42, 0.8, 5), "caliper": (0xB3241A, 0, 0.35, 0.3, 0), "nut": (0xC23A2A, 0, 0.3, 0.8, 0),
    "forged": (0x858891, 0, 0.36, 0.80, 0), "bronze": (0x6E5A3C, 0, 0.34, 0.92, 0), "silver": (0xC9CBD0, 0, 0.24, 0.90, 0), "bluenut": (0x2148B4, 0, 0.3, 0.8, 0),
    "metal": (0xA7AAB0, 0, 0.3, 1, 0), "chrome": (0xD8DADF, 0, 0.08, 1, 0), "dark": (0x2C2E34, 0, 0.45, 0.8, 0), "titan": (0x6F6456, 0, 0.36, 1, 0), "mirror": (0xAEB6C2, 0, 0.03, 1, 7), "arm": (0x191B1F, 0, 0.38, 0.35, 0),
    "tail": (0x4A0505, 0, 0.2, 0, 1), "head": (0xFFFFFF, 0, 0.15, 0, 2), "strip": (0xFFFFFF, 0, 0.2, 0, 6), "rain": (0x4A0505, 0, 0.3, 0, 3), "screen": (0x2A86A0, 0, 0.3, 0, 4), "ring": (0xFFFFFF, 2, 0.3, 0, 9), "beacon": (0x5A2C02, 0, 0.2, 0, 8),
    "glass": (0x0A0D10, 0, 0.03, 0, 0), "lens": (0xDFE8EE, 0, 0.03, 0, 0), "redlens": (0x5A0606, 0, 0.05, 0, 1), "frit": (0x060708, 0, 0.18, 0, 0),
    "redglass": (0xB40A08, 0, 0.04, 0, 1), "amberglass": (0xD07010, 0, 0.04, 0, 0), "comb": (0x34363D, 0, 0.42, 0.35, 10), "optic": (0x8C1414, 0, 0.25, 0.3, 1),
    "drop": (0xFF00FF, 0, 1, 0, 0), "amber": (0xC4660E, 0, 0.22, 0, 0), "farglass": (0x040506, 0, 0.06, 0.1, 0),
    "cabin": (0x1B1D22, 0, 0.85, 0, 0), "cage": (0x3A3D45, 0, 0.45, 0.4, 0), "seat": (0x14151A, 0, 0.7, 0, 0), "belt": (0xFFFFFF, 3, 0.8, 0, 0), "red": (0xB01812, 0, 0.5, 0.1, 0), "white": (0xDEDBD4, 0, 0.5, 0, 0), "green": (0x1F8A3C, 0, 0.5, 0.1, 0), "yellow": (0xE8C41E, 0, 0.5, 0, 0), "mesh": (0x1A1B1F, 0, 0.5, 0.6, 0),
}
CLEAR = ("glass", "lens", "redglass", "amberglass")
