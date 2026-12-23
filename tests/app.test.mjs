// Checks for the parts of app.js where a mistake would cost money or data.
// Run `node --test` in the project folder. No browser and nothing to install: app.js is loaded
// with a stand-in for the page, and only functions that do not draw anything are called.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const KEY = 'personal-tracker-v1';

function app(stored) {
  const data = new Map(stored === undefined ? [] : [[KEY, typeof stored === 'string' ? stored : JSON.stringify(stored)]]);
  const localStorage = {
    full: false,
    get length() { return data.size; },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem(k, v) { if (this.full) throw new Error('quota'); data.set(k, String(v)); },
    removeItem: (k) => data.delete(k),
  };
  const page = { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null };
  const ctx = vm.createContext({ document: page, window: {}, navigator: {}, localStorage, setTimeout, clearTimeout, console });
  vm.runInContext(source, ctx);
  ctx.renderAll = () => { ctx.calcCache = null; };
  ctx.load();
  return ctx;
}
const plain = (v) => JSON.parse(JSON.stringify(v)); // objects made inside app.js have their own prototypes
const wallets = (a) => Object.fromEntries(plain(a.walletBalances()).map((w) => [w.wallet, w.balance]));
const day = (n) => { const a = app(); return a.addDaysStr(a.todayStr(), n); };
const spend = (o) => ({ id: 'id-a', type: 'expense', amount: 100, category: 'Groceries', payMethod: 'Cash', date: day(0), ...o });

test('amounts are read the way they are typed', () => {
  const a = app();
  assert.equal(a.parseAmount('₱10,000.50'), 10000.5);
  assert.equal(a.parseSigned('-1,500'), -1500);
  for (const bad of ['', '.', '12.345', 'abc', '1e5']) assert.ok(Number.isNaN(a.parseAmount(bad)), bad);
  assert.equal(a.money(-0.001), '₱0.00');
});

test('dates that do not exist are refused, not changed', () => {
  const a = app();
  assert.equal(a.cleanDate('2026-9-5'), '2026-09-05');
  assert.equal(a.cleanDate('2026-09-05T10:00:00Z'), '2026-09-05');
  assert.equal(a.cleanDate('2024-02-29'), '2024-02-29');
  for (const bad of ['', null, '2025-02-31', '2025-02-29', '2025-13-01', '2025-00-10', '20266-01-01', 'soon']) assert.equal(a.cleanDate(bad), '', String(bad));
});

test('a repeat on day 31 falls on the last day of shorter months', () => {
  const a = app();
  assert.equal(a.nextDue({ day: 31, lastAdded: '2026-01' }).date, '2026-02-28');
  assert.equal(a.nextDue({ day: 31, lastAdded: '2026-12' }).date, '2027-01-31');
});

test('totals: a transfer is not spending, only its fee is, and centavos do not drift', () => {
  const a = app();
  const t = a.financeTotals([{ type: 'income', amount: 0.3 }, { type: 'expense', amount: 0.1 }, { type: 'expense', amount: 0.2 }]);
  assert.equal(a.money(t.balance), '₱0.00');
  assert.equal(a.financeTotals([{ type: 'transfer', amount: 5000, fee: 15 }]).expense, 15);
});

test('wallets: transfers move money, later transactions wait for their day', () => {
  const a = app({ openings: [{ wallet: 'Maya', amount: 1000 }], finance: [
    spend({ id: 'id-1', type: 'transfer', amount: 300, fee: 15, fromWallet: 'Maya', toWallet: 'GCash' }),
    spend({ id: 'id-2', payMethod: 'GCash', amount: 50 }),
    spend({ id: 'id-3', payMethod: 'GCash', amount: 999, date: day(1) }),
  ] });
  assert.deepEqual(wallets(a), { Cash: 0, GCash: 250, Maya: 685 });
  assert.equal(a.txBalance('GCash'), 250);
});

test('wallets from an imported file are known by name', () => {
  const a = app({ finance: [spend({ payMethod: 'BPI' })], recurring: [{ type: 'transfer', amount: 5, fromWallet: 'SeaBank', toWallet: 'Cash' }] });
  assert.deepEqual(plain(a.walletNames()).slice(-3), ['BPI', 'SeaBank', 'Other']);
});

