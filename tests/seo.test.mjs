import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import {parse} from 'parse5';
import {languages} from '../src/i18n/translate.mjs';
const pages=JSON.parse(await readFile('config/native-pages.json','utf8')).concat({output:'legal/index.html'});
const attrs=n=>Object.fromEntries((n.attrs||[]).map(a=>[a.name,a.value]));
const text=n=>n.value||(n.childNodes||[]).map(text).join('');
function nodes(s){let a=[];function w(n){a.push(n);for(const c of n.childNodes||[])w(c)}w(parse(s));return a;}
test('every localized page has consistent social metadata, reachable images and one organization',async()=>{
 const checkedImages=new Set();
 for(const l of languages)for(const p of pages){const file='public'+l.prefix+'/'+p.output,s=await readFile(file,'utf8'),all=nodes(s),meta=all.filter(n=>n.tagName==='meta').map(attrs);const get=k=>meta.filter(a=>a.name===k||a.property===k);const title=text(all.find(n=>n.tagName==='title'));
 for(const k of ['description','viewport','og:image','og:title','og:description','twitter:image','twitter:title','twitter:description'])assert.equal(get(k).length,1,`${file}: ${k}`);
 assert.equal(get('og:title')[0].content,title,file);assert.equal(get('twitter:title')[0].content,title,file);assert.equal(get('og:description')[0].content,get('description')[0].content,file);assert.equal(get('twitter:description')[0].content,get('description')[0].content,file);
 assert.ok(s.indexOf('<meta charset="utf-8">')<100,file);assert.ok(!get('viewport')[0].content.includes('maximum-scale'),file);
 const image=new URL(get('og:image')[0].content);assert.equal(image.origin,'https://yajuas.com',file);if(!checkedImages.has(image.pathname)){await access('public'+decodeURIComponent(image.pathname));checkedImages.add(image.pathname)}
 const schemas=all.filter(n=>n.tagName==='script'&&attrs(n).type==='application/ld+json').flatMap(n=>{const v=JSON.parse(text(n));return v['@graph']||[v]});const orgs=schemas.filter(v=>v['@type']==='Organization');assert.equal(orgs.length,1,file);assert.equal(orgs[0].areaServed,'Worldwide');assert.ok(!JSON.stringify(orgs).includes('San Francisco'));assert.equal(schemas.find(v=>v['@type']==='WebPage').inLanguage,l.code);
 }
});
test('thank-you pages remain crawlable but are not indexed or listed in sitemap',async()=>{const xml=await readFile('public/sitemap.xml','utf8');assert.ok(!xml.includes('/lp/thank-you'));for(const l of languages){const s=await readFile('public'+l.prefix+'/lp/thank-you/index.html','utf8');assert.match(s,/<meta name="robots" content="noindex, follow">/)}});
test('contact and catalyst landing pages have a primary heading without changing styling classes',async()=>{for(const route of ['get-started','labs/catalyst-grants']){const all=nodes(await readFile('public/'+route+'/index.html','utf8'));assert.equal(all.filter(n=>n.tagName==='h1').length,1,route)}});
test('reviewed articles and use cases can be indexed and their links followed in every language', async () => {
 const routes = [
  'blog/the-yaju-approach-to-ai-governance',
  'blog/choosing-a-model-is-an-operations-decision',
  'blog/introducing-the-software-factory',
  'blog/the-total-cost-of-ai-ownership',
  'blog/agents-and-systems-of-record',
  'customer-stories/support-triage-with-agents',
  'customer-stories/agents-in-cloud-operations',
  'customer-stories/agents-in-contract-review',
  'customer-stories/agents-in-enterprise-integration',
 ];
 const sitemap = await readFile('public/sitemap.xml', 'utf8');
 for (const language of languages) {
  for (const route of routes) {
   const path = language.prefix + '/' + route;
   const html = await readFile('public' + path + '/index.html', 'utf8');
   const robots = nodes(html).filter(node => node.tagName === 'meta')
    .map(attrs).filter(meta => meta.name === 'robots').map(meta => meta.content);
   assert.deepEqual(robots, ['index, follow'], path);
   assert.ok(sitemap.includes('<loc>https://yajuas.com' + path + '</loc>'), path);
   assert.ok(html.includes('"@type":"Article"'), path);
  }
 }
});

test('blog cards link directly to the article instead of a compatibility redirect', async () => {
 const inputs = JSON.parse(await readFile('config/site-inputs.json', 'utf8'));
 const legacyPaths = new Set(inputs.filter(entry => entry.render === 'redirect')
  .map(entry => '/' + entry.output.replace(/\/index\.html$/, '')));
 for (const language of languages) {
  const page = await readFile('public' + language.prefix + '/blog/index.html', 'utf8');
  for (const link of nodes(page).filter(node => node.tagName === 'a')) {
   const href = attrs(link).href;
   if (!href?.startsWith(language.prefix + '/blog/')) continue;
   assert.ok(!legacyPaths.has(href.slice(language.prefix.length)), `Blog links to a legacy redirect: ${href}`);
  }
 }
});

test('structured entities and Open Graph reflect articles and products in each language',async()=>{
 for(const lang of languages){
  for(const [route,type,id] of [
   ['blog/the-yaju-approach-to-ai-governance','article',lang.prefix+'/blog/the-yaju-approach-to-ai-governance#article'],
   ['agent-orchestration-system','website','/#software'],
  ]){
   const html=await readFile('public'+lang.prefix+'/'+route+'/index.html','utf8');
   assert.ok(html.includes('<meta property="og:type" content="'+type+'">'),route);
   const blocks=[...html.matchAll(/<script\b(?=[^>]*type="application\/ld\+json")[^>]*>([^<]*)<\/script>/g)];
   const data=blocks.map(match=>JSON.parse(match[1])).find(value=>value['@graph']);
   assert.equal(data['@graph'].find(node=>node['@type']==='WebPage').mainEntity['@id'],'https://yajuas.com'+id);
  }
 }
});
