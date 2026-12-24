// Page logic. Numbers come from the worker; this file only shows them.
import {drawChart, short} from './chart.js';
import {LESSONS} from './lessons.js';
import {parseValue, formatValue} from './core/netlist.js';

const $ = (s) => document.querySelector(s);
const make = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

const worker = new Worker('worker.js', {type: 'module'});
const waiting = new Map();
let nextId = 1, busy = 0;
worker.onmessage = ({data}) => {
  const w = waiting.get(data.id);
  if (!w) return;
  if (data.progress) return void ($('#status').textContent = data.progress);
  waiting.delete(data.id);
  busy--;
  if (!busy) $('#status').textContent = 'Ready. All numbers are simulated, not measured.';
  data.error ? w.reject(new Error(data.error)) : w.resolve(data.result);
};
worker.onerror = (e) => { $('#status').textContent = `Simulator failed to start: ${e.message}`; };
function call(type, extra = {}) {
  const id = nextId++;
  busy++;
  $('#status').textContent = 'Simulating…';
  return new Promise((resolve, reject) => {
    waiting.set(id, {resolve, reject});
    worker.postMessage({id, type, ...extra});
  });
}

let circuits = [], current, tab = 'response', pins = [], lastResult = null, token = 0;
const states = {};
const state = () => (states[current.id] ||= {values: {}, pos: {}, sw: {}, select: {}, params: {}});
const request = (extra) => ({circuit: current.id, state: structuredClone(state()), ...extra});

function selectCircuit(id) {
  current = circuits.find((c) => c.id === id);
  $('#circuit').value = id;
  $('#about').textContent = current.about;
  if (![...current.analyses.map((a) => a.id), 'targets', 'optimise', 'quiz'].includes(tab)) tab = current.analyses[0].id;
  $('#probeNet').replaceChildren();
  buildControls();
  buildParts();
  buildTabs();
  $('#compareTest').replaceChildren(...current.analyses.filter((a) => a.id !== 'dc').map((a) => new Option(a.title, a.id)), new Option('Targets', 'targets'));
  $('#compareOut').replaceChildren();
  $('#sweepRef').replaceChildren(...current.parts.filter((p) => p.type === 'R' || p.type === 'C').map((p) => new Option(p.ref, p.ref)));
  if (current.tune.length) $('#sweepRef').value = current.tune[0];
  run();
}

let timer;
const rerun = () => { clearTimeout(timer); timer = setTimeout(run, 250); };

function slider(label, min, max, step, value, unit, set) {
  const out = make('b', {textContent: `${value} ${unit}`});
  const input = make('input', {type: 'range', min, max, step, value});
  input.oninput = () => { out.textContent = `${input.value} ${unit}`; set(Number(input.value)); rerun(); };
  return make('label', {}, `${label}: `, out, input);
}

function buildControls() {
  const s = state(), box = $('#controls');
  box.replaceChildren();
  for (const c of current.controls) {
    if (c.kind === 'pot') box.append(slider(c.label, 0, 100, 1, Math.round((s.pos[c.ref] ?? c.def) * 100), '%', (v) => (s.pos[c.ref] = v / 100)));
    if (c.kind === 'param') box.append(slider(c.label, c.min, c.max, c.step, s.params[c.ref] ?? c.def, c.unit, (v) => (s.params[c.ref] = v)));
    if (c.kind === 'sw') {
      const input = make('input', {type: 'checkbox', checked: s.sw[c.ref] ?? c.def});
      input.onchange = () => { s.sw[c.ref] = input.checked; rerun(); };
      box.append(make('label', {}, input, ` ${c.label}`));
    }
    if (c.kind === 'select') {
      const input = make('select', {}, ...c.options.map(([v, t]) => new Option(t, v)));
      input.value = s.select[c.ref] ?? c.def;
      input.onchange = () => { s.select[c.ref] = input.value; rerun(); };
      box.append(make('label', {}, c.label, input));
    }
  }
  if (current.hasLevel) {
    const number = (label, key, fallback) => {
      const input = make('input', {type: 'number', min: 0, step: 'any', value: s.params[key] ?? fallback});
      input.onchange = () => { if (Number(input.value) > 0) s.params[key] = Number(input.value); rerun(); };
      return make('label', {}, label, input);
    };
    box.append(number('Input level (V rms) ', 'level', current.level), number('Test frequency (Hz) ', 'freq', 1000));
  }
  const temp = s.temp ?? 25;
  box.append(slider('Temperature', 0, 85, 5, temp, '°C', (v) => (s.temp = v)));
}

