// The original blueprint and acquisition links remain usable if this enhancement fails to load.
document._td2BrandSetsRuntime.initEquipmentRecipes = function (scope) {
  scope.querySelectorAll('.td2-inspector .td2-source-heading a[href*="#item"]').forEach(link => {
    if (!/^(装备|武器)图纸$/.test(link.textContent.trim())) return;
    const id = new URLSearchParams(link.hash.slice(1).replace(/^item%3D/i, 'item=')).get('item');
    const row = HANDBOOK.items[id];
    const heading = link.closest('.td2-source-heading');
    if (!row?.r?.length || heading.nextElementSibling?.classList.contains('iq-article')) return;
    const panel = document.createElement('div');
    panel.className = 'td2-acquisition-result iq-article';
    for (const uid of row.r) {
      const details = document.createElement('details');
      details.dataset.plan = uid;
      details.innerHTML = '<summary>' + IRecipe.label(uid) + ' · 单件用量</summary>';
      details.addEventListener('toggle', () => {
        if (details.open && !details.querySelector('.iq-bill')) details.insertAdjacentHTML('beforeend', IRecipe.cost(uid, true));
      });
      panel.append(details);
    }
    heading.after(panel);
  });
};
