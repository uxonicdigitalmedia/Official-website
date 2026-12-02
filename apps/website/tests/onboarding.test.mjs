import test from 'node:test';
import assert from 'node:assert/strict';
import { onboarding } from '../api/_lib/erp/onboarding.js';

const valid={project_ref:'UX-001',form_date:'2026-12-02',business_name:'Demo Pvt Ltd',contact_name:'Priya',phone:'9876543210',email:'priya@example.com',project_title:'New website',project_types:['Website'],scope:['UI/UX Design','Frontend Development'],start_date:'2026-12-03',delivery_date:'2027-01-03',preferred_modes:['Email']};
test('onboarding rejects delivery before start and unknown checkbox values',async()=>{
 await assert.rejects(onboarding({method:'POST',body:{...valid,delivery_date:'2026-12-01'}}),/Delivery date/);
 await assert.rejects(onboarding({method:'POST',body:{...valid,scope:['Unknown']}}),/Invalid selection/);
});
test('onboarding saves the project deadline without creating a billing client',async()=>{
 let inserted;
 const sb={from(table){assert.equal(table,'erp_onboarding');return {insert(row){inserted=row;return {select(){return {single(){return Promise.resolve({data:{id:1,...row},error:null});}};}};}};}};
 const result=await onboarding({sb,method:'POST',body:valid});
 assert.equal(result.onboarding.delivery_date,'2027-01-03');
 assert.deepEqual(inserted.scope,['UI/UX Design','Frontend Development']);
});
