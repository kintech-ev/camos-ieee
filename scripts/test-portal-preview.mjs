// DOM-contract and state transition tests; browser layout is a separate gate.
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { model } from '../src/portal/preview.mjs';
const source = readFileSync(new URL('../src/portal/client.js', import.meta.url), 'utf8');
const storage = new Map();
function launch(initial = 'welcome', hash = '') {
    const handlers = {}, tables = [], root = { dataset: { initial }, classList: { add() { }, remove() { } }, innerHTML: '', addEventListener: (name, cb) => handlers[name] = cb, querySelector: (q) => { assert.ok(!q.includes('+n+')); if (q === '#p-table') { const el = { innerHTML: '' }; tables.push(el); return el } return q === '#p-reason' ? { value: 'Synthetic review', focus() { }, setCustomValidity() { }, reportValidity() { } } : null } };
    const location = { get hash() { return hash }, set hash(v) { hash = v.startsWith('#') ? v : '#' + v } };
    const document = { querySelector: s => s === '#portal' ? root : { textContent: JSON.stringify(model(n => 'asset/' + n)) }, addEventListener() { } };
    vm.runInNewContext(source, { document, location, window: { addEventListener() { }, scrollTo() { } }, sessionStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) }, Intl, console, crypto });
    const click = a => handlers.click({ target: { closest: () => ({ dataset: { act: a } }) }, preventDefault() { } });
    const input = (name, value, scope = 'profile', type = 'text') => handlers.input({ target: { dataset: { scope }, name, value, type, checked: value } });
    const submit = (id = 'p-wizard', elements) => handlers.submit({ preventDefault() { }, target: { id, elements } });
    const has = s => assert.ok(root.innerHTML.includes(s), s);
    const lacks = s => assert.ok(!root.innerHTML.includes(s), 'unexpected ' + s);
    const email = (address) => submit('p-email', { email: { value: address } });
    const verify = (wrong = false) => { let code = root.innerHTML.match(/class="p-code">(\d{6})</)?.[1]; assert.ok(code); submit('p-verify', { code: { value: wrong ? (code === '000000' ? '000001' : '000000') : code } }); };
    return { root, tables, click, input, submit, has, lacks, email, verify, search: (value) => handlers.input({ target: { id: 'p-search', dataset: {}, value } }), change: (name, value) => handlers.change({ target: { name, value } }) };
}
let t = launch();
t.has('Registration prototype'); t.has('Local prototype entry'); t.lacks('Registration categories'); t.lacks('Fee schedule'); t.click('participant'); t.has('Sign in to'); t.lacks('Elena Marchetti');
t.click('account-create'); t.has('Create your account'); t.has('Send verification code'); t.click('signin:ORCID'); t.has('Participant information'); t.has('Brazil'); t.has('orcid-demo@example.test'); t.has('Suggested by ORCID'); t.has('Example Research University'); t.click('affiliation:Sample Institute of Technology'); t.has('Sample Institute of Technology');
t.input('institution', 'Example Research Institute'); t.submit(); t.has('Choose your registration category'); t.has('Full student author'); t.input('category', 'student-author', 'draft'); t.change('category', 'student-author');
t.click('save'); t.has('Registration draft saved'); t.has('step 2'); t.lacks('Elena Marchetti'); t.lacks('Priya Raman');
t.click('logout'); t.has('Sign in to'); t.click('signin:ORCID'); t.has('Registration draft saved'); t.click('register'); t.has('Choose your registration category'); t.has('value="student-author" checked');
t = launch('participant'); t.has('Registration draft saved'); t.click('register'); t.has('Choose your registration category'); t.submit(); t.has('Student evidence'); t.input('paper', 'EC-DEMO', 'draft'); t.click('doc'); t.has('Sample enrollment certificate attached'); t.submit(); t.has('Billing information'); t.submit(); t.has('Review your registration'); t.input('consent', true, 'draft', 'checkbox'); t.submit(); t.has('Under review'); t.has('Submitted'); t.click('checkout'); t.has('Checkout is unavailable'); t.lacks('Elena Marchetti');
t.click('logout'); t.email('alex@example.test'); t.has('Check your email'); t.verify(true); t.has('Incorrect code'); t.verify(); t.has('No registration yet'); t.lacks('EC-DEMO'); t.lacks('Elena Marchetti');
t.click('register'); t.submit(); t.has('Choose your registration category'); t.input('category', 'regular', 'draft'); t.change('category', 'regular'); t.submit(); t.has('Billing information'); t.click('save'); t.has('step 4');
t.click('logout'); t.click('account-create'); t.email('new@example.test'); t.has('Check your email'); t.verify(); t.has('Participant information'); t.has('new@example.test'); t.click('save'); t.has('step 1'); t.lacks('EC-DEMO');
t.click('admin'); t.has('Staff access'); t.lacks('Elena Marchetti'); t.click('staff-enter'); t.has('Registration overview'); t.has('Elena Marchetti'); t.click('admin:registrations'); t.has('Alex Morgan'); t.click('admin:verification'); t.click('detail:DEMO-7'); t.has('Student evidence'); t.click('decision:Approved'); t.has('Sample decision recorded'); t.click('close-detail');
t.click('admin:authors'); t.click('detail:DEMO-7'); t.click('match:Matched'); t.has('Sample decision recorded'); t.click('close-detail'); t.click('import'); t.has('Import preview'); t.click('import-apply'); t.has('Sample scientific status updated');
for (const [tab, title] of [['finance', 'Finance'], ['reports', 'Reports'], ['communications', 'Communications'], ['settings', 'Settings'], ['administration', 'Administration']]) { t.click('admin:' + tab); t.has(title); }
t.click('staff-exit'); t.click('login'); t.click('signin:ORCID'); t.has('EC-DEMO'); t.lacks('Elena Marchetti'); t.click('checkout'); t.has('Payment method'); t.click('simulate-payment'); t.has('Awaiting payment verification'); t.click('paid:Stripe'); t.has('Confirmed'); t.click('ptab:payments'); t.has('Download sample receipt');
console.log('PASS: separate account creation/login; OTP mismatch and verification; category selection; account-scoped draft/resume after logout and reload; two-account isolation; staff-only sample view; admin decision and checkout.');

t.click('reset-preview'); t.has('Registration prototype'); t.has('Local prototype entry'); t.lacks('Registration categories'); t.click('participant'); t.has('Sign in to'); t.click('signin:ORCID'); t.has('Create your account'); t.lacks('EC-DEMO');
console.log('PASS: clear sample records and account data.');

const hostile = '"><img src=x onerror="alert(1)">', escaped = '&lt;img src=x onerror=';
t = launch('welcome', hostile); t.lacks('<img src=x'); t.click('participant'); t.click('signin:ORCID'); t.click('signin:ORCID'); t.input('name', hostile, 'profile'); t.input('institution', hostile, 'profile'); t.click('save'); t.has(escaped); t.lacks('<img src=x');
t.submit(); t.input('category', 'full-author', 'draft'); t.change('category', 'full-author'); t.submit(); t.input('paper', hostile, 'draft'); t.input('organization', hostile, 'draft'); t.click('save'); t.has(escaped); t.lacks('<img src=x');
t.click('logout'); t.click('admin'); t.click('staff-enter'); t.click('admin:registrations'); t.search(hostile); assert.ok(!t.tables.at(-1).innerHTML.includes('<img src=x'), 'search text is not injected into the table'); t.click('admin:registrations'); t.lacks('<img src=x');
console.log('PASS: hostile text in profile, draft, search and route renders as escaped HTML.');
