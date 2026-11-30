import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { parse } from 'parse5';

function* inlineScripts(node) {
  if (node.tagName === 'script' && !node.attrs.some(({ name }) => name === 'src')) {
    yield node.childNodes.map(({ value }) => value).join('');
  }
  for (const child of node.childNodes ?? []) yield* inlineScripts(child);
}

assert.deepEqual(
  [...inlineScripts(parse('<SCRIPT data-example=">">example</SCRIPT data-example>'))],
  ['example'],
  'matches the browser HTML parser for script tags'
);

const read = file => readFile(new URL(file, import.meta.url), 'utf8');
const config = JSON.parse(await read('../vercel.json'));
const headers = new Map(config.headers.find(rule => rule.source === '/(.*)').headers.map(({ key, value }) => [key, value]));
for (const name of ['Strict-Transport-Security', 'X-Content-Type-Options', 'Referrer-Policy', 'Permissions-Policy']) {
  assert.ok(headers.has(name), `${name} applies to website routes`);
}
const policy = headers.get('Content-Security-Policy');
const scripts = policy.split('; ').find(directive => directive.startsWith('script-src '));
assert.match(policy, /^default-src 'none';/);
assert.match(policy, /frame-ancestors 'none'/);
assert.match(policy, /form-action 'none'/);
const hashes = [...inlineScripts(parse(await read('../index.html')))]
  .filter(body => body.trim())
  .map(body => `'sha256-${createHash('sha256').update(body).digest('base64')}'`);
assert.deepEqual(
  scripts.split(' ').slice(1).sort(),
  ["'self'", ...hashes].sort(),
  'CSP authorizes local modules and exactly the landing page inline scripts'
);

assert.equal(config.functions, undefined);
assert.deepEqual(config.rewrites.find(({ source }) => source === '/health'), {
  source: '/health',
  destination: '/health.json'
});
assert.deepEqual(JSON.parse(await read('../health.json')), { ok: true, service: 'skillcheck' });

console.log('Vercel browser security headers and CSP script hashes passed.');
