import {el} from './ui-helpers.mjs';

// Both calculators use the same per-loadout controls and native talent variants.
function buildTeamBuffCatalog(talentStatus) {
  const all = [...talentStatus.values()];
  const byAdapter = adapter => all.filter(t => t.adapter === adapter);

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
  return groups;
}

function coyoteBand(entry, [near, mid]) {
  const distance = entry.hitDistanceM ?? 0;
  return distance < near ? 'near' : distance <= mid ? 'mid' : 'far';
}

function teamEntry(group, variant) {
  const source = group.key === 'coyote' ? '队友土狼(' + variant.id + ')' : '队友 · ' + group.label;
  const entry = {source, uid: variant.uid, recipient: group.recipient};
  if (variant.hitDistanceM != null) entry.hitDistanceM = variant.hitDistanceM;
  if (variant.chest) entry.chest = true;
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
      const activeEntry = team.find(e => talentStatus.get(e.uid)?.adapter === group.key);
      const activeVarId = activeEntry && group.variants.find(v =>
        v.uid === activeEntry.uid && !!v.chest === !!activeEntry.chest)?.id;
      const others = team.filter(e => talentStatus.get(e.uid)?.adapter !== group.key);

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

export function collectTeamContributions(build, talentStatus) {
  const out = [];
  const team = build._team;
  if (!team?.length) return out;
  const futureChestDef = [...talentStatus.values()].find(t => t.adapter === 'futureChest');
  for (const entry of team) {
    const def = talentStatus.get(entry.uid);
    if (!def) continue;
    const p = def.params;
    if (def.adapter === 'coyote') {
      const [near, mid] = p;
      const band = coyoteBand(entry, p);
      if (band === 'near') {
        out.push({stat: 'criticalDamage', value: p[2], source: `队友增益 · 群体本能 (0–${near}m)`, _sourceKind: 'team'});
      } else if (band === 'mid') {
        out.push({stat: 'criticalChance', value: p[3], source: `队友增益 · 群体本能 (${near}–${mid}m)`, _sourceKind: 'team'});
        out.push({stat: 'criticalDamage', value: p[4], source: `队友增益 · 群体本能 (${near}–${mid}m)`, _sourceKind: 'team'});
      } else {
        out.push({stat: 'criticalChance', value: p[5], source: `队友增益 · 群体本能 (${mid}m+)`, _sourceKind: 'team'});
      }
    } else if (def.adapter === 'future') {
      const val = p[0] + (entry.chest ? futureChestDef.params[2] : 0);
      out.push({stat: 'gearTalentDamage', value: val, source: `队友增益 · 地面控制${entry.chest ? '（含胸甲）' : ''}`, _sourceKind: 'team'});
    } else if (def.adapter === 'opportunistic') {
      out.push({stat: 'amplifiedDamage', value: p[0], source: `队友增益 · ${def.name}`, _sourceKind: 'team'});
    } else if (def.adapter === 'overwatch') {
      out.push({stat: 'gearTalentDamage', value: p[1], source: `队友增益 · ${def.name}`, _sourceKind: 'team'});
    } else if (def.adapter === 'vindictive') {
      out.push({stat: 'criticalChance', value: p[1], source: `队友增益 · ${def.name}`, _sourceKind: 'team'});
      out.push({stat: 'criticalDamage', value: p[2], source: `队友增益 · ${def.name}`, _sourceKind: 'team'});
    }
  }
  return out;
}
