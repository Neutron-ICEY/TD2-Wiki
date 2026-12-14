import {el} from './ui-helpers.mjs';

const ROLE_DEFS = [
  {role: 'None', label: '一般', cls: 'npc-role-red'},
  {role: 'Veteran', label: '老练', cls: 'npc-role-purple'},
  {role: 'Elite', label: '精英', cls: 'npc-role-gold'},
  {role: 'Named', label: '具名', cls: 'npc-role-named'},
];

export const difficulties = [[1, '一般'], [2, '困难'], [3, '挑战'], [4, '英雄'], [6, '大师'], [5, '传奇']];

export function roleName(role) {
  return ROLE_DEFS.find(r => r.role === role)?.label ?? role;
}

export function availableRole({validRoles}, role) {
  if (validRoles.includes(role)) return role;
  return validRoles.includes('Elite') ? 'Elite' : validRoles[0];
}

export function roleButtons(summary, target, change) {
  return el('div', {className: 'segmented segmented-sm npc-role-seg', role: 'group', 'aria-label': '老练度'},
    ...ROLE_DEFS.map(({role, label, cls}) => {
      const valid = summary.validRoles.includes(role);
      const named = target.difficulty === 5 && role === 'Named' && target.archetype !== 'hunter';
      const active = target.role === role;
      return el('button', {
        type: 'button', disabled: !valid, dataset: {npcRole: role},
        title: valid ? (named ? '白牙标准具名' : label) : named
          ? summary.name + '缺少可核实的白牙标准具名原型' : summary.name + '无此老练度',
        'aria-pressed': String(active), className: cls + (active ? ' active' : ''),
        onClick: () => { if (valid && !active) change(role); },
      }, label);
    }));
}
