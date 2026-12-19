import {el} from './ui-helpers.mjs';
import {teamBonuses} from '../team-effects.mjs';

const family = def => def?.teamAdapter ?? def?.adapter;

// Both calculators use the same per-loadout controls and native talent variants.
export function buildTeamBuffCatalog(talentStatus) {
  const all = [...talentStatus.values()];
  const byAdapter = adapter => all.filter(t => family(t) === adapter);
  const support = key => byAdapter(key)[0].params;

  const groups = [];
  const coyote = byAdapter('coyote')[0];
  if (coyote) {
    const p = coyote.params;
    groups.push({
      key: 'coyote',
      label: '群体本能（土狼面具）',
      recipient: 'player',
      variants: [
        {id: 'near', label: `0–${p[0]}m（+${Math.round(p[2] * 100)}% 暴伤）`, uid: coyote.uid, hitDistanceM: Math.max(1, p[0] - 5)},
        {id: 'mid', label: `${p[0]}–${p[1]}m（+${Math.round(p[3] * 100)}% 暴率 / +${Math.round(p[4] * 100)}% 暴伤）`, uid: coyote.uid, hitDistanceM: (p[0] + p[1]) / 2},
        {id: 'far', label: `${p[1]}m+（+${Math.round(p[5] * 100)}% 暴率）`, uid: coyote.uid, hitDistanceM: p[1] + 5},
      ],
    });
  }

  const future = byAdapter('future')[0];
  const futureChest = byAdapter('futureChest')[0];
  if (future && futureChest) {
    const basePct = Math.round(future.params[0] * 100);
    const chestPct = Math.round((future.params[0] + futureChest.params[2]) * 100);
    groups.push({
      key: 'future',
      label: '地面控制（未来主动权）',
      recipient: 'player',
      variants: [
        {id: 'base', label: `基础 4 件（+${basePct}% 总武伤）`, uid: future.uid, chest: false},
        {id: 'chest', label: `含未来胸甲（+${chestPct}% 总武伤）`, uid: future.uid, chest: true},
      ],
    });
  }

  const opp = byAdapter('opportunistic').sort((a, b) => a.params[0] - b.params[0]);
  if (opp.length) {
    groups.push({
      key: 'opportunistic',
      label: '投机取巧（敌方易伤）',
      recipient: 'target',
      variants: opp.map(d => ({
        id: d.uid,
        label: `${d.name}（+${Math.round(d.params[0] * 100)}% 易伤）`,
        uid: d.uid,
      })),
    });
  }

  const ovw = byAdapter('overwatch').sort((a, b) => a.params[1] - b.params[1]);
  if (ovw.length) {
    groups.push({
      key: 'overwatch',
      label: '掩体掩护',
      recipient: 'player',
      variants: ovw.map(d => ({
        id: d.uid,
        label: `${d.name}（+${Math.round(d.params[1] * 100)}% 总武伤）`,
        uid: d.uid,
      })),
    });
  }

  const vind = byAdapter('vindictive').sort((a, b) => a.params[1] - b.params[1]);
  if (vind.length) {
    groups.push({
      key: 'vindictive',
      label: '报复之心',
      recipient: 'player',
      variants: vind.map(d => ({
        id: d.uid,
        label: `${d.name}（+${Math.round(d.params[1] * 100)}% 暴率/暴伤）`,
        uid: d.uid,
      })),
    });
  }
  const add = (key, label, stat, unit, options) => {
    const def = byAdapter(key)[0];
    if (!def) return;
    const variants = options.map(([id, caption, flags = {}]) => {
      const value = teamBonuses(def, flags, support)[stat];
      return {id, label: caption + '（+' + Math.round(value * 100) + '% ' + unit + '）', uid: def.uid, ...flags};
    });
    groups.push({key, label, recipient: def.teamRecipient, variants});
  };
  add('patriot', '红、白及蓝（真实爱国者）', 'amp', '易伤',
    [['base', '红旗'], ['backpack', '含爱国强化', {backpack: true}]]);
  const bond = byAdapter('bond')[0];
  if (bond) add('bond', '羁绊（信标）', 'criticalDamage', '暴伤', [['on', bond.params[0] + 'm 内']]);
  add('fieldGeneral', '举手之劳（战地将军）', 'outOfCoverDamage', '掩体外',
    [['base', '基础 4 件'], ['chest', '含闪电战', {chest: true}]]);
  const scorpio = byAdapter('scorpio')[0];
  if (scorpio) add('scorpio', '败血休克（天蝎座）', 'amp', '易伤', [['on', scorpio.params[4] + ' 层']]);
  add('weakness', '弱点利用（超载脉冲）', 'amp', '易伤', [['on', '脉冲目标']]);
  add('attackOrder', '攻击指令', 'amp', '易伤', [['on', '标记目标']]);
  add('startling', '惊愕', 'outOfCoverDamage', '掩体外', [['on', '压制后']]);
  add('demolitionist', '爆破专家战术链接', 'outOfCoverDamage', '掩体外', [['on', '启用']]);
  add('sharpshooter', '精准射手战术链接', 'headFlat', '爆头伤害', [['on', '比队友更近']]);
  add('survivalist', '生存专家战术链接', 'amp', '增伤', [['on', '状态异常目标']]);
  const firewall = byAdapter('firewall')[0];
  if (firewall) add('firewall', '烈焰之墙战术链接', 'amp', '增伤', [['on', '敌人在队友 ' + firewall.params[1] + 'm 内']]);
  return groups;
}

