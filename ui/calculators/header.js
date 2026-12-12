export function calculatorHeader(title, actions) {
  const header = document.createElement('header');
  header.className = 'hud-header';
  const brand = document.createElement('div');
  brand.className = 'hud-brand';
  const accent = document.createElement('span');
  accent.className = 'hud-accent-bar';
  accent.setAttribute('aria-hidden', 'true');
  const group = document.createElement('div');
  group.className = 'hud-title-group';
  const heading = document.createElement('h2');
  heading.textContent = title;
  const version = document.createElement('button');
  version.type = 'button';
  version.className = 'hud-version';
  version.hidden = true;
  group.append(heading, version);
  brand.append(accent, group);
  header.append(brand);
  if (actions) header.append(actions);
  return header;
}

// Use the skin's footnote popover when available. A native title alone would miss touch input.
export function wikiTooltip(node, text, signal) {
  node.setAttribute('aria-label', text);
  const $ = globalThis.jQuery;
  let show;
  if (typeof $?.fn?.popover === 'function') {
    $(node).popover({content: text, placement: 'auto bottom', trigger: 'manual', container: 'body'});
    signal.addEventListener('abort', () => $(node).popover('destroy'), {once: true});
    show = visible => $(node).popover(visible ? 'show' : 'hide');
  } else {
    const hint = document.createElement('span');
    hint.className = 'hud-version-hint';
    hint.setAttribute('role', 'tooltip');
    hint.textContent = text;
    hint.hidden = true;
    node.after(hint);
    show = visible => { hint.hidden = !visible; };
  }
  // A pointer click often follows both hover and focus. Keep the first click open.
  let visible = false, pinned = false;
  function toggle(open) {
    if (!open) pinned = false;
    if (visible === open) return;
    visible = open;
    show(open);
  }
  node.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') toggle(true); }, {signal});
  node.addEventListener('pointerleave', () => { if (!pinned && !node.matches(':focus-visible')) toggle(false); }, {signal});
  node.addEventListener('focus', () => toggle(true), {signal});
  node.addEventListener('click', () => { pinned = !pinned; toggle(pinned); }, {signal});
  node.addEventListener('blur', () => toggle(false), {signal});
  document.addEventListener('pointerdown', e => { if (!node.contains(e.target)) toggle(false); }, {signal});
  document.addEventListener('keydown', e => { if (e.key === 'Escape') toggle(false); }, {signal});
}