function buildParts() {
  const s = state();
  $('#parts').replaceChildren(...current.parts.map((p) => {
    const editable = ['R', 'C', 'POT'].includes(p.type);
    const shown = (v) => (editable ? formatValue(parseValue(v)).replace(' ', '') : v);
    const input = make('input', {value: shown(s.values[p.ref] ?? p.value), disabled: !editable});
    input.classList.toggle('changed', p.ref in s.values);
    input.onchange = () => {
      try {
        const v = parseValue(input.value);
        if (!(v > 0)) throw new Error();
        s.values[p.ref] = v;
        input.classList.add('changed');
        rerun();
      } catch { input.value = shown(s.values[p.ref] ?? p.value); }
    };
    const fault = make('select', {}, new Option('ok', ''), new Option('open', 'open'), new Option('short', 'short'));
    fault.value = s.fault?.ref === p.ref ? s.fault.mode : '';
    fault.disabled = !['R', 'C'].includes(p.type);
    fault.onchange = () => { s.fault = fault.value ? {ref: p.ref, mode: fault.value} : undefined; buildParts(); rerun(); };
    return make('tr', {}, make('td', {textContent: p.ref}), make('td', {}, input), make('td', {}, fault));
  }));
}

function buildTabs() {
  const all = [...current.analyses, {id: 'targets', title: 'Targets ✓✗'}, {id: 'optimise', title: 'Improve'}, {id: 'quiz', title: 'Fault quiz'}];
  $('#tabs').replaceChildren(...all.map((a) => {
    const b = make('button', {textContent: a.title, className: a.id === tab ? 'on' : ''});
    b.onclick = () => { tab = a.id; buildTabs(); run(); };
    return b;
  }));
  $('#sweepBox').hidden = tab !== 'sweep';
  $('#probeBox').hidden = tab !== 'probe';
}

const table = ({title, rows}) => make('div', {className: 'card'}, make('strong', {textContent: title}),
  make('table', {}, ...rows.map((r, i) => make('tr', {}, ...r.map((c) => make(i ? 'td' : 'th', {textContent: c}))))));

function targetTable(rows, title = 'Claims and goals') {
  const limit = (r) => [r.min !== undefined ? `≥ ${short(r.min)}` : '', r.max !== undefined ? `≤ ${short(r.max)}` : ''].filter(Boolean).join(' and ');
  const t = table({title: `${title}: ${rows.filter((r) => r.ok).length} of ${rows.length} met`, rows: [['Test', 'Claim', 'Pass limits', 'Result', ''],
    ...rows.map((r) => [r.label, `${r.claim} ${r.unit}`, limit(r), r.error ? r.error : r.value === Infinity ? 'never' : `${short(r.value)} ${r.unit}`, r.ok ? 'PASS' : 'FAIL'])]});
  t.querySelectorAll('tr').forEach((tr, i) => { if (i) tr.lastChild.className = rows[i - 1].ok ? 'pass' : 'fail'; });
  return t;
}

/** Adds pinned curves (dashed, faded) to charts with the same title. */
function withPins(chart) {
  const ghosts = pins.flatMap((pin, n) => (pin.charts.filter((c) => c.title === chart.title)
    .flatMap((c) => c.series.map((s) => ({...s, name: `[${n + 1}] ${s.name}`, ghost: true, dash: true})))));
  return ghosts.length ? {...chart, series: [...chart.series, ...ghosts]} : chart;
}

function show(box, result) {
  box.replaceChildren(...result.charts.map((c) => drawChart(withPins(c))), ...(result.tables || []).map(table),
    ...(result.notes || []).map((n) => make('p', {className: 'card note', textContent: n})));
}

const fail = (box, e) => box.replaceChildren(make('div', {className: 'error', textContent: `This test could not run: ${e.message}\nCheck for an open or shorted part, or press Reset bench.`}));

async function run() {
  const mine = ++token, box = $('#output');
  lastResult = null;
  if (tab === 'optimise') return showOptimiser(box);
  if (tab === 'quiz') return showQuiz(box);
  box.replaceChildren(make('p', {className: 'card', textContent: 'Simulating… large tests take some seconds.'}));
  try {
    if (tab === 'targets') {
      const rows = await call('targets', request());
      if (mine === token) box.replaceChildren(targetTable(rows));
      return;
    }
    const result = await call('run', request({analysis: tab, args: {ref: $('#sweepRef').value, net: wantNet ?? $('#probeNet').value}}));
    if (mine !== token) return;
    lastResult = result;
    wantNet = undefined;
    if (result.nets) {
      $('#probeNet').replaceChildren(...result.nets.map(([n, at]) => new Option(`${n} — ${at}`, n)));
      $('#probeNet').value = result.net;
    }
    show(box, result);
  } catch (e) {
    if (mine === token) fail(box, e);
  }
}

