#!/usr/bin/env node
/* Build V-SHUNT + LA4440 projects for Circuit Draw (headless, via server/runtime.js).
 *
 * Both diagrams are built from the authoritative example netlists:
 *   examples/vshunt_preamp_left.py   (31 comps, 23 nets)
 *   examples/la4440_pushpull.py      (17 comps, 19 nets)
 *
 * Service-manual faces (no annotation hacks): 3-pin potentiometer (wiper=pin2,
 * matching the examples), speaker cone, LA4440 IC box with named pins,
 * iron-core center-tapped transformers (xfmr_ct_pri / xfmr_ct_sec).
 *
 * After building, every device pin's net (via Netlist.getPinNets) is asserted
 * against the expected partition transcribed from the example netlists.
 * Run:  node projects/build_projects.js
 */
"use strict";
const path = require("node:path");
const fsRt = require("node:fs");
const RT_CANDIDATES = [
  path.join(__dirname, "..", "server", "runtime.js"),                       // tools/circuit-draw/projects (dev tree)
  path.join(__dirname, "..", "..", "tools", "circuit-draw", "server", "runtime.js"), // repo root (dev tree)
  path.join(__dirname, "app_src", "server", "runtime.js"),                  // vendored copy (fresh clone)
];
const RT = RT_CANDIDATES.find(q => fsRt.existsSync(q));
if (!RT) throw new Error("runtime.js not found; tried:\n  " + RT_CANDIDATES.join("\n  "));
const R = require(RT);

const OUT = p => path.resolve(__dirname, p);
let idc = 0;
const uid = pre => `${pre}_${++idc}`;

function dev(project, type, x, y, opts = {}) {
  const d = { id: opts.id || uid(type.replace(/[^a-z0-9]/gi, "")), type, x, y,
    rot: opts.rot || 0, params: opts.params || {}, label: opts.label ?? "" };
  if (opts.labelOff) d.labelOff = opts.labelOff;
  project.devices.push(d);
  return d;
}
function wire(project, pts) {
  project.wires.push({ id: uid("wire"), points: pts.map(([x, y]) => ({ x, y })) });
}
function text(project, x, y, s, fontSize) {
  project.texts.push({ id: uid("txt"), x, y, text: s, fontSize: fontSize || 30 });
}
function anno(project, type, x1, y1, x2, y2) {
  project.annotations.push({ id: uid("a"), type, x1, y1, x2, y2 });
}

/* Label-collision overrides (written by outputs/circuit_draw/fix_labels.py
 * after qa_collisions.py reports text/wire/symbol hits). Device entries set an
 * absolute labelOff; text entries set absolute x/y keyed by the deterministic
 * txt_N id. Absent file = pure source labels. */
function applyLabelOverrides(project, key) {
  const fsOv = require("node:fs");
  const OV_CANDIDATES = [
    path.resolve(__dirname, "..", "..", "..", "outputs", "circuit_draw", "label_overrides.json"), // tools copy (dev tree)
    path.resolve(__dirname, "label_overrides.json"),                                              // outputs copy / fresh clone
  ];
  const ovPath = OV_CANDIDATES.find(q => fsOv.existsSync(q));
  if (!ovPath) return;
  const raw = fsOv.readFileSync(ovPath, "utf8");
  const ov = JSON.parse(raw)[key];
  if (!ov) return;
  for (const d of project.devices) {
    if (ov.devices && ov.devices[d.id]) d.labelOff = { ...ov.devices[d.id] };
  }
  for (const t of project.texts) {
    if (ov.texts && ov.texts[t.id]) Object.assign(t, ov.texts[t.id]);
  }
}

