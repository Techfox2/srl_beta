"""Poses. Each one is a function of the body that gives (turns, shift): bone rotations and where the hips go.

Rotations are in the source space: +x is the person's left, +y up, +z the way they face. Degrees, decimetres.
"""
import numpy as np
from human import BI, BONES, expand, joint, pose, rot
X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)


def fingers(side, curl, thumb=(0, 0, 0)):
    """Bends the fingers. curl: one number or one per finger (index .. little), degrees at the first joint."""
    s = 1 if side == "L" else -1; return {("curl", side): np.broadcast_to(np.asarray(curl, float), (4,)), ("thumb", side): np.asarray(thumb, float) * [1, s, s]}


def turn(*steps):
    """Rotations one after the other, first one first."""
    R = np.eye(3)
    for a, d in steps: R = rot(a, d) @ R
    return R


def frame(u, n):
    """Axes from a direction and a normal."""
    u = unit(u); n = unit(np.asarray(n) - u * (np.asarray(n) @ u)); return np.stack([u, n, np.cross(u, n)], 1)


class Rig:
    """Sets bones by where they should point in the world, not by angles."""
    def __init__(self, P): self.P, self.t, self.shift = P, {}, np.zeros(3)
    def j(self, b, e="head"): return joint(self.P, f"{b}____{e}")
    def M(self): return pose(self.P, self.t, self.shift)
    def now(self, b, e="head"): return self.on(b, self.j(b, e))
    def on(self, b, p): m = self.M()[BI[b]]; return m[:3, :3] @ p + m[:3, 3]
    def world(self, b, R):
        """Gives bone b the world rotation R."""
        q = BONES[BI[b]]["parent"]; self.t[b] = self.M()[BI[q]][:3, :3].T @ R
    def aim(self, b, u0, n0, u1, n1): self.world(b, frame(u1, n1) @ frame(u0, n0).T)
    def limb(self, a, b, c, target, hint):
        """Two-bone reach: a, b, c are bones whose heads are shoulder, elbow, wrist. hint: where the elbow points."""
        A, B, C = self.j(a), self.j(b), self.j(c); l1, l2 = np.linalg.norm(B - A), np.linalg.norm(C - B); s = self.now(a); d = target - s; L = min(np.linalg.norm(d), (l1 + l2) * .999); d = unit(d); k = (l1 * l1 + L * L - l2 * l2) / (2 * L); h = unit(np.asarray(hint, float) - d * (np.asarray(hint, float) @ d)); e = s + d * k + h * np.sqrt(max(l1 * l1 - k * k, 0)); w = s + d * L; n0 = np.cross(B - A, C - B); n1 = np.cross(e - s, w - e)
        self.aim(a, B - A, n0, e - s, n1); self.aim(b, C - B, n0, w - e, n1)
    def grip(self, s, at, way, palm, up):
        """Closes hand s round a bar through `at`. way: where the hand points, palm: where the palm looks, up: along the bar towards the index finger."""
        w, m1, m3, m4 = self.j(f"wrist.{s}"), self.j(f"metacarpal1.{s}", "tail"), self.j(f"metacarpal2.{s}", "tail"), self.j(f"metacarpal4.{s}", "tail"); h0 = (m1 + m4 + m3) / 3 - w; a0 = m1 - m4; n = np.cross(h0, a0) * (1 if s == "L" else -1); return h0, n, np.linalg.norm(h0)
    def hand(self, s, way, palm):
        """Turns the hand; half of the twist is taken by the forearm, as in a real arm."""
        h0, n0, _ = self.grip(s, None, way, palm, None); f = unit(self.j(f"wrist.{s}") - self.j(f"lowerarm01.{s}")); self.aim(f"wrist.{s}", h0, n0, way, palm); M = self.M(); q = M[BI[f"lowerarm01.{s}"]][:3, :3].T @ M[BI[f"wrist.{s}"]][:3, :3]; v = np.array([q[2, 1] - q[1, 2], q[0, 2] - q[2, 0], q[1, 0] - q[0, 1]]); w = np.sqrt(max(1 + np.trace(q), 1e-6)) / 2; a = np.degrees(2 * np.arctan2((v @ f) / (4 * w), w))
        self.t[f"lowerarm02.{s}"] = rot(f, a * .6); self.aim(f"wrist.{s}", h0, n0, way, palm); return a
    def out(self, k):
        """The pose, k of the way from the rest pose."""
        def part(R):
            c = np.clip((np.trace(R) - 1) / 2, -1, 1); a = np.arccos(c)
            if a < 1e-6: return R
            w = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]]); return rot(w, np.degrees(a) * k)
        t = {}
        for b, R in self.t.items(): t[b] = R * k if isinstance(b, tuple) else part(R)
        return expand(self.P, t), self.shift * k


