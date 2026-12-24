// Short experiments on the circuits in the lab. Each step sets the bench up; the reader looks and compares.
export const LESSONS = [
  {title: 'Where the gain comes from', circuit: 'ab50_b', steps: [
    {tab: 'levels', text: 'Follow the signal. Which stage adds almost all of the voltage gain? The stages after it give current, not voltage.'},
    {tab: 'probe', net: 'fb', text: 'Probe the feedback point. It carries nearly the same signal as the input transistor base: feedback makes the two agree, and Rf with Rg sets the gain.'}]},
  {title: 'Why the heatsink matters', circuit: 'ab50_b', steps: [
    {tab: 'thermal', text: 'With a 1 °C/W heatsink, note the worst output power for heat. It is not full power.'},
    {tab: 'thermal', params: {rsa: 3}, text: 'Now a small 3 °C/W heatsink. Read the heatsink temperature, and how much of the 150 W limit is left.'},
    {tab: 'soa', params: {rsa: 3}, text: 'The hot limit line has moved down towards the loudspeaker-load loop.'}]},
  {title: 'Less hiss from one wire link', circuit: 'vshunt_c', steps: [
    {tab: 'noise', text: 'Read the A-weighted noise, then press "Pin curves".'},
    {tab: 'noise', fault: {ref: 'R_bias3', mode: 'short'}, text: 'R_bias3 is now a link. Compare the noise: about 3 dB less.'},
    {tab: 'response', fault: {ref: 'R_bias3', mode: 'short'}, text: 'Check that the frequency response has not changed.'}]},
  {title: 'A broken input capacitor', circuit: 'ab50_b', steps: [
    {tab: 'probe', net: 'src', text: 'The source is fine: 500 mV.'},
    {tab: 'probe', net: 'spk', fault: {ref: 'Cin', mode: 'open'}, text: 'Cin has a lifted lead. No sound at the speaker, but check the DC voltage: the amplifier itself still biases correctly.'},
    {tab: 'probe', net: 'a', fault: {ref: 'Cin', mode: 'open'}, text: 'Work back along the signal path to find where the signal stops. Then try the Fault quiz tab.'}]},
  {title: 'Reservoir capacitors and ripple', circuit: 'psu35', steps: [
    {tab: 'supply', text: 'Note the ripple and the inrush current with 10 000 µF, then press "Pin curves".'},
    {tab: 'supply', values: {C1: 0.0022, C2: 0.0022}, text: 'With 2200 µF the ripple is much larger and the lowest rail voltage drops.'}]},
  {title: 'Is a record player loud enough?', circuit: 'riaa', steps: [
    {tab: 'response', text: 'Gain is 35.7 dB at 1 kHz. A 5 mV cartridge then gives 0.3 V, and the preamp at full volume about 0.6 V: the amplifier needs 0.9 V for full power. Press "Pin curves".'},
    {tab: 'response', values: {Rg: 130, Cg: 0.00033}, text: 'Rg 130 Ω and Cg 330 µF: 3.7 dB more gain, enough for full power.'},
    {tab: 'riaa', values: {Rg: 130, Cg: 0.00033}, text: 'The RIAA curve is still right.'}]},
  {title: 'The RIAA curve', circuit: 'riaa', steps: [
    {tab: 'response', text: 'A record is cut with weak bass and strong treble. This stage does the opposite.'},
    {tab: 'riaa', text: 'The error against the standard curve, after the ideal curve is taken away.'}]},
];
