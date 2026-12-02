// Local browser integration test with an in-memory API fixture. No production writes.
// Requires the workspace Books playwright-core installation and a local Chrome binary.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '../../book/node_modules/playwright-core/index.mjs');
import assert from 'node:assert/strict';
import { DEFAULT_CATEGORIES,DEFAULT_WORKS,publicDocument } from '../assets/js/cms-model.js';
import { CMS_FIELDS } from '../assets/js/cms-schema.js';
import { validatePatch,decodeImage } from '../api/_lib/cms.js';
const base=process.env.CMS_TEST_URL||'http://127.0.0.1:5508';
let content={fields:{},categories:[...DEFAULT_CATEGORIES],works:structuredClone(DEFAULT_WORKS)},version=0,unavailable=false;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--disable-gpu']});
try{
 const ctx=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
 const errors=[];ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
 await ctx.addInitScript(()=>{if(location.protocol!=='http:')return;localStorage.setItem('uxonic_admin_token','browser-test-only');localStorage.setItem('uxonic_admin_info',JSON.stringify({full_name:'Test admin',role:'superadmin'}));});
 await ctx.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin!==base)return route.abort();
  if(u.pathname==='/api/admin/settings'&&u.searchParams.has('cms')){
   const mode=u.searchParams.get('cms');let status=200,data;
   if(unavailable)return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({success:false,message:'Run website_cms.sql to set up content storage.'})});
   try{
    if(mode==='public')data={success:true,content:publicDocument(content),version};
    else if(mode==='upload'){decodeImage(route.request().postDataJSON());data={success:true,url:'/images/work-tattoo.jpg'};}
    else if(route.request().method()==='PUT'){
     const body=route.request().postDataJSON();if(body.version!==version){status=409;data={success:false,message:'Content changed. Reload before saving.'};}
     else{content=validatePatch(body,content);version++;data={success:true,content,version};}
    }else data={success:true,content,version};
   }catch(e){status=400;data={success:false,message:e.message};}
   return route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  }
  return route.continue();
 });
 const site=await ctx.newPage();await site.goto(base+'/#work');await site.waitForSelector('#page-work .work-card');
 assert.equal(await site.locator('#page-work .work-card').count(),3);
 await site.getByRole('button',{name:/E-commerce/}).click();assert.equal(await site.locator('#page-work .work-card').count(),1);
 await site.getByRole('button',{name:/^All/}).click();
 await site.waitForSelector('.page-load-overlay',{state:'hidden'});await site.screenshot({path:'/private/tmp/uxonic-work-desktop.png',fullPage:true});
 const admin=await ctx.newPage();await admin.goto(base+'/admin/work.html');await admin.waitForSelector('.cms-project');
 await admin.getByRole('button',{name:'Add project',exact:true}).click();
 await admin.getByLabel('Client / project name').fill('Browser-test project');await admin.getByLabel('Industry',{exact:true}).fill('Design');
 await admin.locator('#projectImage').fill('/images/work-tattoo.jpg');await admin.locator('#projectAlt').fill('Test project');
 await admin.getByLabel('Website',{exact:true}).check();await admin.getByLabel('Feature on Home and Services').check();
 await admin.getByRole('button',{name:'Save project',exact:true}).click();await admin.waitForFunction(()=>document.querySelector('#projectForm').hidden);
 await site.reload();await site.waitForSelector('#page-work .work-card');assert.equal(await site.locator('#page-work .work-card').count(),3,'Draft stays private');
 let project=admin.locator('.cms-project').filter({has:admin.getByRole('heading',{name:'Browser-test project',exact:true})});
 await project.getByRole('button',{name:'Publish',exact:true}).click();await admin.waitForFunction(()=>document.querySelector('#cmsStatus').textContent.startsWith('Saved.'));
 await site.reload();await site.waitForFunction(()=>document.querySelectorAll('#page-work .work-card').length===4);
 await admin.evaluate(()=>window.scrollTo(0,0));await admin.screenshot({path:'/private/tmp/uxonic-work-admin.png',fullPage:true});
 // Image upload, editing and category management use the same persisted workflow.
 await project.getByRole('button',{name:'Edit',exact:true}).click();
 await admin.locator('#projectUpload').setInputFiles({name:'logo.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64')});
 await admin.waitForFunction(()=>!document.querySelector('#saveProject').disabled);
 await admin.locator('#projectDescription').fill('Updated project description');await admin.getByRole('button',{name:'Save project',exact:true}).click();await admin.waitForFunction(()=>document.querySelector('#projectForm').hidden);
 assert.equal(content.works.find(p=>p.title==='Browser-test project').description,'Updated project description');
 await admin.getByText('Manage categories',{exact:true}).click();await admin.locator('#categoryNames').fill([...DEFAULT_CATEGORIES,'Brand design'].join('\n'));
 await admin.getByRole('button',{name:'Save categories',exact:true}).click();await admin.waitForFunction(()=>!document.querySelector('#saveCategories').disabled);assert.ok(content.categories.includes('Brand design'));
 // Unpublish and delete are reflected on the public site.
 await project.getByRole('button',{name:'Unpublish',exact:true}).click();await admin.waitForFunction(()=>!document.querySelector('#addProject').disabled);
 await site.reload();await site.waitForFunction(()=>document.querySelectorAll('#page-work .work-card').length===3);
 admin.once('dialog',d=>d.accept());await project.getByRole('button',{name:'Delete',exact:true}).click();await admin.waitForFunction(()=>document.querySelectorAll('.cms-project').length===3);
 // Editing content changes the public page without changing its source file.
 await admin.goto(base+'/admin/content.html');await admin.waitForFunction(()=>document.querySelector('#cmsChanges').textContent==='All changes published');
 const hero=CMS_FIELDS.find(f=>f.default==='Websites, apps & software');assert.ok(hero);
 await admin.locator('#cmsPage').selectOption(hero.page);
 const input=admin.locator(`[id="${hero.key}"]`);const group=input.locator('xpath=ancestor::details');if(!await group.evaluate(el=>el.open))await group.locator('summary').click();
 await input.fill('Websites built around you');await admin.getByRole('button',{name:'Publish changes',exact:true}).click();
 await admin.waitForFunction(()=>document.querySelector('#cmsChanges').textContent==='All changes published');
 await site.goto(base+'/#home');await site.waitForFunction(key=>document.querySelector(`[data-cms-text="${key}"]`).textContent==='Websites built around you',hero.key);
 await admin.evaluate(()=>window.scrollTo(0,0));await admin.screenshot({path:'/private/tmp/uxonic-content-admin.png',fullPage:true});
 // Reverting an override updates an already-open page on focus.
 content.fields={};version++;await site.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await site.waitForFunction(key=>document.querySelector(`[data-cms-text="${key}"]`).textContent.includes('Websites, apps'),hero.key);
 // Persisted category and empty-state behavior.
 content.works=[];version++;await site.goto(base+'/#work');await site.waitForFunction(()=>!document.querySelector('[data-work-empty]').hidden);assert.equal(await site.locator('#page-work .work-card').count(),0);
 content.works=structuredClone(DEFAULT_WORKS);version++;await site.reload();await site.waitForSelector('#page-work .work-card');
 await site.setViewportSize({width:390,height:844});await site.waitForSelector('.page-load-overlay',{state:'hidden'});await site.screenshot({path:'/private/tmp/uxonic-work-mobile.png',fullPage:true});
 assert.ok(await site.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No mobile horizontal overflow');
 await admin.setViewportSize({width:390,height:844});await admin.goto(base+'/admin/work.html');await admin.waitForSelector('.cms-project');
 assert.ok(await admin.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Admin fits mobile');
 unavailable=true;await site.goto(base+'/?unavailable=1#work');await site.waitForFunction(()=>document.querySelector('[data-work-empty]').textContent.includes('unavailable'));assert.equal(await site.locator('#page-work .work-card').count(),0);
 await admin.goto(base+'/admin/work.html');await admin.waitForFunction(()=>document.querySelector('#cmsStatus').textContent.includes('website_cms.sql'));assert.equal(await admin.locator('#addProject').isDisabled(),true);
 assert.deepEqual(errors,[]);
 console.log('Browser checks passed: filters, draft/publish/unpublish/delete, upload/edit/categories, content publish/reset, empty state, unavailable-storage safety, desktop/mobile layout, no JS errors.');
}finally{await browser.close();}
