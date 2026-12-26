const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight', 'Space', 'Enter', 'KeyV', 'KeyN', 'KeyH', 'KeyR', 'KeyM', 'KeyX', 'KeyF', 'KeyP', 'KeyO', 'KeyG', 'KeyL', 'Digit1', 'Digit2', 'Digit3']);
const META_CODES = new Set(['MetaLeft', 'MetaRight', 'Meta']);
const PIXELS_PER_NOTCH = 100, LINE_PIXELS = 16, PAGE_PIXELS = 100;

function finiteOr(value, fallback) { return Number.isFinite(value) ? value : fallback; }
function isMetaRelease(event) { return META_CODES.has(event.code) || event.key === 'Meta'; }

function isTextField(target) {
  if (target == null || (typeof target !== 'object' && typeof target !== 'function')) return false;
  const tag = typeof target.tagName === 'string' ? target.tagName.toLowerCase() : '';
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.isContentEditable) return true;
  if (typeof target.getAttribute === 'function') {
    const editable = target.getAttribute('contenteditable');
    if (editable === 'true' || editable === '') return true;
  }
  if (typeof target.closest === 'function') return target.closest('input, textarea, select, [contenteditable="true"]') != null;
  return false;
}

function isButton(target) {
  if (target == null || (typeof target !== 'object' && typeof target !== 'function')) return false;
  const tag = typeof target.tagName === 'string' ? target.tagName.toLowerCase() : '';
  if (tag === 'button') return true;
  if (typeof target.role === 'string' && target.role.toLowerCase() === 'button') return true;
  if (typeof target.getAttribute === 'function') {
    const role = target.getAttribute('role');
    if (typeof role === 'string' && role.toLowerCase() === 'button') return true;
  }
  if (typeof target.closest === 'function') return target.closest('button, [role="button"]') != null;
  return false;
}

function noop() {}