function showOptimiser(box) {
  const card = make('div', {className: 'card'});
  const refs = current.parts.filter((p) => p.type === 'R' || p.type === 'C');
  const check = (value, text, on) => { const i = make('input', {type: 'checkbox', value, checked: on}); return make('label', {}, i, ` ${text} `); };
  const goals = make('div', {}, make('strong', {textContent: 'Goals to meet'}), ...current.targets.map((t) => make('div', {}, check(t.id, `${t.label} (${t.claim} ${t.unit})`, t.id !== 'snr'))));
  const parts = make('div', {}, make('strong', {textContent: 'Parts it may change'}), make('div', {className: 'row'}, ...refs.map((p) => check(p.ref, p.ref, current.tune.includes(p.ref)))));
  const go = make('button', {textContent: 'Search for better values', className: 'on'});
  const out = make('div', {});
  go.onclick = async () => {
    const mine = current.id;
    go.disabled = true;
    const picked = (el) => [...el.querySelectorAll('input:checked')].map((i) => i.value);
    out.replaceChildren(make('p', {textContent: 'Searching. This can take a few minutes; the status line shows progress.'}));
    try {
      const r = await call('optimise', request({refs: picked(parts), targets: picked(goals)}));
      if (mine !== current.id) return;
      const ids = picked(goals);
      const rows = current.targets.filter((t) => ids.includes(t.id)).map((t) => [t.label, short(r.before.values[t.id]), short(r.after.values[t.id]), t.unit]);
      const apply = make('button', {textContent: 'Put these values on the bench'});
      apply.onclick = () => { Object.assign(state().values, r.values); buildParts(); tab = 'targets'; buildTabs(); run(); };
      out.replaceChildren(make('p', {textContent: r.improved ? (r.after.cost === 0 ? 'Every selected goal is met.' : 'Closer, but not every goal can be met with these parts.') : 'No better stock values were found.'}),
        table({title: 'Values', rows: [['Part', 'New value'], ...Object.entries(r.values).map(([k, v]) => [k, formatValue(v)])]}),
        table({title: 'Readings', rows: [['Goal', 'Before', 'After', 'Unit'], ...rows]}), apply);
    } catch (e) { fail(out, e); }
    go.disabled = false;
  };
  card.append(make('p', {textContent: 'The lab changes part values, simulates each try and keeps what brings the circuit closer to the goals. It checks only what you tick, so read the Targets tab afterwards.'}), goals, parts, go, out);
  box.replaceChildren(card);
}

const quizzes = {};

/** Find the hidden fault with a meter and scope, as on a repair bench. */
function showQuiz(box) {
  const id = current.id, game = (quizzes[id] ||= {});
  const volts = (r) => [formatValue(Math.abs(r.dc) < 5e-4 ? 0 : r.dc, 'V'), formatValue(r.ac < 1e-6 ? 0 : r.ac, 'V')];
  const start = make('button', {textContent: game.q ? 'New fault' : 'Put a fault in', className: 'on'});
  const card = make('div', {className: 'card'}, make('p', {textContent: 'One part has a lifted lead or a solder bridge. Measure test points, compare with a healthy unit, then name the fault. Part edits and faults from the left panel are ignored here.'}), start);
  const out = make('div', {className: 'grid card-less'});
  box.replaceChildren(card, out);
  const clean = () => ({...request(), state: {...structuredClone(state()), values: {}, fault: undefined}});
  start.onclick = async () => {
    start.disabled = true;
    out.replaceChildren(make('p', {textContent: 'Breaking something…'}));
    try {
      game.q = await call('quizNew', clean());
      game.net = undefined;
      game.log = [['Node', 'DC', 'Signal rms', 'Healthy DC', 'Healthy signal']];
      game.tries = 0;
      if (current.id === id && tab === 'quiz') showQuiz(box);
    } catch (e) { fail(out, e); start.disabled = false; }
  };
  if (!game.q) return;
  const net = make('select', {}, ...game.q.nets.map(([n, at]) => new Option(`${n} — ${at}`, n)));
  net.value = game.net ?? (game.q.nets.find(([n]) => n === game.q.output) ?? game.q.nets.at(-1))[0];
  net.onchange = () => { game.net = net.value; };
  const measure = make('button', {textContent: 'Measure'});
  const guess = make('select', {}, ...game.q.faults.map((name, i) => new Option(name, i)));
  const answer = make('button', {textContent: 'This is the fault'});
  const verdict = make('p', {textContent: ''});
  const readings = make('div', {className: 'grid'});
  card.append(make('div', {className: 'row'}, make('label', {}, 'Test point ', net), measure),
    make('div', {className: 'row'}, make('label', {}, 'My answer ', guess), answer), verdict);
  const draw = (chart) => readings.replaceChildren(...(game.log.length > 1 ? [table({title: `Readings (${game.log.length - 1})`, rows: game.log})] : []), ...(chart ? [drawChart(chart)] : []));
  out.append(readings);
  draw();
  measure.onclick = async () => {
    measure.disabled = true;
    try {
      const r = await call('quizRead', {...clean(), secret: game.q.secret, net: net.value});
      if (!game.log.some((row) => row[0] === net.value)) game.log.push([net.value, ...volts(r.seen), ...volts(r.good)]);
      draw(r.chart);
    } catch (e) { fail(readings, e); }
    measure.disabled = false;
  };
  answer.onclick = async () => {
    game.tries++;
    const r = await call('quizAnswer', {...clean(), secret: game.q.secret, guess: Number(guess.value)});
    verdict.textContent = r.right ? `Correct: ${r.answer}. ${game.log.length - 1} readings, ${game.tries} answers.`
      : r.same ? `Not that one, but a meter cannot tell them apart. It was: ${r.answer}.` : 'Not that one. Measure more.';
    verdict.className = r.right ? 'pass' : 'fail';
  };
}