/* ============================================================ V-SHUNT ==== */
function buildVshunt() {
  idc = 0;
  const p = R.create("V-SHUNT Ultimate Preamp (LEFT) — circuit-draw");

  // ---- ports + stage 1 (unity buffer U1a)
  dev(p, "pin", -20, 400, { id: "J_IN", params: { net: "L_IN" } });
  dev(p, "cap", 120, 400, { id: "C_in", rot: 270, label: "C_in 1µF" });
  wire(p, [[0, 400], [80, 400]]);
  wire(p, [[160, 400], [280, 400]]);
  dev(p, "res", 200, 440, { id: "R_bias1", label: "R_bias1 47kΩ" });   // pin1 at (200,400)
  dev(p, "gnd", 200, 520, { id: "GND1", params: { net: "GND" } });      // pin (200,500)
  wire(p, [[200, 480], [200, 500]]);
  dev(p, "opamp", 380, 400, { id: "U1a", label: "U1a NE5532" });        // IN+ (280,420) IN- (280,380) OUT (460,400)
  wire(p, [[280, 400], [280, 420]]);                                    // row -> IN+
  wire(p, [[460, 400], [500, 400], [500, 320], [240, 320], [240, 380], [280, 380]]); // fb OUT->IN-

  // ---- NODE A + trunks
  wire(p, [[460, 400], [560, 400]]);
  wire(p, [[560, 400], [560, 160]]);   // bass trunk up
  wire(p, [[560, 400], [560, 640]]);   // treble trunk down
  wire(p, [[560, 400], [600, 400]]);
  text(p, 570, 372, "NODE A");

  // ---- R1 -> U1b in-
  dev(p, "res", 640, 400, { id: "R1", rot: 270, label: "R1 4.7kΩ", labelOff: { x: 0, y: 44 } });  // pin1 (600,400) pin2 (680,400)
  wire(p, [[680, 400], [760, 400], [760, 380], [800, 380]]);
  dev(p, "opamp", 900, 400, { id: "U1b", label: "U1b NE5532" });       // IN+ (800,420) IN- (800,380) OUT (980,400)
  dev(p, "res", 800, 480, { id: "R_bias2", label: "R_bias2 4.7kΩ" });  // pin1 (800,440)
  wire(p, [[800, 420], [800, 440]]);                                    // IN+ -> R_bias2.1
  dev(p, "gnd", 800, 560, { id: "GND2", params: { net: "GND" } });      // pin (800,540)
  wire(p, [[800, 520], [800, 540]]);

  // ---- NODE B: U1b out -> trunk at x=1180
  wire(p, [[980, 400], [1180, 400]]);
  wire(p, [[1180, 140], [1180, 640]]);                                  // shared trunk
  text(p, 1274, 529, "NODE B");

  // ---- R2 feedback (U1B_INN -> NODE_B)
  dev(p, "res", 1040, 240, { id: "R2", rot: 270, label: "R2 4.7kΩ", labelOff: { x: -27, y: 50 } }); // pin1 (1000,240) pin2 (1080,240)
  wire(p, [[1000, 240], [940, 240], [940, 300], [760, 300], [760, 380]]);
  wire(p, [[1080, 240], [1180, 240]]);                                  // T on trunk

  // ---- BASS tier above (Rs_b1 - VR1 - Rs_b2, Cb bridge)
  wire(p, [[560, 160], [600, 160]]);
  dev(p, "res", 640, 160, { id: "Rs_b1", rot: 270, label: "Rs_b1 6.8kΩ" }); // p1 (600,160) p2 (680,160)
  dev(p, "pot", 780, 160, { id: "VR1", rot: 270, params: { value: "B50K" }, label: "VR1 B50K (BASS)", labelOff: { x: -359, y: 56 } }); // 1 (740,160) 2/wiper (780,200) 3 (820,160)
  wire(p, [[680, 160], [740, 160]]);                                    // Rs_b1.2 -> VR1.1
  wire(p, [[820, 160], [920, 160]]);                                    // VR1.3 -> Rs_b2.1
  dev(p, "res", 960, 160, { id: "Rs_b2", rot: 270, label: "Rs_b2 6.8kΩ" }); // p1 (920,160) p2 (1000,160)
  wire(p, [[880, 160], [920, 160]]);
  wire(p, [[1000, 160], [1180, 160]]);                                  // -> trunk (T at 1180,160)
  wire(p, [[780, 200], [780, 380]]);                                    // VR1 wiper -> in- wire (T)
  // Cb bridge above
  wire(p, [[680, 160], [680, 80], [740, 80]]);
  dev(p, "cap", 780, 80, { id: "Cb", rot: 270, label: "Cb 82nF" });    // p1 (740,80) p2 (820,80)
  wire(p, [[820, 80], [880, 80], [880, 160]]);

  // ---- TREBLE tier below (Ct1 - Rs_t1 - VR2 - Rs_t2 - Ct2)
  wire(p, [[560, 640], [580, 640]]);
  dev(p, "cap", 620, 640, { id: "Ct1", rot: 270, label: "Ct1 4.7nF", labelOff: { x: 0, y: 44 } }); // p1 (580,640) p2 (660,640)
  wire(p, [[660, 640], [680, 640]]);
  dev(p, "res", 720, 640, { id: "Rs_t1", rot: 270, label: "Rs_t1 6.8kΩ", labelOff: { x: 0, y: -34 } }); // p1 (680,640) p2 (760,640)
  wire(p, [[760, 640], [840, 640]]);                                    // Rs_t1.2 -> VR2.1
  dev(p, "pot", 880, 640, { id: "VR2", rot: 270, params: { value: "B50K" }, label: "VR2 B50K (TREBLE)", labelOff: { x: 0, y: 46 } }); // 1 (840,640) 2/wiper (880,680) 3 (920,640)
  wire(p, [[920, 640], [1000, 640]]);                                   // VR2.3 -> Rs_t2.1
  wire(p, [[880, 680], [880, 560], [780, 560], [780, 380]]);            // VR2 wiper -> in- wire (T)
  dev(p, "res", 1040, 640, { id: "Rs_t2", rot: 270, label: "Rs_t2 6.8kΩ", labelOff: { x: 0, y: -34 } }); // p1 (1000,640) p2 (1080,640)
  wire(p, [[1080, 640], [1100, 640]]);
  dev(p, "cap", 1140, 640, { id: "Ct2", rot: 270, label: "Ct2 4.7nF", labelOff: { x: 0, y: 44 } }); // p1 (1100,640) p2 (1180,640)=trunk

  // ---- Stage 3a: loudness rows off the trunk (above main row)
  wire(p, [[1180, 140], [1240, 140]]);
  dev(p, "cap", 1280, 140, { id: "C_LB", rot: 270, label: "C_LB 220nF", labelOff: { x: 0, y: 44 } });
  wire(p, [[1320, 140], [1340, 140]]);
  dev(p, "res", 1380, 140, { id: "R_LB", rot: 270, label: "R_LB 68kΩ", labelOff: { x: 0, y: -34 } });
  wire(p, [[1420, 140], [1460, 140]]);
  wire(p, [[1180, 220], [1240, 220]]);
  dev(p, "cap", 1280, 220, { id: "C_LT", rot: 270, label: "C_LT 150pF", labelOff: { x: -80, y: 44 } });
  wire(p, [[1320, 220], [1340, 220]]);
  dev(p, "res", 1380, 220, { id: "R_LT", rot: 270, label: "R_LT 120kΩ", labelOff: { x: 0, y: 44 } });
  wire(p, [[1420, 220], [1460, 220]]);
  wire(p, [[1460, 140], [1460, 300]]);                                  // LOUD trunk (row2 T at 220)
  wire(p, [[1460, 300], [1500, 300]]);
  dev(p, "sw_open", 1560, 300, { id: "SW1", label: "SW1 (LOUD)", labelOff: { x: 100, y: -64 } });    // pins (1500,300)/(1620,300)
  wire(p, [[1620, 300], [1680, 300], [1680, 360], [1380, 360], [1380, 400]]); // -> RG_IN (T)

  // ---- Stage 3b: VR3 shunt volume below, wiper -> C_couple
  wire(p, [[1180, 620], [1340, 620]]);                                  // trunk (NODE_B) -> VR3.3
  dev(p, "pot", 1380, 620, { id: "VR3", rot: 90, params: { value: "B50K" }, label: "VR3 B50K (VOL)", labelOff: { x: 0, y: -48 } }); // 1 (1420,620)=GND 2/wiper (1380,580) 3 (1340,620)=NODE_B
  wire(p, [[1420, 620], [1480, 620]]);                                  // VR3.1 -> GND3
  dev(p, "gnd", 1480, 660, { id: "GND3", params: { net: "GND" } });     // pin (1480,640)
  wire(p, [[1480, 620], [1480, 640]]);
  wire(p, [[1380, 580], [1380, 560], [1240, 560], [1240, 400]]);        // wiper -> C_couple.1 pin
  dev(p, "cap", 1280, 400, { id: "C_couple", rot: 270, label: "C_couple 2.2µF", labelOff: { x: -93, y: 74 } }); // p1 (1240,400) p2 (1320,400)
  wire(p, [[1320, 400], [1440, 400]]);                                  // RG_IN

  // ---- Stage 4: gain U2a
  dev(p, "res", 1480, 400, { id: "Rg", rot: 270, params: { value: "8.2kΩ" }, label: "Rg", labelOff: { x: -110, y: 33 } }); // p1 (1440,400) p2 (1520,400)
  wire(p, [[1520, 400], [1520, 380]]);                                  // -> U2a IN-
  dev(p, "opamp", 1620, 400, { id: "U2a", label: "U2a NE5532 (+5.8 dB)" }); // IN- (1520,380) IN+ (1520,420) OUT (1700,400)
  dev(p, "res", 1520, 480, { id: "R_bias3", label: "R_bias3 5.6kΩ" }); // pin1 (1520,440)
  wire(p, [[1520, 420], [1520, 440]]);                                  // IN+ -> R_bias3.1
  dev(p, "gnd", 1520, 560, { id: "GND4", params: { net: "GND" } });     // pin (1520,540)
  wire(p, [[1520, 520], [1520, 540]]);
  dev(p, "res", 1560, 320, { id: "Rf", rot: 270, label: "Rf 16kΩ", labelOff: { x: 0, y: -34 } });  // p1 (1520,320) p2 (1600,320)
  wire(p, [[1520, 320], [1520, 380]]);                                  // Rf.1 -> IN-
  wire(p, [[1600, 320], [1700, 320], [1700, 400]]);                     // Rf.2 -> OUT
  wire(p, [[1700, 400], [1740, 400]]);
  dev(p, "res", 1780, 400, { id: "R_out", rot: 270, label: "R_out 100Ω", labelOff: { x: -60, y: 44 } });
  wire(p, [[1820, 400], [1840, 400]]);
  dev(p, "cap", 1880, 400, { id: "C_out", rot: 270, label: "C_out 4.7µF", labelOff: { x: 0, y: 44 } });
  wire(p, [[1920, 400], [1960, 400]]);
  dev(p, "pin", 1940, 400, { id: "J_OUT", params: { net: "L_OUT" } });  // pin at (1960,400)

  // ---- title + stage captions
  text(p, 560, 30, "V-SHUNT ULTIMATE PREAMP (LEFT) — circuit-draw render");
  text(p, 240, 740, "STAGE 1 · UNITY BUFFER", 26);
  text(p, 760, 740, "STAGE 2 · BAXANDALL TONE ±10 dB", 26);
  text(p, 1330, 740, "STAGE 3 · SHUNT VOLUME + LOUDNESS", 26);
  text(p, 1830, 740, "STAGE 4 · GAIN +5.8 dB", 26);
  return p;
}

