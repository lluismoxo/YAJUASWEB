import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const source=await readFile('src/client/forms.js','utf8');
test('the browser can retry a synchronous preparation failure and a rejected response',async()=>{
 let submit, prepareFails=true, timeouts=0, requests=0, error, success, sending=false;
 const button={innerHTML:'Send',disabled:false,closest:()=>({before:node=>{error=node;}})};
 const element={style:{},dataset:{},
  querySelector(selector){
   if(selector==='[name="formid"]')return {value:'1013'};
   if(selector.startsWith('button'))return button;
   if(selector==='.yaju-form-error')return error&&{remove(){error=undefined;}};
   return {checked:true};
  },
  setAttribute(){sending=true;},removeAttribute(){sending=false;},
  after(notice){success=notice;},
 };
 const form={submittable(){},_hasConsent:()=>true,onSubmit:fn=>{submit=fn;},
  vals(){if(prepareFails)throw new Error('test preparation failure');return {Platform_Preference__c:'Microsoft Azure'};},
 };
 const document={querySelectorAll:()=>[element],referrer:'',
  createElement:()=>({style:{},setAttribute(){},append(node){this.child=node;}}),
 };
 runInNewContext(source,{
  window:{MktoForms2:{mountForm:()=>form}},document,
  location:{search:'',origin:'https://yajuas.com',pathname:'/contact-sales'},
  URL,URLSearchParams,AbortController,AbortSignal:{},
  setTimeout(){timeouts++;return 1;},clearTimeout(){},
  fetch:async(_url,options)=>{
   requests++;
   assert.equal(JSON.parse(options.body).platform_preference,'Microsoft Azure');
   assert.equal(options.signal.aborted,false);
   return new Response(requests===1?'{}':'{"ok":true}',{status:requests===1?429:201});
  },
 });
 await submit();
 assert.equal(requests,0);
 assert.equal(button.disabled,false);
 assert.equal(sending,false);
 assert.match(error.textContent,/couldn't reach/);
 prepareFails=false;
 await submit();
 assert.equal(requests,1);
 assert.equal(button.disabled,false);
 assert.match(error.textContent,/Too many requests/);
 await submit();
 assert.equal(requests,2);
 assert.equal(timeouts,2);
 assert.equal(sending,false);
 assert.match(success.child.textContent,/Thanks/);
 assert.equal(element.style.display,'none');
});
