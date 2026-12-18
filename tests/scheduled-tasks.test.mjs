import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {scheduledIdentity,identityCronTasks} from '../workers/identity/index.mjs';
import identityWorker from '../workers/identity/index.mjs';
import {scheduledPayments,paymentCronTasks} from '../workers/registration-payment/index.mjs';
import paymentWorker from '../workers/registration-payment/index.mjs';
import {Fault} from '../workers/registration-payment/security.mjs';

const read = (name) => JSON.parse(readFileSync(fileURLToPath(new URL('../'+name,import.meta.url)),'utf8'));
const sorted = (list) => [...list].sort();
const isFault = (code) => (error) => error instanceof Fault && error.status === 503 && error.code === code;

test('identity cron triggers match the registered tasks and declare the event id',()=>{
 const wrangler=read('wrangler.identity.jsonc');
 assert.deepEqual(sorted(wrangler.triggers.crons),sorted(Object.keys(identityCronTasks)));
 assert.equal(typeof wrangler.vars.EVENT_ID,'string');
 assert.ok(wrangler.vars.EVENT_ID.length>0);
 assert.equal(wrangler.vars.APPWRITE_ENV,'sandbox');
});

test('payment cron triggers match the registered tasks and declare the event id',()=>{
 const wrangler=read('wrangler.payments.jsonc');
 assert.deepEqual(sorted(wrangler.triggers.crons),sorted(Object.keys(paymentCronTasks)));
 assert.ok(wrangler.vars.EVENT_ID);
});

test('scheduledIdentity fails loudly on an unknown task or a missing event id',async()=>{
 const now=Date.parse('2027-02-01T10:00:00Z');
 await assert.rejects(scheduledIdentity({},now,'unknown'),isFault('unknown_schedule_task'));
 await assert.rejects(scheduledIdentity({},now,undefined),isFault('unknown_schedule_task'));
 assert.deepEqual(await scheduledIdentity({},now,'receipts'),{});
 await assert.rejects(scheduledIdentity({ENABLE_RECEIPT_QUEUE:'true',APPWRITE_ENV:'sandbox'},now,'receipts'),isFault('sandbox_only'));
 const leased={IDENTITY_STATE:{idFromName:k=>k,get:()=>({fetch:async()=>Response.json({ok:false})})}};
 assert.deepEqual(await scheduledIdentity({...read('wrangler.identity.jsonc').vars,ENABLE_RECEIPT_QUEUE:'true',...leased},now,'receipts'),{});
});

test('scheduledPayments fails loudly on an unknown task and stays silent when disabled',async()=>{
 const now=Date.parse('2027-02-01T10:00:00Z');
 await assert.rejects(scheduledPayments({},now,'unknown'),isFault('unknown_schedule_task'));
 await assert.rejects(scheduledPayments({},now,undefined),isFault('unknown_schedule_task'));
 assert.deepEqual(await scheduledPayments({},now,'refund'),{processed:0});
 assert.deepEqual(await scheduledPayments({},now,'reconciliation'),{processed:0});
 await assert.rejects(scheduledPayments({ENABLE_REFUND_PROCESSOR:'true'},now,'refund'),isFault('sandbox_only'));
});

test('scheduled handlers dispatch declared crons and reject undeclared ones',async()=>{
 const dispatch=(worker,cron)=>{let pending;worker.scheduled({cron}, {ENABLE_RECEIPT_QUEUE:'false',ENABLE_REFUND_PROCESSOR:'false'}, {waitUntil:(p)=>{pending=p;}});return pending;};
 await assert.rejects(dispatch(identityWorker,'0 0 * * *'),isFault('unknown_schedule_task'));
 await assert.rejects(dispatch(paymentWorker,'0 0 * * *'),isFault('unknown_schedule_task'));
 assert.deepEqual(await dispatch(identityWorker,'*/5 * * * *'),{});
 assert.deepEqual(await dispatch(paymentWorker,'*/5 * * * *'),{processed:0});
});