/* ============================================================ LA4440 ===== */
function buildLa4440() {
  idc = 0;
  const p = R.create("LA4440 Transformer-Coupled Push-Pull Booster — circuit-draw");

  // ---- IC: standardized LA4440 face, named pins (VCC/GND/OUT2/OUT1)
  dev(p, "ic_la4440", 260, 420, { id: "U1", label: "U1 LA4440", labelOff: { x: -125, y: -104 } }); // VCC (260,280) GND (260,560) OUT2 (380,360) OUT1 (380,480)
  wire(p, [[260, 280], [260, 240]]);
  dev(p, "vdd", 260, 200, { id: "VDD1", params: { net: "+12V", value: "+12V" } });          // pin (260,240)
  dev(p, "gnd", 260, 600, { id: "GND_IC", params: { net: "GND" } }); // pin (260,580), names cluster "0" like every gnd
  wire(p, [[260, 560], [260, 580]]);
  wire(p, [[380, 360], [480, 360]]);                                    // OUT2 -> T1.p1
  wire(p, [[380, 480], [440, 480], [440, 440], [480, 440]]);            // OUT1 -> T1.p2

  // ---- T1: primary = OUT2/OUT1, secondary top/bottom + CT -> BIAS
  dev(p, "xfmr_ct_sec", 520, 400, { id: "T1", label: "T1" }); // p1 (480,360) p2 (480,440) s1 (560,360) CT (560,400) s2 (560,440)
  wire(p, [[560, 400], [720, 400]]);                                       // secondary CT -> bias node

  // ---- bias divider R3/R4 + C2
  dev(p, "res", 720, 280, { id: "R3", label: "R3 1kΩ", labelOff: { x: -146, y: -6 } }); // p1 (720,240) p2 (720,320)
  dev(p, "vdd", 720, 180, { id: "VDD2", params: { net: "+12V", value: "+12V" }, labelOff: { x: 40, y: 40 } }); // pin (720,220)
  wire(p, [[720, 220], [720, 240]]);
  wire(p, [[720, 320], [720, 400]]);
  dev(p, "res", 720, 480, { id: "R4", params: { value: "130Ω" }, label: "R4", labelOff: { x: 20, y: -8 } }); // p1 (720,440) p2 (720,520)
  wire(p, [[720, 400], [720, 440]]);
  dev(p, "gnd", 720, 560, { id: "GND2", params: { net: "GND" } });       // pin (720,540)
  wire(p, [[720, 520], [720, 540]]);
  dev(p, "cap", 800, 480, { id: "C2", label: "C2 47µF", labelOff: { x: 7, y: -74 } });             // p1 (800,440) p2 (800,520)
  wire(p, [[720, 400], [800, 400], [800, 440]]);
  dev(p, "gnd", 800, 560, { id: "GND3", params: { net: "GND" } });      // pin (800,540)
  wire(p, [[800, 520], [800, 540]]);
  text(p, 646, 430, "BIAS");

  // ---- drivers Q1_DRV / Q2_DRV (BD139)
  dev(p, "npn", 880, 300, { id: "Q1_DRV", label: "Q1_DRV BD139", labelOff: { x: -135, y: -128 } }); // B (800,300) C (880,240) E (880,360)
  dev(p, "vdd", 880, 80, { id: "VDD3", params: { net: "+12V", value: "+12V" } });         // pin (880,120)
  wire(p, [[880, 120], [1014, 120], [1014, 240], [880, 240]]);                            // VDD3 lead dodges the Q1 label band
  dev(p, "npn", 880, 560, { id: "Q2_DRV", label: "Q2_DRV BD139" });        // B (800,560) C (880,500) E (880,620)
  dev(p, "vdd", 880, 440, { id: "VDD4", params: { net: "+12V", value: "+12V" } });        // pin (880,480)
  wire(p, [[880, 480], [880, 500]]);
  // T1 secondary -> bases
  dev(p, "res", 640, 360, { id: "R1", rot: 270, label: "R1 10Ω" });       // p1 (600,360) p2 (680,360)
  wire(p, [[560, 360], [600, 360]]);
  wire(p, [[680, 360], [760, 360], [760, 300], [800, 300]]);
  dev(p, "res", 640, 520, { id: "R2", rot: 270, label: "R2 10Ω", labelOff: { x: -104, y: -8 } }); // p1 (600,520) p2 (680,520)
  wire(p, [[560, 440], [580, 440], [580, 520], [600, 520]]);
  wire(p, [[680, 520], [680, 600], [760, 600], [760, 560], [800, 560]]);

  // ---- driver emitters -> power bases (R5/R6); power devices at x=1080
  dev(p, "res", 940, 360, { id: "R5", rot: 270, label: "R5 100Ω", labelOff: { x: 60, y: 44 } }); // p1 (900,360) p2 (980,360)
  wire(p, [[880, 360], [900, 360]]);
  wire(p, [[980, 360], [1000, 360]]);
  dev(p, "npn", 1080, 360, { id: "Q1_PWR", label: "Q1_PWR 2SC5200" });   // B (1000,360) C (1080,300) E (1080,420)
  dev(p, "vdd", 1080, 240, { id: "VDD5", params: { net: "+12V", value: "+12V" } });      // pin (1080,280)
  wire(p, [[1080, 280], [1080, 300]]);
  dev(p, "res", 940, 620, { id: "R6", rot: 270, label: "R6 100Ω", labelOff: { x: 0, y: 44 } });
  wire(p, [[880, 620], [900, 620]]);
  wire(p, [[980, 620], [1000, 620]]);
  dev(p, "npn", 1080, 620, { id: "Q2_PWR", params: { value: "2SC5200" }, label: "Q2_PWR 2SC5200", labelOff: { x: -295, y: 95 } });   // B (1000,620) C (1080,560) E (1080,680)
  dev(p, "vdd", 1080, 500, { id: "VDD6", params: { net: "+12V", value: "+12V" } });      // pin (1080,540)
  wire(p, [[1080, 540], [1080, 560]]);

  // ---- emitter resistors R7/R8 -> T2 primary
  dev(p, "res", 1160, 420, { id: "R7", rot: 270, label: "R7 0.22Ω", labelOff: { x: 0, y: 44 } }); // p1 (1120,420) p2 (1200,420)
  wire(p, [[1080, 420], [1120, 420]]);
  wire(p, [[1200, 420], [1300, 420], [1300, 500], [1380, 500]]);
  dev(p, "res", 1160, 680, { id: "R8", rot: 270, label: "R8 0.22Ω", labelOff: { x: 0, y: 44 } }); // p1 (1120,680) p2 (1200,680)
  wire(p, [[1080, 680], [1120, 680]]);
  wire(p, [[1200, 680], [1300, 680], [1300, 580], [1380, 580]]);

  // ---- T2: primary CT -> GND, secondary -> speaker
  dev(p, "xfmr_ct_pri", 1420, 540, { id: "T2", label: "T2" }); // p1 (1380,500) CT (1380,540) p2 (1380,580) s1 (1460,500) s2 (1460,580)
  wire(p, [[1380, 540], [1340, 540]]);                                     // primary CT -> GND
  dev(p, "gnd", 1340, 560, { id: "GND4", params: { net: "GND" } }); // pin (1340,540)
  // speaker: standardized face, pins in1/in2 (example convention)
  dev(p, "spk", 1600, 540, { id: "SPK", rot: 270, params: { value: "8" }, label: "SPK SPEAKER", labelOff: { x: 40, y: 76 } }); // in1 (1560,540) in2 (1640,540)
  wire(p, [[1460, 500], [1540, 500], [1540, 540], [1560, 540]]);           // T2.s1 -> SPK.in1
  wire(p, [[1460, 580], [1660, 580], [1660, 540], [1640, 540]]);           // T2.s2 -> SPK.in2

  text(p, 100, 80, "LA4440 Transformer-Coupled Push-Pull Booster");
  text(p, 900, 760, "+12 V supply · BD139 drivers · 2SC5200 power stage");
  return p;
}


