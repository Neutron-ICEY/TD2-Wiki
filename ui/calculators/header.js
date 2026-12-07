export function calculatorHeader(title, guide, actions) {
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
  const info = document.createElement('a');
  info.className = 'hud-info td2-status-icon';
  info.href = guide;
  info.target = '_blank';
  info.rel = 'noopener';
  info.setAttribute('aria-label', '使用指南');
  group.append(heading, info);
  brand.append(accent, group);
  header.append(brand);
  if (actions) header.append(actions);
  return header;
}
