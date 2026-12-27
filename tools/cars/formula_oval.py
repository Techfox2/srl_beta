"""The single-seater trimmed for ovals: small flat wings, closed wheels."""
import formula
WHEELS = dict(f=formula.wheel_(0.30, True), r=formula.wheel_(0.37, True))
build = lambda: formula.build(True)
