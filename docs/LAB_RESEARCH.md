# Research about virtual labs and what this lab took from it

## Studies

* [Li and Liang, 2024, meta-analysis](https://pmc.ncbi.nlm.nih.gov/articles/PMC11684589/): 46 studies;
  virtual labs improved engineering learning outcomes (Hedges' g 0.69).
* [Hands-on against virtual op-amp labs, 152 students](https://www.researchgate.net/publication/385248272):
  both helped; the hands-on group did better. A virtual lab does not replace the bench.
* [Fault-finding in a virtual environment](https://www.academia.edu/9172343): students who practised
  fault diagnosis on a simulator built more working chargers. This is why the lab injects faults.

## Other open labs looked at (README only)

| Project | Idea worth noting | Here |
|---|---|---|
| [5I3K81207/virtual-electronics-lab](https://github.com/5I3K81207/virtual-electronics-lab) | scope, generator, supply with current limit, meters, fuses that blow | breadboard view and blowing fuses are not done |
| [Ricardoeee/Modelo-laboratorio-electronica](https://github.com/Ricardoeee/Modelo-laboratorio-electronica) | expected value beside measured value; checks against code that shares nothing with the simulator | done: Targets tab, Python and Lcapy cross-checks |
| [karan-vk/dsp-a1-manual](https://github.com/karan-vk/dsp-a1-manual) | a service manual rebuilt with signal tracer and fault wizard; every fact marked with its source | a fault wizard is a good next step |
| [hristo2612/ohmland](https://github.com/hristo2612/ohmland) | guided lessons | not done |

## Measurement method

Loop gain uses Middlebrook's voltage injection
([Analog Devices discussion](https://ez.analog.com/ez-blogs/b/engineerzone-spotlight/posts/so-many-middlebrooks-which-stability-method-wins-part-5-of-7)):
single injection at the output is slightly less exact than double injection, but good when the feedback
network's resistance is far higher than the output impedance, as it is here.

## Checks on the lab itself

| Figure | Lab (ngspice) | Independent method |
|---|---|---|
| V-SHUNT tone, loudness, volume | e.g. bass 7.89 dB (Rev B) | project's Python solver: same |
| V-SHUNT Rev C claims | pass except noise | Python checker: 19 pass, 0 fail, 3 not testable |
| Phono stage gain at 1 kHz | 35.72 dB | Lcapy symbolic: 35.76 dB |
| Phono stage worst RIAA error | 0.33 dB | Lcapy symbolic: 0.30 dB |
| Supply ripple | 1.16 V | I/(2fC) = 1.5 V, an upper estimate |

None of this compares with a physical circuit.

## Ideas not done yet

Fault-finding quiz; block and level diagram of the whole system; FFT of any node; heatsink thermal
model and hot safe-operating-area limit; mains-side supply model; second channel and crosstalk.