function coyoteBand(entry, [near, mid]) {
  const distance = entry.hitDistanceM ?? 0;
  return distance < near ? 'near' : distance <= mid ? 'mid' : 'far';
}

export function teamEntry(group, variant) {
  const source = group.key === 'coyote' ? '队友土狼(' + variant.id + ')' : '队友 · ' + group.label;
  const entry = {source, uid: variant.uid, recipient: group.recipient};
  if (variant.hitDistanceM != null) entry.hitDistanceM = variant.hitDistanceM;
  if (variant.chest) entry.chest = true;
  if (variant.backpack) entry.backpack = true;
  return entry;
}

export function renderTeamPanel({teamPanel, talentStatus, build, onMutate}) {
  const team = build._team ?? [];
  let details = teamPanel.querySelector('details');
  if (!details) {
    details = el('details', {className: 'hud-details'}, el('summary'), el('div', {className: 'details-body'}));
    teamPanel.append(details);
  }
  details.firstElementChild.textContent = '队友增益与敌方减益' + (team.length ? ' · 已启用 ' + team.length + ' 项' : '');
  const groups = buildTeamBuffCatalog(talentStatus);
  const list = el('div', {className: 'team-buff-grid'});
  const update = next => {
    build._team = next;
    onMutate(true);
  };

  for (const group of groups) {
    const row = el('div', {className: 'team-buff-row'});
    const labelWrap = el('div', {className: 'team-buff-label'},
      el('b', {}, group.label),
      group.key === 'coyote'
        ? el('span', {className: 'muted', style: {fontSize: '11px'}}, '同距离与自身不叠加，不同距离可共存')
        : null,
    );

    if (group.key === 'coyote') {
      const inBand = (entry, variant) => {
        const def = talentStatus.get(entry.uid);
        return def?.adapter === 'coyote' && coyoteBand(entry, def.params) === variant.id;
      };
      const bandWrap = el('div', {className: 'row-inline', style: {gap: '8px', flexWrap: 'wrap'}});
      for (const v of group.variants) {
        const isChecked = team.some(e => inBand(e, v));
        const chk = el('input', {
          type: 'checkbox',
          dataset: {teamControl: group.key + '-' + v.id},
          checked: isChecked,
          onChange: () => {
            const next = team.filter(e => !inBand(e, v));
            if (chk.checked) next.push(teamEntry(group, v));
            update(next);
          },
        });
        bandWrap.append(el('label', {className: 'inline-toggle team-coyote-chk'}, chk, v.label));
      }
      row.append(labelWrap, bandWrap);
    } else {
      // Single-select segmented control: 关闭 | variant 1 | variant 2 ... (guarantees zero duplicates)
      const activeEntry = team.find(e => family(talentStatus.get(e.uid)) === group.key);
      const activeVarId = activeEntry && group.variants.find(v =>
        v.uid === activeEntry.uid && !!v.chest === !!activeEntry.chest && !!v.backpack === !!activeEntry.backpack)?.id;
      const others = team.filter(e => family(talentStatus.get(e.uid)) !== group.key);

      const seg = el('div', {className: 'segmented segmented-sm', role: 'group', 'aria-label': group.label},
        el('button', {
          type: 'button',
          className: activeVarId == null ? 'active' : '',
          dataset: {teamControl: group.key + '-off'}, 'aria-pressed': String(activeVarId == null),
          onClick: () => {
            if (activeVarId == null) return;
            update(others);
          },
        }, '关闭'),
        ...group.variants.map(v => el('button', {
          type: 'button',
          className: activeVarId === v.id ? 'active' : '',
          dataset: {teamControl: group.key + '-' + v.id}, 'aria-pressed': String(activeVarId === v.id),
          onClick: () => {
            if (activeVarId === v.id) return;
            update([...others, teamEntry(group, v)]);
          },
        }, v.label)),
      );
      row.append(labelWrap, seg);
    }
    list.append(row);
  }

  details.lastElementChild.replaceChildren(list);
}

