"""Electrical and structural validation for Circuit models."""
from typing import List
from .model import Circuit, NC
from .symbols import SYMBOL_PINS


def validate_circuit(circuit: Circuit) -> List[str]:
    """Validate unique refs, known symbol kinds, and complete pin-to-net bindings.

    Returns a list of error strings. Empty list means PASS.
    """
    errors: List[str] = []
    seen_refs = set()

    for comp in circuit.components:
        if comp.ref in seen_refs:
            errors.append(f"Duplicate component reference: {comp.ref}")
        seen_refs.add(comp.ref)

        if comp.kind not in SYMBOL_PINS:
            errors.append(f"Unknown symbol kind '{comp.kind}' on {comp.ref}")
            continue

        expected = set(SYMBOL_PINS[comp.kind])
        actual = set(comp.pins.keys())
        missing = sorted(expected - actual)
        extra = sorted(actual - expected)
        if missing:
            errors.append(f"{comp.ref} ({comp.kind}) missing pins: {missing}")
        if extra:
            errors.append(f"{comp.ref} ({comp.kind}) unexpected pins: {extra}")

        for pin, net in comp.pins.items():
            if not isinstance(net, str) or not net.strip():
                errors.append(f"{comp.ref}.{pin} has empty/undefined net")

    # Flag single-pin dangling nets (excluding supplies, grounds, and explicit NC)
    known_globals = set(circuit.supplies) | set(circuit.grounds) | {NC}
    for net, endpoints in circuit.nets().items():
        if len(endpoints) == 1 and net not in known_globals:
            errors.append(f"Dangling single-endpoint net '{net}' on {endpoints[0]}")

    return errors
