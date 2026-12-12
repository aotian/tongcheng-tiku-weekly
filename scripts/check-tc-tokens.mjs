#!/usr/bin/env node
// Verifies client.js F-1 scoped plugin fallback tokens:
// - guarded by getPropertyValue("--tc-accent")
// - scoped strictly to :where(.tkW_panel, .tcEdu_root, #weekly-course-dock) (no :root, no global color-scheme)
// - binds neutral surfaces/text/borders to DSH --dsw-alias-* for light & dark mode parity
// - preserves Tongcheng Orange brand tokens matching desktop shell ui/tc-tokens.css
// Usage: node scripts/check-tc-tokens.mjs [path/to/ui/tc-tokens.css]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tokensPath = path.resolve(
  process.argv[2] ||
    process.env.TC_TOKENS_CSS ||
    path.resolve(root, '../tongcheng-dsh-desktop/ui/tc-tokens.css'),
);
const clientPath = path.join(root, 'client.js');

if (!fs.existsSync(tokensPath)) {
  console.error(`tc-tokens.css not found: ${tokensPath} (pass path or set TC_TOKENS_CSS)`);
  process.exit(2);
}
const tokens = fs.readFileSync(tokensPath, 'utf8');
const client = fs.readFileSync(clientPath, 'utf8');

const m = client.match(/\/\* __TC_TOKENS_BEGIN__ \*\/([\s\S]*?)\/\* __TC_TOKENS_END__ \*\//);
if (!m) {
  console.error('client.js is missing __TC_TOKENS_BEGIN__ / __TC_TOKENS_END__ block');
  process.exit(1);
}
const block = m[1];

const checks = [
  ['guarded by --tc-accent', block.includes('getPropertyValue("--tc-accent")')],
  ['scoped to plugin roots', block.includes(':where(.tkW_panel, .tcEdu_root, #weekly-course-dock)')],
  ['does NOT pollute :root', !block.includes(':root')],
  ['does NOT set global color-scheme', !block.includes('color-scheme:')],
  ['binds DSH --dsw-alias-bg-base', block.includes('--dsw-alias-bg-base')],
  ['binds DSH --dsw-alias-bg-layer-1', block.includes('--dsw-alias-bg-layer-1')],
  ['binds DSH --dsw-alias-label-primary', block.includes('--dsw-alias-label-primary')],
  ['binds DSH --dsw-alias-border-l2', block.includes('--dsw-alias-border-l2')],
  ['dark-mode accent text override', block.includes('--tc-accent-text:#FA7800')],
];

for (const [label, ok] of checks) {
  if (!ok) {
    console.error(`FAIL (${path.basename(root)}): ${label}`);
    process.exit(1);
  }
}

for (const token of ['--tc-accent', '--tc-accent-fg', '--tc-accent-text']) {
  const re = new RegExp(`${token}:\\s*(#[0-9A-Fa-f]{6})`);
  const expected = tokens.match(re)?.[1];
  if (!expected || !block.includes(`${token}:${expected}`)) {
    console.error(`FAIL (${path.basename(root)}): ${token} drifted from ${tokensPath} (expected ${expected})`);
    process.exit(1);
  }
}

console.log(`OK: ${path.basename(root)}/client.js F-1 scoped tokens verified against ${tokensPath}`);
