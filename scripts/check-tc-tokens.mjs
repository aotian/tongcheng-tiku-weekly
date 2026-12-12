#!/usr/bin/env node
// Verifies client.js embedded fallback tokens match desktop shell ui/tc-tokens.css verbatim.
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

if (!client.includes('/* __TC_TOKENS_BEGIN__ */') || !client.includes('getPropertyValue("--tc-accent")')) {
  console.error('client.js is missing guarded __TC_TOKENS_BEGIN__ / --tc-accent fallback block');
  process.exit(1);
}
if (!client.includes(JSON.stringify(tokens))) {
  console.error(`client.js fallback tokens drifted from ${tokensPath}`);
  process.exit(1);
}
console.log(`OK: ${path.basename(root)}/client.js matches ${tokensPath}`);
