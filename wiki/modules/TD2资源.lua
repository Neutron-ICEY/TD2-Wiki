-- 「资源」词条的材料图鉴。数据来自生成的 模块:TD2资源数据，查询沿用 模块:TD2数据查询。
-- 每条材料以 id="material-<原生货币 UID 小写>" 为固定锚点，其他页面用
-- {{TD2页面地址|resource-index}}#material-<uid> 直接链到条目。
-- 分组标题输出为普通 wikitext 标题，保留目录与分组锚点；分组容器带 data-query-group，
-- 筛选后整组无结果时由 TD2Reader 隐藏。卡片不参与排序，因此各组可以有各自的父节点。
local p = {}
local query = require('Module:TD2数据查询')

local function data() return mw.loadData('Module:TD2资源数据') end

-- mw.loadData 的表不支持 # 运算符与 table 库，长度和拼接前先用 ipairs 取出。
local function copy(list)
  local out = {}
  if list then for _, v in ipairs(list) do out[#out + 1] = v end end
  return out
end

local function size(list) return #copy(list) end

local function icon(file)
  if not file then return '' end
  return '[[File:' .. file .. '|48px|link=|alt=]]'
end

-- 材料按锚点 ID 与名称建索引，供行内物品链接取图标。
local function index()
  local byKey = {}
  for _, g in ipairs(data().groups) do
    for _, item in ipairs(g.items) do byKey[item.id], byKey[item.name] = item, item end
  end
  return byKey
end

-- 行内物品链接：图标 + 名称，供卡片、容量一节与 {{TD2物品}} 共用。page 为空时链到本页锚点。
local function itemLink(item, page, text)
  local target = (page or '') .. '#' .. item.id
  local file = item.icon and ('[[File:' .. item.icon .. '|20px|middle|link=' .. (page and target or '') .. '|alt=]]') or ''
  return '<span class="td2-item">' .. file .. '[[' .. target .. '|' .. (text or item.name) .. ']]</span>'
end

local function anchorLinks(list, byKey)
  local out = {}
  for _, m in ipairs(list) do out[#out + 1] = itemLink(byKey[m.id]) end
  -- 带图标的物品之间用间距分隔，不再加顿号。
  return table.concat(out, ' ')
end

local function sourceLine(s, byKey)
  local parts = {'<span class="td2-resource-source">' .. s.label .. '</span>'}
  if s.yields and size(s.yields) > 0 then
    local yields = {}
    for _, y in ipairs(s.yields) do
      yields[#yields + 1] = '<span class="td2-resource-yield">' .. y.quality .. ' <b>' .. y.amount .. '</b>' ..
        (y.chance and ('<small>（' .. y.chance .. '）</small>') or '') .. '</span>'
    end
    parts[#parts + 1] = table.concat(yields)
  end
  if s.detail then parts[#parts + 1] = '<span class="td2-resource-yield">' .. s.detail .. '</span>' end
  if s.inputs and size(s.inputs) > 0 then
    parts[#parts + 1] = '<span class="td2-resource-inputs">消耗 ' .. anchorLinks(s.inputs, byKey) .. '</span>'
  end
  local notes = {}
  if s.chance then notes[#notes + 1] = s.chance .. ' 几率' end
  if s.perk then notes[#notes + 1] = '需解锁特长「' .. s.perk .. '」' end
  -- 几率与特长条件单独成行，不随产量被动折行。
  if #notes > 0 then parts[#parts + 1] = '<small class="td2-resource-note">' .. table.concat(notes, '，') .. '</small>' end
  return '<div class="td2-resource-line">' .. table.concat(parts, ' ') .. '</div>'
end

local function card(frame, parent, item, group, readings, byKey, queryPage)
  local node = parent:tag('div'):addClass('td2-resource-card'):addClass('td2-material-' .. item.quality)
    :attr('id', item.id)
  query.row(node, {group = group, use = item.facets})
  local labels = {item.name}
  for _, alias in ipairs(item.aliases or {}) do labels[#labels + 1] = alias end
  query.readings(node, readings, labels)
  node:tag('div'):addClass('td2-resource-icon'):wikitext(icon(item.icon))
  local main = node:tag('div'):addClass('td2-resource-main')
  local head = main:tag('div'):addClass('td2-resource-head')
  local names = head:tag('div'):addClass('td2-resource-names')
  names:tag('span'):addClass('td2-resource-name'):wikitext(item.name)
  if item.nameEn then names:tag('span'):addClass('td2-query-sub'):attr('lang', 'en'):wikitext(item.nameEn) end
  local chips = head:tag('span'):addClass('td2-resource-chips')
  if item.usedInRecipes then
    chips:wikitext('[[' .. queryPage .. '#material=' .. item.uid .. '|制作用量]]')
  end
  -- 卡片只写全部适用升级完成后的最高持有上限；基础值与升级规则集中在 p.capacity。
  if item.cap then chips:tag('span'):addClass('td2-resource-tag'):wikitext('上限 ' .. item.cap.text) end
  if item.account then chips:tag('span'):addClass('td2-resource-tag'):wikitext('账号共享') end
  if item.description then
    local desc = main:tag('div'):addClass('td2-resource-desc')
    desc:tag('p'):wikitext(item.description[1])
    if size(item.description) > 1 then
      local lore = desc:tag('div'):addClass('td2-resource-lore'):addClass('mw-collapsible'):addClass('mw-collapsed')
        :attr('data-expandtext', '展开原文'):attr('data-collapsetext', '收起')
      for i = 2, size(item.description) do lore:tag('p'):wikitext(item.description[i]) end
    end
  end
  local facts = main:tag('dl'):addClass('td2-resource-facts')
  if item.aliases then
    facts:tag('dt'):wikitext('别名')
    facts:tag('dd'):wikitext(table.concat(copy(item.aliases), '、'))
  end
  if size(item.uses) > 0 then
    facts:tag('dt'):wikitext('用途')
    facts:tag('dd'):wikitext(table.concat(copy(item.uses), '、'))
  end
  if size(item.makes) > 0 then
    facts:tag('dt'):wikitext('可制作')
    facts:tag('dd'):wikitext(anchorLinks(item.makes, byKey))
  end
  if size(item.sources) > 0 then
    local lines = {}
    for _, s in ipairs(item.sources) do lines[#lines + 1] = sourceLine(s, byKey) end
    facts:tag('dt'):wikitext('获取')
    facts:tag('dd'):wikitext(table.concat(lines))
  end
  if item.page then
    local title = frame:expandTemplate{title = 'TD2页面地址', args = {item.page}}
    facts:tag('dt'):wikitext(group == 'brand' and '品牌' or '装备组')
    facts:tag('dd'):wikitext('[[' .. title .. '|' .. title:match('[^/]+$') .. ']]')
  end
end

-- 分组的代表品质：组内最多的材料品质，决定小标题与容量一节的色条颜色。
local function groupQuality(g)
  local counts, best = {}, nil
  for _, item in ipairs(g.items) do
    counts[item.quality] = (counts[item.quality] or 0) + 1
    if not best or counts[item.quality] > counts[best] then best = item.quality end
  end
  return best
end

function p.catalog(frame)
  local d, byKey = data(), index()
  local groupOptions, useOptions = {}, {}
  for _, g in ipairs(d.groups) do groupOptions[#groupOptions + 1] = {value = g.key, label = g.label} end
  for _, f in ipairs(d.facets) do useOptions[#useOptions + 1] = {value = f.key, label = f.label} end
  local root = query.root{
    label = '材料列表', placeholder = '搜索材料名称、用途或获取方式', unit = '种材料',
    facets = {
      {key = 'group', label = '分类', options = groupOptions},
      {key = 'use', label = '用途', options = useOptions},
    },
  }
  root:addClass('td2-brand'):addClass('td2-resource')
  local queryPage = frame:expandTemplate{title = 'TD2页面地址', args = {'site-equipment-query'}}
  for _, g in ipairs(d.groups) do
    local section = root:tag('div'):addClass('td2-resource-group'):addClass('td2-material-' .. groupQuality(g))
      :attr('data-query-group', g.key)
    section:wikitext('\n=== ' .. g.label .. ' ===\n')
    local list = section:tag('div'):addClass('td2-resource-list')
    for _, item in ipairs(g.items) do card(frame, list, item, g.key, d.readings, byKey, queryPage) end
  end
  return tostring(root)
end

local function dataTable(label, columns)
  local wrap = mw.html.create('div'):addClass('td2-article-table-wrap')
    :attr('role', 'region'):attr('aria-label', label):attr('tabindex', '0')
  local tbl = wrap:tag('table'):addClass('td2-article-data'):attr('aria-label', label)
  local head = tbl:tag('tr')
  for _, c in ipairs(columns) do head:tag('th'):attr('scope', 'col'):wikitext(c) end
  return wrap, tbl
end

-- 「材料容量与升级」：按分类的最高持有上限与例外、容量特长各级效果。与卡片同源（d.capacity）。
-- 每组共享同一规则的分类合为一块：分类色条标签 + 上限胶囊，例外按上限列出物品链接。
function p.capacity(frame)
  local d, byKey = data(), index()
  local cap, quality = d.capacity, {}
  for _, g in ipairs(d.groups) do quality[g.label] = groupQuality(g) end
  local upgraded = {}
  local list = mw.html.create('div'):addClass('td2-brand'):addClass('td2-resource-caps')
  for _, row in ipairs(cap.rows) do
    local block = list:tag('div'):addClass('td2-resource-cap')
    local groups = block:tag('div'):addClass('td2-resource-cap-groups')
    for _, label in ipairs(row.groups) do
      groups:tag('span'):addClass('td2-resource-cap-group'):addClass('td2-material-' .. quality[label]):wikitext(label)
    end
    block:tag('span'):addClass('td2-resource-tag'):wikitext('上限 ' .. row.rule.text)
    if size(row.exceptions) > 0 then
      local ex = block:tag('dl'):addClass('td2-resource-cap-exceptions')
      for _, e in ipairs(row.exceptions) do
        ex:tag('dt'):tag('span'):addClass('td2-resource-tag'):wikitext('上限 ' .. e.text)
        ex:tag('dd'):wikitext(anchorLinks(e.items, byKey))
      end
    end
    if row.rule.upgrade then
      for _, g in ipairs(row.groups) do upgraded[#upgraded + 1] = g end
      upgraded.base, upgraded.top = row.rule.base, row.rule.text
    end
  end
  local out = {'<p>材料卡片上的持有上限为全部适用升级完成后的最高值。</p>', tostring(list)}
  if upgraded.base then
    local perk = cap.perk
    out[#out + 1] = '<p>' .. table.concat(upgraded, '、') .. '的基础持有上限为 ' .. upgraded.base ..
      '，在行动基地解锁特长「' .. perk.name .. '」的各个等级后提升，全部解锁后为 ' .. upgraded.top ..
      '。其他材料的持有上限固定。</p>'
    local levels, levelRows = dataTable('特长「' .. perk.name .. '」', {'等级', '效果', '消耗'})
    for _, lv in ipairs(perk.levels) do
      local tr = levelRows:tag('tr')
      tr:tag('th'):attr('scope', 'row'):wikitext(lv.name)
      tr:tag('td'):wikitext(lv.description)
      tr:tag('td'):wikitext(lv.cost.name .. ' ×' .. lv.cost.amount)
    end
    out[#out + 1] = tostring(levels)
  end
  return table.concat(out, '\n')
end

-- {{TD2物品|名称或锚点 ID|显示文字}}：其他页面引用材料时的行内图标链接，链到资源页对应条目。
function p.item(frame)
  local args = frame:getParent().args
  local key = mw.text.trim(args[1] or '')
  local item = index()[key]
  if not item then return '<strong class="error">未登记的物品：' .. mw.text.nowiki(key) .. '</strong>' end
  local text = mw.text.trim(args[2] or '')
  return itemLink(item, frame:expandTemplate{title = 'TD2页面地址', args = {'resource-index'}}, text ~= '' and text or nil)
end

-- 页面顶部的分类计数，与列表同源。
function p.count(frame)
  local d, total = data(), 0
  local key = mw.text.trim(frame.args[1] or '')
  for _, g in ipairs(d.groups) do
    if key == '' or key == g.key then total = total + size(g.items) end
  end
  return tostring(total)
end

return p