test('the balance carries over from month to month', () => {
  const a = app({ openings: [{ wallet: 'Cash', amount: 500 }], finance: [
    spend({ id: 'id-1', type: 'income', amount: 1000, date: '2026-01-31' }), spend({ id: 'id-2', amount: 250, date: '2026-02-01' }),
  ] });
  assert.deepEqual(plain(a.balanceThrough('2026-01')), { balance: 1500, carried: 500 });
  assert.deepEqual(plain(a.balanceThrough('2026-02')), { balance: 1250, carried: 1500 });
});

test('one damaged record does not hide the others, and the original is kept', () => {
  const raw = JSON.stringify({ finance: [null, spend(), 7, spend({ id: 'id-b', amount: 'x' }), spend({ id: 'id-c', date: '2025-02-31' })] });
  const a = app(raw);
  assert.deepEqual(a.state.finance.map((f) => f.id).join(), 'id-a');
  assert.equal(a.localStorage.getItem(a.DAMAGED_KEY), raw);
  a.load(); // seen again before anything was saved: no second copy
  assert.equal(a.damagedKeys().length, 1);
  a.localStorage.setItem(KEY, '{broken'); a.load(); // another incident never replaces the first copy
  assert.equal(a.damagedKeys().length, 2);
  assert.equal(a.localStorage.getItem(a.DAMAGED_KEY), raw);
});

test('healthy data is not reported as damaged', () => {
  const a = app({ finance: [spend()], budgets: [{ category: 'Groceries', amount: 500 }], openings: [], recurring: [], settings: { theme: 'dark' } });
  assert.equal(a.damagedKeys().length, 0);
  assert.equal(app().damagedKeys().length, 0);
});

test('import says which records it cannot use', () => {
  const r = app().validateImport({ data: { finance: [spend({ description: 'Lunch', date: '2025-02-31' }), spend({ amount: 0 }), spend()] } });
  assert.equal(r.data.finance.length, 1);
  assert.deepEqual(plain(r.skipped), ['Transaction 1: Lunch ₱100.00, no such date: 2025-02-31', 'Transaction 2: Groceries, no valid amount']);
  assert.equal(app().validateImport({ data: { finance: {} } }).ok, false);
});

test('merging a backup you already have changes nothing', () => {
  const a = app({ finance: [spend(), spend({ id: 'id-t', type: 'transfer', amount: 9, fee: 1, fromWallet: 'Maya', toWallet: 'Cash' })] });
  // as the form saves it: other key order, blank wallets, no recurId
  a.state.finance.push({ id: 'id-n', type: 'expense', amount: 5, category: 'Coffee', date: day(0), description: '', payMethod: 'Cash', fee: 0, fromWallet: '', toWallet: '' });
  const file = a.validateImport(plain(a.buildExport())).data;
  const m = a.mergeStates(a.state, file);
  assert.deepEqual([m.added, m.same, m.differ, m.state.finance.length], [0, 3, 0, 3]);
});

test('merge adds what is new and keeps your version of an edited transaction', () => {
  const a = app({ finance: [spend({ amount: 120 })] });
  const m = a.mergeStates(a.state, a.validateImport({ finance: [spend(), spend({ id: 'id-new' })] }).data);
  assert.deepEqual([m.added, m.same, m.differ], [1, 0, 1]);
  assert.equal(m.state.finance[0].amount, 120);
  // ids this app did not make can clash by chance, so a different transaction still comes in
  const b = app({ finance: [spend({ id: '1' })] });
  const n = b.mergeStates(b.state, b.validateImport({ finance: [spend({ id: '1', amount: 7 })] }).data);
  assert.deepEqual([n.added, new Set(n.state.finance.map((f) => f.id)).size], [1, 2]);
});

test('a change that cannot be stored is taken back', () => {
  const a = app({ finance: [spend()], legacy: { habits: [{ name: 'Run' }] } });
  const before = plain(a.state);
  a.localStorage.full = true;
  assert.equal(a.commit(() => { a.state.finance = []; a.state.legacy = null; }), null);
  assert.deepEqual(plain(a.state), before);
  a.localStorage.full = false;
  assert.ok(a.commit(() => { a.state.finance = []; }));
  assert.equal(JSON.parse(a.localStorage.getItem(KEY)).finance.length, 0);
});
