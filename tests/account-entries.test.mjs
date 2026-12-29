import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from 'parse5';
import {languages} from '../src/i18n/translate.mjs';
import {renderAccountEntry} from '../src/components/account-entry.mjs';

function elements(node, tag) {
  const found = [];
  function walk(n) {
    if (n.tagName === tag) found.push(n);
    for (const child of n.childNodes || []) walk(child);
  }
  walk(node);
  return found;
}
const attr = (node, name) => node.attrs.find(a => a.name === name)?.value;
const text = node => node.value ?? (node.childNodes || []).map(text).join('');
const catalog = async language => JSON.parse(await readFile('locales/' + language.code + '.json', 'utf8'));

test('only the two fixed panel entries are accepted', () => {
  for (const route of ['/login?next=//example.test', '/register#token', '//example.test', '/get-started']) {
    assert.throws(() => renderAccountEntry(route, languages[0], s => s), /Invalid account route/);
  }
});

test('account entries forward only a supported site locale', () => {
  for (const code of ['en&next=other', 'invalid', 'es?secret', 'en-US#test'])
    assert.throws(() => renderAccountEntry('/login', { code }, s => s), /Invalid account language/);
});

test('localized account entries navigate without scripts, forms, referrers or tracking', async () => {
  const sitemap = await readFile('public/sitemap.xml', 'utf8');
  const logo = await readFile('static/logo.svg', 'utf8');
  for (const language of languages) {
    const dict = await catalog(language);
    for (const [route, label] of [['/login', 'Sign in'], ['/register', 'Create an account']]) {
      const path = language.prefix + route;
      const destination = 'https://app.yajuas.com' + route + '?lang=' + language.code;
      const html = await readFile('public' + path + '/index.html', 'utf8');
      const doc = parse(html), metas = elements(doc, 'meta');
      assert.equal(attr(elements(doc, 'html')[0], 'lang'), language.code);
      assert.deepEqual(metas.filter(m => attr(m, 'http-equiv') === 'refresh').map(m => attr(m, 'content')),
        ['0; url=' + destination], path);
      for (const [name, content] of [['robots', 'noindex, nofollow'], ['referrer', 'no-referrer']]) {
        assert.equal(attr(metas.find(m => attr(m, 'name') === name), 'content'), content, path);
      }
      const links = elements(doc, 'a');
      assert.equal(links.length, 1, path);
      assert.equal(attr(links[0], 'href'), destination, path);
      assert.equal(attr(links[0], 'rel'), 'noreferrer', path);
      assert.equal(attr(links[0], 'target') ?? '_self', '_self', path);
      assert.equal(text(links[0]), dict[label], path);
      // The redirect can paint before navigation. Only the local, embedded logo is allowed.
      const images = elements(doc, 'img');
      assert.equal(images.length, 1, path);
      const src = attr(images[0], 'src');
      assert.match(src, /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/);
      assert.ok(logo.includes('xlink:href="' + src + '"'));
      assert.equal(attr(images[0], 'alt'), 'Yaju');
      assert.equal(text(elements(doc, 'h1')[0]).trim(), '');
      assert.equal(attr(images[0], 'srcset'), undefined);
      assert.doesNotMatch(html, /<(?:script|form|input|iframe|link|base)\b|gtag|analytics/i);
      assert.ok(!sitemap.includes('https://yajuas.com' + path), path);
    }
  }
});

test('all header variants and the CLI footer distinguish sign-in from registration in each language', async () => {
  const routes = ['', '/agent-academy', '/agent-hub', '/ai-governance', '/blog/tag/technology',
    '/labs/agentic-task-ecosystem', '/software-factory-demo', '/legal', '/cli', '/developers', '/pricing'];
  for (const language of languages) {
    const dict = await catalog(language);
    for (const route of routes) {
      const path = language.prefix + route;
      const doc = parse(await readFile('public' + path + '/index.html', 'utf8'));
      const links = elements(doc, 'a');
      const signIn = links.filter(a => text(a).trim() === dict['Sign in']);
      assert.equal(signIn.length, route === '/cli' ? 3 : 2, path);
      for (const link of signIn) {
        assert.equal(attr(link, 'href'), language.prefix + '/login', path);
        assert.equal(attr(link, 'target') ?? '_self', '_self', path);
      }
      if (['/cli', '/developers', '/pricing'].includes(route)) {
        const label = route === '/developers' ? 'Create an account' : 'Get started';
        assert.ok(links.some(link => attr(link, 'href') === language.prefix + '/register'
          && text(link).trim() === dict[label]), path);
      }
    }
    assert.match(await readFile('public' + language.prefix + '/get-started/index.html', 'utf8'), /<form\b/);
  }
});
