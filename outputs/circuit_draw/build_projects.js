#!/usr/bin/env node
/* Build V-SHUNT + LA4440 projects for Circuit Draw (headless, via server/runtime.js).
 *
 * Both diagrams are built from the authoritative example netlists:
 *   examples/vshunt_preamp_left.py   (31 comps, 23 nets)
 *   examples/la4440_pushpull.py      (17 comps, 19 nets)
 *
 * Pots have no 3-pin symbol in this app -> each pot is drawn as TWO var_res
 * halves in series with the wiper tapped at the link (electrically exact).
 * LA4440 IC = rect annotation + pin ports; transformer CT taps = pin + annotation line.
 *
 * After building, every device pin's net (via Netlist.getPinNets) is asserted
 * against the expected partition transcribed from the example netlists.
 * Run:  node projects/build_projects.js
 */
"use strict";
const path = require("node:path");
const R = require("../server/runtime.js");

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
  let raw;
  try {
    raw = require("node:fs").readFileSync(
      path.resolve(__dirname, "..", "..", "..", "outputs", "circuit_draw", "label_overrides.json"),
      "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return;
    throw e;
  }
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
  text(p, 1196, 470, "NODE B");

  // ---- R2 feedback (U1B_INN -> NODE_B)
  dev(p, "res", 1040, 240, { id: "R2", rot: 270, label: "R2 4.7kΩ", labelOff: { x: 0, y: -34 } }); // pin1 (1000,240) pin2 (1080,240)
  wire(p, [[1000, 240], [940, 240], [940, 300], [760, 300], [760, 380]]);
  wire(p, [[1080, 240], [1180, 240]]);                                  // T on trunk

  // ---- BASS tier above (Rs_b1 - VR1 - Rs_b2, Cb bridge)
  wire(p, [[560, 160], [600, 160]]);
  dev(p, "res", 640, 160, { id: "Rs_b1", rot: 270, label: "Rs_b1 6.8kΩ" }); // p1 (600,160) p2 (680,160)
  dev(p, "var_res", 720, 160, { id: "VR1_A", rot: 270, label: "VR1 B50K (BASS)", labelOff: { x: 0, y: -42 } }); // p1 (680,160) p2 (760,160)
  dev(p, "var_res", 840, 160, { id: "VR1_B", rot: 270, label: "" });   // p1 (800,160) p2 (880,160)
  wire(p, [[760, 160], [800, 160]]);                                    // pot link; wiper taps at (780,160)
  dev(p, "res", 960, 160, { id: "Rs_b2", rot: 270, label: "Rs_b2 6.8kΩ" }); // p1 (920,160) p2 (1000,160)
  wire(p, [[880, 160], [920, 160]]);
  wire(p, [[1000, 160], [1180, 160]]);                                  // -> trunk (T at 1180,160)
  wire(p, [[780, 160], [780, 380]]);                                    // VR1 wiper -> in- wire (T)
  // Cb bridge above
  wire(p, [[680, 160], [680, 80], [740, 80]]);
  dev(p, "cap", 780, 80, { id: "Cb", rot: 270, label: "Cb 82nF" });    // p1 (740,80) p2 (820,80)
  wire(p, [[820, 80], [880, 80], [880, 160]]);

  // ---- TREBLE tier below (Ct1 - Rs_t1 - VR2 - Rs_t2 - Ct2)
  wire(p, [[560, 640], [580, 640]]);
  dev(p, "cap", 620, 640, { id: "Ct1", rot: 270, label: "Ct1 4.7nF", labelOff: { x: 0, y: 44 } }); // p1 (580,640) p2 (660,640)
  wire(p, [[660, 640], [680, 640]]);
  dev(p, "res", 720, 640, { id: "Rs_t1", rot: 270, label: "Rs_t1 6.8kΩ", labelOff: { x: 0, y: -34 } }); // p1 (680,640) p2 (760,640)
  wire(p, [[760, 640], [780, 640]]);
  dev(p, "var_res", 820, 640, { id: "VR2_A", rot: 270, label: "VR2 B50K (TREBLE)", labelOff: { x: 60, y: 44 } }); // p1 (780,640) p2 (860,640)
  dev(p, "var_res", 940, 640, { id: "VR2_B", rot: 270, label: "" });   // p1 (900,640) p2 (980,640)
  wire(p, [[860, 640], [900, 640]]);                                    // link; wiper taps at (880,640)
  wire(p, [[880, 640], [880, 560], [780, 560], [780, 380]]);            // VR2 wiper -> in- wire (T)
  wire(p, [[980, 640], [1000, 640]]);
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
  wire(p, [[1180, 620], [1280, 620]]);                                  // T on trunk
  dev(p, "var_res", 1320, 620, { id: "VR3_A", rot: 270, label: "VR3 B50K (VOL)", labelOff: { x: 0, y: 44 } }); // p1 (1280,620) p2 (1360,620)
  dev(p, "var_res", 1440, 620, { id: "VR3_B", rot: 270, label: "" });   // p1 (1400,620) p2 (1480,620)
  wire(p, [[1360, 620], [1400, 620]]);                                  // link; wiper at (1380,620)
  dev(p, "gnd", 1480, 660, { id: "GND3", params: { net: "GND" } });     // pin (1480,640)
  wire(p, [[1480, 620], [1480, 640]]);
  wire(p, [[1380, 620], [1380, 560], [1240, 560], [1240, 400]]);        // wiper -> C_couple.1 pin
  dev(p, "cap", 1280, 400, { id: "C_couple", rot: 270, label: "C_couple 2.2µF" }); // p1 (1240,400) p2 (1320,400)
  wire(p, [[1320, 400], [1440, 400]]);                                  // RG_IN

  // ---- Stage 4: gain U2a
  dev(p, "res", 1480, 400, { id: "Rg", rot: 270, label: "Rg 8.2kΩ", labelOff: { x: 0, y: 44 } }); // p1 (1440,400) p2 (1520,400)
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

  // ---- IC box: rect + 4 pin ports
  anno(p, "rect", 160, 280, 360, 560);
  text(p, 214, 430, "LA4440");
  dev(p, "pin", 240, 280, { id: "U1_VCC", params: { net: "+12V" } });        // pin (260,280) top edge
  wire(p, [[260, 280], [260, 240]]);
  dev(p, "vdd", 260, 200, { id: "VDD1", params: { net: "+12V", value: "+12V" } });          // pin (260,240)
  dev(p, "gnd", 260, 580, { id: "GND_IC", params: { net: "GND" } }); // pin (260,560) on box edge, names cluster "0" like every gnd
  dev(p, "pin", 340, 340, { id: "U1_OUT2", params: { net: "LA_OUT2" }, labelOff: { x: 56, y: -10 } }); // pin (360,340)
  dev(p, "pin", 340, 480, { id: "U1_OUT1", params: { net: "LA_OUT1" }, labelOff: { x: 56, y: -10 } }); // pin (360,480)
  wire(p, [[360, 340], [440, 340], [440, 360], [480, 360]]);
  wire(p, [[360, 480], [440, 480], [440, 440], [480, 440]]);

  // ---- T1: primary = OUT2/OUT1, secondary top/bottom + CT -> BIAS
  dev(p, "xfmr", 520, 400, { id: "T1", label: "T1" });                     // P1 (480,360) P2 (480,440) S1 (560,360) S2 (560,440)
  anno(p, "line", 560, 400, 600, 400);                                      // CT tap (visual)
  dev(p, "pin", 580, 400, { id: "T1_CT", params: { net: "BIAS" }, labelOff: { x: 0, y: -34 } }); // pin (600,400)
  wire(p, [[600, 400], [720, 400]]);

  // ---- bias divider R3/R4 + C2
  dev(p, "res", 720, 280, { id: "R3", label: "R3 1kΩ", labelOff: { x: 40, y: 6 } }); // p1 (720,240) p2 (720,320)
  dev(p, "vdd", 720, 180, { id: "VDD2", params: { net: "+12V", value: "+12V" } });      // pin (720,220)
  wire(p, [[720, 220], [720, 240]]);
  wire(p, [[720, 320], [720, 400]]);
  dev(p, "res", 720, 480, { id: "R4", label: "R4 130Ω", labelOff: { x: -104, y: -8 } }); // p1 (720,440) p2 (720,520)
  wire(p, [[720, 400], [720, 440]]);
  dev(p, "gnd", 720, 560, { id: "GND2", params: { net: "GND" } });       // pin (720,540)
  wire(p, [[720, 520], [720, 540]]);
  dev(p, "cap", 800, 480, { id: "C2", label: "C2 47µF" });              // p1 (800,440) p2 (800,520)
  wire(p, [[720, 400], [800, 400], [800, 440]]);
  dev(p, "gnd", 800, 560, { id: "GND3", params: { net: "GND" } });      // pin (800,540)
  wire(p, [[800, 520], [800, 540]]);
  text(p, 646, 430, "BIAS");

  // ---- drivers Q1_DRV / Q2_DRV (BD139)
  dev(p, "npn", 880, 300, { id: "Q1_DRV", label: "Q1_DRV BD139" });        // B (800,300) C (880,240) E (880,360)
  dev(p, "vdd", 880, 180, { id: "VDD3", params: { net: "+12V", value: "+12V" } });        // pin (880,220)
  wire(p, [[880, 220], [880, 240]]);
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
  dev(p, "res", 940, 360, { id: "R5", rot: 270, label: "R5 100Ω", labelOff: { x: 0, y: 44 } }); // p1 (900,360) p2 (980,360)
  wire(p, [[880, 360], [900, 360]]);
  wire(p, [[980, 360], [1000, 360]]);
  dev(p, "npn", 1080, 360, { id: "Q1_PWR", label: "Q1_PWR 2SC5200" });   // B (1000,360) C (1080,300) E (1080,420)
  dev(p, "vdd", 1080, 240, { id: "VDD5", params: { net: "+12V", value: "+12V" } });      // pin (1080,280)
  wire(p, [[1080, 280], [1080, 300]]);
  dev(p, "res", 940, 620, { id: "R6", rot: 270, label: "R6 100Ω", labelOff: { x: 0, y: 44 } });
  wire(p, [[880, 620], [900, 620]]);
  wire(p, [[980, 620], [1000, 620]]);
  dev(p, "npn", 1080, 620, { id: "Q2_PWR", label: "Q2_PWR 2SC5200" });   // B (1000,620) C (1080,560) E (1080,680)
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
  dev(p, "xfmr", 1420, 540, { id: "T2", label: "T2" });                    // P1 (1380,500) P2 (1380,580) S1 (1460,500) S2 (1460,580)
  anno(p, "line", 1380, 540, 1340, 540);                                   // CT tap (visual)
  dev(p, "gnd", 1340, 560, { id: "GND4", params: { net: "GND" } }); // pin (1340,540) at CT tap line end
  // speaker = pins + circle/rect annotations
  dev(p, "pin", 1580, 500, { id: "SPK1", params: { net: "SPK_1" } });      // pin (1600,500)
  wire(p, [[1460, 500], [1600, 500]]);
  dev(p, "pin", 1580, 580, { id: "SPK2", params: { net: "SPK_2" }, labelOff: { x: 0, y: 44 } }); // pin (1600,580)
  wire(p, [[1460, 580], [1600, 580]]);
  anno(p, "circle", 1560, 500, 1640, 580);
  anno(p, "rect", 1640, 515, 1700, 565);
  text(p, 1648, 615, "SPEAKER");

  text(p, 360, 120, "LA4440 Transformer-Coupled Push-Pull Booster");
  text(p, 900, 760, "+12 V supply · BD139 drivers · 2SC5200 power stage");
  return p;
}

