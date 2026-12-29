import {el, WEAPON_SLOT_NAMES} from './ui-helpers.mjs';
import {encodeNativeLoadout, inspectLoadout} from './loadout-transfer.mjs';
import {limitHint} from './comparison.mjs';
import {supportsThirdParty} from './compatibility.mjs';

export function placementButtons(full, accept) {
  return el('div', {className: 'row-inline placement-actions'},
    el('button', {type: 'button', className: 'hud-btn hud-btn-sm', disabled: full, title: full ? limitHint : undefined,
      onClick: () => accept('add')}, '+ 加入对比'),
    el('button', {type: 'button', className: 'hud-btn hud-btn-sm', onClick: () => accept('replace')}, '替换当前配装'));
}

export function renderExport(body, build) {
  const json = JSON.stringify(encodeNativeLoadout(build), null, 2);
  const area = el('textarea', {className: 'transfer-json', value: json, readOnly: true, 'aria-label': 'Wiki 单配装 JSON'});
  const status = el('span', {className: 'muted', role: 'status'});
  body.append(area, el('div', {className: 'row-inline'},
    el('button', {type: 'button', className: 'hud-btn hud-btn-primary', onClick: () => {
      const url = URL.createObjectURL(new Blob([json], {type: 'application/json;charset=utf-8'}));
      const filename = build.id.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 120) || '配装';
      const link = el('a', {href: url, download: filename + '.json'});
      body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }}, '下载 JSON'),
    el('button', {type: 'button', className: 'hud-btn', onClick: async () => {
      try { await navigator.clipboard.writeText(json); status.textContent = '已复制'; }
      catch { area.focus(); area.select(); status.textContent = '已选中 JSON，可复制'; }
    }}, '复制 JSON'), status));
}

function diagnosticSummary(result) {
  const d = result.diagnostics;
  const parts = [];
  if (d?.ambiguous.length) parts.push('歧义留空 ' + d.ambiguous.length + ' 项');
  if (d?.unmapped.length) parts.push(d.unmapped.length === 1 && d.unmapped[0].path === 'gear.chest'
    ? d.unmapped[0].reason : '未映射 ' + d.unmapped.length + ' 项');
  const active = d?.warnings.find(w => w.path === 'active');
  const adjusted = d?.warnings.filter(w => w.reason === '按词条步进调整').length;
  if (adjusted) parts.push('按词条步进调整 ' + adjusted + ' 项');
  for (const warning of d?.warnings ?? []) {
    if (warning.path.endsWith('.expertise') && warning.value?.effective === 0) parts.push(warning.reason);
  }
  if (active) parts.push('计算武器 · ' + (WEAPON_SLOT_NAMES[active.value] ?? active.value));
  if (result.draft) parts.push('拒算草稿 · ' + result.reason);
  return parts.join('，');
}

export function renderImport(body, {catalog, armorPicker, validate, full, apply}) {
  const status = el('div', {className: 'transfer-status', role: 'status'});
  const options = el('div', {className: 'transfer-choice'});
  const preview = el('div', {className: 'transfer-preview'});
  let generation = 0;
  function clear() {
    generation++;
    status.textContent = '';
    options.replaceChildren();
    preview.replaceChildren();
  }
  const text = el('textarea', {className: 'transfer-json', placeholder: supportsThirdParty ? '粘贴单配装 JSON 或 Builds.json' : '粘贴 Wiki 单配装 JSON',
    'aria-label': '配装 JSON', onInput: clear});
  function showSelected(source, index) {
    preview.replaceChildren();
    try {
      const result = source.select(index);
      const build = result.build ?? result.draft;
      const summary = diagnosticSummary(result);
      preview.append(el('b', {}, build.id), summary ? el('p', {className: 'transfer-summary'}, summary) : '');
      if (result.diagnostics) {
        const {ambiguous, unmapped, warnings} = result.diagnostics;
        if (ambiguous.length + unmapped.length + warnings.length) {
          const entries = [...ambiguous, ...unmapped, ...warnings];
          preview.append(el('details', {className: 'hud-details'}, el('summary', {}, '转换明细'),
            el('ul', {}, ...entries.map(e => el('li', {}, e.path + ' · ' + e.reason +
              (e.value == null ? '' : ' · ' + (typeof e.value === 'object' ? JSON.stringify(e.value) : e.value)))))));
        }
      }
      if (!build.weapons[build.active ?? 'primary']) return;
      if (full) preview.append(el('span', {className: 'muted'}, limitHint));
      preview.append(placementButtons(full, action => apply(build, action, summary)));
    } catch (error) { status.textContent = error.message; }
  }
  async function inspect(contents) {
    clear();
    const current = generation;
    try {
      const source = await inspectLoadout(contents, {catalog, armorPicker, validate});
      if (generation !== current || !body.contains(preview)) return;
      status.textContent = source.format;
      if (source.choices.length === 1) { showSelected(source, 0); return; }
      const list = el('select', {'aria-label': '文件内的配装',
        onChange: () => { status.textContent = source.format; showSelected(source, Number(list.value)); }},
        el('option', {value: '', disabled: true, selected: true}, '选择要导入的一套配装'),
        ...source.choices.map(c => el('option', {value: String(c.index)}, c.name || '配装 ' + (c.index + 1))));
      options.append(list);
    } catch (error) { if (generation === current) status.textContent = error.message; }
  }
  const input = el('input', {type: 'file', accept: '.json,application/json', 'aria-label': '选择配装 JSON 文件',
    onChange: async () => {
      clear();
      const file = input.files[0], current = generation;
      if (!file) return;
      try {
        const contents = await file.text();
        if (generation !== current) return;
        text.value = contents;
        await inspect(contents);
      } catch { if (generation === current) status.textContent = '无法读取文件'; }
      finally { input.value = ''; }
    }});
  body.append(input, text, el('div', {className: 'row-inline'},
    el('button', {type: 'button', className: 'hud-btn hud-btn-primary', onClick: () => inspect(text.value)}, '读取 JSON'), status), options, preview);
}
