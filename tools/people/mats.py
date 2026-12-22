"""Materials of people and what they wear: colour (sRGB hex), slot (0 none, 1 A, 2 B, 3 C, 4 the painted pattern), roughness, metalness, kind."""
M = {
    "shell": (0xFFFFFF, 4, 0.3, 0.0, 0), "gloss": (0x08090B, 0, 0.16, 0.0, 0), "gap": (0x030304, 0, 0.9, 0, 0), "mesh": (0x17181C, 0, 0.45, 0.6, 0), "rubber": (0x101012, 0, 0.85, 0, 0),
    "liner": (0x17181C, 0, 0.98, 0, 0), "visor": (0x0B0D12, 0, 0.04, 0.0, 1), "band": (0xFFFFFF, 2, 0.35, 0, 0), "metal": (0xB4B7BD, 0, 0.28, 1, 0), "strap": (0x24262C, 0, 0.95, 0, 0),
}