CARRY = dict(at=(3.08, 9.70, .42), turn=turn((Z, -9), (Y, 24)))  # the helmet under the left arm: middle, rotation


def stand(P):
    """Relaxed, weight on the right leg, the helmet between the left arm and the hip."""
    r = Rig(P); r.t = {
        "upperleg01.L": turn((Z, -3), (X, -4), (Y, 9)), "upperleg01.R": turn((Z, 5.5), (Y, -5)), "lowerleg01.L": turn((X, 6)),
        "spine05": turn((Z, 1.5)), "spine03": turn((Z, -2.0), (X, -2)), "spine01": turn((Z, -1.0), (X, 2)), "neck01": turn((X, 2)), "head": turn((Y, 5), (Z, 1.5), (X, -2)),
        "clavicle.L": turn((Z, 3)), "clavicle.R": turn((Z, 5)),
        **fingers("L", (30, 34, 38, 42), (10, 6, 0)), **fingers("R", (20, 26, 31, 36), (6, 8, 0))}
    h = np.array(CARRY["at"]); lift = r.now("root") - r.j("root"); way = unit((-.42, -.62, .66)); palm = unit(np.array([-.92, -.28, -.42])); r.limb("upperarm01.L", "lowerarm01.L", "wrist.L", h + lift + np.array([1.22, .72, .86]), (.62, -.3, -1.0)); a = r.hand("L", way, palm)
    way = unit((-.06, -1.0, .16)); palm = unit((1.0, -.05, -.25)); s = r.now("upperarm01.R"); r.limb("upperarm01.R", "lowerarm01.R", "wrist.R", s + [-.62, -5.05, .62], (-.25, 0, -1.0)); b = r.hand("R", way, palm); r.twist = (a, b); return r


def seated(P, hip, lean, knee, ankle, wheel, tilt, neck, elbow):
    """Behind the wheel. Points are (height, distance ahead) in metres above the floor of the seat."""
    r = Rig(P); c = lambda h, z, x=0.0: np.array([x * 10, h * 10, z * 10]); mid = (r.j("upperleg01.L") + r.j("upperleg01.R")) / 2
    r.t["root"] = rot(X, -lean * 1.12); r.shift = c(*hip) - r.on("root", mid)
    r.t["spine03"] = rot(X, lean * .10); r.t["spine01"] = rot(X, lean * .14 + 2); r.t["neck01"] = rot(X, neck * .45); r.t["neck02"] = rot(X, neck * .2)
    r.world("head", rot(X, 4))
    for s, k in (("L", 1), ("R", -1)):
        h = r.now(f"upperleg01.{s}"); kn = c(*knee, k * .15) - h; an = c(*ankle, k * .11) - c(*knee, k * .15); u0, v0 = r.j(f"lowerleg01.{s}") - r.j(f"upperleg01.{s}"), r.j(f"foot.{s}") - r.j(f"lowerleg01.{s}"); r.aim(f"upperleg01.{s}", u0, (1, 0, 0), kn, (1, 0, 0)); r.aim(f"lowerleg01.{s}", v0, (1, 0, 0), an, (1, 0, 0)); r.world(f"foot.{s}", rot(X, -48))
        r.t[f"clavicle.{s}"] = turn((Y, -k * 7), (Z, -k * 3))
        up = np.array([0, np.cos(tilt), np.sin(tilt)]); ahead = np.array([0, -np.sin(tilt), np.cos(tilt)]); g = c(*wheel) + np.array([k * 1.27, 0, 0]) + up * .12; way = unit(ahead * .90 - np.array([k * .30, 0, 0]) - up * .10); palm = unit(np.array([-k * 1.0, 0, 0]) - ahead * .1); h0, n0, l = r.grip(s, g, way, palm, up); w = g - way * (l + .12) - palm * .30
        r.limb(f"upperarm01.{s}", f"lowerarm01.{s}", f"wrist.{s}", w, (k * elbow[0], elbow[1], elbow[2])); r.hand(s, way, palm); r.t.update(fingers(s, (58, 62, 64, 66), (14, 18, 0)))
    return r


