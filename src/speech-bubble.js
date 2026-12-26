import { Vector3 } from 'three';

const MAX_DISTANCE = 25;
const HEAD_OFFSET = 0.25;

export function createSpeechBubble() {
  const element = document.createElement('div');
  element.className = 'speech-bubble';
  element.setAttribute('role', 'status');
  element.setAttribute('aria-live', 'polite');
  element.hidden = true;
  document.body.appendChild(element);
  const panel = document.getElementById('site-card');
  const compass = document.getElementById('compass');
  const vector = new Vector3();
  let lineActive = false, lineId = null, lineText = null;
  let width = 0, height = 0, tailX = -1;
  let viewWidth = 0, viewHeight = 0, margin = 12;
  let rightLimit = 0, topLimit = 0, bottomLimit = 0;
  let panelVisible = null, compassVisible = null;

  function refresh() {
    viewWidth = Math.max(1, window.innerWidth);
    viewHeight = Math.max(1, window.innerHeight);
    const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
    margin = Number.isFinite(rootSize) ? rootSize * 0.75 : 12;
    const panelNow = panel !== null && !panel.hidden;
    const compassNow = compass !== null && !compass.hidden;
    rightLimit = viewWidth - margin;
    bottomLimit = viewHeight - margin;
    if (panelNow) {
      const rect = panel.getBoundingClientRect();
      const style = getComputedStyle(panel);
      const rightSide = rect.left >= viewWidth * 0.5 && rect.right >= viewWidth * 0.75;
      const bottomSide = rect.bottom >= viewHeight * 0.5 &&
        rect.left <= viewWidth * 0.25 && rect.right >= viewWidth * 0.75;
      if (rightSide) {
        const right = parseFloat(style.right);
        const left = Number.isFinite(right) ? viewWidth - right - panel.offsetWidth : rect.left;
        rightLimit = Math.min(rightLimit, left);
      } else if (bottomSide) {
        const bottom = parseFloat(style.bottom);
        const top = Number.isFinite(bottom) ? viewHeight - bottom - panel.offsetHeight : rect.top;
        bottomLimit = Math.min(bottomLimit, top);
      }
    }
    const compassBottom = compassNow ? compass.getBoundingClientRect().bottom : 0;
    topLimit = Math.max(margin, compassBottom + margin);
    width = height = 0;
    panelVisible = panelNow;
    compassVisible = compassNow;
  }

  function measure() {
    width = element.offsetWidth;
    height = element.offsetHeight;
  }

  function show(restart = false) {
    const wasHidden = element.hidden;
    element.hidden = false;
    if (restart || wasHidden) {
      element.classList.remove('is-visible');
      void element.offsetWidth;
      element.classList.add('is-visible');
    }
  }

  if (panel !== null) {
    panel.addEventListener('transitionend', refresh);
    panel.addEventListener('transitioncancel', refresh);
  }
  window.addEventListener('resize', refresh);
  refresh();

  function reset() {
    lineActive = false;
    lineId = lineText = null;
    tailX = -1;
    element.hidden = true;
  }

  function update(dt, person, text, camera, visible) {
    const panelNow = panel !== null && !panel.hidden;
    const compassNow = compass !== null && !compass.hidden;
    if (viewWidth !== window.innerWidth || viewHeight !== window.innerHeight ||
        panelVisible !== panelNow || compassVisible !== compassNow) refresh();
    if (person === null || text === null) {
      lineActive = false;
      lineId = lineText = null;
      element.hidden = true;
      return;
    }
    if (!visible) {
      element.hidden = true;
      return;
    }
    if (!lineActive || lineId !== person.id || lineText !== text) {
      element.textContent = text;
      lineActive = true;
      lineId = person.id;
      lineText = text;
      tailX = -1;
      show(true);
      measure();
    } else show();
    if (width === 0 || height === 0) measure();

    camera.updateMatrixWorld();
    const distance = Math.hypot(person.x - camera.position.x,
      person.y + person.headHeight - camera.position.y, person.z - camera.position.z);
    vector.set(person.x, person.y + person.headHeight + HEAD_OFFSET, person.z);
    vector.applyMatrix4(camera.matrixWorldInverse);
    if (distance > MAX_DISTANCE || vector.z >= -camera.near) {
      element.hidden = true;
      return;
    }
    vector.applyMatrix4(camera.projectionMatrix);
    const x = (vector.x * 0.5 + 0.5) * viewWidth;
    const y = (-vector.y * 0.5 + 0.5) * viewHeight;
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      element.hidden = true;
      return;
    }
    const leftLimit = Math.ceil(margin);
    const right = Math.floor(rightLimit - width);
    const top = Math.ceil(topLimit);
    const bottom = Math.floor(bottomLimit - height);
    if (right < leftLimit || bottom < top) {
      element.hidden = true;
      return;
    }
    const left = Math.min(Math.max(Math.round(x - width / 2), leftLimit), right);
    const bubbleTop = Math.min(Math.max(Math.round(y - height), top), bottom);
    element.style.transform = `translate(${left}px, ${bubbleTop}px)`;
    const nextTail = Math.max(0, Math.min(width, Math.round(x - left)));
    if (nextTail !== tailX) {
      element.style.setProperty('--tail-x', `${nextTail}px`);
      tailX = nextTail;
    }
    element.hidden = false;
  }

  return {
    element,
    update,
    reset,
    // The part of the window that is free of the compass and the history panel.
    get room() {
      return { left: Math.ceil(margin), top: Math.ceil(topLimit), right: rightLimit, bottom: bottomLimit };
    }
  };
}
