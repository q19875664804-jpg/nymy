import assert from 'node:assert';
import fs from 'node:fs';
import esbuild from 'esbuild';

// Minimal DOM shim so TerminalUI & DeviceManager can be unit-tested cleanly in Node
class FakeEl {
  constructor(tag = 'DIV', id = '') {
    this.tagName = tag.toUpperCase();
    this.id = id;
    this.value = '';
    this.textContent = '';
    this.innerHTML = '';
    this.dataset = {};
    this.style = {};
    this.children = [];
    this.scrollTop = 0;
    this.scrollHeight = 100;
    this.clientHeight = 100;
    this.isContentEditable = false;
    this._listeners = new Map();
    const classes = new Set();
    this.classList = {
      add: (...c) => c.forEach(x => classes.add(x)),
      remove: (...c) => c.forEach(x => classes.delete(x)),
      toggle: (x, force) => {
        if (force === true) classes.add(x);
        else if (force === false) classes.delete(x);
        else if (classes.has(x)) classes.delete(x);
        else classes.add(x);
      },
      contains: x => classes.has(x)
    };
  }
  addEventListener(ev, fn) {
    if (!this._listeners.has(ev)) this._listeners.set(ev, []);
    this._listeners.get(ev).push(fn);
  }
  dispatch(ev, payload = {}) {
    for (const fn of this._listeners.get(ev) || []) fn({ target: this, ...payload });
  }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  contains(node) { return node === this || this.children.includes(node); }
}

const elsById = new Map();
const makeEl = (id, tag = 'DIV') => {
  const e = new FakeEl(tag, id);
  elsById.set(id, e);
  return e;
};
const bodyEl = makeEl('terminal-body', 'DIV');
const backdropEl = makeEl('terminal-backdrop', 'DIV');
const modalRoot = makeEl('modal-root', 'DIV');
const spotPriceInput = makeEl('spot-price', 'INPUT');
spotPriceInput.value = '12.34';
bodyEl.children.push(spotPriceInput);
const spotStockVal = makeEl('spot-stock-val', 'B');
const spotLedgerPanel = makeEl('spot-ledger-panel', 'DIV');
const futStockVal = makeEl('fut-stock-val', 'B');
const futBrakeSlot = makeEl('fut-brake-slot', 'SPAN');
const futLedgerPanel = makeEl('fut-ledger-panel', 'DIV');
const futPriceInput = makeEl('fut-price', 'INPUT');
bodyEl.children.push(futPriceInput);

const rootEl = makeEl('html-root', 'HTML');
const winListeners = new Map();

globalThis.document = {
  activeElement: null,
  documentElement: rootEl,
  getElementById: id => elsById.get(id) || null,
  querySelectorAll: () => [],
  addEventListener: () => {}
};
globalThis.window = {
  innerWidth: 844,
  innerHeight: 390,
  location: { search: '' },
  matchMedia: () => ({ matches: true, addEventListener: () => {} }),
  addEventListener: (ev, fn) => {
    if (!winListeners.has(ev)) winListeners.set(ev, []);
    winListeners.get(ev).push(fn);
  }
};
Object.defineProperty(globalThis, 'navigator', {
  value: { maxTouchPoints: 5, userAgent: 'Mozilla/5.0 iPhone' },
  configurable: true,
  writable: true
});
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

