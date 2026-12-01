const fs = require('fs');
const p = 'lib/supabase/progress.ts';
const raw = fs.readFileSync(p, 'utf8');
const crlf = raw.includes('\r\n');
const lines = raw.split(/\r?\n/);
const marker = lines.findIndex((l) => l.includes('スネークケース列 <-> Zustand'));
const startIdx = marker - 1; // "/**" 行
const endIdx = lines.findIndex((l) => l.startsWith('export function legacyProgressRowToSnapshot'));
if (marker < 0 || endIdx < 0 || !lines[startIdx].startsWith('/**')) {
  throw new Error(`markers ${marker} ${startIdx} ${endIdx}`);
}
const block = fs.readFileSync('tmp-new-mapping.txt', 'utf8').split(/\r?\n/);
const out = [...lines.slice(0, startIdx), ...block.slice(0, -1), ...lines.slice(endIdx)];
fs.writeFileSync(p, out.join(crlf ? '\r\n' : '\n'));
console.log('ok', startIdx, endIdx);
