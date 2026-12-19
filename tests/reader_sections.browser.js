(async function () {
  'use strict';
  var results = [];
  var content = document.getElementById('mw-content-text');
  var fixture = '<div class="mw-parser-output"><div class="td2-brand"><div class="td2-brand-top"><div class="td2-brand-bonus-header"><div class="identity">Identity</div><h2><span class="mw-headline" id="bonus">Bonus</span></h2></div><div class="td2-brand-bonuses"><div class="td2-brand-panel td2-brand-pve"><sup id="cite-pve"><a href="#note">[1]</a></sup>PvE</div><div class="td2-brand-panel td2-brand-pvp"><sup id="cite-pvp"><a href="#note">[1]</a></sup>PvP</div></div></div><h2><span class="mw-headline" id="gear">Gear</span><a href="#other" class="edit">Edit</a></h2><div class="grid"><h3 id="child">Child</h3><input value="unchanged"><details><summary>Models</summary>Model</details></div><h2 id="other">Other</h2>Plain text<div>Other body</div></div><div class="td2-brand td2-gear-footer"><h2 id="expertise">Expertise</h2><div class="expertise">Expertise body</div><div class="mw-references-wrap"><ol class="references"><li id="note"><a href="#cite-pvp">Back</a>Note text</li></ol></div></div><div class="td2-navbox"><section class="td2-navbox-panel" data-section="all"><h2>Navigation</h2><div>Navigation body</div></section></div></div>';
  function assert(name, value) { results.push({name: name, pass: !!value}); if (!value) throw new Error(name); }
  function tick() { return new Promise(function (resolve) { setTimeout(resolve, 40); }); }
  function visible(selector) { return !!document.querySelector(selector).getClientRects().length; }
  function modeNotesFixture(modes) {
    // TD2资料记录 emits one panel per group. Cite replaces each references tag inside that panel.
    return '<div class="mw-parser-output"><div class="td2-brand td2-gear-set">' + modes.map(function (mode) {
      return '<div class="td2-brand-panel td2-brand-' + mode.toLowerCase() + '"><sup class="reference" id="cite_ref-' + mode +
        '"><a href="#cite_note-' + mode + '">[1]</a></sup></div>';
    }).join('') + '</div><div class="td2-brand td2-gear-footer"><h2 id="expertise">专精</h2><div>Expertise</div>' +
      modes.map(function (mode) {
        return '<div class="td2-brand-panel td2-brand-' + mode.toLowerCase() + '"><div class="mw-references-wrap"><ol class="references">' +
          '<li id="cite_note-' + mode + '"><a href="#cite_ref-' + mode + '">↑</a>Note ' + mode + '</li></ol></div></div>';
      }).join('<p class="mw-empty-elt"></p>') + '<references></references></div></div>';
  }
  try {
    content.innerHTML = fixture;
    var original = content.textContent;
    var script = document.createElement('script');
    script.src = 'reader.js';
    await new Promise(function (resolve, reject) { script.onload = resolve; script.onerror = reject; document.body.appendChild(script); });
    await tick();
    var headings = content.querySelectorAll('.td2-brand h2.td2-section-heading');
    assert('all five main headings are static', headings.length === 5 &&
      !content.querySelector('.td2-section-toggle, .td2-section-hidden, .td2-brand h2[aria-expanded]') &&
      Array.from(headings).every(function (h) { return !h.querySelector('button') && getComputedStyle(h).cursor !== 'pointer'; }));
    assert('note heading added once without moving references', document.querySelectorAll('#注释').length === 1 && document.querySelector('.mw-references-wrap').previousElementSibling.contains(document.getElementById('注释')) && document.querySelector('.td2-gear-footer').nextElementSibling.matches('.td2-navbox'));
    assert('original text preserved', content.textContent.replace('注释', '') === original);
    headings.forEach(function (h) { h.click(); });
    assert('clicking headings leaves all sections visible', visible('.identity') && visible('.td2-brand-bonuses') &&
      visible('.grid') && visible('.expertise') && visible('.mw-references-wrap'));
    assert('input and independent detail unchanged', document.querySelector('input').value === 'unchanged' && !document.querySelector('details').open);
    assert('plain text stays unwrapped', document.getElementById('other').nextSibling.nodeType === 3 &&
      document.getElementById('other').nextSibling.textContent === 'Plain text');
    document.querySelector('.td2-brand-mode-controls button:last-child').click();
    assert('mode switches independently', !visible('.td2-brand-pve') && visible('.td2-brand-pvp'));
    document.querySelector('#toc a[href="#child"]').click();
    await tick();
    assert('TOC reaches child target', location.hash === '#child' && visible('.grid'));
    document.querySelector('#cite-pvp a').click();
    await tick();
    assert('citation reaches note', location.hash === '#note' && visible('.mw-references-wrap'));
    document.querySelector('.td2-brand-mode-controls button:first-child').click();
    document.querySelector('#note a').click();
    await tick();
    assert('backlink restores correct mode', visible('.td2-brand-pvp') && !visible('.td2-brand-pve'));
    for (var i = 0; i < 5; i++) document._td2BrandSetsRuntime.init(document);
    var duplicate = document.createElement('script'); duplicate.src = 'reader.js';
    await new Promise(function (resolve) { duplicate.onload = resolve; document.body.appendChild(duplicate); });
    assert('reinit keeps static headings and unique notes link', visible('.grid') && !content.querySelector('.td2-section-toggle') &&
      document.querySelectorAll('#toc a[href="#注释"]').length === 1);
    assert('Navbox has independent controller', document.querySelector('.td2-navbox button'));
    var notes = document.getElementById('注释').parentElement;
    var refs = notes.nextElementSibling;
    var skin = document.createElement('div'); skin.id = 'collapse_7'; skin.className = 'collapse';
    refs.before(skin); skin.appendChild(refs);
    var arrow = document.createElement('span'); arrow.className = 'collapse_arrow'; notes.appendChild(arrow);
    notes.setAttribute('href', '#collapse_7'); notes.setAttribute('data-toggle', 'collapse');
    notes.setAttribute('role', 'button'); notes.setAttribute('aria-expanded', 'false'); notes.setAttribute('aria-controls', 'collapse_7');
    await tick();
    assert('no stale mobile button or arrow', !notes.matches('[role=button], [aria-controls], [aria-expanded], [href]') && !notes.querySelector('.collapse_arrow'));
    assert('late mobile collapse removed locally', !notes.hasAttribute('data-toggle') && !document.getElementById('collapse_7') && notes.nextElementSibling === refs);
    content.innerHTML = '<div class="mw-parser-output"><div class="td2-brand"><div class="mw-heading mw-heading2"><h2 id="wrapped">Wrapped</h2></div><p>Body</p><div class="mw-heading mw-heading2"><h2 id="empty">Empty</h2></div></div></div>';
    await tick();
    assert('replacement content initializes with wrapper support', content.querySelector('#wrapped.td2-section-heading') && !content.querySelector('h2 button'));
    assert('no empty notes section', !document.getElementById('注释'));
    assert('replacement removes stale notes TOC link', !document.querySelector('#toc a[href="#注释"]'));
    document.getElementById('wrapped').click();
    location.hash = '#wrapped'; await tick();
    assert('hashchange keeps heading contents visible', visible('.td2-brand p'));
    content.innerHTML = '<div class="mw-parser-output"><h2>Ordinary page</h2><p>Body</p></div>';
    await tick();
    assert('ordinary pages excluded', !content.querySelector('.td2-section-heading'));
    content.innerHTML = '<div data-td2-js-editor><div class="td2-brand"><h2>Editor control</h2><p>Body</p></div></div>';
    await tick();
    assert('editor controls excluded', !content.querySelector('.td2-section-heading'));

    for (var modes of [['PvE'], ['PvE', 'PvP']]) {
      content.innerHTML = modeNotesFixture(modes);
      await tick();
      var modeButtons = document.querySelectorAll('.td2-brand-mode-controls button');
      modeButtons[0].click();
      var heading = content.querySelector('.td2-gear-footer > h2[data-td2-notes-heading]');
      var toc = document.querySelector('#toc [data-td2-notes-link] a');
      assert('one section and TOC link for ' + modes.join('/'), heading && toc &&
        content.querySelectorAll('[data-td2-notes-heading]').length === 1 &&
        document.querySelectorAll('#toc [data-td2-notes-link]').length === 1);
      assert('grouped notes use a static divider', parseFloat(getComputedStyle(heading).borderBottomWidth) > 0 &&
        !heading.querySelector('button'));
      heading.click();
      assert('notes remain visible after heading click', visible('#cite_note-PvE'));
      modeButtons[1].click();
      var dual = modes.length === 2;
      assert('mode switch hides only empty notes', visible('[data-td2-notes-heading]') === dual &&
        visible('#toc [data-td2-notes-link]') === dual);
      if (!dual) modeButtons[0].click();
      toc.click();
      await tick();
      assert('TOC reaches the group and stays in the selected mode', decodeURIComponent(location.hash) === '#注释' &&
        visible(dual ? '#cite_note-PvP' : '#cite_note-PvE') &&
        modeButtons[dual ? 1 : 0].getAttribute('aria-pressed') === 'true');
      if (dual) assert('inactive PvE notes stay hidden', !visible('#cite_note-PvE'));
      for (var run = 0; run < 5; run++) document._td2BrandSetsRuntime.init(document);
      assert('reinitializing grouped notes keeps one heading and TOC link', heading === content.querySelector('[data-td2-notes-heading]') &&
        !heading.querySelector('button') && document.querySelectorAll('#toc [data-td2-notes-link]').length === 1);
      modeButtons[0].click();
      document.querySelector('#cite_ref-PvE a').click();
      await tick();
      assert('citation reaches only the active references', visible('#cite_note-PvE') && (!dual || !visible('#cite_note-PvP')));
    }
    // 原版章节、具名章节和子项分开核对，同时覆盖灰机晚生成的扁平目录。
    for (var weapon of [false, true]) {
      var section = weapon ? '具名武器' : '具名装备';
      var fragment = weapon ? '左边' : 'named-gear_511_keeper';
      var named = weapon ?
        '<h2><span class="mw-headline" id="具名武器">具名武器</span></h2><div class="td2-weapon-named-list">' +
          '<div class="td2-weapon-unit td2-weapon-named"><div class="td2-brand-top"><h3 class="td2-brand-name-zh"><span class="mw-headline" id="左边">左边</span></h3></div>' :
        '<div class="mw-heading2"><h2 id="具名装备">具名装备</h2></div><div class="td2-equipment-grid td2-named-grid">' +
          '<div class="td2-equipment" id="named-gear_511_keeper"><h3 class="td2-equipment-heading-zh">看守人</h3>';
      var base = weapon ?
        '<div class="td2-weapon-unit" id="武器概览"><div class="td2-brand-top"><div class="td2-brand-name-zh">ACS-12</div></div><h2 id="ordinary">武器属性</h2></div>' :
        '<h2 id="ordinary">装备属性</h2><div class="td2-equipment-grid"><div class="td2-equipment-card"><h3 class="td2-equipment-heading-zh">背包</h3></div></div>';
      var list = '<ul><li><a href="#ordinary">属性</a></li><li><a href="#' + encodeURIComponent(section) + '">' + section + '</a>' +
        '<ul><li><a href="#' + fragment + '">详情</a></li></ul></li><li><a href="#named-child">子项</a></li><li><a href="#expert">专精</a></li></ul>';
      var sidebar = document.getElementById('toc');
      var body = '<div class="mw-parser-output"><div class="td2-brand td2-inspector" data-td2-inspector="' + (weapon ? 'weapon' : 'family') + '">' +
        base + named + '<h4 id="named-child">天赋</h4></div></div><h2 id="expert">专精</h2><div>专精正文</div></div></div>';
      sidebar.innerHTML = list;
      content.innerHTML = body.replace(weapon ? 'td2-brand-name-zh' : 'td2-equipment-heading-zh', 'missing');
      await tick();
      assert(section + ' without a usable switcher keeps native TOC', !content.querySelector('.g-tile.named') && sidebar.querySelectorAll('a').length === 5);
      content.innerHTML = body;
      await tick();
      assert(section + ' pruned only after takeover', content.querySelector('.g-tile.named') && sidebar.textContent === '属性专精');
      sidebar.innerHTML = list;
      await tick();
      assert(section + ' async list rebuild', sidebar.textContent === '属性专精');
      sidebar.outerHTML = '<aside id="toc">' + list + '</aside>';
      await tick();
      assert(section + ' async sidebar replacement', document.getElementById('toc').textContent === '属性专精');
      location.hash = '#' + fragment;
      await tick();
      var target = document.getElementById(fragment);
      var namedTab = content.querySelector('.g-tile.named');
      var details = document.getElementById(namedTab.getAttribute('aria-controls'));
      // The weapon heading follows the hero above the tabs. Its details stay in the tabpanel.
      var identity = weapon ? target.closest('.td2-brand-top') : target.closest('[data-td2-inspector-detail]');
      assert(section + ' keeps original anchor and selects the right panel', document.getElementById(section) &&
        decodeURIComponent(namedTab.hash) === '#' + fragment && identity && !identity.hidden &&
        details.contains(document.getElementById('named-child')) && !details.hidden && namedTab.getAttribute('aria-selected') === 'true');
      content.querySelector('.g-tile:not(.named)').click();
      assert(section + ' hides the named identity and panel together', identity.hidden && details.hidden);
      location.hash = '#named-child';
      await tick();
      assert(section + ' child anchors still select the named panel', !identity.hidden && !details.hidden &&
        namedTab.getAttribute('aria-selected') === 'true');
    }
  } catch (error) { results.push({error: error.stack}); }
  document.getElementById('results').textContent = JSON.stringify(results, null, 2);
})();