def sit(P): return seated(P, (.155, .0), 10, (.30, .41), (.14, .80), (.56, .47), .30, 9, (.42, -1.0, -.1))
def lie(P): return seated(P, (.095, .455), 47, (.21, .87), (.14, 1.28), (.415, .46), .35, 44, (.12, -1.0, -.2))


def crew(P, hip, lean, legs, hands, look):
    """Someone at work on a car. hip: (height, ahead) of the hips; legs: side, ankle (x, height, ahead), where the knee points, pitch of the foot; hands: side, grip (x, height, ahead), where the hand points, where the palm looks, where the elbow points."""
    r = Rig(P); c = lambda x, h, z: np.array([x * 10, h * 10, z * 10]); mid = (r.j("upperleg01.L") + r.j("upperleg01.R")) / 2
    r.t["root"] = rot(X, lean * .55); r.shift = c(0, *hip) - r.on("root", mid); r.t["spine04"] = rot(X, lean * .15); r.t["spine03"] = rot(X, lean * .15); r.t["spine01"] = rot(X, lean * .15)
    for s, ankle, knee, foot in legs:
        a, b, e = r.j(f"upperleg01.{s}"), r.j(f"lowerleg01.{s}"), r.j(f"foot.{s}"); l1, l2 = np.linalg.norm(b - a), np.linalg.norm(e - b); h = r.now(f"upperleg01.{s}"); d = c(*ankle) - h; L = min(np.linalg.norm(d), (l1 + l2) * .995); d = unit(d); k = (l1 * l1 + L * L - l2 * l2) / (2 * L); q = unit(np.asarray(knee, float) - d * (np.asarray(knee, float) @ d)); kn = h + d * k + q * np.sqrt(max(l1 * l1 - k * k, 0)); an = h + d * L; side = np.cross(kn - h, an - kn); side = unit(side) if np.linalg.norm(side) > .3 else np.array([1., 0, 0]); side = side * np.sign(side[0] or 1)
        r.aim(f"upperleg01.{s}", b - a, (1, 0, 0), kn - h, side); r.aim(f"lowerleg01.{s}", e - b, (1, 0, 0), an - kn, side); r.world(f"foot.{s}", rot(X, foot))
    for s, at, way, palm, elbow in hands:
        k = 1 if s == "L" else -1; r.t[f"clavicle.{s}"] = turn((Y, -k * 10)); way, palm = unit(np.asarray(way, float)), np.asarray(palm, float); palm = unit(palm - way * (palm @ way)); _, _, l = r.grip(s, None, way, palm, None); r.limb(f"upperarm01.{s}", f"lowerarm01.{s}", f"wrist.{s}", c(*at) - way * (l + .12) - palm * .32, elbow); r.hand(s, way, palm); r.t.update(fingers(s, (58, 62, 64, 66), (14, 18, 0)))
    r.world("neck01", rot(X, (lean + look) * .5)); r.world("head", rot(X, look)); return r


def kneel(P):
    """One knee down at a wheel, the gun in both hands."""
    return crew(P, (.47, .0), 30, [("L", (.17, .085, .36), (.10, .5, 1), 0), ("R", (-.13, .15, -.39), (-.05, -1, .35), 58)], [("R", (-.03, .40, .50), (.12, .35, 1), (1, 0, -.15), (-.55, -1, -.35)), ("L", (.045, .43, .70), (-.35, .15, 1), (-.3, 1, 0), (.75, -.8, -.2))], 14)


def brace(P):
    """Standing, feet apart, bent over a jack handle."""
    return crew(P, (.80, -.16), 46, [("L", (.23, .085, .14), (.25, 0, 1), 0), ("R", (-.23, .085, -.20), (-.25, 0, 1), 0)], [("R", (-.14, .80, .52), (.10, -.45, 1), (.15, -1, -.45), (-.8, -.4, -.8)), ("L", (.14, .80, .52), (-.10, -.45, 1), (-.15, -1, -.45), (.8, -.4, -.8))], 20)
