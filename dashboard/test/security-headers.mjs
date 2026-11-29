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
  assert.ok(headers.has(name), `${name} applies to dashboard routes`);
}
const policy = headers.get('Content-Security-Policy');
const scripts = policy.split('; ').find(directive => directive.startsWith('script-src '));
assert.doesNotMatch(scripts, /unsafe-inline|unsafe-eval/);
assert.match(policy, /frame-ancestors 'none'/);
for (const file of ['../index.html', '../app.html', '../sso-callback.html']) {
  for (const body of inlineScripts(parse(await read(file)))) {
    if (!body.trim()) continue;
    const digest = createHash('sha256').update(body).digest('base64');
    assert.ok(scripts.includes(`'sha256-${digest}'`), `CSP authorizes the inline script in ${file}`);
  }
}

console.log('Vercel browser security headers and CSP script hashes passed.');