/* ================================================ AMP-1 (system) ======== */
/* New sheet built from BOTH projects: text2circuit's circuit blocks (V-SHUNT
 * Rev B preamp -> LA4440 Rev B booster) and its composition conventions
 * (stage bands on one baseline, title block, short stage captions), plus
 * circuit-draw's QTY parts list and separate rail / ground glyphs.
 * Captions are centred with the renderer's own width metric (chars * fs * 1.2)
 * so a caption never overflows its band. */
function buildAmp1() {
  idc = 0;
  const p = R.create("AMP-1 · V-SHUNT preamp + LA4440 booster (system sheet)");
  const FS = 26, FSS = 22, FSN = 20;
  const cap = (cx, y, str, fs) => text(p, cx - (Array.from(str).length * fs * 1.2) / 2, y, str, fs);

  text(p, 60, 90, "AMP-1 · INTEGRATED AMPLIFIER — SIGNAL PATH", 30);
  text(p, 60, 128, "V-SHUNT Rev B preamp → LA4440 Rev B booster · left channel shown", FSS);

  /* ---- module blocks (rect + name; pins land on the rect edges) */
  anno(p, "rect", 340, 420, 700, 700);                       // preamp
  text(p, 362, 462, "V-SHUNT PREAMP", FS);
  text(p, 362, 494, "Rev B · L channel", FSS);
  text(p, 362, 524, "NE5532 ×2 · ±15 V", FSS);
  text(p, 362, 554, "tone ±10 dB", FSS);

  anno(p, "rect", 900, 380, 1560, 720);                      // booster
  text(p, 922, 424, "LA4440 BOOSTER", FS);
  text(p, 922, 456, "Rev B · mono", FSS);
  text(p, 922, 486, "LA4440 + BD139 ×3", FSS);
  text(p, 922, 516, "2SC5200 ×2 · +12 V", FSS);
  text(p, 918, 616, "T1 → BD139 → 2SC5200 → T2", FSN);

  /* ---- signal path (y = 560) */
  dev(p, "pin", 60, 560, { id: "J_IN", params: { net: "L_IN" } });        // pin (80,560)
  wire(p, [[80, 560], [110, 560]]);
  dev(p, "cap", 150, 560, { id: "C_in", rot: 270, params: { value: "1µF" },
    label: "C_in 1µF", labelOff: { x: -18, y: -46 } });
  wire(p, [[190, 560], [340, 560]]);                                       // -> preamp input
  wire(p, [[700, 560], [900, 560]]);                                       // preamp out -> booster in

  dev(p, "spk", 1760, 560, { id: "SPK", rot: 270, params: { value: "8Ω" },
    label: "SPK 8Ω", labelOff: { x: -40, y: 96 } });                       // in1 (1720,560) in2 (1800,560)
  wire(p, [[1560, 560], [1720, 560]]);                                     // booster out -> SPK.in1
  wire(p, [[1800, 560], [1860, 560], [1860, 600]]);                        // SPK.in2 -> chassis return
  dev(p, "gnd", 1860, 620, { id: "GND_SPK", params: { net: "GND" } });     // pin (1860,600)


  /* ---- rails: vdd bar glyph for every rail, gnd glyph for ground */
  dev(p, "vdd", 430, 340, { id: "RAIL_P15", params: { net: "+15V", value: "+15V" } });  // pin (430,380)
  wire(p, [[430, 380], [430, 420]]);
  dev(p, "vdd", 600, 340, { id: "RAIL_N15", params: { net: "-15V", value: "−15V" } });  // pin (600,380)
  wire(p, [[600, 380], [600, 420]]);
  dev(p, "gnd", 520, 740, { id: "GND_PRE", params: { net: "GND" } });                    // pin (520,720)

  dev(p, "vdd", 1230, 220, { id: "RAIL_P12", params: { net: "+12V", value: "+12V" } }); // pin (1230,260)
  wire(p, [[1230, 260], [1230, 280]]);
  dev(p, "fuse", 1230, 320, { id: "F1", params: { value: "6A" }, label: "F1 6A", labelOff: { x: 26, y: 8 } });
  wire(p, [[1230, 360], [1230, 380]]);
  dev(p, "gnd", 1400, 760, { id: "GND_BST", params: { net: "GND" } });                   // pin (1400,740)
  wire(p, [[1400, 740], [1400, 720]]);

  /* ---- stage bands: one shared baseline, captions centred on their band */
  const bands = [
    [60, 320, "1 · INPUT"],
    [340, 700, "2 · PREAMP"],
    [900, 1560, "3 · BOOSTER"],
    [1620, 1900, "4 · LOAD"],
  ];
  for (const [x1, x2, c] of bands) {
    // one polyline per band: end ticks are vertices of the same wire, so the
    // drafting gate sees no T-junctions (three separate strokes did)
    wire(p, [[x1, 824], [x1, 810], [x2, 810], [x2, 824]]);
    cap((x1 + x2) / 2, 852, c, FSS);
  }

  /* ---- notes (left) + title block (right) */
  text(p, 60, 906, "NOTES", FS);
  text(p, 60, 944, "1. Module internals: sheets 1 and 2.", FSN);
  text(p, 60, 976, "2. Decoupling and loudness network not drawn.", FSN);
  text(p, 60, 1008, "3. F1 6 A fast-blow: R4-open draws ≈ 6 A/side.", FSN);

  anno(p, "rect", 1560, 884, 2340, 1020);
  anno(p, "line", 1560, 930, 2340, 930);
  text(p, 1580, 918, "AMP-1 · INTEGRATED AMPLIFIER", FSN);
  text(p, 1580, 958, "SHEET AMP-1 · REV B · 2026-12-24", FSN);
  text(p, 1580, 986, "DRAWN IN CIRCUIT-DRAW (APP RENDERER)", FSN);
  text(p, 1580, 1012, "SCALE 1:1 · A3", FSN);
  return p;
}