/* ==================================================== expected nets ====== */
const EXPECT_VSHUNT = {
  L_IN: ["J_IN.1", "C_in.1"],
  U1A_INP: ["C_in.2", "R_bias1.1", "U1a.IN+"],
  NODE_A: ["U1a.IN-", "U1a.OUT", "R1.1", "Rs_b1.1", "Ct1.1"],
  U1B_INN: ["R1.2", "R2.1", "U1b.IN-", "VR1_A.2", "VR1_B.1", "VR2_A.2", "VR2_B.1"],
  U1B_INP: ["U1b.IN+", "R_bias2.1"],
  GND: ["R_bias1.2", "R_bias2.2", "VR3_B.2", "R_bias3.2", "GND1.1", "GND2.1", "GND3.1", "GND4.1"],
  NODE_B: ["U1b.OUT", "R2.2", "Rs_b2.2", "Ct2.2", "C_LB.1", "C_LT.1", "VR3_A.1"],
  BASS_L: ["Rs_b1.2", "VR1_A.1", "Cb.1"],
  BASS_R: ["VR1_B.2", "Rs_b2.1", "Cb.2"],
  TREB_C1: ["Ct1.2", "Rs_t1.1"],
  TREB_L: ["Rs_t1.2", "VR2_A.1"],
  TREB_R: ["VR2_B.2", "Rs_t2.1"],
  TREB_C2: ["Rs_t2.2", "Ct2.1"],
  LB_MID: ["C_LB.2", "R_LB.1"],
  LT_MID: ["C_LT.2", "R_LT.1"],
  LOUD_NET: ["R_LB.2", "R_LT.2", "SW1.1"],
  VOL_WIPER: ["VR3_A.2", "VR3_B.1", "C_couple.1"],
  RG_IN: ["C_couple.2", "SW1.2", "Rg.1"],
  U2A_INN: ["Rg.2", "U2a.IN-", "Rf.1"],
  U2A_INP: ["U2a.IN+", "R_bias3.1"],
  U2A_OUT: ["U2a.OUT", "Rf.2", "R_out.1"],
  COUT_IN: ["R_out.2", "C_out.1"],
  L_OUT: ["C_out.2", "J_OUT.1"],
};
const EXPECT_LA4440 = {
  "+12V": ["U1_VCC.1", "VDD1.1", "VDD2.1", "VDD3.1", "VDD4.1", "VDD5.1", "VDD6.1", "Q1_DRV.C", "Q2_DRV.C", "Q1_PWR.C", "Q2_PWR.C", "R3.1"],
  GND: ["GND_IC.1", "GND2.1", "GND3.1", "GND4.1", "R4.2", "C2.2"],
  LA_OUT2: ["U1_OUT2.1", "T1.P1"],
  LA_OUT1: ["U1_OUT1.1", "T1.P2"],
  T1_S1: ["T1.S1", "R1.1"],
  Q1D_B: ["R1.2", "Q1_DRV.B"],
  BIAS: ["T1_CT.1", "R3.2", "R4.1", "C2.1"],
  Q1D_E: ["Q1_DRV.E", "R5.1"],
  Q1P_B: ["R5.2", "Q1_PWR.B"],
  Q1P_E: ["Q1_PWR.E", "R7.1"],
  T2_P1: ["R7.2", "T2.P1"],
  T1_S2: ["T1.S2", "R2.1"],
  Q2D_B: ["R2.2", "Q2_DRV.B"],
  Q2D_E: ["Q2_DRV.E", "R6.1"],
  Q2P_B: ["R6.2", "Q2_PWR.B"],
  Q2P_E: ["Q2_PWR.E", "R8.1"],
  T2_P2: ["R8.2", "T2.P2"],
  SPK_1: ["T2.S1", "SPK1.1"],
  SPK_2: ["T2.S2", "SPK2.1"],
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

/* ============================================================ main ======= */
const v = buildVshunt();
const l = buildLa4440();
applyLabelOverrides(v, "vshunt");
applyLabelOverrides(l, "la4440");
const okV = verify(v, EXPECT_VSHUNT, "V-SHUNT");
const okL = verify(l, EXPECT_LA4440, "LA4440");
if (!okV || !okL) process.exit(1);

const sv = R.save(OUT("vshunt.json"), v, true);
const sl = R.save(OUT("la4440.json"), l, true);
console.log("\nsaved", sv.path, sv.bytes, "bytes");
console.log("saved", sl.path, sl.bytes, "bytes");

// exports for QA
const fs = require("node:fs");
fs.writeFileSync(OUT("vshunt.svg"), R.renderSVG(v));
fs.writeFileSync(OUT("la4440.svg"), R.renderSVG(l));
fs.writeFileSync(OUT("vshunt.spice"), R.netlist(v).generateSPICE());
fs.writeFileSync(OUT("la4440.spice"), R.netlist(l).generateSPICE());
console.log("exported svg + spice for both");
