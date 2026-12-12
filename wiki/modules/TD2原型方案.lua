-- 「原型」词条的强化与方案展示。数据来自生成的 模块:TD2原型数据，
-- 方案列表通过 模块:TD2数据查询 接入公共的搜索与筛选。
local p = {}
local query = require('Module:TD2数据查询')

local function data() return mw.loadData('Module:TD2原型数据') end

local function icon(file, size)
  if not file then return '' end
  return '[[File:' .. file .. '|' .. size .. 'px|link=|alt=]]'
end

local WEAPON = {'AssaultRifle', 'SubMachinegun', 'LightMachinegun', 'Rifle', 'MarksmanRifle', 'Shotgun', 'Pistol'}
local GEAR = {'BodyArmor', 'Backpack', 'Mask', 'Gloves', 'Holster', 'Kneepad'}
local TYPES = {{'Weapon', '武器'}, {'BrandSet', '品牌装备'}, {'GearSet', '装备组'}}
local SUBTYPES = {
  {'AssaultRifle', '突击步枪', 'Weapon'}, {'SubMachinegun', '冲锋枪', 'Weapon'}, {'LightMachinegun', '轻机枪', 'Weapon'},
  {'Rifle', '步枪', 'Weapon'}, {'MarksmanRifle', '射手步枪', 'Weapon'}, {'Shotgun', '霰弹枪', 'Weapon'},
  {'Pistol', '手枪', 'Weapon'},
  {'BodyArmor', '护甲', {'BrandSet', 'GearSet'}}, {'Backpack', '背包', {'BrandSet', 'GearSet'}},
  {'Mask', '面具', {'BrandSet', 'GearSet'}}, {'Gloves', '手套', {'BrandSet', 'GearSet'}},
  {'Holster', '枪套', {'BrandSet', 'GearSet'}}, {'Kneepad', '护膝', {'BrandSet', 'GearSet'}},
}