export function createInput(element) {
  const doc = element && element.ownerDocument ? element.ownerDocument : typeof document !== 'undefined' ? document : null;
  const win = doc && doc.defaultView ? doc.defaultView : typeof window !== 'undefined' ? window : null;

  const keys = new Set(), pressHandlers = new Map();
  let captureEnabled = false, disposed = false, dragging = false;
  let lookX = 0, lookY = 0, wheel = 0;

  function listen(target, type, handler, options) {
    if (target == null || typeof target.addEventListener !== 'function') return;
    if (options) target.addEventListener(type, handler, options); else target.addEventListener(type, handler);
  }
  function unlisten(target, type, handler) {
    if (target != null && typeof target.removeEventListener === 'function') target.removeEventListener(type, handler);
  }

  function anyDown(codes) {
    if (codes == null || !Number.isSafeInteger(codes.length) || codes.length < 0) return false;
    for (let i = 0; i < codes.length; i++) if (keys.has(codes[i])) return true;
    return false;
  }
  function down(code) { return keys.has(code); }
  function axis(negativeCodes, positiveCodes) {
    const negative = anyDown(negativeCodes), positive = anyDown(positiveCodes);
    if (negative === positive) return 0;
    return negative ? -1 : 1;
  }

  function onPress(code, handler) {
    if (disposed || typeof code !== 'string' || typeof handler !== 'function') return noop;
    let handlers = pressHandlers.get(code);
    if (handlers == null) { handlers = new Set(); pressHandlers.set(code, handlers); }
    handlers.add(handler);
    return function unsubscribe() {
      if (pressHandlers.get(code) !== handlers) return;
      handlers.delete(handler);
      if (handlers.size === 0) pressHandlers.delete(code);
    };
  }

  function shouldIgnoreKey(event) {
    if (Boolean(event.metaKey || event.ctrlKey || event.altKey)) return true;
    const targets = [doc && doc.activeElement, event.target, win];
    if (targets.some(isTextField)) return true;
    const activationKey = event.code === 'Enter' || event.code === 'Space';
    return activationKey && targets.some(isButton);
  }

  function onKeyDown(event) {
    if (disposed || event == null || typeof event.code !== 'string') return;
    if (isMetaRelease(event) || shouldIgnoreKey(event)) return;
    const code = event.code;
    if (GAME_KEYS.has(code) && typeof event.preventDefault === 'function') event.preventDefault();
    if (event.repeat) return;
    const wasDown = keys.has(code); keys.add(code);
    if (wasDown) return;
    const handlers = pressHandlers.get(code);
    if (handlers == null) return;
    for (const handler of handlers) handler(event);
  }

  function onKeyUp(event) {
    if (disposed || event == null) return;
    if (isMetaRelease(event)) { keys.clear(); return; }
    if (typeof event.code === 'string') keys.delete(event.code);
  }

  function releaseKeys() { keys.clear(); }
  function forget() { releaseKeys(); dragging = false; }
  function onVisibilityChange() { if (doc && (doc.hidden || doc.visibilityState === 'hidden')) forget(); }
  function isLocked() { return element != null && doc != null && doc.pointerLockElement === element; }

  function addLook(x, y) {
    if (Number.isFinite(x)) lookX += x;
    if (Number.isFinite(y)) lookY += y;
    if (!Number.isFinite(lookX)) lookX = 0;
    if (!Number.isFinite(lookY)) lookY = 0;
  }

  function onMouseDown(event) {
    if (disposed || event == null || isLocked() || dragging || event.ctrlKey) return;
    if (event.button != null && event.button !== 0) return;
    dragging = true;
  }
  function onMouseMove(event) {
    if (disposed || event == null) return;
    if (dragging && event.buttons === 0) {
      dragging = false;
      return;
    }
    if (isLocked() || dragging) addLook(event.movementX, event.movementY);
  }
  function onMouseUp(event) {
    if (disposed || event == null) return;
    dragging = false;
  }
  function onContextMenu(event) {
    if (disposed || event == null) return;
    if (typeof event.preventDefault === 'function') event.preventDefault();
    forget();
  }

  function lock() {
    if (disposed || isLocked()) return;
    if (element == null || typeof element.requestPointerLock !== 'function') return;
    try {
      const result = element.requestPointerLock();
      if (result && typeof result.then === 'function') Promise.resolve(result).catch(() => {});
    } catch {
      // Pointer lock can be refused; dragging remains available.
    }
  }

  function onClick(event) {
    if (disposed || event == null || !captureEnabled || isLocked()) return;
    if (event.button != null && event.button !== 0) return;
    lock();
  }

  function onWheel(event) {
    if (disposed || event == null) return;
    if (typeof event.preventDefault === 'function') event.preventDefault();
    const delta = finiteOr(event.deltaY, 0);
    if (delta === 0) return;
    const scale = event.deltaMode === 1 ? LINE_PIXELS : event.deltaMode === 2 ? PAGE_PIXELS : 1;
    const clamped = Math.max(-1, Math.min(1, delta * scale / PIXELS_PER_NOTCH));
    if (!Number.isFinite(clamped)) return;
    wheel += clamped; if (!Number.isFinite(wheel)) wheel = 0;
  }

  function onGesture(event) {
    if (disposed || event == null) return;
    if (typeof event.preventDefault === 'function') event.preventDefault();
  }

  function takeLook(out) {
    const x = finiteOr(lookX, 0), y = finiteOr(lookY, 0);
    lookX = 0; lookY = 0;
    if (out != null && (typeof out === 'object' || typeof out === 'function')) { out.x = x; out.y = y; }
    return out;
  }
  function takeWheel() { const result = finiteOr(wheel, 0); wheel = 0; return result; }
  function capture(on) { if (!disposed) captureEnabled = Boolean(on); }

  function dispose() {
    if (disposed) return;
    disposed = true;
    unlisten(win, 'keydown', onKeyDown);
    unlisten(win, 'keyup', onKeyUp);
    unlisten(win, 'mousemove', onMouseMove);
    unlisten(win, 'mouseup', onMouseUp);
    unlisten(win, 'blur', forget);
    unlisten(element, 'mousedown', onMouseDown);
    unlisten(element, 'click', onClick);
    unlisten(element, 'contextmenu', onContextMenu);
    unlisten(element, 'wheel', onWheel);
    unlisten(doc, 'visibilitychange', onVisibilityChange);
    unlisten(doc, 'gesturestart', onGesture);
    unlisten(doc, 'gesturechange', onGesture);
    keys.clear(); pressHandlers.clear(); captureEnabled = false; dragging = false;
    lookX = 0; lookY = 0; wheel = 0;
  }

  listen(win, 'keydown', onKeyDown);
  listen(win, 'keyup', onKeyUp);
  listen(win, 'mousemove', onMouseMove);
  listen(win, 'mouseup', onMouseUp);
  listen(win, 'blur', forget);
  listen(element, 'mousedown', onMouseDown);
  listen(element, 'click', onClick);
  listen(element, 'contextmenu', onContextMenu);
  listen(element, 'wheel', onWheel, { passive: false });
  listen(doc, 'visibilitychange', onVisibilityChange);
  listen(doc, 'gesturestart', onGesture, { passive: false });
  listen(doc, 'gesturechange', onGesture, { passive: false });

  return { keys, down, axis, takeLook, takeWheel, onPress, capture, lock, releaseKeys, dispose };
}
