* V-SHUNT style inverting preamp stage (simplified)
Vin in 0 DC 0 AC 1
Rin in sum 10k
Rg sum 0 8.2k
Rf out sum 16k
Cf out sum 47n
X1 0 sum out opamp
RL out 0 100k
.subckt opamp inp inn out
E1 out 0 inp inn 1e5
.ends opamp
.end
