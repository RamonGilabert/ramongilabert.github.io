import assert from 'node:assert/strict';
import { createModalGuard } from '../public/js/fotografia-modal-guard.js';

function fixture() {
  const listeners = new Map(), trace = [];
  const document = {
    activeElement: null,
    addEventListener(type, callback, options) {
      const registered = listeners.get(type) || [];
      registered.push({ callback, capture: typeof options === 'boolean' ? options : !!options?.capture,
        passive: typeof options === 'object' && !!options.passive });
      listeners.set(type, registered);
    },
    removeEventListener(type, callback, options) {
      const capture = typeof options === 'boolean' ? options : !!options?.capture;
      listeners.set(type, (listeners.get(type) || []).filter(entry => entry.callback !== callback || entry.capture !== capture));
    }
  };
  const inside = new Set();
  const dialog = { ownerDocument: document, open: true, contains: element => inside.has(element) };
  inside.add(dialog);
  const stage = { focus(options) {
    assert.deepEqual(options, { preventScroll: true });
    trace.push('focus');
    document.activeElement = stage;
    dispatch('focusin', stage, { cancelable: false });
  } };
  inside.add(stage);
  const close = {}, purchase = {};
  inside.add(close); inside.add(purchase);
  const pageContent = [null, 'false', 'true'].map(initial => {
    let value = initial;
    const element = {
      getAttribute(name) { assert.equal(name, 'aria-hidden'); return value; },
      setAttribute(name, next) {
        assert.equal(name, 'aria-hidden');
        assert.ok(dialog.contains(document.activeElement), 'Focus enters the modal before its previous ancestor is hidden.');
        value = next;
        trace.push('aria:' + next);
      },
      removeAttribute(name) { assert.equal(name, 'aria-hidden'); value = null; trace.push('aria:remove'); }
    };
    Object.defineProperty(element, 'inert', { get: () => false,
      set() { throw new Error('Modal containment must never invalidate inherited inert styles on a gallery subtree.'); } });
    Object.defineProperty(element, 'style', {
      get() { throw new Error('Modal containment must not change gallery paint or geometry.'); },
      set() { throw new Error('Modal containment must not replace gallery styles.'); }
    });
    return element;
  });
  const state = { closing: false };
  document.activeElement = pageContent[0];
  const guard = createModalGuard(dialog, stage, pageContent, () => dialog.open && !state.closing);
  function dispatch(type, target = pageContent[0], overrides = {}) {
    const event = { type, target, cancelable: true, defaultPrevented: false, stopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopImmediatePropagation() { this.stopped = true; }, ...overrides };
    for (const entry of [...(listeners.get(type) || [])]) {
      entry.callback(event);
      if (event.stopped) break;
    }
    return event;
  }
  return { document, dialog, stage, close, purchase, pageContent, guard, dispatch, listeners, trace, state };
}

const blocked = ['pointerdown', 'pointerup', 'click', 'auxclick', 'contextmenu', 'selectstart', 'dragstart', 'touchmove'];
const page = fixture();
page.guard.release();
assert.equal(page.listeners.size, 0, 'There are no document input listeners before a modal is presented.');
page.guard.isolate();
assert.equal(page.trace[0], 'focus');
assert.equal(page.document.activeElement, page.stage);
assert.deepEqual(page.pageContent.map(element => element.getAttribute('aria-hidden')), ['true', 'true', 'true']);
for (const type of blocked) {
  assert.equal(page.listeners.get(type).length, 1);
  assert.equal(page.listeners.get(type)[0].capture, true, 'Outside activation is stopped before gallery target handlers.');
  assert.equal(page.listeners.get(type)[0].passive, false);
  const event = page.dispatch(type);
  assert.equal(event.defaultPrevented, true, type + ' cannot act on a background photograph.');
  assert.equal(event.stopped, true);
  const uncancelable = page.dispatch(type, undefined, { cancelable: false });
  assert.equal(uncancelable.defaultPrevented, false, 'Uncancelable events are not prevented.');
  assert.equal(uncancelable.stopped, true, 'Uncancelable events still cannot reach background listeners.');
}
for (const properties of [{ detail: 0 }, { detail: 0, pointerType: '' }, { detail: 1, pointerType: 'touch' }, { detail: 1, ctrlKey: true }]) {
  const click = page.dispatch('click', undefined, properties);
  assert.equal(click.defaultPrevented, true, 'Keyboard, assistive, modified and pointer activation cannot escape the modal.');
}
for (const target of [page.stage, page.close, page.purchase, page.dialog]) {
  for (const type of [...blocked, 'focusin']) {
    const event = page.dispatch(type, target);
    assert.equal(event.defaultPrevented, false, 'The guard leaves internal ' + type + ' to existing lightbox handlers.');
    assert.equal(event.stopped, false);
  }
}

// Programmatic focus and keyboard navigation cannot leave the active dialog.
page.document.activeElement = page.pageContent[1];
const escaped = page.dispatch('focusin', page.pageContent[1], { cancelable: false });
assert.equal(escaped.stopped, true);
assert.equal(page.document.activeElement, page.stage);
const mutations = page.trace.length;
page.document.activeElement = page.purchase;
page.guard.isolate();
assert.equal(page.document.activeElement, page.purchase, 'Repeated isolation preserves focus already inside the dialog.');
assert.equal(page.trace.length, mutations, 'Repeated isolation cannot replace the original accessibility snapshot.');
for (const type of [...blocked, 'focusin']) assert.equal(page.listeners.get(type).length, 1);

// The state predicate releases input even at the instant dismissal commits;
// release() then removes every listener, including nonpassive touchmove.
page.state.closing = true;
for (const type of [...blocked, 'focusin']) {
  const event = page.dispatch(type);
  assert.equal(event.defaultPrevented, false, 'The closing frame immediately releases ' + type + '.');
  assert.equal(event.stopped, false);
}
page.guard.release();
assert.deepEqual(page.pageContent.map(element => element.getAttribute('aria-hidden')), [null, 'false', 'true'],
  'Release restores absent, explicitly false and pre-hidden accessibility values exactly.');
for (const entries of page.listeners.values()) assert.equal(entries.length, 0);
assert.equal(page.dispatch('touchmove').defaultPrevented, false, 'Native gallery scrolling remains unblocked after release.');
const releasedMutations = page.trace.length;
page.guard.release();
assert.equal(page.trace.length, releasedMutations, 'Releasing twice does not rewrite restored metadata.');

// A later opening starts a fresh snapshot, then a closed dialog is passive even
// if cleanup and its queued close event happen after the next input sample.
page.pageContent[0].setAttribute('aria-hidden', 'false');
page.state.closing = false;
page.guard.isolate();
page.dialog.open = false;
for (const type of blocked) assert.equal(page.dispatch(type).stopped, false);
page.guard.release();
assert.deepEqual(page.pageContent.map(element => element.getAttribute('aria-hidden')), ['false', 'false', 'true']);
for (const entries of page.listeners.values()) assert.equal(entries.length, 0);

console.log('Photography modal guard checks passed: unchanged gallery styles, input containment, focus, accessibility restoration and immediate native scrolling.');
