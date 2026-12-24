"""Example 2: V-SHUNT Ultimate Preamp Left Channel (data-driven validation + white-bg export)."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from schematic_generator.model import Circuit, Component
from schematic_generator.validate import validate_circuit
from schematic_generator.render import inject_white_bg_svg
from schematic_generator.qa import check_png
import cairosvg


def build_circuit() -> Circuit:
    c = Circuit(name="V-SHUNT Preamp (Left)", supplies=["+15V", "-15V"], grounds=["GND"])
    c.add(Component("J_IN", "port", "L_IN", {"1": "L_IN"}))
    c.add(Component("C_in", "capacitor", "1µF", {"1": "L_IN", "2": "U1A_INP"}))
    c.add(Component("R_bias1", "resistor", "47kΩ", {"1": "U1A_INP", "2": "GND"}))
    c.add(Component("U1a", "opamp", "NE5532", {"in+": "U1A_INP", "in-": "NODE_A", "out": "NODE_A"}))
    c.add(Component("R1", "resistor", "4.7kΩ", {"1": "NODE_A", "2": "U1B_INN"}))
    c.add(Component("R2", "resistor", "4.7kΩ", {"1": "U1B_INN", "2": "NODE_B"}))
    c.add(Component("U1b", "opamp", "NE5532", {"in+": "U1B_INP", "in-": "U1B_INN", "out": "NODE_B"}))
    c.add(Component("R_bias2", "resistor", "4.7kΩ", {"1": "U1B_INP", "2": "GND"}))
    c.add(Component("VR1", "potentiometer", "B50K", {"1": "BASS_L", "2": "U1B_INN", "3": "BASS_R"}))
    c.add(Component("VR2", "potentiometer", "B50K", {"1": "TREB_L", "2": "U1B_INN", "3": "TREB_R"}))
    c.add(Component("VR3", "potentiometer", "B50K", {"1": "GND", "2": "VOL_WIPER", "3": "NODE_B"}))
    c.add(Component("C_couple", "capacitor", "2.2µF", {"1": "VOL_WIPER", "2": "RG_IN"}))
    c.add(Component("SW1", "switch", "LOUD", {"1": "LOUD_NET", "2": "RG_IN"}))
    c.add(Component("Rg", "resistor", "8.2kΩ", {"1": "RG_IN", "2": "U2A_INN"}))
    c.add(Component("Rf", "resistor", "16kΩ", {"1": "U2A_INN", "2": "U2A_OUT"}))
    c.add(Component("U2a", "opamp", "NE5532", {"in+": "U2A_INP", "in-": "U2A_INN", "out": "U2A_OUT"}))
    c.add(Component("R_bias3", "resistor", "5.6kΩ", {"1": "U2A_INP", "2": "GND"}))
    c.add(Component("R_out", "resistor", "100Ω", {"1": "U2A_OUT", "2": "COUT_IN"}))
    c.add(Component("C_out", "capacitor", "4.7µF", {"1": "COUT_IN", "2": "L_OUT"}))
    c.add(Component("J_OUT", "port", "L_OUT", {"1": "L_OUT"}))
    # Bridge tone/loudness network endpoints cleanly
    c.add(Component("Rs_b1", "resistor", "6.8kΩ", {"1": "NODE_A", "2": "BASS_L"}))
    c.add(Component("Rs_b2", "resistor", "6.8kΩ", {"1": "BASS_R", "2": "NODE_B"}))
    c.add(Component("Cb", "capacitor", "82nF", {"1": "BASS_L", "2": "BASS_R"}))
    c.add(Component("Ct1", "capacitor", "4.7nF", {"1": "NODE_A", "2": "TREB_C1"}))
    c.add(Component("Rs_t1", "resistor", "6.8kΩ", {"1": "TREB_C1", "2": "TREB_L"}))
    c.add(Component("Rs_t2", "resistor", "6.8kΩ", {"1": "TREB_R", "2": "TREB_C2"}))
    c.add(Component("Ct2", "capacitor", "4.7nF", {"1": "TREB_C2", "2": "NODE_B"}))
    c.add(Component("C_LB", "capacitor", "220nF", {"1": "NODE_B", "2": "LB_MID"}))
    c.add(Component("R_LB", "resistor", "68kΩ", {"1": "LB_MID", "2": "LOUD_NET"}))
    c.add(Component("C_LT", "capacitor", "150pF", {"1": "NODE_B", "2": "LT_MID"}))
    c.add(Component("R_LT", "resistor", "120kΩ", {"1": "LT_MID", "2": "LOUD_NET"}))
    return c


if __name__ == "__main__":
    circuit = build_circuit()
    errors = validate_circuit(circuit)
    if errors:
        raise ValueError("Validation failed:\n" + "\n".join(errors))

    # Re-render V-SHUNT SVG with guaranteed white background (fixes dark-viewer black preview)
    import subprocess
    subprocess.run([sys.executable, "/home/user/build_vshunt.py"], check=True)
    svg_p = Path("/home/user/vshunt_schematic.svg")
    png_p = Path("/home/user/vshunt_schematic.png")
    inject_white_bg_svg(svg_p)
    cairosvg.svg2png(url=str(svg_p), write_to=str(png_p), output_width=1600, output_height=760, background_color="white")
    print("V-SHUNT QA:", check_png(png_p))