async function compare() {
  const box = $('#compareOut'), test = $('#compareTest').value;
  const family = current.id.replace(/_[abc]$/, '');
  const members = circuits.filter((c) => c.id.replace(/_[abc]$/, '') === family);
  if (members.length < 2) return box.replaceChildren(make('p', {className: 'card', textContent: 'This circuit has only one revision. Use “Pin curves” on the bench to compare settings.'}));
  box.replaceChildren(make('p', {className: 'card', textContent: 'Simulating every revision…'}));
  try {
    const results = [];
    for (const c of members) {
      // Same front-panel settings for all; part edits stay with their own revision.
      const own = states[c.id] || {values: {}};
      const st = {...structuredClone(state()), values: own.values, fault: own.fault};
      results.push(await call(test === 'targets' ? 'targets' : 'run', {circuit: c.id, state: st, analysis: test}));
    }
    const tag = (c) => c.name.match(/Rev \w/)?.[0] ?? c.name;
    if (test === 'targets') {
      const t = table({title: 'Targets by revision', rows: [['Test', 'Claim', ...members.map(tag)],
        ...results[0].map((r, i) => [r.label, `${r.claim} ${r.unit}`, ...results.map((x) => (x[i] ? `${short(x[i].value)} ${x[i].ok ? '✓' : '✗'}` : '—'))])]});
      t.querySelectorAll('tr').forEach((tr, i) => { if (i) results.forEach((x, k) => (tr.children[k + 2].className = x[i - 1].ok ? 'pass' : 'fail')); });
      return box.replaceChildren(t);
    }
    const titles = [...new Set(results.flatMap((r) => r.charts.map((c) => c.title)))];
    box.replaceChildren(...titles.map((title) => {
      const found = results.map((r) => r.charts.find((c) => c.title === title));
      const series = found.flatMap((c, k) => (c ? c.series.map((s) => ({...s, name: `${tag(members[k])} ${s.name}`, color: undefined, dash: k === 0})) : []));
      return drawChart({...found.find(Boolean), series});
    }));
  } catch (e) { fail(box, e); }
}

