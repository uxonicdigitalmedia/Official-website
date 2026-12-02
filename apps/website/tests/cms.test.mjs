import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validatePatch, decodeImage, handleCms } from '../api/_lib/cms.js';
import { CMS_SETUP_SQL } from '../api/_lib/cms-setup.js';
import { CMS_FIELDS } from '../assets/js/cms-schema.js';
import { DEFAULT_WORKS, DEFAULT_CATEGORIES, safeUrl, publicDocument } from '../assets/js/cms-model.js';
const field=CMS_FIELDS.find(f=>f.type==='text');
const image=CMS_FIELDS.find(f=>f.type==='image');
const visibility=CMS_FIELDS.find(f=>f.type==='boolean');
const base=()=>({fields:{},works:structuredClone(DEFAULT_WORKS),categories:[...DEFAULT_CATEGORIES]});

test('SQL shown in admin matches migration and private drafts have no public grants',()=>{
 assert.equal(CMS_SETUP_SQL,readFileSync(new URL('../database/website_cms.sql',import.meta.url),'utf8'));
 assert.match(CMS_SETUP_SQL,/REVOKE ALL ON public.website_cms FROM anon, authenticated/);
});
test('schema keys are unique',()=>assert.equal(new Set(CMS_FIELDS.map(f=>f.key)).size,CMS_FIELDS.length));
test('unsafe URL schemes are rejected',()=>{
 for(const u of ['javascript:alert(1)','data:text/html,x','//evil.test','/\\evil.test','https://user:pass@test.com','java\nscript:alert(1)'])assert.equal(safeUrl(u),false,u);
 for(const u of ['https://example.com','/images/logo.png','#work','mailto:hello@example.com','tel:+919843021717'])assert.equal(safeUrl(u),true,u);
});
test('field patch merges without deleting other content; reset removes only its override',()=>{
 const original=base();original.fields[field.key]='Before';
 const changed=validatePatch({fields:{[visibility.key]:false}},original);
 assert.equal(changed.fields[field.key],'Before');assert.equal(changed.fields[visibility.key],false);
 const reset=validatePatch({fields:{[field.key]:null}},changed);assert.ok(!(field.key in reset.fields));assert.equal(reset.works.length,3);
});
test('reject unknown fields, invalid visibility and unsafe images',()=>{
 assert.throws(()=>validatePatch({fields:{unknown:'x'}},base()),/Unknown/);
 assert.throws(()=>validatePatch({fields:{[visibility.key]:'false'}},base()));
 assert.throws(()=>validatePatch({fields:{[image.key]:'javascript:alert(1)'}},base()));
});
test('published-only projection never leaks draft names or descriptions',()=>{
 const content=base();content.works.push({...content.works[0],id:'secret',title:'Private client',description:'Private notes',status:'draft'});
 const publicData=publicDocument(content);assert.equal(publicData.works.length,3);assert.ok(!JSON.stringify(publicData).includes('Private'));
 assert.equal(publicDocument({...content,works:[]}).works.length,0);
});
test('projects validate category membership, duplicate IDs and publication images',()=>{
 const c=base();assert.throws(()=>validatePatch({categories:[]},c),/categories/);
 assert.throws(()=>validatePatch({works:[c.works[0],c.works[0]]},c),/unique/);
 assert.throws(()=>validatePatch({works:[{...c.works[0],image:''}]},c),/image/);
 assert.equal(validatePatch({works:[{...c.works[0],image:'',status:'draft'}]},c).works[0].status,'draft');
});
test('image upload enforces size, MIME and signature and rejects SVG',()=>{
 const png=Buffer.from([137,80,78,71,13,10,26,10]);
 assert.equal(decodeImage({data:png.toString('base64'),mime:'image/png'}).extension,'png');
 assert.throws(()=>decodeImage({data:png.toString('base64'),mime:'image/jpeg'}));
 assert.throws(()=>decodeImage({data:Buffer.from('<svg onload="x"/>').toString('base64'),mime:'image/svg+xml'}));
 assert.throws(()=>decodeImage({data:'A'.repeat(2800001),mime:'image/png'}));
});
function harness(mode,method='GET',body,options={}){
 const state={row:{document:base(),version:2},writes:0,auth:0,headers:{}};
 const sb={from(){let update;const chain={select(){return chain;},eq(){return chain;},async single(){if(options.missing)return{error:{code:'42P01'}};return {data:structuredClone(state.row)};},update(data){state.writes++;update=data;return chain;},async maybeSingle(){if(options.race)return{data:null};state.row={...state.row,...update};return{data:{version:state.row.version}};}};return chain;}};
 const args={req:{query:{cms:mode},method,body,headers:{}},res:{setHeader(k,v){state.headers[k]=v;}},sb,requireAuth(){state.auth++;return !options.noAuth;},json(_res,status,data){state.status=status;state.data=data;return data;}};
 return {state,run:()=>handleCms(args)};
}
test('public reads filter drafts without requiring auth and are not cached',async()=>{
 const h=harness('public');h.state.row.document.works[0].status='draft';await h.run();assert.equal(h.state.auth,0);assert.equal(h.state.data.content.works.length,2);assert.equal(h.state.headers['Cache-Control'],'no-store');
});
test('admin writes are auth protected',async()=>{const h=harness('admin','PUT',{version:2,fields:{}},{noAuth:true});await h.run();assert.equal(h.state.auth,1);assert.equal(h.state.writes,0);});
test('stale edits return conflict without writing',async()=>{const h=harness('admin','PUT',{version:1,fields:{}});await h.run();assert.equal(h.state.status,409);assert.equal(h.state.writes,0);});
test('optimistic save detects a concurrent update',async()=>{const h=harness('admin','PUT',{version:2,fields:{}},{race:true});await h.run();assert.equal(h.state.status,409);});
test('authorized publication increments version and persists validated patch',async()=>{const h=harness('admin','PUT',{version:2,fields:{[field.key]:'Updated'}});await h.run();assert.equal(h.state.status,200);assert.equal(h.state.data.version,3);assert.equal(h.state.data.content.fields[field.key],'Updated');});
test('missing migration produces setup guidance instead of fake save success',async()=>{const h=harness('admin','GET',undefined,{missing:true});await h.run();assert.equal(h.state.status,503);assert.match(h.state.data.message,/website_cms.sql/);});