/* ==================================================== expected nets ====== */
const EXPECT_VSHUNT = {
  L_IN: ["J_IN.1", "C_in.1"],
  U1A_INP: ["C_in.2", "R_bias1.1", "U1a.IN+"],
  NODE_A: ["U1a.IN-", "U1a.OUT", "R1.1", "Rs_b1.1", "Ct1.1"],
  U1B_INN: ["R1.2", "R2.1", "U1b.IN-", "VR1.2", "VR2.2"],
  U1B_INP: ["U1b.IN+", "R_bias2.1"],
  GND: ["R_bias1.2", "R_bias2.2", "VR3.1", "R_bias3.2", "GND1.1", "GND2.1", "GND3.1", "GND4.1"],
  NODE_B: ["U1b.OUT", "R2.2", "Rs_b2.2", "Ct2.2", "C_LB.1", "C_LT.1", "VR3.3"],
  BASS_L: ["Rs_b1.2", "VR1.1", "Cb.1"],
  BASS_R: ["VR1.3", "Rs_b2.1", "Cb.2"],
  TREB_C1: ["Ct1.2", "Rs_t1.1"],
  TREB_L: ["Rs_t1.2", "VR2.1"],
  TREB_R: ["VR2.3", "Rs_t2.1"],
  TREB_C2: ["Rs_t2.2", "Ct2.1"],
  LB_MID: ["C_LB.2", "R_LB.1"],
  LT_MID: ["C_LT.2", "R_LT.1"],
  LOUD_NET: ["R_LB.2", "R_LT.2", "SW1.1"],
  VOL_WIPER: ["VR3.2", "C_couple.1"],
  RG_IN: ["C_couple.2", "SW1.2", "Rg.1"],
  U2A_INN: ["Rg.2", "U2a.IN-", "Rf.1"],
  U2A_INP: ["U2a.IN+", "R_bias3.1"],
  U2A_OUT: ["U2a.OUT", "Rf.2", "R_out.1"],
  COUT_IN: ["R_out.2", "C_out.1"],
  L_OUT: ["C_out.2", "J_OUT.1"],
};
const EXPECT_LA4440 = {
  "+12V": ["U1.VCC", "VDD1.1", "VDD2.1", "VDD3.1", "VDD4.1", "VDD5.1", "VDD6.1", "Q1_DRV.C", "Q2_DRV.C", "Q1_PWR.C", "Q2_PWR.C", "R3.1"],
  GND: ["GND_IC.1", "U1.GND", "GND2.1", "GND3.1", "GND4.1", "T2.CT", "R4.2", "C2.2"],
  LA_OUT2: ["U1.OUT2", "T1.p1"],
  LA_OUT1: ["U1.OUT1", "T1.p2"],
  T1_S1: ["T1.s1", "R1.1"],
  Q1D_B: ["R1.2", "Q1_DRV.B"],
  BIAS: ["T1.CT", "R3.2", "R4.1", "C2.1"],
  Q1D_E: ["Q1_DRV.E", "R5.1"],
  Q1P_B: ["R5.2", "Q1_PWR.B"],
  Q1P_E: ["Q1_PWR.E", "R7.1"],
  T2_P1: ["R7.2", "T2.p1"],
  T1_S2: ["T1.s2", "R2.1"],
  Q2D_B: ["R2.2", "Q2_DRV.B"],
  Q2D_E: ["Q2_DRV.E", "R6.1"],
  Q2P_B: ["R6.2", "Q2_PWR.B"],
  Q2P_E: ["Q2_PWR.E", "R8.1"],
  T2_P2: ["R8.2", "T2.p2"],
  SPK_1: ["T2.s1", "SPK.in1"],
  SPK_2: ["T2.s2", "SPK.in2"],
};

