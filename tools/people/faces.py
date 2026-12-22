"""Twelve faces to choose from. No labels, no real person: blends of the base shapes plus a few sliders each."""
S = lambda **k: [({"h": "head", "c": "chin", "k": "cheek", "e": "eyes", "n": "nose", "m": "mouth", "b": "eyebrows", "f": "forehead", "a": "ears"}[n[0]], n[2:].replace("_", "-"), v) for n, v in k.items()]
A = lambda a, s, c: dict(african=a, asian=s, caucasian=c)
FACES = [
    dict(female=1.0, **A(.05, .2, .75), face=S(c_chin_width=-.4, k_cheek_bones=.4, n_nose_scale_horiz=-.2, n_nose_point=.3, m_mouth_upperlip_volume=.35, m_mouth_lowerlip_volume=.3, e_eye_scale=.25, b_eyebrows_angle=.35), brow="001", texture="f"),
    dict(female=0.0, **A(0, .1, .9), face=S(c_chin_width=.35, c_chin_prominent=.3, n_nose_hump=.25, n_nose_scale_vert=.15, b_eyebrows_angle=.4, k_cheek_volume=-.3, e_eye_scale=.1), brow="009", texture="m"),
    dict(female=1.0, **A(1, 0, 0), face=S(k_cheek_bones=.5, c_chin_width=-.3, n_nose_width3=-.35, e_eye_scale=.3, m_mouth_scale_horiz=.2, b_eyebrows_angle=.45, h_head_scale_vert=.15), brow="003", texture="f"),
    dict(female=0.0, **A(.95, 0, .05), face=S(c_chin_width=.2, k_cheek_volume=-.35, n_nose_width1=-.2, b_eyebrows_angle=.5, e_eye_scale=.2, c_chin_height=.2), brow="009", texture="m"),
    dict(female=1.0, **A(0, 1, 0), face=S(c_chin_width=-.35, h_head_scale_horiz=-.15, n_nose_scale_horiz=-.25, m_mouth_upperlip_volume=.25, b_eyebrows_angle=.3, e_eye_scale=.15), brow="006", texture="f"),
    dict(female=0.0, **A(0, 1, 0), face=S(k_cheek_bones=.35, c_chin_prominent=.35, n_nose_hump=.1, b_eyebrows_angle=.4, k_cheek_volume=-.3, h_head_scale_vert=.2), brow="010", texture="m"),
    dict(female=0.45, **A(.45, .05, .5), face=S(k_cheek_volume=.3, n_nose_curve=-.3, m_mouth_lowerlip_volume=.3, b_eyebrows_angle=.45, e_eye_scale=.25, c_chin_height=-.2), brow="005", texture="f"),
    dict(female=0.9, **A(.2, .1, .7), face=S(h_head_scale_vert=.3, n_nose_scale_vert=.2, n_nose_hump=.3, k_cheek_bones=.4, c_chin_prominent=.2, b_eyebrows_angle=.3, m_mouth_scale_horiz=.25), brow="004", texture="f"),
    dict(female=0.1, **A(.1, .35, .55), face=S(k_cheek_volume=.5, h_head_fat=.35, c_chin_width=.2, n_nose_volume=.35, b_eyebrows_angle=.45, a_ear_wing=.4), brow="011", texture="m"),
    dict(female=0.4, **A(0, .55, .45), face=S(c_chin_width=-.2, k_cheek_bones=.5, n_nose_point=.25, e_eye_corner2=.35, b_eyebrows_angle=.25, m_mouth_upperlip_volume=.2), brow="002", texture="m"),
    dict(female=1.0, **A(.05, 0, .95), age=.42, face=S(c_chin_width=.1, n_nose_scale_vert=.15, k_cheek_bones=.35, b_eyebrows_angle=.45, m_mouth_scale_horiz=.2, e_eye_scale=.15), brow="007", texture="f"),
    dict(female=0.0, **A(.45, .1, .45), age=.45, face=S(c_chin_width=.3, c_chin_prominent=.3, n_nose_scale_horiz=.2, b_eyebrows_angle=.5, k_cheek_volume=-.1, f_forehead_temple=-.2), brow="012", texture="m"),
]
