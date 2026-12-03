import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {renderAnalytics} from '../src/components/analytics.mjs';
test('only first-party consent code is initially rendered, with denied defaults',()=>{
 const html=renderAnalytics();
 assert.equal((html.match(/id="yaju-consent-controller"/g)||[]).length,1);
 assert.doesNotMatch(html,/<script\b[^>]*\bsrc=/);
 assert.doesNotMatch(html,/gtm\.js|GTM-5W6STPC/);
 assert.match(html,/analytics_storage:'denied'/);
 assert.match(html,/ad_storage:'denied'/);
 assert.match(html,/ga-disable-/);
});
test('every rendered full content page has one controller and no unconditional tracking tags',async()=>{
 const pages=JSON.parse(await readFile('config/native-pages.json','utf8'));
 for(const output of [...pages.map(p=>p.output),'legal/index.html']){
  const html=await readFile('public/'+output,'utf8');
  assert.equal((html.match(/id="yaju-consent-controller"/g)||[]).length,1,output);
  assert.doesNotMatch(html,/<script\b[^>]*src="[^"]*(?:googletagmanager|google-analytics|\/_vercel\/)/,output);
 }
});
test('search discovery lists only canonical indexable pages and advertises the sitemap',async()=>{
 const xml=await readFile('public/sitemap.xml','utf8');
 assert.ok((xml.match(/<loc>/g)||[]).length>=50);
 assert.match(xml,/<loc>https:\/\/yajuas.com\/<\/loc>/);
 assert.doesNotMatch(xml,/<loc>[^<]*\/register/);
 assert.match(await readFile('public/robots.txt','utf8'),/Sitemap: https:\/\/yajuas.com\/sitemap.xml/);
});

const {runInNewContext}=await import('node:vm');
const consentSource=await readFile('src/client/consent.js','utf8');
const consentKey='yaju.cookie-consent.v1';
function storage(initial,{readOnly=false}={}){
 let value=initial??null;
 return {
  getItem:()=>value,
  setItem:(_key,next)=>{if(readOnly)throw new Error('Storage unavailable');value=next;},
  removeItem:()=>{if(readOnly)throw new Error('Storage unavailable');value=null;},
 };
}

function mountConsent(localStorage,sessionStorage){
 const listeners={}, callbacks={}, scripts=[];
 let reloads=0;
 const banner={hidden:true}, panel={close(){},addEventListener(){}};
 const node={
  querySelector:selector=>({section:banner,dialog:panel,input:{}}[selector]),
  addEventListener:(name,fn)=>{callbacks[name]=fn;},
 };
 const document={readyState:'complete',body:{append(){}},head:{append:script=>scripts.push(script)},
  querySelector:()=>({}),querySelectorAll:()=>[],addEventListener(){},createElement:tag=>tag==='div'?node:{},cookie:''};
 const window={localStorage,sessionStorage,addEventListener:(name,callback)=>{listeners[name]=callback;}};
 const location={hostname:'yajuas.com',pathname:'/',reload(){reloads++;}};
 runInNewContext(consentSource,{document,window,location,localStorage,sessionStorage,setInterval(){}});
 return {window,scripts,listeners,reloads:()=>reloads,choose:value=>callbacks.click({target:{closest:()=>({dataset:{choice:value}})}})};
}

test('revocation survives blocked persistent writes through session storage',()=>{
 const old=JSON.stringify({version:1,analytics:true,savedAt:Date.now()-1000});
 const persistent=storage(old,{readOnly:true}),session=storage();
 const first=mountConsent(persistent,session);
 assert.equal(first.scripts.length,3);
 first.choose('reject');
 assert.equal(JSON.parse(session.getItem(consentKey)).analytics,false);
 assert.equal(first.reloads(),1);
 assert.equal(mountConsent(persistent,session).scripts.length,0);
});
test('failed storage keeps an explicit in-document preference and filters tracking',()=>{
 const old=JSON.stringify({version:1,analytics:true,savedAt:Date.now()-1000});
 const restricted=storage(old,{readOnly:true}),blocked=storage(null,{readOnly:true});
 const revoked=mountConsent(restricted,blocked);
 revoked.choose('reject');
 revoked.listeners.focus();
 assert.equal(revoked.reloads(),0);
 assert.equal(revoked.window['ga-disable-__ANALYTICS_ID__'],true);
 for(const queue of [revoked.window.vaq,revoked.window.siq])assert.equal(queue[0][1]({}),null);
 const accepted=mountConsent(blocked,blocked);
 accepted.choose('accept');
 accepted.listeners.focus();
 assert.equal(accepted.reloads(),0);
 assert.equal(accepted.scripts.length,3);
 assert.equal(accepted.window['ga-disable-__ANALYTICS_ID__'],false);
});