function verify(project, expected, name) {
  const n = R.netlist(project);
  const graph = n.buildNetGraph();
  // Group pins by the net NAME the app assigns (same name = same net, the app's
  // semantics: ports name their cluster, unnamed clusters get netN, all gnd
  // symbols share "0"). Then compare PARTITIONS (name-agnostic) against the
  // expected partition transcribed from the example netlist.
  const actual = {};                       // appNetName -> Set("id.pin")
  for (const d of project.devices) {
    const pins = n.getPinNets(d, graph);
    for (const [pinName, net] of Object.entries(pins)) {
      (actual[net] ||= new Set()).add(`${d.id}.${pinName}`);
    }
  }
  const errors = [];
  const remaining = Object.values(actual).map(s => new Set(s));
  for (const [net, pins] of Object.entries(expected)) {
    const want = new Set(pins);
    const hit = remaining.findIndex(s => s.size === want.size && [...want].every(x => s.has(x)));
    if (hit === -1) {
      const near = remaining.map((s, i) => `${i}: {${[...s].join(", ")}}`).join(" | ");
      errors.push(`net ${net} = {${[...want].join(", ")}} NOT found as a cluster. clusters: ${near}`);
    } else remaining.splice(hit, 1);
  }
  for (const s of remaining) errors.push(`EXTRA cluster not in expected partition: {${[...s].join(", ")}}`);
  const report = n.checkReport();
  console.log(`\n=== ${name} ===`);
  console.log(`devices=${project.devices.length} wires=${project.wires.length} texts=${project.texts.length}`);
  const warnFloating = /Floating pins: (\d+)/.exec(report);
  console.log(`expected nets=${Object.keys(expected).length} actual clusters=${Object.values(actual).length}`);
  if (errors.length) {
    console.log("NETLIST VERIFY: FAIL");
    errors.forEach(e => console.log("  - " + e));
    console.log(report);
    process.exitCode = 1;
    return false;
  }
  console.log("NETLIST VERIFY: PASS — pin partition identical to the example netlist");
  const warnBlock = /--- Warnings[\s\S]*?(?=\nWARN|\nPASS|$)/.exec(report);
  console.log(warnBlock ? warnBlock[0].trim() : "no warnings");
  if (warnFloating && Number(warnFloating[1]) > 0) console.log(`NOTE: ${warnFloating[1]} floating-pin style warnings (see report)`);
  return true;
}

