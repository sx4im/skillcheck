import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';
import { parse } from 'parse5';

const site = 'https://www.skillcheck.page';
const local = path => new URL('..' + path, import.meta.url);
const read = path => readFile(local(path), 'utf8');

function headTags(source) {
  const html = parse(source).childNodes.find(node => node.tagName === 'html');
  const head = html.childNodes.find(node => node.tagName === 'head');
  return head.childNodes.filter(node => node.attrs)
    .map(node => Object.fromEntries(node.attrs.map(attr => [attr.name, attr.value])));
}

test('search and social previews point to the published pages and local artwork', async () => {
  assert.ok((await read('/robots.txt')).includes('Sitemap: ' + site + '/sitemap.xml'));
  const urls = Array.from((await read('/sitemap.xml')).matchAll(/<loc>([^<]+)<\/loc>/g), match => match[1]);
  assert.ok(urls.includes(site + '/'));
  assert.ok(urls.includes(site + '/guides/test-skill-md/'));
  assert.ok(urls.includes(site + '/guides/read-skill-results/'));
  const index = await read('/llms.txt');
  for (const url of urls) {
    assert.ok(index.includes(url), `Missing ${url} from the documentation index`);
    const page = new URL(url);
    assert.equal(page.origin, site);
    const tags = headTags(await read(page.pathname + 'index.html'));
    assert.deepEqual(tags.filter(tag => tag.rel === 'canonical').map(tag => tag.href), [url]);
    const meta = key => tags.find(tag => tag.property === key || tag.name === key)?.content;
    assert.equal(meta('og:url'), url);
    for (const key of ['description', 'og:title', 'og:description', 'og:image:alt']) {
      assert.ok(meta(key)?.trim(), `${url} is missing ${key}`);
    }
    const image = new URL(meta('og:image'));
    assert.equal(image.origin, site);
    await access(local(image.pathname));
  }
});
