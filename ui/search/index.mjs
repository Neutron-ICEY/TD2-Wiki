const normalize = value => value.normalize('NFKC').toLowerCase().replace(/ü/g, 'v').replace(/[^\p{L}\p{N}]/gu, '');
const han = /\p{Script=Han}/u;
const catalogs = new WeakMap();

function fields(index) {
  if (catalogs.has(index)) return catalogs.get(index);
  const labels = new Map();
  function field(label) {
    if (labels.has(label)) return labels.get(label);
    const literal = normalize(label);
    const syllables = index.readings[label]?.split(' ') ?? [];
    let i = 0;
    const chars = [...literal];
    const sounds = chars.map(c => han.test(c) ? syllables[i++] : c);
    const row = {literal, full: sounds.join(''), initials: sounds.map(s => s[0]).join(''), chars, sounds};
    labels.set(label, row);
    return row;
  }
  const rows = new Map(Object.entries(index.aliases).map(([key, aliases]) => [key, aliases.map(field)]));
  catalogs.set(index, rows);
  return rows;
}

// Each step consumes one original character, one syllable or one initial. Start at any
// character boundary, keeping only the distinct query offsets for the next step.
function mixedMatch(q, row) {
  let offsets = [];
  for (let i = 0; i < row.chars.length; ++i) {
    const next = new Set();
    for (const pos of [0, ...offsets]) {
      for (const token of [row.chars[i], row.sounds[i], row.sounds[i][0]]) {
        if (q.startsWith(token, pos)) {
          if (pos + token.length === q.length) return true;
          next.add(pos + token.length);
        }
      }
    }
    offsets = next;
  }
  return false;
}

function score(q, row) {
  if (q === row.literal) return 0;
  if (row.literal.startsWith(q)) return 1;
  if (row.literal.includes(q)) return 2;
  if (q === row.full || q === row.initials) return 3;
  if (row.full.startsWith(q) || row.initials.startsWith(q)) return 4;
  if (row.full.includes(q) || row.initials.includes(q)) return 5;
  return han.test(q) && mixedMatch(q, row) ? 6 : Infinity;
}

/** Preserve caller order for ties and empty queries. Each record supplies its stable uid. */
export function searchRows(index, rows, query) {
  const q = normalize(query);
  if (!q) return rows;
  const byUid = fields(index);
  return rows.map(row => ({row, rank: Math.min(...(byUid.get(row.uid) ?? []).map(field => score(q, field)))}))
    .filter(hit => Number.isFinite(hit.rank)).sort((a,b) => a.rank - b.rank).map(hit => hit.row);
}
