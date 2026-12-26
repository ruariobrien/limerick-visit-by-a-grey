function makeNode(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

export function createSitePanel(element) {
  const doc = element.ownerDocument;
  const card = makeNode(doc, 'section', 'site-card');
  card.id = 'site-card';
  card.setAttribute('role', 'status');
  card.setAttribute('aria-live', 'polite');
  card.setAttribute('aria-hidden', 'true');
  card.hidden = true;
  card.inert = true;

  const close = makeNode(doc, 'button', 'site-close', '×');
  close.id = 'site-close';
  close.type = 'button';
  close.setAttribute('aria-label', 'Close history panel');
  close.tabIndex = -1;
  const date = makeNode(doc, 'p', 'site-date');
  const name = makeNode(doc, 'h2', 'site-name');
  const text = makeNode(doc, 'p', 'site-text');
  const note = makeNode(doc, 'div', 'site-note');
  const noteTitle = makeNode(doc, 'strong', '', 'Alien field note');
  const noteText = makeNode(doc, 'p', 'site-log');
  note.append(noteTitle, noteText);
  const discovery = makeNode(doc, 'p', 'site-discovery');
  discovery.setAttribute('aria-live', 'off');
  const progress = makeNode(doc, 'p', 'site-progress');
  card.append(close, date, name, text, note, discovery, progress);

  const hint = makeNode(doc, 'div', 'site-hint');
  hint.id = 'site-hint';
  hint.setAttribute('role', 'status');
  hint.setAttribute('aria-live', 'polite');
  hint.setAttribute('aria-hidden', 'true');
  hint.hidden = true;
  element.append(card, hint);

  let closeHandler = null;
  let hideTimer = 0;
  let newTimer = 0;
  let shownId = null;
  let shownCount = -1;
  let shownTotal = -1;
  let hintId = null;

  function clearNewTimer() {
    if (newTimer) clearTimeout(newTimer);
    newTimer = 0;
  }

  function show(site, { isNew, count, total }) {
    const visible = !card.hidden && card.classList.contains('is-open');
    const changed = shownId !== site.id || shownCount !== count || shownTotal !== total;
    if (visible && !changed && !isNew) return;

    card.scrollTop = 0;
    clearNewTimer();
    setText(date, site.date);
    setText(name, site.name);
    setText(text, site.text);
    setText(noteText, site.log);
    const allFound = `All ${total} found! Limerick is yours.`;
    setText(progress, `Discovered ${count} of ${total} · X close`);
    if (isNew) {
      setText(discovery, count === total ? allFound : 'New discovery');
      discovery.classList.add('is-new');
      newTimer = setTimeout(() => {
        setText(discovery, count === total ? allFound : '');
        discovery.classList.remove('is-new');
        newTimer = 0;
      }, 3000);
    } else {
      setText(discovery, count === total ? allFound : '');
      discovery.classList.remove('is-new');
    }
    shownId = site.id;
    shownCount = count;
    shownTotal = total;

    clearTimeout(hideTimer);
    hideTimer = 0;
    const wasHidden = card.hidden;
    card.hidden = false;
    card.classList.remove('is-closing');
    card.setAttribute('aria-hidden', 'false');
    card.inert = false;
    close.tabIndex = 0;
    if (wasHidden) void card.offsetWidth;
    card.classList.add('is-open');
  }

  function hide(immediate = false) {
    if (immediate) {
      if (card.hidden) return;
      clearTimeout(hideTimer);
      hideTimer = 0;
      card.hidden = true;
      card.classList.remove('is-open', 'is-closing');
    } else {
      if (card.hidden || card.classList.contains('is-closing')) return;
      card.classList.remove('is-open');
      card.classList.add('is-closing');
      hideTimer = setTimeout(() => {
        card.hidden = true;
        card.classList.remove('is-closing');
        hideTimer = 0;
      }, 250);
    }
    card.setAttribute('aria-hidden', 'true');
    card.inert = true;
    close.tabIndex = -1;
  }

  function showHint(site) {
    const id = site ? site.id : null;
    if (hintId === id && hint.hidden === !site) return;
    hintId = id;
    hint.hidden = !site;
    hint.setAttribute('aria-hidden', site ? 'false' : 'true');
    setText(hint, site ? `E · ${site.name}` : '');
  }

  function onClose(handler) {
    closeHandler = handler;
  }

  close.addEventListener('click', () => {
    close.blur();
    if (closeHandler) closeHandler();
  });

  return { show, hide, showHint, onClose };
}
