/* 全站地图（Module:TD2地图）。底图与点位都以米计，scale 是每米的像素数，left、top 是底图左上角在画面里的位置。
   状态写在地址的 # 之后：#region=dc&layer=comms,main&id=UID&past=1。各项都可以省略，layer 也可以写大类的名称（collectibles、missions、landmarks、events、bounties）、all 或 none；
   不写时是默认的图层：收藏品关闭，其余打开。
   也接受旧写法 #dc 与 #point-UID。 */
(function () {
  'use strict';
  var reader = document._td2BrandSetsRuntime;
  if (!reader || reader.initMap) return;

  function make(parent, tag, name, text, attrs) {
    var node = document.createElement(tag);
    if (name) node.className = name;
    if (text) node.textContent = text;
    Object.keys(attrs || {}).forEach(function (key) { node.setAttribute(key, attrs[key]); });
    if (tag === 'button') node.type = 'button';
    parent.append(node);
    return node;
  }
  function on(node, action) {
    node.addEventListener('click', action);
    return node;
  }

  // 地址里的状态。不认识的 # 返回 null。
  function read(hash) {
    var text = hash.slice(1);
    try { text = decodeURIComponent(text); } catch (error) { return null; }
    if (/^\w+[.]3D/.test(text)) text = text.replace(/[.]3D/g, '=').replace(/[.]26/g, '&').replace(/[.]2C/g, ',');  // MediaWiki 的旧式锚点编码
    if (text.indexOf('=') < 0) return /^point-/.test(text) ? {id: text.slice(6)} : text ? {region: text} : null;
    var fields = new URLSearchParams(text);
    return {region: fields.get('region'), layers: fields.has('layer') ? fields.get('layer').split(',') : null, id: fields.get('id'), past: fields.get('past') === '1'};
  }

  function mount(root, life) {
    reader.mountPicker(root, life);
    var GAP = 44, EDGE = 72;  // 点位合并的距离；展开一组点位时四周留出的空白，都以像素计
    var view = root.querySelector('.sd-view'), panel = root.querySelector('.pg-layers'), links = Array.from(root.querySelectorAll('.sd-rail a[href]'));
    var calm = matchMedia('(prefers-reduced-motion: reduce)');
    var region = null, past = false, lent = null, chosen = null, pile = null, scale = 1, left = 0, top = 0, home = true, frame = 0, groups = [], drawn = '', aimed = null, timer = 0, clock = 0;

    var originalPanel = panel.cloneNode(true);
    var box = document.createElement('div');
    box.className = 'pg-map';
    box.tabIndex = 0;
    box.setAttribute('role', 'group');
    var plane = make(box, 'div', 'pg-plane'), names = make(box, 'div', 'pg-names', '', {'aria-hidden': 'true'}), marks = make(box, 'div', 'pg-marks'), card = make(box, 'div', 'pg-spot-card');
    var zoom = make(box, 'div', 'pg-zoom'), zoomIn, zoomOut, zoomFit;
    zoomIn = on(make(zoom, 'button', 'pg-in', '', {'aria-label': '放大'}), function () { zoomBy(2); });
    zoomOut = on(make(zoom, 'button', 'pg-out', '', {'aria-label': '缩小'}), function () { zoomBy(.5); });
    zoomFit = on(make(zoom, 'button', 'pg-fit', '', {'aria-label': '显示全图'}), function () { show(whole()); });
    card.hidden = true;
    view.before(box);

    /* ---- 图层 ---- */

    // 大类与细类。每个细类可以单独开关，“全部”与大类的名称开关整组，每一行左侧是同一种方块：
    // 实心是打开，半格是部分打开，空框是关闭（样式按 aria-pressed 画）。
    function headline(text) {
      var head = document.createElement('button');
      head.type = 'button';
      head.className = 'pg-layer-name';
      make(head, 'span', '', text);
      return head;
    }
    var layers = {}, order = [], folders = Array.from(panel.querySelectorAll('.pg-layer-group'), function (block) {
      var folder = {rows: [], block: block, title: block.querySelector('.pg-layer-name')};
      folder.head = on(headline(folder.title.textContent), function () { choose(folder.rows, !every(folder.rows)); });
      folder.title.after(folder.head);
      folder.rows = Array.from(block.querySelectorAll('.pg-layer'), function (label) {
        var button = document.createElement('button'), row = {id: label.dataset.layer, name: label.textContent.trim(), group: block.dataset.group, folder: folder.title.textContent, cluster: block.hasAttribute('data-cluster'), small: block.hasAttribute('data-small'), off: block.hasAttribute('data-off'), detailed: label.hasAttribute('data-detailed'), start: Number(label.dataset.start) || 0, finish: Number(label.dataset.finish) || Infinity, on: true, spots: []};
        button.type = 'button';
        button.className = 'pg-layer';
        button.append.apply(button, label.childNodes);
        row.count = make(button, 'span', 'pg-count');
        row.icon = button.querySelector('img');
        row.button = on(button, function () { choose([row], !row.on); });
        label.replaceWith(button);
        layers[row.id] = row;
        order.push(row);
        return row;
      });
      return folder;
    });
    var master = on(headline('全部'), function () { choose(order, !every(order)); }), total = make(master, 'span', 'pg-count');
    master.classList.add('pg-layer-all');
    panel.prepend(master);
    // 已经结束的活动平时不显示。有结束的内容时才有这个开关。
    var bygone = on(make(panel, 'button', 'pg-layer pg-bygone', '显示已结束的活动'), function () {
      past = !past;
      if (past) order.forEach(function (row) { if (ended(row)) row.on = true; });
      filter();
      save();
    });
    // 窄屏的图层清单平时收起。
    var bar = document.createElement('div'), key = make(bar, 'button', 'pg-layers-key', '图层', {'aria-expanded': 'false'}), sum = make(bar, 'span', 'pg-total');
    bar.className = 'pg-map-bar';
    panel.before(bar);
    life.cleanup(function () {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      box.remove();
      bar.remove();
      panel.replaceWith(originalPanel);
      root.removeAttribute('data-sd-ready');
      root.removeAttribute('data-pointer');
    });
    function unfold(open) {
      panel.toggleAttribute('data-open', open);
      key.setAttribute('aria-expanded', String(open));
    }
    on(key, function () { unfold(!panel.hasAttribute('data-open')); });

    // 限时的图层与点位在开始之前不出现，结束之后隐去，时间由读者的时钟决定，页面不必重新生成。
    function ended(row) { return row.finish <= clock; }
    function live(row) { return row.start <= clock && (past || !ended(row)); }
    // 当前区域没有点位的图层不列出。大类与“全部”开关的仍是整组，换到别的区域时一致。
    function listed(row) { return live(row) && row.here > 0; }
    function every(rows) { return rows.every(function (row) { return row.on || !listed(row); }); }
    function shown() { return region.spots.filter(function (spot) { return spot.layer.on && live(spot.layer) && live(spot); }); }

    function choose(rows, state) {
      lent = null;
      rows.forEach(function (row) { if (live(row)) row.on = state; });
      filter();
      save();
    }
    function press(button, state) { button.setAttribute('aria-pressed', String(state)); }
    // 只列出一个细类时，大类只写名称，不重复挂开关。返回是否显示开关。
    function sway(button, rows) {
      var lit = rows.filter(function (row) { return row.on; }).length;
      press(button, lit && lit < rows.length ? 'mixed' : !!lit);
      button.hidden = rows.length < 2;
      return !button.hidden;
    }
    // 图层或时间变化之后，重新数点位并重画。
    function filter() {
      if (chosen && !(chosen.layer.on && live(chosen.layer) && live(chosen))) close();
      if (pile) close();
      order.forEach(function (row) { row.here = region.spots.filter(function (spot) { return spot.layer === row && live(spot); }).length; });
      folders.forEach(function (folder) {
        var rows = folder.rows.filter(listed);
        folder.block.hidden = !rows.length;
        folder.title.hidden = sway(folder.head, rows);
        folder.rows.forEach(function (row) {
          row.button.hidden = !listed(row);
          row.button.toggleAttribute('data-ended', ended(row));
          row.count.textContent = row.here;
          press(row.button, row.on);
        });
      });
      var now = shown().length, all = order.filter(listed);
      sway(master, all);
      total.textContent = all.reduce(function (sum, row) { return sum + row.here; }, 0);
      sum.textContent = now + ' 处';
      bygone.hidden = !order.some(ended) && !points.some(ended);
      press(bygone, past);
      region.levels = {};
      drawn = '';
      render();
    }

    /* ---- 区域 ---- */

    function load(section) {
      var link = section.querySelector('.pg-base a[href]:not(.new)');
      var at = function (node) { return {node: node, x: Number(node.dataset.x), y: Number(node.dataset.y)}; };
      var found = {section: section, id: section.id, name: section.querySelector('h3').textContent, width: Number(section.dataset.width), height: Number(section.dataset.height),
        url: link && link.href, districts: Array.from(section.querySelectorAll('.pg-district'), at), levels: {}};
      found.spots = Array.from(section.querySelectorAll('.pg-spot'), function (node) {
        var spot = at(node);
        spot.region = found;
        spot.id = node.id.slice(6);
        spot.layer = layers[node.dataset.layer];
        spot.start = Number(node.dataset.start) || 0;
        spot.finish = Number(node.dataset.finish) || Infinity;
        spot.name = node.querySelector('h4').textContent;
        spot.icon = node.querySelector('.pg-own img') || spot.layer.icon;
        return spot;
      });
      return found;
    }
    var regions = Array.from(root.querySelectorAll('.sd-section'), load);
    var points = regions.reduce(function (list, row) { return list.concat(row.spots); }, []);

    // 底图用到时才载入，载入过的保留。
    function enter(next) {
      if (region === next) return;
      close();
      aim(null);
      if (lent) order.forEach(function (row, i) { row.on = lent[i]; });
      lent = null;
      region = next;
      box.setAttribute('aria-label', region.name + '地图');
      links.forEach(function (link) {
        if (link.hash === '#' + region.id) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      });
      if (!region.plane) {
        region.plane = [];
        if (region.url) {
          var image = new Image();
          image.alt = '';
          image.draggable = false;
          image.decoding = 'async';
          image.className = 'pg-base';
          image.addEventListener('load', function () { image.setAttribute('data-ready', ''); });
          image.src = region.url;
          region.plane.push(image);
        }
        if (region.districts.length) {
          var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          svg.setAttribute('viewBox', '0 0 ' + region.width + ' ' + region.height);
          region.districts.forEach(function (district) {
            var shape = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
            shape.setAttribute('points', district.node.dataset.outline);
            shape.toggleAttribute('data-dark', district.node.hasAttribute('data-dark'));
            district.shape = shape;
            svg.append(shape);
          });
          region.plane.push(svg);
        }
      }
      plane.style.width = region.width + 'px';
      plane.style.height = region.height + 'px';
      plane.replaceChildren.apply(plane, region.plane);
      names.replaceChildren();
      region.districts.forEach(function (district) { district.title = make(names, 'span', '', district.node.textContent); });
      root.dispatchEvent(new CustomEvent('td2-section', {detail: {section: region.section}}));
    }
    // 搜索到的分区描出轮廓。
    function aim(district) {
      if (aimed) [aimed.shape, aimed.title].forEach(function (node) { node.removeAttribute('data-aim'); });
      aimed = district;
      if (aimed) [aimed.shape, aimed.title].forEach(function (node) { node.setAttribute('data-aim', ''); });
    }
    // 所选图层在这个区域没有点位时全部显示，不留一张空图。离开这个区域时恢复原来的选择。
    function fill() {
      if (!shown().length && order.some(function (row) { return row.on; })) {
        lent = order.map(function (row) { return row.on; });
        order.forEach(function (row) { row.on = true; });
      }
      filter();
    }
    function settle() {
      fill();
      home = true;
      place(fitted());
    }

    /* ---- 取景 ---- */

    function least() { return Math.min(box.clientWidth / region.width, box.clientHeight / region.height); }
    function most() { return Math.max(1.8, least() * 3); }
    function around(x, y, size) { return {scale: size, left: box.clientWidth / 2 - x * size, top: box.clientHeight / 2 - y * size}; }
    function whole() { return around(region.width / 2, region.height / 2, least()); }
    function bounds(spots) {
      var x = spots.map(function (spot) { return spot.x; }), y = spots.map(function (spot) { return spot.y; });
      return {west: Math.min.apply(null, x), east: Math.max.apply(null, x), north: Math.min.apply(null, y), south: Math.max.apply(null, y)};
    }
    // 一组点位的外接矩形居中，四周留白，不超过最大倍率。
    function fit(spots, limit) {
      var b = bounds(spots), edge = Math.min(EDGE, box.clientWidth / 6);
      return around((b.west + b.east) / 2, (b.north + b.south) / 2, Math.min((box.clientWidth - edge * 2) / Math.max(b.east - b.west, 1), (box.clientHeight - edge * 2) / Math.max(b.south - b.north, 1), limit));
    }
    function fitted() {
      var spots = shown();
      if (!spots.length) return whole();
      var at = fit(spots, least() * 1.6);
      if (box.clientWidth < 600) {  // 窄屏铺满画面，放不下全部点位时对准最密集的一片
        var b = bounds(spots), size = Math.max(at.scale, box.clientWidth / region.width, box.clientHeight / region.height);
        var wide = (box.clientWidth - 40) / size, high = (box.clientHeight - 40) / size, best = 0, middle = null;
        if (b.east - b.west > wide || b.south - b.north > high) spots.forEach(function (one) {
          var n = spots.filter(function (other) { return Math.abs(one.x - other.x) < wide / 2 && Math.abs(one.y - other.y) < high / 2; }).length;
          if (n > best) { best = n; middle = one; }
        });
        return middle ? around(middle.x, middle.y, size) : around((b.west + b.east) / 2, (b.north + b.south) / 2, size);
      }
      return at;
    }
    function near(spot) {
      var size = Math.max(scale, least()), end = most(), few = spot.layer.cluster ? mates(spot, end).length : 0;
      while (few && size < end && mates(spot, size).length > few) size *= Math.SQRT2;
      return around(spot.x, spot.y, Math.min(Math.max(size, Math.min(least() * 3, .8)), end));
    }

    // 底图比画面大时不露出边缘，比画面小时居中，横竖各算各的。窄屏的卡片盖住画面底部时，底图可以上移到卡片的上沿。
    function hold(at) {
      var size = Math.min(Math.max(at.scale, least()), most()), low = box.clientHeight - (box.clientWidth < 600 && !card.hidden ? card.offsetHeight : 0);
      if (size !== at.scale) {  // 缩放到头时，画面中心不动
        at = around((box.clientWidth / 2 - at.left) / at.scale, (box.clientHeight / 2 - at.top) / at.scale, size);
      }
      function rest(room, length, value) { return length <= room ? (room - length) / 2 : Math.min(0, Math.max(room - length, value)); }
      var a = rest(low, region.height * size, at.top), b = rest(box.clientHeight, region.height * size, at.top);
      return {scale: size, left: rest(box.clientWidth, region.width * size, at.left), top: Math.min(Math.max(a, b), Math.max(Math.min(a, b), at.top))};
    }
    function place(at) {
      cancelAnimationFrame(frame);
      at = hold(at);
      scale = at.scale;
      left = at.left;
      top = at.top;
      render();
    }
    // 按缩放的比例匀速推近，位置随之移动。
    function show(at) {
      var from = {scale: scale, left: left, top: top}, to = hold(at), start = performance.now(), ratio = to.scale / from.scale;
      home = false;
      if (calm.matches) { place(to); return; }
      cancelAnimationFrame(frame);
      (function step(now) {
        var t = Math.min(Math.max(now - start, 0) / 320, 1), eased = 1 - Math.pow(1 - t, 3), size = from.scale * Math.pow(ratio, eased);
        var part = Math.abs(ratio - 1) < .001 ? eased : (size - from.scale) / (to.scale - from.scale);
        scale = size;
        left = from.left + (to.left - from.left) * part;
        top = from.top + (to.top - from.top) * part;
        render();
        if (t < 1) frame = requestAnimationFrame(step);
      })(start);
    }
    function zoomAt(factor, x, y) {
      var size = Math.min(Math.max(scale * factor, least()), most()), part = size / scale;
      home = false;
      return {scale: size, left: x - (x - left) * part, top: y - (y - top) * part};
    }
    function zoomBy(factor) { show(zoomAt(factor, box.clientWidth / 2, box.clientHeight / 2)); }

    /* ---- 点位 ---- */

    // 挨得太近的点位合成一个数字。按每半级缩放合并一次，平移和小幅缩放时点位不会来回跳动。
    function level(size) { return Math.round(Math.log2(size) * 2) / 2; }
    function cluster(spots, size) {
      var reach = GAP / Math.pow(2, level(size)), found = [];
      spots.forEach(function (spot) {
        var best = null, least = reach;
        found.forEach(function (group) {
          var gap = Math.hypot(group.x - spot.x, group.y - spot.y);
          if (gap < least) { best = group; least = gap; }
        });
        if (!best) found.push(best = {spots: [], x: 0, y: 0});
        best.x = (best.x * best.spots.length + spot.x) / (best.spots.length + 1);
        best.y = (best.y * best.spots.length + spot.y) / (best.spots.length + 1);
        best.spots.push(spot);
      });
      return found;
    }
    function canCluster(spot) { return spot.layer.cluster; }
    // 只合并明确启用聚合的大类。地标画在最下面，数字让开旁边的图标，单个点位都在原位。
    function grouped(size) {
      var spots = shown(), unit = Math.pow(2, level(size));
      var singles = spots.filter(function (spot) { return !canCluster(spot); }).sort(function (a, b) { return b.layer.small - a.layer.small; }).map(function (spot) { return {spots: [spot], x: spot.x, y: spot.y}; });
      var rest = cluster(spots.filter(canCluster), size);
      // 从原位起一圈圈向外找第一处空位，都不够宽时取最宽的一处。
      if (singles.length) rest.forEach(function (group) {
        if (group.spots.length < 2) return;
        var others = singles.concat(rest).filter(function (other) { return other !== group && Math.hypot(group.x - other.x, group.y - other.y) * unit < 80; }), best = null, room = -Infinity;
        for (var ring = 0; ring <= 40 && room < 0; ring += 4) for (var turn = 0; turn < (ring ? 16 : 1) && room < 0; turn++) {
          var x = group.x + Math.sin(turn * Math.PI / 8) * ring / unit, y = group.y + Math.cos(turn * Math.PI / 8) * ring / unit;
          var free = Math.min.apply(null, others.map(function (other) {
            var layer = other.spots[0].layer, want = other.spots.length > 1 ? 37 : layer.detailed ? 32 : layer.small ? 29 : 34;
            return Math.hypot(x - other.x, y - other.y) * unit - want;
          }).concat(0));
          if (free > room) { room = free; best = {x: x, y: y}; }
        }
        group.x = best.x;
        group.y = best.y;
      });
      return singles.concat(rest);
    }
    function mates(spot, size) { return cluster(shown().filter(canCluster), size).find(function (group) { return group.spots.indexOf(spot) >= 0; }).spots; }

    // 点数字：外接矩形一步放进画面。放到最大也分不开，或画面已经是这个取景，就列出这一处的全部条目。
    function open(group) {
      var to = hold(fit(group.spots, most()));
      if (cluster(group.spots, most()).length === 1 || to.scale < scale * 1.01) { list(group); return; }
      close();
      show(to);
    }
    // 数字里有哪些类别：“通信 ×2 · 工艺品 ×1”。重名的细类（限时活动与悬赏的“极光”）写大类的名称。
    function kinds(spots) {
      return order.map(function (row) {
        var n = spots.filter(function (spot) { return spot.layer === row; }).length;
        return n && (order.some(function (other) { return other !== row && other.name === row.name; }) ? row.folder : row.name) + ' ×' + n;
      }).filter(Boolean).join(' · ');
    }
    // 名称提示放在点位上方，靠近画面边缘时向内移，上方放不下时放在下方。
    function lean(event) {
      var button = event.target.closest('button'), tip = button && button.querySelector('.pg-mark-name');
      if (!tip) return;
      tip.style.removeProperty('--lean');
      tip.removeAttribute('data-under');
      var edge = box.getBoundingClientRect(), at = tip.getBoundingClientRect();
      if (!at.width) return;
      tip.toggleAttribute('data-under', at.top < edge.top + 4);
      tip.style.setProperty('--lean', Math.round(Math.max(edge.left + 8 - at.left, 0) + Math.min(edge.right - 8 - at.right, 0)) + 'px');
    }
    marks.addEventListener('pointerover', lean);
    marks.addEventListener('focusin', lean);
    function mark(group) {
      var button = document.createElement('button'), one = group.spots.length === 1 && group.spots[0];
      button.type = 'button';
      if (one) {
        button.append(one.icon.cloneNode());
        button.toggleAttribute('data-small', one.layer.small);
        button.toggleAttribute('data-detailed', one.layer.detailed);
        button.toggleAttribute('data-ended', ended(one.layer) || ended(one));
        make(button, 'span', 'pg-mark-name', one.name);
      } else {
        button.className = 'pg-many';
        button.textContent = group.spots.length;
        make(button, 'span', 'pg-mark-name', kinds(group.spots));
        button.setAttribute('aria-label', group.spots.length + ' 处：' + kinds(group.spots));
      }
      group.button = on(button, function () { if (one) pick(one); else open(group); });
      return button;
    }
    function render() {
      var key = level(scale), now = region.id + key;
      plane.style.transform = 'translate(' + left + 'px,' + top + 'px) scale(' + scale + ')';
      plane.style.setProperty('--hair', 1 / scale + 'px');
      if (now !== drawn) {
        drawn = now;
        groups = region.levels[key] = region.levels[key] || grouped(scale);
        marks.replaceChildren.apply(marks, groups.map(function (group) { return group.button || mark(group); }));
      }
      groups.forEach(function (group) {
        var x = left + group.x * scale, y = top + group.y * scale;
        group.button.style.transform = 'translate(' + x + 'px,' + y + 'px)';
        group.button.style.visibility = x < -20 || y < -20 || x > box.clientWidth + 20 || y > box.clientHeight + 20 ? 'hidden' : '';  // 画面外的不接收焦点
        group.button.toggleAttribute('data-on', !!chosen && group.spots.indexOf(chosen) >= 0 || !!pile && group.spots.indexOf(pile.spots[0]) >= 0);
      });
      names.style.fontSize = Math.min(Math.max(32 * Math.sqrt(scale), 10), 24) + 'px';
      region.districts.forEach(function (district, i) {
        names.children[i].style.transform = 'translate(' + (left + district.x * scale) + 'px,' + (top + district.y * scale) + 'px)';
      });
      zoomIn.disabled = scale > most() * .999;
      zoomOut.disabled = zoomFit.disabled = scale < least() * 1.001;
      box.toggleAttribute('data-still', scale < least() * 1.001);
      if (chosen || pile) beside(chosen || pile);
    }

    /* ---- 卡片与选择浮层 ---- */

    // 放在点位上方，放不下时放在下方；窄屏固定在画面底部。
    function beside(at) {
      if (box.clientWidth < 600) { card.style.transform = ''; return; }
      var x = left + at.x * scale, y = top + at.y * scale, high = card.offsetHeight, wide = card.offsetWidth, above = y - high - 26;
      x = Math.min(Math.max(x - wide / 2, 12), box.clientWidth - wide - 12);
      y = Math.min(Math.max(above < 12 ? y + 26 : above, 12), box.clientHeight - high - 12);
      card.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
    }
    function close() {
      if (!chosen && !pile) return;
      chosen = pile = null;
      card.hidden = true;
      if (box.clientWidth < 600) place({scale: scale, left: left, top: top}); else render();  // 窄屏的底图可能上移过
    }
    function leave() {
      close();
      save();
      box.focus({preventScroll: true});
    }
    function present(at) {
      card.hidden = false;
      card.scrollTop = 0;
      on(make(card, 'button', 'pg-close', '', {'aria-label': '关闭'}), leave);
      // 点位被窄屏的卡片盖住时，把画面往上移。
      var low = top + at.y * scale - (box.clientHeight - card.offsetHeight - 40);
      if (box.clientWidth < 600 && low > 0) { home = false; place({scale: scale, left: left, top: top - low}); } else render();
    }
    function pick(spot) {
      chosen = spot;
      pile = null;
      card.classList.remove('pg-pile');
      card.replaceChildren.apply(card, Array.from(spot.node.childNodes, function (node) { return node.cloneNode(true); }));
      card.querySelector('h4').hidden = false;  // 搜索时没有命中的名称带 hidden
      if (ended(spot.layer) || ended(spot)) make(card.querySelector('.pg-when') || card, 'span', 'pg-over', '已结束');
      present(spot);
      save();
    }
    // 重叠的点位列成一份清单，每行是图标、名称与类别。
    function list(group) {
      chosen = null;
      pile = group;
      card.classList.add('pg-pile');
      card.replaceChildren();
      make(card, 'p', 'pg-kind', '这里有 ' + group.spots.length + ' 项');
      var rows = make(card, 'ul', 'pg-choices');
      group.spots.forEach(function (spot) {
        var row = on(make(make(rows, 'li'), 'button', 'pg-choice'), function () {
          pick(spot);
          card.querySelector('h4 a, .pg-close').focus({preventScroll: true});
        });
        row.append(spot.icon.cloneNode());
        make(row, 'span', 'pg-choice-name', spot.name);
        make(row, 'span', 'pg-choice-kind', spot.node.querySelector('.pg-kind').textContent);
      });
      present(group);
      save();
      rows.querySelector('button').focus({preventScroll: true});
    }

    /* ---- 地址 ---- */

    function address() {
      var there = order.filter(live), text = '#region=' + region.id, was = chosen ? null : lent;  // 临时补上的图层不写进地址
      var lit = there.filter(function (row) { return was ? was[order.indexOf(row)] : row.on; });
      if (lit.length === there.length) text += '&layer=all';
      else if (there.some(function (row) { return row.off === (lit.indexOf(row) >= 0); })) text += '&layer=' + (lit.map(function (row) { return row.id; }).join(',') || 'none');
      if (chosen) text += '&id=' + chosen.id;
      return past ? text + '&past=1' : text;
    }
    function save(entry) {
      var text = address();
      if (location.hash !== text) history[entry ? 'pushState' : 'replaceState'](history.state, '', text);
    }
    // 按地址打开。只写了图层时到这些图层点位最多的区域；指名要看的内容已经结束时，把已结束的一起显示。
    function follow(first) {
      var want = read(location.hash) || {}, id = want.id && want.id.toUpperCase();
      var spot = id && points.find(function (row) { return row.id === id && row.start <= clock && row.layer.start <= clock; });  // 还没开始的不透露
      var full = !!want.layers && want.layers.indexOf('all') >= 0, rows = want.layers && !full && order.filter(function (row) { return row.start <= clock && (want.layers.indexOf(row.id) >= 0 || want.layers.indexOf(row.group) >= 0); });
      var none = want.layers && want.layers.join() === 'none', named = regions.find(function (row) { return row.id === want.region; });
      if (!first && location.hash && !spot && !rows && !named && !full) return;
      past = !!want.past || !!spot && (ended(spot.layer) || ended(spot)) || !!rows && rows.length > 0 && rows.every(ended);
      order.forEach(function (row) { row.on = none ? false : rows && rows.length ? rows.indexOf(row) >= 0 : full || !row.off; });
      lent = null;
      if (spot) spot.layer.on = true;
      var peak = 0, best = named || regions[0];
      if (!named && rows) regions.forEach(function (row) {
        var n = row.spots.filter(function (one) { return rows.indexOf(one.layer) >= 0; }).length;
        if (n > peak) { peak = n; best = row; }
      });
      enter(spot ? spot.region : best);
      if (none) { filter(); home = true; place(fitted()); } else settle();
      if (location.hash) save();  // 写成同一种格式
      if (!spot) return;
      place(near(spot));
      home = false;
      pick(spot);
      requestAnimationFrame(function () { if (!life.signal.aborted) box.scrollIntoView({block: 'start'}); });
    }
    links.forEach(function (link) {
      life.on(link, 'click', function (event) {
        if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        var next = regions.find(function (row) { return row.id === link.hash.slice(1); });
        if (!next) return;
        event.preventDefault();
        if (next === region) return;
        enter(next);
        settle();
        save(true);
      });
    });
    life.on(window, 'popstate', function () { follow(false); });

    /* ---- 搜索 ---- */

    function outline(row) {
      var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), corners = row.corners;
      var b = bounds(corners.reduce(function (all, shape) { return all.concat(shape); }, [])), size = Math.max(b.east - b.west, b.south - b.north);
      svg.setAttribute('viewBox', [(b.west + b.east - size) / 2, (b.north + b.south - size) / 2, size, size].join(' '));
      corners.forEach(function (shape) {
        var node = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        node.setAttribute('points', shape.map(function (at) { return at.x + ',' + at.y; }).join(' '));
        svg.append(node);
      });
      return svg;
    }
    // 可以搜索的内容，区域与行政区在前，点位在后。图标是轮廓或图层的图标。
    var places = [];
    regions.forEach(function (row) {
      var b = [{x: 0, y: 0}, {x: row.width, y: 0}, {x: row.width, y: row.height}, {x: 0, y: row.height}];
      row.districts.forEach(function (district) {
        district.corners = [district.node.dataset.outline.split(' ').map(function (pair) { var at = pair.split(','); return {x: Number(at[0]), y: Number(at[1])}; })];
      });
      row.corners = row.districts.length ? row.districts.map(function (district) { return district.corners[0]; }) : [b];
      places.push({node: row.section.querySelector('h3'), name: row.name, kind: '区域', icon: function () { return outline(row); }, go: function () { travel(row); settle(); save(true); }});
      row.districts.forEach(function (district) {
        places.push({node: district.node, name: district.node.textContent, kind: '行政区 · ' + row.name, icon: function () { return outline(district); }, go: function () {
          var same = travel(row);
          fill();
          aim(district);
          (same ? show : place)(fit(district.corners[0], most()));
          home = false;
          save(true);
        }});
      });
    });
    points.forEach(function (spot) {
      places.push({node: spot.node.querySelector('h4'), name: spot.name, kind: spot.node.querySelector('.pg-kind').textContent + ' · ' + spot.region.name, spot: spot, icon: function () { return spot.icon.cloneNode(); }, go: function () {
        var same = travel(spot.region);
        spot.layer.on = true;
        filter();
        save(true);
        (same && box.clientWidth >= 600 ? show : place)(near(spot));
        home = false;
        pick(spot);
      }});
    });
    // 换到搜索结果所在的区域。返回是否就在当前区域，这时移动画面，不直接切换。
    function travel(next) {
      var same = next === region;
      close();
      aim(null);
      enter(next);
      return same;
    }

    // 搜索框与匹配（名称、拼音）来自 Reader 的查询内核，它给没有命中的名称写上 hidden，再改写计数。
    // 在页头搜索框下面列出命中的地点。
    function mountSearch(bar, search) {
      var status = root.querySelector('.td2-query-status'), menu = document.createElement('div'), at = -1, hits = [];
      menu.className = 'pg-found';
      menu.id = 'pg-found';
      menu.hidden = true;
      menu.setAttribute('role', 'listbox');
      menu.setAttribute('aria-label', search.getAttribute('aria-label'));
      search.placeholder = '地点名称 · 拼音或首字母';
      bar.append(menu);
      [['role', 'combobox'], ['aria-autocomplete', 'list'], ['aria-controls', menu.id], ['aria-expanded', 'false'], ['autocomplete', 'off']].forEach(function (pair) { search.setAttribute(pair[0], pair[1]); });
      function fold() {
        menu.hidden = true;
        search.setAttribute('aria-expanded', 'false');
        search.removeAttribute('aria-activedescendant');
      }
      function move(to) {
        if (hits[at]) menu.children[at].removeAttribute('aria-selected');
        at = to;
        menu.children[at].setAttribute('aria-selected', 'true');
        menu.children[at].scrollIntoView({block: 'nearest'});
        search.setAttribute('aria-activedescendant', menu.children[at].id);
      }
      function visit(place, pointer) {
        fold();
        root.toggleAttribute('data-pointer', pointer);
        place.go();
        (card.hidden ? box : card.querySelector('h4 a, .pg-close')).focus({preventScroll: true});
        box.scrollIntoView({block: 'nearest'});
      }
      // 当前区域的点位排在前面。还没开始与已经结束的不列出。
      function unfoldMenu() {
        if (!search.value.trim()) { fold(); return; }
        hits = places.filter(function (place) { return !place.node.hidden && (!place.spot || live(place.spot.layer) && live(place.spot)); });
        hits = [function (place) { return !place.spot; }, function (place) { return place.spot && place.spot.region === region; }, function (place) { return place.spot && place.spot.region !== region; }]
          .reduce(function (list, test) { return list.concat(hits.filter(test)); }, []);
        menu.replaceChildren.apply(menu, hits.map(function (place, i) {
          var row = document.createElement('div');
          row.className = 'pg-choice';
          row.id = 'pg-found-' + i;
          row.setAttribute('role', 'option');
          row.append(place.icon());
          make(row, 'span', 'pg-choice-name', place.name);
          make(row, 'span', 'pg-choice-kind', place.kind);
          return on(row, function () { visit(place, true); });
        }));
        if (!hits.length) make(menu, 'p', '', root.querySelector('.td2-query-empty').textContent);
        menu.hidden = false;
        menu.scrollTop = 0;
        search.setAttribute('aria-expanded', 'true');
        at = -1;
        if (hits.length) move(0);
      }
      life.changes(function () { if (document.activeElement === search) unfoldMenu(); }).observe(status, {childList: true});
      life.on(search, 'focus', unfoldMenu);
      life.on(search, 'blur', fold);
      menu.addEventListener('mousedown', function (event) { event.preventDefault(); });  // 点选时焦点留在搜索框里
      life.on(search, 'keydown', function (event) {
        if (menu.hidden || event.isComposing) return;
        if (event.key === 'Escape') fold();
        else if (event.key === 'Enter' && hits[at]) visit(hits[at], false);
        else if (/^Arrow(Up|Down)$/.test(event.key) && hits.length) move((at + (event.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length);
        else return;
        event.preventDefault();
      });
      life.cleanup(function () {
        fold();
        menu.remove();
        ['role', 'aria-autocomplete', 'aria-controls', 'aria-expanded', 'autocomplete'].forEach(function (name) { search.removeAttribute(name); });
      });
      return menu;
    }
    reader.topicSearch(root, life, mountSearch);

    /* ---- 时间 ---- */

    // 到下一次开始或结束时再算一次，页面一直开着也会按时更换。
    function tick() {
      // 只同步当前视图的地址。前进或后退途中，地址可能已经指向下一条历史记录。
      var sync = region && location.hash === address();
      clock = Math.floor(Date.now() / 1000);
      var next = order.concat(points).reduce(function (soon, row) {
        return Math.min(soon, row.start > clock ? row.start : row.finish > clock ? row.finish : Infinity);
      }, Infinity);
      clearTimeout(timer);
      if (next < Infinity) timer = setTimeout(tick, Math.min(2147483647, Math.max(1000, next * 1000 - Date.now())));
      if (region) filter();
      if (sync) save();
    }

    /* ---- 指针与键盘 ---- */

    // 滚轮缩放。正在滚动页面时经过地图不缩放，地图缩放到头也不滚动页面。
    var scrolled = 0, pointers = new Map(), moved = false, last = null;
    life.on(window, 'scroll', function () { scrolled = performance.now(); }, {passive: true});
    box.addEventListener('wheel', function (event) {
      if (event.target.closest('.pg-spot-card') || performance.now() - scrolled < 250 && !event.ctrlKey) return;
      var edge = box.getBoundingClientRect(), turn = event.deltaY * (event.deltaMode ? 33 : 1) / (event.ctrlKey ? 100 : 320);
      event.preventDefault();
      place(zoomAt(Math.pow(2, -Math.max(-1, Math.min(1, turn))), event.clientX - edge.left, event.clientY - edge.top));
    }, {passive: false});
    // 拖动平移，两指缩放。拖动之后松开不算点击。移动与松开在整个窗口上听，移得再快、在画面外松手都接得上。
    function middle() {
      var edge = box.getBoundingClientRect(), all = Array.from(pointers.values()), n = all.length;
      return {x: all.reduce(function (sum, p) { return sum + p.x; }, 0) / n - edge.left, y: all.reduce(function (sum, p) { return sum + p.y; }, 0) / n - edge.top,
        gap: n > 1 ? Math.hypot(all[0].x - all[1].x, all[0].y - all[1].y) : 0};
    }
    box.addEventListener('pointerdown', function (event) {
      if (event.button || event.target.closest('.pg-spot-card, .pg-zoom')) return;
      if (!pointers.size) moved = false;
      pointers.set(event.pointerId, {x: event.clientX, y: event.clientY, from: [event.clientX, event.clientY]});
      last = middle();
    });
    // 按下时不选中文字，已经选中的取消。选中由 mousedown 触发，焦点也在这时移动，所以要自己给。
    box.addEventListener('mousedown', function (event) {
      if (event.button || event.target.closest('.pg-spot-card, .pg-zoom')) return;
      event.preventDefault();
      getSelection().removeAllRanges();
      box.focus({preventScroll: true});
    });
    life.on(window, 'pointermove', function (event) {
      var pointer = pointers.get(event.pointerId);
      if (!pointer) return;
      if (!event.buttons) { lift(event); return; }  // 松手没有收到，例如在浏览器窗口外
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      if (!moved) {
        if (pointers.size < 2 && Math.hypot(pointer.x - pointer.from[0], pointer.y - pointer.from[1]) < 5) return;
        moved = true;
        box.setAttribute('data-drag', '');
        pointers.forEach(function (_, id) { box.setPointerCapture(id); });
      }
      var now = middle(), at = now.gap && last.gap ? zoomAt(now.gap / last.gap, last.x, last.y) : {scale: scale, left: left, top: top};
      home = false;
      place({scale: at.scale, left: at.left + now.x - last.x, top: at.top + now.y - last.y});
      last = now;
    });
    function lift(event) {
      if (!pointers.delete(event.pointerId)) return;
      if (pointers.size) last = middle();
      else box.removeAttribute('data-drag');
    }
    life.on(window, 'pointerup', lift);
    life.on(window, 'pointercancel', lift);
    box.addEventListener('click', function (event) {
      if (moved && event.detail) { event.preventDefault(); event.stopPropagation(); moved = false; }
    }, true);
    box.addEventListener('click', function (event) {
      unfold(false);
      if (event.target.closest('button, .pg-spot-card')) return;
      aim(null);
      if (chosen || pile) { close(); save(); }
    });
    box.addEventListener('dblclick', function (event) {
      if (event.target.closest('button, .pg-spot-card')) return;
      var edge = box.getBoundingClientRect();
      show(zoomAt(2, event.clientX - edge.left, event.clientY - edge.top));
    });
    box.addEventListener('keydown', function (event) {
      var inside = event.target.closest('.pg-spot-card'), step = {ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1]}[event.key];
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'Escape' && (chosen || pile)) leave();
      else if (step && pile && inside) {  // 在清单里上下选择
        var rows = Array.from(card.querySelectorAll('.pg-choice')), at = rows.indexOf(document.activeElement);
        rows[Math.min(Math.max(at - step[1], 0), rows.length - 1)].focus();
      } else if (step && !inside) show({scale: scale, left: left + step[0] * 120, top: top + step[1] * 120});
      else if (event.key === '+' || event.key === '=') zoomBy(2);
      else if (event.key === '-') zoomBy(.5);
      else if (event.key === '0') show(whole());
      else return;
      event.preventDefault();
    });
    // 用鼠标点选之后焦点跟到所选的一项，这时不画键盘焦点框。
    life.on(root, 'pointerdown', function () { root.setAttribute('data-pointer', ''); });
    life.on(document, 'keydown', function (event) {
      root.removeAttribute('data-pointer');
      if (event.key === 'Escape' && panel.hasAttribute('data-open')) { unfold(false); key.focus(); }
    }, true);

    root.setAttribute('data-sd-ready', '');
    tick();
    life.on(window, 'pageshow', tick);
    life.on(document, 'visibilitychange', tick);
    follow(true);
    life.size(function () { if (box.clientWidth) place(home ? fitted() : {scale: scale, left: left, top: top}); }).observe(box);
  }

  reader.initMap = reader.mountTopic('[data-map]', mount);
})();