/** Enough Markdown for the research notes: headings, lists, tables, links, code, bold. */
function markdown(text) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s"]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  const out = [];
  let open = null;
  const close = () => { if (open) out.push(`</${open}>`); open = null; };
  const want = (tag) => { if (open !== tag) { close(); out.push(`<${tag}>`); open = tag; } };
  for (const line of text.split('\n')) {
    let m;
    if ((m = line.match(/^(#{1,4}) (.*)/))) { close(); out.push(`<h${m[1].length + 1}>${inline(m[2])}</h${m[1].length + 1}>`); }
    else if ((m = line.match(/^\s*[-*] (.*)/))) { want('ul'); out.push(`<li>${inline(m[1])}</li>`); }
    else if ((m = line.match(/^\s*\d+\. (.*)/))) { want('ol'); out.push(`<li>${inline(m[1])}</li>`); }
    else if (line.startsWith('|')) {
      if (/^\|[\s:|-]+\|$/.test(line)) continue;
      const head = open !== 'table';
      want('table');
      out.push(`<tr>${line.slice(1, -1).split('|').map((c) => (head ? `<th>${inline(c.trim())}</th>` : `<td>${inline(c.trim())}</td>`)).join('')}</tr>`);
    } else { close(); if (line.trim()) out.push(`<p>${inline(line)}</p>`); }
  }
  close();
  return out.join('\n');
}

let wantNet, lesson, step = 0;

/** Puts the bench in the state one lesson step asks for. Pinned curves stay, so steps can be compared. */
function showStep() {
  const s = lesson.steps[step];
  delete states[lesson.circuit];
  const st = (states[lesson.circuit] = {values: {...s.values}, pos: {}, sw: {}, select: {}, params: {...s.params}, fault: s.fault});
  if (!st.fault) delete st.fault;
  tab = s.tab;
  wantNet = s.net;
  openView('bench');
  const move = (label, to) => { const b = make('button', {textContent: label, disabled: to < 0 || to >= lesson.steps.length}); b.onclick = () => { step = to; showStep(); }; return b; };
  const stop = make('button', {textContent: 'End lesson'});
  stop.onclick = () => { $('#lesson').hidden = true; delete states[lesson.circuit]; selectCircuit(lesson.circuit); };
  $('#lesson').replaceChildren(make('strong', {textContent: `${lesson.title}: step ${step + 1} of ${lesson.steps.length}`}),
    make('p', {textContent: s.text}), make('div', {className: 'row'}, move('Back', step - 1), move('Next', step + 1), stop));
  $('#lesson').hidden = false;
  selectCircuit(lesson.circuit);
}

function openView(view) {
  document.querySelectorAll('#views button').forEach((x) => x.classList.toggle('on', x.dataset.view === view));
  document.querySelectorAll('.view').forEach((v) => (v.hidden = v.id !== view));
}

$('#lessonList').replaceChildren(...LESSONS.map((l) => {
  const go = make('button', {textContent: 'Start'});
  go.onclick = () => { if (!circuits.length) return; lesson = l; step = 0; pins = []; $('#pins').textContent = ''; showStep(); };
  return make('div', {className: 'card'}, make('div', {className: 'row'}, make('strong', {textContent: l.title}), go));
}));

async function research() {
  const names = ['LAB_GUIDE.md', 'LAB_RESEARCH.md', 'SERVICE_MANUAL_SURVEY.md', 'APP_TESTS.md', 'AMPLIFIER_RESEARCH.md', 'V-SHUNT_NOISE.md', 'SYSTEM_LEVELS.md'];
  const texts = await Promise.all(names.map(async (n) => { const r = await fetch(`/docs/${n}`); return r.ok ? r.text() : ''; }));
  $('#doc').innerHTML = texts.filter(Boolean).map(markdown).join('<hr>') || 'No notes yet.';
  for (const t of $('#doc').querySelectorAll('table')) t.tabIndex = 0;   // keyboard users can scroll wide tables
}

for (const b of document.querySelectorAll('#views button')) {
  b.onclick = () => {
    openView(b.dataset.view);
    if (b.dataset.view === 'research') research();
  };
}
$('#circuit').onchange = () => { $('#lesson').hidden = true; selectCircuit($('#circuit').value); };
$('#sweepRef').onchange = run;
$('#probeNet').onchange = run;
$('#reset').onclick = () => { delete states[current.id]; selectCircuit(current.id); };
$('#netlistBtn').onclick = async () => $('#output').replaceChildren(make('pre', {textContent: await call('netlist', request())}));
$('#compareRun').onclick = compare;
$('#pin').onclick = () => {
  if (!lastResult) return;
  pins.push(lastResult);
  if (pins.length > 3) pins.shift();
  $('#pins').textContent = `${pins.length} pinned (dashed, marked [n])`;
  show($('#output'), lastResult);
};
$('#unpin').onclick = () => { pins = []; $('#pins').textContent = ''; if (lastResult) show($('#output'), lastResult); };

call('list').then((list) => {
  circuits = list;
  const groups = [...new Set(list.map((c) => c.group))];
  $('#circuit').replaceChildren(...groups.map((g) => make('optgroup', {label: g}, ...list.filter((c) => c.group === g).map((c) => new Option(c.name, c.id)))));
  selectCircuit('vshunt_b');
});
