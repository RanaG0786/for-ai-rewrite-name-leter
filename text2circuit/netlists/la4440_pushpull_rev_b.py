"""Revision B netlist of la4440_pushpull.py. See docs/REVISION_B.md."""

from schematic_generator.model import Component

COMPONENTS = [
    Component('U1', 'ic', 'LA4440', {'VCC': '+12V', 'GND': 'GND', 'OUT2': 'LA_OUT2', 'OUT1': 'LA_OUT1'}),
    Component('T1', 'transformer', 'CT secondary', {'p1': 'LA_OUT2', 'p2': 'LA_OUT1', 's1': 'T1_S1', 'CT': 'BIAS', 's2': 'T1_S2'}),
    Component('R3', 'resistor', '1kΩ', {'1': '+12V', '2': 'BIAS'}),
    Component('C2', 'capacitor_polar', '47µF', {'2': 'GND', '1': 'BIAS'}),
    Component('R1', 'resistor', '10Ω', {'1': 'T1_S1', '2': 'Q1D_B'}),
    Component('R2', 'resistor', '10Ω', {'1': 'T1_S2', '2': 'Q2D_B'}),
    Component('Q1_DRV', 'npn', 'BD139', {'C': '+12V', 'B': 'Q1D_B', 'E': 'Q1D_E'}),
    Component('Q2_DRV', 'npn', 'BD139', {'C': '+12V', 'B': 'Q2D_B', 'E': 'Q2D_E'}),
    Component('R5', 'resistor', '100Ω', {'1': 'Q1D_E', '2': 'Q1P_B'}),
    Component('R6', 'resistor', '100Ω', {'1': 'Q2D_E', '2': 'Q2P_B'}),
    Component('Q1_PWR', 'npn', '2SC5200', {'C': '+12V', 'B': 'Q1P_B', 'E': 'Q1P_E'}),
    Component('Q2_PWR', 'npn', '2SC5200', {'C': '+12V', 'B': 'Q2P_B', 'E': 'Q2P_E'}),
    Component('R7', 'resistor', '0.22Ω', {'1': 'Q1P_E', '2': 'T2_P1'}),
    Component('R8', 'resistor', '0.22Ω', {'1': 'Q2P_E', '2': 'T2_P2'}),
    Component('T2', 'transformer', 'CT primary', {'CT': 'GND', 'p1': 'T2_P1', 'p2': 'T2_P2', 's1': 'SPK_1', 's2': 'SPK_2'}),
    Component('SPK', 'speaker', 'SPEAKER', {'in1': 'SPK_1', 'in2': 'SPK_2'}),
    Component('Q3_BIAS', 'npn', 'BD139', {'E': 'GND', 'C': 'BIAS', 'B': 'BIAS_B'}),
    Component('R9', 'resistor', '4.7kΩ', {'1': 'BIAS', '2': 'BIAS_B'}),
    Component('R10', 'resistor', '8.2kΩ', {'1': 'BIAS_B', '2': 'BIAS_R'}),
    Component('RV1', 'potentiometer', '5kΩ SET', {'3': 'GND', '1': 'BIAS_R', '2': 'BIAS_R'}),
]
