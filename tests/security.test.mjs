import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import vm from 'node:vm';import {secureHtml} from '../src/components/security.mjs';import {createHash,webcrypto} from 'node:crypto';
async function handler(name,{limited=false,limiterError=false,configError=false,statusUpdateError=false,resendBody='{"id":"test-email"}'}={}){
 const inserted=[],sent=[],logs=[],updates=[];let handle;
 const db={rpc:async(method)=>method==='get_contact_config'?{data:{contact_ip_salt:'test-only-salt',contact_allowed_origins:'https://yajuas.com',resend_api_key:'test-only-key',contact_notify_to:'test@example.com'},error:configError?{}:null}:{data:!limited,error:limiterError?{}:null},from:()=>({insert(row){inserted.push(row);return{select:()=>({single:async()=>({data:{...row,id:'test-id',created_at:new Date().toISOString()}})})}},update:row=>({eq:async()=>{if(statusUpdateError)throw new Error("Status update unavailable");updates.push(row);return {error:null};}})})};
 const result=await build({entryPoints:[`supabase/functions/${name}/index.ts`],bundle:true,write:false,platform:'node',format:'iife',plugins:[{name:'mock-provider',setup(b){b.onResolve({filter:/^(npm:|jsr:)/},args=>({path:args.path,namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},args=>({contents:args.path.startsWith('npm:')?'export const createClient=()=>globalThis.testDb;':''}))}}]});
 vm.runInNewContext(result.outputFiles[0].text,{testDb:db,Deno:{env:{get:()=> 'test-only'},serve:f=>{handle=f}},fetch:async(url,options)=>{sent.push(JSON.parse(options.body));return new Response(resendBody)},Request,Response,URL,TextEncoder,TextDecoder,Uint8Array,AbortController,AbortSignal,setTimeout,clearTimeout,crypto:webcrypto,console:{error:s=>logs.push(s),warn:s=>logs.push(s)}});
 return {handle,inserted,sent,logs,updates};
}
const contact={form:'contact_sales',first_name:'Test',last_name:'User',email:'test@example.com',job_title:'Engineer',country:'Spain',company_size:'1-5',use_case:'Testing',age_confirmed:true,privacy_accepted:true};
const request=(body,headers={})=>new Request('https://example.test',{method:'POST',headers:{origin:'https://yajuas.com','content-type':'application/json','x-forwarded-for':'192.0.2.1',...headers},body:JSON.stringify(body)});
test('CSP hashes exact inline bytes and does not permit arbitrary scripts',()=>{const script='window.example = true;';const h=secureHtml('<html><head><script>'+script+'</script></head></html>');assert.ok(h.includes(createHash('sha256').update(script).digest('base64')));assert.ok(!h.includes("script-src 'self' 'unsafe-inline'"));assert.ok(h.includes("object-src 'none'"))});
for(const name of ['contact-sales','form-submit']){
 test(name+' requires actual boolean consent and rejects malformed JSON',async()=>{const h=await handler(name);for(const flags of [{age_confirmed:false},{privacy_accepted:false},{privacy_accepted:'true'},{age_confirmed:undefined}]){const r=await h.handle(request({...contact,...flags}));assert.equal(r.status,400);assert.equal((await r.json()).error,'consent_required')}const r=await h.handle(new Request('https://example.test',{method:'POST',headers:{origin:'https://yajuas.com','content-type':'application/json'},body:'{'}));assert.equal(r.status,400);assert.equal((await r.json()).error,'invalid_json');assert.equal(h.inserted.length,0);assert.equal(h.sent.length,0)});
 test(name+' rejects missing origin, wrong MIME, large/malformed bodies and absent consent',async()=>{const h=await handler(name);assert.equal((await h.handle(request({}, {origin:'https://evil.example'}))).status,403);assert.equal((await h.handle(request({}, {origin:''}))).status,403);assert.equal((await h.handle(request({}, {'content-type':'text/plain'}))).status,415);assert.equal((await h.handle(request({message:'x'.repeat(70000)}))).status,413);assert.equal((await h.handle(request({}))).status,400);assert.equal(h.inserted.length,0);assert.equal(h.sent.length,0)});
 test(name+' fails closed on configuration failures',async()=>{const h=await handler(name,{configError:true});assert.equal((await h.handle(request(contact))).status,503);assert.equal(h.inserted.length,0)});
}
test('sales accepts real schema, escapes HTML mail and strips query PII',async()=>{const h=await handler('contact-sales');const r=await h.handle(request({...contact,first_name:'<img src=x onerror=alert(1)>',source_url:'https://yajuas.com/contact-sales?email=private@example.com#token',referrer:'https://example.test/path?secret=value'}));assert.equal(r.status,201,await r.text());assert.equal(h.inserted[0].source_url,'https://yajuas.com/contact-sales');assert.equal(h.inserted[0].referrer,'https://example.test/path');assert.equal(h.inserted[0].privacy_accepted,true);assert.ok(h.sent[0].html.includes('&lt;img'));assert.ok(!h.sent[0].html.includes('<img'));assert.equal(r.headers.get('cache-control'),'no-store')});
test('atomic limiter denial/error cannot insert or email',async()=>{for(const option of [{limited:true},{limiterError:true}]){const h=await handler('contact-sales',option);const r=await h.handle(request(contact));assert.equal(r.status,option.limited?429:503);assert.equal(h.inserted.length,0);assert.equal(h.sent.length,0)}});
test('unknown form/prototype names and invalid enum are rejected',async()=>{for(const name of ['contact-sales','form-submit']){const h=await handler(name);assert.equal((await h.handle(request({...contact,form:'constructor'}))).status,400);assert.equal(h.inserted.length,0)}const h=await handler('contact-sales');assert.equal((await h.handle(request({...contact,country:'Not a country'}))).status,400)});
test('program forms allow expected fields only, bound types/lengths and save consent',async()=>{const h=await handler('form-submit');let body={form:'labs_newsletter',age_confirmed:true,privacy_accepted:true,fields:{Email:'test@example.com',mkto_labs_application:'Hello',admin:'true'}};assert.equal((await h.handle(request(body))).status,201);assert.equal(h.inserted[0].fields.admin,undefined);assert.equal(h.inserted[0].age_confirmed,true);assert.equal((await h.handle(request({...body,fields:{Email:{nested:'invalid'}}}))).status,400);assert.equal((await h.handle(request({...body,fields:{Email:'a'.repeat(600)}}))).status,400)});

test('sales validates and preserves the optional platform preference in storage and notification',async()=>{
 const h=await handler('contact-sales');
 const platform='Microsoft Azure';
 const r=await h.handle(request({...contact,platform_preference:platform}));
 assert.equal(r.status,201);
 assert.equal(h.inserted[0].platform_preference,platform);
 assert.match(h.sent[0].html,/Plataforma preferida/);
 assert.ok(h.sent[0].html.includes(platform));
 assert.equal((await h.handle(request({...contact,platform_preference:'Unknown platform'}))).status,400);
 assert.equal(h.inserted.length,1);
});
for(const [name,body] of [['contact-sales',contact],['form-submit',{form:'labs_newsletter',age_confirmed:true,privacy_accepted:true,fields:{Email:'test@example.com'}}]]){
 test(name+' retains success if notification bookkeeping throws after storage',async()=>{
  const h=await handler(name,{statusUpdateError:true});
  assert.equal((await h.handle(request(body))).status,201);
  assert.equal(h.inserted.length,1);
  assert.ok(h.logs.includes('notification_status_update_failed'));
 });
 test(name+' does not mark a malformed Resend success as sent',async()=>{
  const h=await handler(name,{resendBody:'{}'});
  assert.equal((await h.handle(request(body))).status,201);
  assert.equal(h.inserted.length,1);
  assert.equal(h.updates[0].notification_status,'failed');
  assert.equal(h.updates[0].notification_error,'resend_invalid_response');
 });
}
