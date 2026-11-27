// Tiny DOM helpers (no framework). All text goes through text nodes, so remote question text can never inject HTML.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  const add = (kid) => {
    if (kid === null || kid === undefined || kid === false) return;
    if (Array.isArray(kid)) kid.forEach(add);
    else el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  };
  kids.forEach(add);
  return el;
}

/** Create an element from a trusted, static HTML/SVG snippet (never used with remote data). */
export function staticHtml(markup) {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild;
}

export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }

/**
 * Position the spacecraft in the free area around `avoidEl` (the main content column).
 * Wide screens: left or right of the column. Narrow screens: between `topEl` and the column.
 */
export function placeShip(scene, avoidEl, topEl = null) {
  const iw = window.innerWidth, ih = window.innerHeight, p = scene.px;
  const col = avoidEl.getBoundingClientRect();
  const shipH = (s) => 44 * s * p, shipW = (s) => 33 * s * p;
  const fits = (s, w, hgt) => shipW(s) + 16 <= w && shipH(s) + 24 <= hgt;
  const left = col.left, right = iw - col.right;
  if (Math.max(left, right) >= 150 && iw / ih > 1.05) {
    const w = Math.max(left, right);
    const s = fits(2, w, ih * 0.8) ? 2 : 1;
    scene.setShipScale(s);
    scene.setAnchorCss(left >= right ? left / 2 : col.right + right / 2, ih * 0.52);
    return;
  }
  const topEdge = topEl ? topEl.getBoundingClientRect().bottom : 0;
  const free = col.top - topEdge;
  const s = fits(2, iw, free) ? 2 : 1;
  scene.setShipScale(s);
  // never let the ship slide under the HUD, even if the content column is tall
  scene.setAnchorCss(iw / 2, Math.max(topEdge + free / 2, topEdge + shipH(s) / 2 + 6));
}