/* Connectivity round-trip: rebuild clusters purely from wire geometry + pin
 * coordinates, then compare against the netlist engine's clusters. Catches any
 * render/topology drift the EXPECT partition alone could miss. */
function geomClusters(project) {
  const parent = new Map();
  const key = (x, y) => `${Math.round(x * 2) / 2},${Math.round(y * 2) / 2}`;
  const find = k => { if (!parent.has(k)) parent.set(k, k);
    while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent.set(a, b); };
  const segs = [];
  for (const w of project.wires) {
    const pts = w.points;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      union(key(a.x, a.y), key(b.x, b.y));
      segs.push([a, b]);
    }
  }
  const attach = (x, y) => {
    const k = key(x, y);
    find(k);
    for (const [a, b] of segs) {
      const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
      if (!len2) continue;
      const t = ((x - a.x) * dx + (y - a.y) * dy) / len2;
      if (t < -0.001 || t > 1.001) continue;
      if (Math.abs(a.x + t * dx - x) <= 0.6 && Math.abs(a.y + t * dy - y) <= 0.6) union(k, key(a.x, a.y));
    }
    return k;
  };
  // wire vertices lying mid-segment on another wire = T-junctions
  for (const w of project.wires) for (const pt of w.points) attach(pt.x, pt.y);
  const pins = [];
  const portName = new Map();
  for (const d of project.devices) {
    const def = R.library.byId(d.type);
    for (const pt of def.pins) {
      const { x, y } = R.Core.transformPin(pt, d);
      const k = attach(x, y);
      pins.push(`${d.id}.${pt.name}@${k}`);
      if (d.type === "gnd") portName.set(`${d.id}.${pt.name}`, "0");
      else if (d.type === "vdd" || d.type === "pin") {
        const nm = (d.params || {}).net;
        if (nm) portName.set(`${d.id}.${pt.name}`, nm);
      }
    }
  }
  const clusters = new Map();
  for (const p of pins) {
    const [label, k] = [p.slice(0, p.lastIndexOf("@")), p.slice(p.lastIndexOf("@") + 1)];
    const r = find(k);
    if (!clusters.has(r)) clusters.set(r, []);
    clusters.get(r).push(label);
  }
  // app semantics: every gnd shares net "0"; vdd/pin ports name their cluster —
  // merge geometry clusters that carry the same port name (matches getPinNets).
  const byName = new Map();
  for (const [root, members] of clusters) {
    for (const m of members) {
      const nm = portName.get(m);
      if (!nm) continue;
      if (!byName.has(nm)) byName.set(nm, []);
      byName.get(nm).push(root);
    }
  }
  const mergedInto = new Map();
  for (const roots of byName.values()) for (const r of roots) mergedInto.set(r, roots[0]);
  const out = new Map();
  for (const [root, members] of clusters) {
    const target = mergedInto.get(root) || root;
    if (!out.has(target)) out.set(target, []);
    out.get(target).push(...members);
  }
  return [...out.values()].map(a => a.sort().join(",")).sort();
}

function verifyGeometry(project, name) {
  const n = R.netlist(project);
  const graph = n.buildNetGraph();
  const net = new Map();
  for (const d of project.devices) {
    const pins = n.getPinNets(d, graph);
    for (const [pinName, nname] of Object.entries(pins)) {
      if (!net.has(nname)) net.set(nname, []);
      net.get(nname).push(`${d.id}.${pinName}`);
    }
  }
  const netClusters = [...net.values()].map(a => a.sort().join(",")).sort();
  const geoClusters = geomClusters(project);
  const same = JSON.stringify(netClusters) === JSON.stringify(geoClusters);
  console.log(`GEOMETRY ROUND-TRIP ${same ? "PASS" : "FAIL"} — ${name}: ` +
    `${geoClusters.length} geometry clusters vs ${netClusters.length} netlist clusters`);
  if (!same) {
    const onlyGeo = geoClusters.filter(c => !netClusters.includes(c));
    const onlyNet = netClusters.filter(c => !geoClusters.includes(c));
    onlyGeo.forEach(c => console.log("  only in geometry: " + c));
    onlyNet.forEach(c => console.log("  only in netlist:  " + c));
  }
  return same;
}

/* Service-manual sheet: double border frame + auto PARTS LIST strip. Pure SVG
 * post-process so runtime.renderSVG stays app-faithful. */