await esbuild.build({
  entryPoints: ['src/client/device.ts', 'src/client/ui-terminal.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outdir: '/tmp/ui-stability-test'
});

const { DeviceManager } = await import('/tmp/ui-stability-test/device.js');
const { TerminalUI } = await import('/tmp/ui-stability-test/ui-terminal.js');

console.log('\nRunning Terminal Input Stability & Keyboard Guard Tests...\n');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  PASS  ${name}`);
}

test('1. DeviceManager ignores soft-keyboard resize when an input is focused', () => {
  const dm = new DeviceManager();
  let changes = 0;
  dm.onChange(() => changes++);
  assert.strictEqual(dm.getState().orientation, 'landscape');

  // Focus an input and simulate mobile soft keyboard shrinking height below width
  globalThis.document.activeElement = spotPriceInput;
  globalThis.window.innerHeight = 900;
  globalThis.window.innerWidth = 400;
  for (const fn of winListeners.get('resize') || []) fn();
  assert.strictEqual(changes, 0, 'Must NOT fire layout change while user is typing in input');
  assert.strictEqual(dm.getState().orientation, 'landscape');

  // Blur input -> resize updates orientation normally
  globalThis.document.activeElement = null;
  for (const fn of winListeners.get('resize') || []) fn();
  assert.strictEqual(changes, 1);
  assert.strictEqual(dm.getState().orientation, 'portrait');
});

test('2. TerminalUI applyLivePatches updates stock/ledger in-place on tab-market without wiping spot-price input', () => {
  const state = {
    cash: 10000,
    time: { totalDaysPassed: 1 },
    warehouse: { items: [{ cropId: 'wheat', quantity: 25, reservedForContract: 0 }] },
    spotLimitOrders: [{ orderId: 'S1', marketId: 'local', productId: 'wheat', side: 'buy', type: 'MARKET', price: null, remaining: 5, quantity: 10 }],
    spotStopOrders: [],
    spotFills: [],
    futures: { positions: [], openOrders: [], stopOrders: [], fills: [], quotes: { wheat: { price: 10 } } }
  };
  const ui = new TerminalUI({
    net: { updateSubscription: () => {}, action: async () => ({}), query: async () => ({ factors: [] }), farmId: 'test' },
    getState: () => state,
    getZone: () => 0,
    setZone: () => {},
    isMobile: () => true
  });
  ui.isOpen = true;
  ui.activeTab = 'tab-market';
  ui.spotProductId = 'wheat';
  ui._renderedTab = 'tab-market';

  let fullRenderCalls = 0;
  const origRender = ui.render.bind(ui);
  ui.render = () => { fullRenderCalls++; origRender(); };

  // User types custom price while focused
  globalThis.document.activeElement = spotPriceInput;
  assert.strictEqual(ui.isEditingInput(), true);
  bodyEl.dispatch('input', { target: spotPriceInput });

  // Heavy delta arrives (warehouse, cash, spotLimitOrders, spotFills)
  state.warehouse.items[0].quantity = 40;
  ui.applyLivePatches({ warehouse: state.warehouse, cash: 9500, spotLimitOrders: state.spotLimitOrders, spotFills: [] });

  assert.strictEqual(fullRenderCalls, 0, 'Must NEVER full-render tab-market during live delta');
  assert.strictEqual(spotPriceInput.value, '12.34', 'User typed input must remain untouched');
  assert.strictEqual(spotStockVal.textContent, '40kg', 'Stock badge must update in-place');
  assert.ok(spotLedgerPanel.innerHTML.includes('市价吃单'), 'Persistent MARKET order must render cleanly');
  assert.strictEqual(ui.spotDraft.price, '12.34', 'Draft must preserve typed price');
});

test('3. TerminalUI defers full re-render on non-market tabs while input is focused and flushes on focusout', async () => {
  const state = {
    cash: 10000,
    finance: { totalRevenue: 0, totalExpense: 0, yesterdayStorageCost: 0 },
    time: { totalDaysPassed: 1 },
    logs: [],
    warehouse: { items: [] }
  };
  const ui = new TerminalUI({
    net: { updateSubscription: () => {}, action: async () => ({}), query: async () => ({}), farmId: 'test' },
    getState: () => state,
    getZone: () => 0,
    setZone: () => {},
    isMobile: () => false
  });
  ui.isOpen = true;
  ui.activeTab = 'tab-finance';
  ui._renderedTab = 'tab-finance';

  let fullRenderCalls = 0;
  ui.render = () => { fullRenderCalls++; };

  globalThis.document.activeElement = futPriceInput;
  ui.applyLivePatches({ cash: 12345, finance: state.finance });
  assert.strictEqual(fullRenderCalls, 0, 'Must defer render while input focused');

  // Blur input -> microtask flushes deferred render
  globalThis.document.activeElement = null;
  bodyEl.dispatch('focusout');
  await Promise.resolve();
  assert.strictEqual(fullRenderCalls, 1, 'Must flush deferred render after focusout');
});

console.log(`\nALL ${passed} TERMINAL INPUT STABILITY TESTS PASSED!`);
fs.rmSync('/tmp/ui-stability-test', { recursive: true, force: true });