-- 「任意」类型或部位的方案适用于该范围内的全部物品，因此在对应筛选值下都应出现。
local function scopeTokens(row)
  local types, subtypes = {}, {}
  if row.type == 'Any' then
    types = {'Weapon', 'BrandSet', 'GearSet'}
  else
    types = {row.type}
  end
  if row.subType ~= 'Any' then
    subtypes = {row.subType}
  else
    for _, t in ipairs(types) do
      for _, s in ipairs(t == 'Weapon' and WEAPON or GEAR) do subtypes[#subtypes + 1] = s end
    end
  end
  return types, subtypes
end

-- 与武器页一致，4 位以上整数加千位分隔：+38250 → +38,250。
local function grouped(text)
  return (tostring(text):gsub('%d+%.?%d*', function (n)
    local int, rest = n:match('^(%d+)(.*)$')
    if #int < 4 then return n end
    return int:reverse():gsub('(%d%d%d)', '%1,'):reverse():gsub('^,', '') .. rest
  end))
end

local function effectLines(row)
  local lines = {}
  local ratios, ratioValue = 0, nil
  for _, e in ipairs(row.effects) do
    if e.op == 'add' then
      lines[#lines + 1] = '<span class="td2-proto-op">新增</span>' .. e.attribute .. ' <span class="td2-text-orange">' .. grouped(e.value) .. '</span>'
    elseif e.op == 'replace' then
      lines[#lines + 1] = '<span class="td2-proto-op">替换为</span>' .. e.attribute ..
        (e.value and (' <span class="td2-text-orange">' .. grouped(e.value) .. '</span>') or '')
    else
      ratios = ratios + 1
      if ratioValue and ratioValue ~= e.value then
        lines[#lines + 1] = '<span class="td2-proto-op">数值比例</span><span class="td2-text-orange">' .. e.value .. '</span>'
      else
        ratioValue = e.value
      end
    end
  end
  if ratioValue then
    lines[#lines + 1] = '<span class="td2-proto-op">数值比例</span>' .. (ratios > 1 and (ratios .. ' 条设为 ') or '设为 ') ..
      '<span class="td2-text-orange">' .. ratioValue .. '</span>'
  end
  if row.talent then
    lines[#lines + 1] = '<span class="td2-proto-op">替换天赋</span>' ..
      (row.talent.icon and ('<span class="td2-proto-talent-icon">' .. icon(row.talent.icon, 24) .. '</span>') or '') ..
      row.talent.name
  end
  return table.concat(lines, '<br>')
end

function p.schematics()
  local d = data()
  local groups = {}
  for _, g in ipairs(d.sourceGroups) do groups[#groups + 1] = {value = g.key, label = g.label} end
  local typeOptions, subOptions = {}, {}
  for _, t in ipairs(TYPES) do typeOptions[#typeOptions + 1] = {value = t[1], label = t[2]} end
  for _, s in ipairs(SUBTYPES) do subOptions[#subOptions + 1] = {value = s[1], label = s[2], when = s[3]} end
  local root = query.root{
    label = '原型方案列表', placeholder = '搜索方案、属性、天赋或来源', unit = '个方案',
    facets = {
      {key = 'type', label = '装备', options = typeOptions},
      {key = 'slot', label = '部位', depends = 'type', options = subOptions},
      {key = 'kind', label = '类型', options = {{value = 'attribute', label = '属性'}, {value = 'talent', label = '天赋'}}},
      {key = 'expertise', label = '专精', options = {{value = '0', label = '无要求'}, {value = '10', label = '10 级'}, {value = '30', label = '30 级'}}},
      {key = 'source', label = '来源', options = groups},
    },
  }
  local wrap = root:tag('div'):addClass('td2-article-table-wrap')
  local tbl = wrap:tag('table'):addClass('td2-article-data'):addClass('td2-query-table')
  local head = tbl:tag('tr')
  query.sortable(head:tag('th'):attr('scope', 'col'):wikitext('方案'), 'text')
  head:tag('th'):attr('scope', 'col'):wikitext('适用')
  head:tag('th'):attr('scope', 'col'):wikitext('效果')
  query.sortable(head:tag('th'):attr('scope', 'col'):addClass('td2-article-num'):wikitext('专精'), 'number')
  head:tag('th'):attr('scope', 'col'):wikitext('来源')
  for _, row in ipairs(d.layouts) do
    local types, slots = scopeTokens(row)
    local groupsHit, sources = {}, {}
    for _, uid in ipairs(row.sources) do
      local s = d.sources[uid]
      for _, g in ipairs(s.groups) do groupsHit[#groupsHit + 1] = g end
      sources[#sources + 1] = '<div class="td2-proto-source' .. (s.machine and ' td2-proto-machine' or '') .. '">' .. s.text .. '</div>'
    end
    local tr = query.row(tbl:tag('tr'), {type = types, slot = slots, kind = row.kind,
      expertise = tostring(row.expertise), source = groupsHit})
    tr:attr('id', 'schematic-' .. row.uid)
    local labels = {row.name}
    for _, e in ipairs(row.effects) do labels[#labels + 1] = e.attribute end
    if row.talent then labels[#labels + 1] = row.talent.name end
    query.readings(tr, d.readings, labels)
    tr:tag('td'):attr('data-label', '方案'):attr('data-sort-value', row.name)
      :wikitext('<span class="td2-proto-name">' .. icon(row.icon, 32) .. '<span><span class="td2-proto-name-zh">' ..
        row.name .. '</span><span class="td2-query-sub" lang="en">' .. row.nameEn .. '</span></span></span>')
    tr:tag('td'):attr('data-label', '适用'):addClass('td2-article-nowrap'):wikitext(row.scope)
    tr:tag('td'):attr('data-label', '效果'):addClass('td2-proto-effects'):wikitext(effectLines(row))
    tr:tag('td'):attr('data-label', '专精'):addClass('td2-article-num'):attr('data-sort-value', tostring(row.expertise))
      :wikitext(row.expertise > 0 and tostring(row.expertise) or '—')
    tr:tag('td'):attr('data-label', '来源'):addClass('td2-proto-sources'):wikitext(table.concat(sources))
  end
  return tostring(root)
end

-- 全部强化，沿用武器天赋的条目排版（模板:TD2天赋资料）。以强化中文名为参数名
-- 传入的 wikitext 追加在该项说明之后，用于补充规则或延伸阅读。
-- 不使用 td2-brand-panel：Reader 见到它会为整页加 PvE/PvP 切换，强化没有模式之分。
function p.augments(frame)
  local panel = mw.html.create('div'):addClass('td2-brand'):addClass('td2-proto-talents')
    :tag('div'):addClass('td2-proto-talent-list')
  for _, a in ipairs(data().augments) do
    local extra = mw.text.trim(frame.args[a.name] or '')
    local description = '<p>' .. a.description .. '</p>'
    if extra ~= '' then description = description .. '<div class="td2-proto-talent-extra">\n' .. extra .. '\n</div>' end
    panel:tag('div'):attr('id', 'augment-' .. a.nameEn):wikitext(frame:expandTemplate{title = 'TD2天赋资料', args = {
      ['名称'] = a.name .. '<span class="td2-proto-talent-en" lang="en">' .. a.nameEn .. '</span>',
      ['描述'] = description,
      ['图标内容'] = '<span class="td2-icon">' .. icon(a.icon, 80) .. '</span>',
    }})
  end
  return tostring(panel:done())
end

-- 强化等级数值表：单位写在说明列，数值格只写数字；窄屏只保留 1 级与 10 级（样式见 Html:TD2原型样式）。
function p.augmentLevels()
  local d = data()
  local wrap = mw.html.create('div'):addClass('td2-proto-levels-wrap')
  local tbl = wrap:tag('table'):addClass('td2-article-data'):addClass('td2-proto-levels')
    :attr('aria-label', '原型强化 1–' .. d.system.maxLevel .. ' 级原始数值')
  local head = tbl:tag('tr')
  head:tag('th'):attr('scope', 'col'):wikitext('强化')
  for level = 1, d.system.maxLevel do
    head:tag('th'):attr('scope', 'col'):addClass('td2-article-num'):wikitext('Lv.' .. level)
  end
  for _, a in ipairs(d.augments) do
    local tr = tbl:tag('tr')
    tr:tag('th'):attr('scope', 'row'):wikitext('<span class="td2-proto-level-name">' .. icon(a.icon, 28) ..
      '<span>[[#augment-' .. a.nameEn .. '|' .. a.name .. ']]<span class="td2-query-sub">' .. a.levelLabel ..
      (a.levelUnit ~= '' and ('（' .. a.levelUnit .. '）') or '') .. '</span></span></span>')
    for _, v in ipairs(a.levels) do tr:tag('td'):addClass('td2-article-num'):wikitext(v) end
  end
  return tostring(wrap)
end

-- 5300000 → 5.3M。
local function short(v)
  for _, u in ipairs{{1e9, 'G'}, {1e6, 'M'}, {1e3, 'K'}} do
    if v >= u[1] then return (string.format('%.2f', v / u[1]):gsub('0+$', ''):gsub('%.$', '')) .. u[2] end
  end
  return tostring(v)
end

-- 强化升级消耗：柱状图读取转置表中的「原型核心」行。SHD 等级每级经验不在生成数据中，
-- 由页面以「SHD每级经验」传入；不传时不显示折算行。
function p.levelCosts(frame)
  local s = data().system
  local shd = tonumber(mw.text.trim(frame.args['SHD每级经验'] or ''))
  local chart = mw.html.create('div'):addClass('td2-chart'):attr('data-chart', 'bar'):attr('data-orient', 'rows')
    :attr('aria-label', '强化每级升级消耗的原型核心')
  local wrap = chart:tag('div'):addClass('td2-article-table-wrap'):attr('role', 'region')
    :attr('aria-label', '强化升级消耗表'):attr('tabindex', '0')
  local tbl = wrap:tag('table'):addClass('td2-article-data')
  local head = tbl:tag('tr')
  head:tag('th'):attr('scope', 'col'):wikitext('升至等级')
  for i in ipairs(s.levelCosts) do head:tag('th'):attr('scope', 'col'):wikitext('Lv.' .. (i + 1)) end
  local cores = tbl:tag('tr')
  cores:tag('th'):attr('scope', 'row'):attr('data-series', ''):wikitext('原型核心')
  for _, cost in ipairs(s.levelCosts) do cores:tag('td'):wikitext(tostring(cost)) end
  local xp = tbl:tag('tr')
  xp:tag('th'):attr('scope', 'row'):wikitext('所需经验')
  for _, v in ipairs(s.levelXp) do xp:tag('td'):wikitext(short(v)) end
  if shd then
    local eq = tbl:tag('tr')
    eq:tag('th'):attr('scope', 'row'):wikitext('约合 SHD 等级')
    for _, v in ipairs(s.levelXp) do eq:tag('td'):wikitext(string.format('%.1f', v / shd)) end
  end
  return tostring(chart)
end

-- 原型核心卡片：左侧为材料与持有上限，右侧为各项消耗。持有上限不在生成数据中，由页面传入。
function p.coreCard(frame)
  local s = data().system
  local total = 0
  for _, cost in ipairs(s.levelCosts) do total = total + cost end
  local card = mw.html.create('div'):addClass('td2-proto-core')
  local id = card:tag('div'):addClass('td2-proto-core-id')
  id:wikitext(icon('TD2-Material-PrototypeCore-Icon.png', 64))
  id:tag('strong'):wikitext('原型核心')
  local cap = mw.text.trim(frame.args['持有上限'] or '')
  if cap ~= '' then id:tag('span'):wikitext('持有上限 <b>' .. cap .. '</b>') end
  local list = card:tag('dl'):addClass('td2-proto-core-costs')
  local function cost(label, n)
    local row = list:tag('div')
    row:tag('dt'):wikitext(label)
    row:tag('dd'):wikitext('×' .. n)
  end
  cost('升级为原型', s.upgradeCost)
  cost('更换强化', s.augmentChangeCost)
  cost('更换方案', s.layoutChangeCost)
  cost('强化升到 ' .. s.maxLevel .. ' 级（合计）', total)
  return tostring(card)
end

-- 升级为原型时带 1–4 条终极属性的几率（原生 myDropChancesForTerminalAttributes，百分数）。
function p.terminalChances()
  local list = mw.html.create('ol'):addClass('td2-proto-terminal')
  for i, v in ipairs(data().system.terminalChances) do
    local text = (string.format('%.1f', v):gsub('%.0$', ''))
    local item = list:tag('li')
    item:attr('style', '--chance:' .. math.max(v, 0.6) .. '%')
    item:tag('span'):wikitext(i .. ' 条')
    item:tag('b'):wikitext(text .. '%')
  end
  return tostring(list)
end

-- 正文中引用的单个系统数值，避免手抄。
function p.value(frame)
  local key = mw.text.trim(frame.args[1] or '')
  local v = data().system[key]
  if type(v) ~= 'number' then error('未知的原型系统数值：' .. key) end
  return tostring(v)
end

return p