function serviceSheet(svg, project) {
  const wm = /width="([\d.]+)" height="([\d.]+)" viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)"/.exec(svg);
  if (!wm) throw new Error("serviceSheet: cannot parse svg header");
  const vx = +wm[3], vy = +wm[4], vw = +wm[5], vh = +wm[6];
  const SKIP = new Set(["vdd", "gnd", "pin", "pin_dot"]);
  const groups = new Map();
  for (const d of project.devices) {
    if (SKIP.has(d.type)) continue;
    const def = R.library.byId(d.type);
    let val = (d.params && d.params.value) || "";
    if (!val && d.label && d.label.startsWith(d.id)) val = d.label.slice(d.id.length).trim();
    if (!val) val = "—";
    const gk = def.name + "|" + val;
    if (!groups.has(gk)) groups.set(gk, { dev: def.name, val, refs: [] });
    groups.get(gk).refs.push(d.id);
  }
  const rows = [...groups.values()].sort((a, b) =>
    a.dev.localeCompare(b.dev) || a.val.localeCompare(b.val) || a.refs[0].localeCompare(b.refs[0]));
  const ROW = 21, HEAD = 46;
  // multi-column strip: up to 3 columns, ~10 rows each (review note: single
  // long left-aligned column wasted the right half of the frame)
  const cols = Math.min(3, Math.max(1, Math.ceil(rows.length / 10)));
  const perCol = Math.ceil(rows.length / cols);
  const bomH = HEAD + perCol * ROW + 40;
  const M = 26;
  const nvx = vx - M, nvy = vy - M, nvw = vw + 2 * M, nvh = vh + 2 * M + bomH;
  const esc = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const F = 'font-family="Times New Roman,serif"';
  const g = [];
  g.push(`<rect x="${nvx}" y="${nvy}" width="${nvw}" height="${nvh}" fill="none" stroke="#000" stroke-width="3"/>`);
  g.push(`<rect x="${nvx + 7}" y="${nvy + 7}" width="${nvw - 14}" height="${nvh - 14}" fill="none" stroke="#000" stroke-width="1"/>`);
  const by = vy + vh + M + 4;
  g.push(`<line x1="${nvx + 7}" y1="${by}" x2="${nvx + nvw - 7}" y2="${by}" stroke="#000" stroke-width="2"/>`);
  g.push(`<text x="${nvx + 24}" y="${by + 30}" font-size="19" ${F}>PARTS LIST — ${esc(project.name)}</text>`);
  const colW = (nvw - 72) / cols;
  const hy = by + 52;
  for (let c = 0; c < cols; c++) {
    const x0 = nvx + 36 + c * colW;
    const c1 = x0, c2 = x0 + 46, c3 = x0 + 46 + colW * 0.44, c4 = x0 + 46 + colW * 0.72;
    g.push(`<text x="${c1}" y="${hy}" font-size="14" ${F} font-weight="bold">QTY</text>`);
    g.push(`<text x="${c2}" y="${hy}" font-size="14" ${F} font-weight="bold">REFDES</text>`);
    g.push(`<text x="${c3}" y="${hy}" font-size="14" ${F} font-weight="bold">VALUE</text>`);
    g.push(`<text x="${c4}" y="${hy}" font-size="14" ${F} font-weight="bold">DEVICE</text>`);
    g.push(`<line x1="${x0}" y1="${hy + 6}" x2="${x0 + colW - 30}" y2="${hy + 6}" stroke="#000" stroke-width="1"/>`);
    rows.slice(c * perCol, (c + 1) * perCol).forEach((r, i) => {
      const y = hy + 26 + i * ROW;
      g.push(`<text x="${c1}" y="${y}" font-size="14" ${F}>${r.refs.length}</text>`);
      g.push(`<text x="${c2}" y="${y}" font-size="14" ${F}>${esc(r.refs.join(" "))}</text>`);
      g.push(`<text x="${c3}" y="${y}" font-size="14" ${F}>${esc(r.val)}</text>`);
      g.push(`<text x="${c4}" y="${y}" font-size="14" ${F}>${esc(r.dev)}</text>`);
    });
  }
  let out = svg.replace(/width="[\d.]+" height="[\d.]+" viewBox="[^"]+"/,
    `width="${Math.round(nvw)}" height="${Math.round(nvh)}" viewBox="${nvx} ${nvy} ${nvw} ${nvh}"`);
  out = out.replace("</svg>", g.join("\n") + "</svg>");
  return out;
}

/* ============================================================ main ======= */
const v = buildVshunt();
const l = buildLa4440();
const am = buildAmp1();
applyLabelOverrides(v, "vshunt");
applyLabelOverrides(l, "la4440");
applyLabelOverrides(am, "amp1");
{ const rep = R.netlist(am).checkReport();
  console.log("\n=== AMP-1 (system) ===");
  console.log(`devices=${am.devices.length} wires=${am.wires.length} texts=${am.texts.length}`);
  const fl = /Floating pins: (\d+)/.exec(rep);
  console.log(`floating pins: ${fl ? fl[1] : "?"}`); }
const okV = verify(v, EXPECT_VSHUNT, "V-SHUNT");
const okL = verify(l, EXPECT_LA4440, "LA4440");
const geoV = verifyGeometry(v, "V-SHUNT");
const geoL = verifyGeometry(l, "LA4440");
const geoA = verifyGeometry(am, "AMP-1");
if (!okV || !okL || !geoV || !geoL || !geoA) process.exit(1);

const sv = R.save(OUT("vshunt.json"), v, true);
const sl = R.save(OUT("la4440.json"), l, true);
const sa = R.save(OUT("amp1.json"), am, true);
console.log("\nsaved", sv.path, sv.bytes, "bytes");
console.log("saved", sl.path, sl.bytes, "bytes");

// exports for QA
const fs = require("node:fs");
fs.writeFileSync(OUT("amp1.svg"), serviceSheet(R.renderSVG(am), am));
fs.writeFileSync(OUT("amp1.spice"), R.netlist(am).generateSPICE());
fs.writeFileSync(OUT("vshunt.svg"), serviceSheet(R.renderSVG(v), v));
fs.writeFileSync(OUT("la4440.svg"), serviceSheet(R.renderSVG(l), l));
fs.writeFileSync(OUT("vshunt.spice"), R.netlist(v).generateSPICE());
fs.writeFileSync(OUT("la4440.spice"), R.netlist(l).generateSPICE());
console.log("exported svg + spice for both");
