import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const milestone = process.env.MILESTONE || 'M1';

function expandIds(text) {
  return text.split(',').flatMap((token) => {
    const value = token.trim();
    if (!value || value === 'none') return [];
    const range = value.match(/^([A-Z]+)(\d+)\s*[–-]\s*(?:([A-Z]+)\s*)?(\d+)$/);
    if (range) {
      const [, firstPrefix, first, lastPrefix, last] = range;
      const prefix = lastPrefix || firstPrefix;
      if (prefix !== firstPrefix) throw new Error(`Cannot expand ID range “${value}”.`);
      return Array.from({ length: Number(last) - Number(first) + 1 }, (_, index) => `${prefix}${Number(first) + index}`);
    }
    if (/^[A-Z]+\d+$/.test(value)) return [value];
    throw new Error(`Cannot parse required ID “${value}”.`);
  });
}

function requiredIds(spec, selectedMilestone) {
  const row = spec.split(/\r?\n/).find((line) => line.startsWith(`| ${selectedMilestone} |`));
  if (!row) throw new Error(`No milestone row for ${selectedMilestone} in SPEC.md.`);
  const cells = row.split('|').slice(1, -1).map((cell) => cell.trim());
  return [...new Set([...expandIds(cells[2] || ''), ...expandIds(cells[3] || '')])];
}

function testFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) return testFiles(filename);
    return entry.isFile() && entry.name.endsWith('.test.js') ? [filename] : [];
  });
}

const spec = fs.readFileSync(path.join(root, 'SPEC.md'), 'utf8');
const due = requiredIds(spec, milestone);
const files = testFiles(path.join(root, 'tests'));
const result = spawnSync(process.execPath, ['--test', ...files], {
  cwd: root, encoding: 'utf8', env: process.env, maxBuffer: 10 * 1024 * 1024,
});
if (result.error) throw result.error;
process.stdout.write(result.stdout || '');
process.stderr.write(result.stderr || '');
if (result.status !== 0) {
  console.error(`TRACE_FAIL ${milestone}: tests failed.`);
  process.exitCode = result.status || 1;
} else {
  const passing = new Set(
    (result.stdout || '').split(/\r?\n/)
      .filter((line) => /^ok \d+ - /.test(line) && !line.includes('# SKIP') && !line.includes('# TODO'))
      .map((line) => line.replace(/^ok \d+ - /, '')),
  );
  const missing = due.filter((id) => ![...passing].some((name) => name.startsWith(`[${id}]`)));
  if (missing.length) {
    console.error(`TRACE_FAIL ${milestone}: missing passing tests for ${missing.join(', ')}.`);
    process.exitCode = 1;
  } else console.log(`TRACE_OK ${milestone}: ${due.length ? due.join(', ') : 'no IDs due'}.`);
}