export function collectTeamContributions(build, talentStatus, controls = []) {
  const rows = new Map();
  const put = (key, stat, value, source, kind = 'team') => {
    const id = key + '/' + stat;
    if (!rows.has(id) || value > rows.get(id).value)
      rows.set(id, {stat, value, source, _sourceKind: kind});
  };
  for (const {def, control} of controls) {
    if (control.mode === 'off') continue;
    if (def.adapter === 'bond') put('bond', 'criticalDamage', def.params[control.mode === 'max' ? 1 : 2], def.name, 'base');
    if (def.adapter === 'startling' && control.mode === 'max') put('startling', 'outOfCoverDamage', def.params[1], def.name, 'base');
    if (control.mode === 'max' && def.adapter === 'patriot') {
      const pack = controls.find(c => c.def.adapter === 'patriotPack' && c.control.mode !== 'off');
      put('patriot', 'amplifiedDamage', def.params[1] + (pack?.def.params[6] ?? 0), def.name, 'base');
    }
    if (control.mode === 'max' && def.adapter === 'scorpio') put('scorpio', 'amplifiedDamage', def.params[5], def.name, 'base');
  }
  const support = key => [...talentStatus.values()].find(t => family(t) === key).params;
  for (const entry of build._team ?? []) {
    const def = talentStatus.get(entry.uid);
    if (!def) continue;
    const p = def.params;
    if (def.adapter === 'coyote') {
      const [near, mid] = p;
      const band = coyoteBand(entry, p);
      if (band === 'near') {
        put(band, 'criticalDamage', p[2], `队友增益 · 群体本能 (0–${near}m)`);
      } else if (band === 'mid') {
        put(band, 'criticalChance', p[3], `队友增益 · 群体本能 (${near}–${mid}m)`);
        put(band, 'criticalDamage', p[4], `队友增益 · 群体本能 (${near}–${mid}m)`);
      } else {
        put(band, 'criticalChance', p[5], `队友增益 · 群体本能 (${mid}m+)`);
      }
    } else {
      const suffix = entry.chest ? '（含胸甲）' : entry.backpack ? '（含背包）' : '';
      for (const [stat, value] of Object.entries(teamBonuses(def, entry, support)))
        put(family(def), stat === 'amp' ? 'amplifiedDamage' : stat, value, '队友增益 · ' + def.name + suffix);
    }
  }
  return [...rows.values()];
}
