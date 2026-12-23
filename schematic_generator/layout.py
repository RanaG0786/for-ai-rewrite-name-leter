"""Layout helpers and anchor alignment assertions."""
EPS = 1e-6


def assert_aligned(p1, p2, axis="y", label=""):
    """Assert two symbol anchors share the same X or Y coordinate within EPS."""
    idx = 1 if axis == "y" else 0
    if abs(p1[idx] - p2[idx]) >= EPS:
        raise AssertionError(
            f"Misaligned ({label}): {axis}1={p1[idx]:.4f} vs {axis}2={p2[idx]:.4f}"
        )


def assert_bjt_upright(q, name):
    """Verify NPN orientation: collector above base above emitter."""
    c_y, b_y, e_y = q.collector[1], q.base[1], q.emitter[1]
    if not (c_y > b_y > e_y):
        raise AssertionError(
            f"{name} is not upright: C.y={c_y:.3f}, B.y={b_y:.3f}, E.y={e_y:.3f}"
        )
