(async function () {
  await document.fonts.ready;
  var results = [];
  var original = mw.config.get;
  var weapon = document.querySelector('.td2-weapon-navbox');
  var acs = ['ACS-12', '左边', '摇滚', '印花代理人'];
  var tactical = ['5.11 Tactical', '死亡之握', '看守人', '强力磁铁'];
  var cases = weapon ? [
    ['常规武器/USC .45 ACP', '', ['USC .45 ACP', '阿基里斯']],
    ['常规武器/USC_.45_ACP', '#阿基里斯', ['USC .45 ACP', '阿基里斯']],
    ['常规武器/ACS-12', '', acs],
    ['常规武器/ACS-12', '#武器概览', acs],
    ['常规武器/ACS-12', '#左边', acs],
    [encodeURIComponent('常规武器/ACS-12'), '#different', acs],
    ['常规武器/ACS-12/独立词条', '', []],
    ['左边', '', []]
  ] : [
    ['常规装备/电力', '#named-gear_f58bdd56641c684300036ed657a03b35', ['电力', '拉瓦锡', '亨利', '雪花机']],
    ['常规装备/5.11 Tactical', '', tactical],
    ['常规装备/5.11_Tactical', '#named-gear_511_keeper', tactical],
    ['常规装备/5.11%20Tactical', '#different', tactical],
    ['常规装备/毒蜥守卫队', '', ['毒蜥守卫队', '放轻松', '守夜者', '尖兵', '健壮']],
    [encodeURIComponent('常规装备/毒蜥守卫队'), '#different', ['毒蜥守卫队', '放轻松', '守夜者', '尖兵', '健壮']],
    ['死亡之握', '', []],
    ['常规装备/5.11 Tactical/独立词条', '', []]
  ];
  var initial = location.href;
  for (var item of cases) {
    mw.config.get = function (key) { return key === 'wgPageName' ? item[0] : original.call(mw.config, key); };
    history.replaceState(null, '', location.pathname + item[1]);
    document._td2BrandSetsRuntime.init(document);
    document._td2BrandSetsRuntime.init(document);
    var actual = Array.from(document.querySelectorAll('.td2-navbox-current .td2-navbox-name a')).map(function (a) { return a.textContent; }).sort();
    var marked = Array.from(document.querySelectorAll('.td2-navbox-name a[aria-current="page"]')).map(function (a) { return a.textContent; }).sort();
    results.push({title: item[0], hash: item[1], actual: actual, pass: JSON.stringify(actual) === JSON.stringify(item[2].sort()) &&
      JSON.stringify(marked) === JSON.stringify(actual)});
  }
  mw.config.get = original;
  history.replaceState(null, '', initial);
  document._td2BrandSetsRuntime.init(document);
  var cards = Array.from(document.querySelectorAll('.td2-navbox .td2-navbox-card'));
  results.push({cards: cards.length, pass: cards.length > 0 && cards.every(function (card) {
    return card.querySelectorAll(':scope > .td2-frame-corners').length === 1;
  })});
  document.querySelector('#highlight-results').textContent = JSON.stringify(results);
}());
