"""Third, independent check of the phono stage: symbolic algebra with Lcapy (ideal op-amp),
compared with the lab's ngspice result. Run: pip install lcapy; python lcapy_riaa.py"""
import math, sympy as sp
from lcapy import Circuit

# Same values as lab/public/circuits/preamp.js (RIAA block). Op-amp gain 1e5, frequency independent.
c = Circuit('''
V1 inp 0 ac 1
Rin inp 0 47000
E1 o 0 opamp inp inn 1e5
R1 o mid 110000
C1 o mid 27e-9
R2 mid inn 9100
C2 mid inn 8.2e-9
Rg inn g 200
Cg g 0 220e-6
Co o o2 4.7e-6
Ro o2 out 100
Rload out 0 47000
''')
H = c.Voc('out').laplace().sympy if False else None
T = c.transfer('inp', 0, 'out', 0).sympy
s = [x for x in T.free_symbols if str(x) == 's'][0]
f = sp.lambdify(s, T, 'numpy')

def gain_db(hz):
    return 20 * math.log10(abs(f(2j * math.pi * hz)))

def riaa(hz):
    w = 2 * math.pi * hz
    h = lambda x: 10 * math.log10(1 + (x * 318e-6) ** 2) - 10 * math.log10(1 + (x * 3180e-6) ** 2) - 10 * math.log10(1 + (x * 75e-6) ** 2)
    return h(w) - h(2 * math.pi * 1000)

freqs = [20 * 1000 ** (i / 120) for i in range(121)]
ref = gain_db(1000)
err = max(abs(gain_db(x) - ref - riaa(x)) for x in freqs)
print(f'gain at 1 kHz {ref:.2f} dB, largest RIAA error 20 Hz-20 kHz {err:.3f} dB')
for hz in (20, 100, 1000, 10000, 20000):
    print(hz, f'{gain_db(hz):.3f} dB')
