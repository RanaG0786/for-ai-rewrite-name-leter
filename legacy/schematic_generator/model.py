"""Core data model: components, pins, nets, and circuit connectivity."""
from dataclasses import dataclass, field
from typing import Dict, List, Set

NC = "NC"  # Explicit no-connect marker


@dataclass
class Component:
    ref: str
    kind: str
    value: str = ""
    pins: Dict[str, str] = field(default_factory=dict)
    stage: str = "main"
    meta: Dict[str, object] = field(default_factory=dict)


@dataclass
class Circuit:
    name: str
    components: List[Component] = field(default_factory=list)
    supplies: List[str] = field(default_factory=lambda: ["+12V"])
    grounds: List[str] = field(default_factory=lambda: ["GND"])

    def add(self, component: Component) -> Component:
        self.components.append(component)
        return component

    def nets(self) -> Dict[str, List[str]]:
        """Return mapping of net_name -> list of 'REF.PIN' endpoints."""
        result: Dict[str, List[str]] = {}
        for comp in self.components:
            for pin, net in comp.pins.items():
                if net == NC:
                    continue
                result.setdefault(net, []).append(f"{comp.ref}.{pin}")
        return result

    def multi_branch_nets(self) -> Set[str]:
        """Nets with 3+ connected pins (real junction dots)."""
        return {net for net, eps in self.nets().items() if len(eps) >= 3}
