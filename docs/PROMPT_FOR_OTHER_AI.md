Fix your Circuit Draw work before adding symbols. Check each item yourself and show proof.

1. Your SPICE export is wrong. In outputs/circuit_draw/la4440.spice every resistor is "1k" (R4 should be
   130, R7 0.22) and every capacitor "1p" (C2 should be 47u). The value ends up inside the part name.
   vshunt.spice has the same fault and its pot lines have no names. Export real values, run the files in
   ngspice, and report the operating point.
2. Your PNGs have overlapping text (V-SHUNT: Rs_b1/VR1, C_couple/Rg, R_out/C_out; LA4440: BIAS/R1) although
   your README says 0 overlaps. Measure text with the font you actually render, then look at the image.
3. Draw a potentiometer as one symbol with a wiper, not two variable resistors. Draw a real speaker.
4. Do not report a check as passed until you have opened the output and looked at it.
