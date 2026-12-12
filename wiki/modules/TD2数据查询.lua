-- 可搜索、可筛选的数据列表的公共标记。业务模块负责字段与表格内容，
-- 本模块只输出 TD2Reader 查询内核读取的结构；无脚本时完整表格照常显示。
--
-- 结构合同（TD2Reader.js「数据查询」读取）：
--   .td2-query                       根节点。data-query-placeholder 为搜索框提示，data-query-unit 为计数量词。
--   .td2-query-facets > [data-facet] 筛选维度。data-label 为显示名，data-depends 指向上级维度。
--       > [data-value]               选项。文字为按钮名；data-when 为上级维度取该值时才显示。
--   [data-query-row]                 结果行。data-facet-<维度>="值1 值2" 声明该行命中的取值。
--   th[data-sort]                    可排序列。值为 text 或 number；单元格可用 data-sort-value 覆盖。
--   [data-query-readings]            可选。「名称:拼音|…」，拼音为空格分隔的音节，与名称中的汉字一一对应；
--                                    搜索框据此按全拼、首字母或汉字与拼音混输匹配。
--   [data-query-group]               可选。分组容器（可含标题），组内结果行全部隐藏时整组隐藏。
--                                    排序只在首行的父节点内重排，因此分组列表不设 th[data-sort]。
local p = {}

local function tokens(value)
  if type(value) == 'table' then
    local out = {}
    for _, v in ipairs(value) do out[#out + 1] = tostring(v) end
    return table.concat(out, ' ')
  end
  return tostring(value)
end

-- spec = {label=, placeholder=, unit=, facets={{key=, label=, depends=, options={{value=, label=, when=}}}}}
function p.root(spec)
  local root = mw.html.create('div'):addClass('td2-query'):addClass('td2-control-palette')
  root:attr('role', 'region'):attr('aria-label', spec.label)
  if spec.placeholder then root:attr('data-query-placeholder', spec.placeholder) end
  if spec.unit then root:attr('data-query-unit', spec.unit) end
  local facets = root:tag('div'):addClass('td2-query-facets')
  for _, facet in ipairs(spec.facets or {}) do
    local node = facets:tag('span'):attr('data-facet', facet.key):attr('data-label', facet.label)
    if facet.depends then node:attr('data-depends', facet.depends) end
    for _, option in ipairs(facet.options) do
      local item = node:tag('span'):attr('data-value', option.value):wikitext(option.label)
      if option.when then item:attr('data-when', tokens(option.when)) end
    end
  end
  return root
end

-- 在结果行上声明各维度取值；values 为 {维度=值或值列表}。
function p.row(tr, values)
  tr:attr('data-query-row', '')
  for key, value in pairs(values) do tr:attr('data-facet-' .. key, tokens(value)) end
  return tr
end

-- 为结果行声明可按拼音搜索的名称；readings 为 tools.search_index 生成的 {名称=拼音}，无读音的名称跳过。
function p.readings(tr, readings, labels)
  local out, seen = {}, {}
  for _, label in ipairs(labels) do
    local reading = readings[label]
    if reading and not seen[label] then
      seen[label] = true
      out[#out + 1] = label .. ':' .. reading
    end
  end
  if #out > 0 then tr:attr('data-query-readings', table.concat(out, '|')) end
  return tr
end

function p.sortable(th, kind)
  return th:attr('data-sort', kind or 'text')
end

return p
