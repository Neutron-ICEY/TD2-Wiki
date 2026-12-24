-- 全站地图。图层分大类与细类两级，点位按区域排列；脚本把一个区域画成可以缩放的地图，没有脚本时是清单。
-- 深链写在 # 之后：地图#region=dc&layer=comms,main&id=UID。三项都可以省略，由 Gadget:TD2Map.js 读取，规则见 p.link。
-- 要加图层，在 Module:TD2地图数据/图层 加一行，在 Module:TD2地图数据/地点 写它的点位。只有写了 cluster = true 的大类才把相近点位合并成数字；写了 small 的图标小一号，画在最下面；写了 off 的直接打开地图时不显示，读者自己打开。
-- 点位的图标与图层的不同时，在点位上写 icon。写了 page 的图层是限时的，起止时间取自活动日程。
local p = {}
local clock = require('Module:TD2首页时间')

function p.jump(nav, id, text)
    nav:wikitext('[[#' .. id .. '|' .. text .. ']]')
end

-- 指向地图的地址。region 是区域，layer 是要单独打开的图层（可用逗号写几个），uid 是点位的原生 UID。
function p.link(frame, region, layer, uid)
    local hash = {}
    for _, part in ipairs({{'region', region}, {'layer', layer}, {'id', uid}}) do
        if part[2] then hash[#hash + 1] = part[1] .. '=' .. part[2] end
    end
    return clock.address(frame, 'map', hash[1] and table.concat(hash, '&'))
end

-- 限时活动在地图上的大类，写成深链里的 layer。地图上没有这项活动时返回 nil。
function p.event(page)
    local found = {}
    for _, group in ipairs(mw.loadData('Module:TD2地图数据/图层')) do
        for _, layer in ipairs(group.layers) do
            if layer.page == page then
                found[#found + 1] = group.id
                break
            end
        end
    end
    return found[1] and table.concat(found, ',')
end

function p.wikilink(target, name)
    return '[[' .. target .. '|' .. name:gsub('%[', '&#91;'):gsub('%]', '&#93;') .. ']]'
end

-- 一件收藏品的获取方式。每条是按 UID 提取的结构化来源；region 是有底图的区域，x、z 是其中的世界坐标，y 是高度。
local PLAIN = {kill = '首次击败', start = '初始拥有', snitch = '告密者', descent = '逃出生天 · 每周项目', squad = '报复行动 · 杀戮小队'}

function p.origin(source, cities)
    if not source then return end
    if PLAIN[source.kind] then return PLAIN[source.kind] end
    if source.kind == 'hunt' then return source.season .. ' · ' .. (source.week and '第 ' .. source.week .. ' 周' or source.target) end
    if source.kind == 'mission' then return '任务 · ' .. source.name end
    if source.kind == 'set' then return '集齐通信 · ' .. source.name end
    if source.kind == 'boss' then
        local where = source.name or source.mission
        return where and '首领 · ' .. where or '首领掉落'
    end
    local map = source.map and cities[source.map]
    return map and source.area and map .. ' · ' .. source.area or map or source.area
end

local function glyph(parent, class, name)
    if name then parent:tag('span'):addClass(class):attr('aria-hidden', 'true'):wikitext('[[File:' .. name .. '|128px|link=|alt=]]') end
end

-- 限时活动的起止时间，按活动页面在活动日程里查。
local function period(page)
    for _, event in ipairs(mw.loadData('Module:TD2活动日程')) do
        if event.target == page and not event.anchor then return event end
    end
    error('活动日程里没有这项活动：' .. page)
end

local function day(timestamp)
    local date = os.date('!*t', timestamp + 8 * 3600)
    return date.month .. '月' .. date.day .. '日'
end

local function rail(parent, regions)
    local group = parent:tag('div'):addClass('sd-picker'):tag('div'):addClass('sd-rail'):attr('role', 'navigation'):attr('aria-label', '区域'):tag('div'):addClass('sd-group')
    for _, region in ipairs(regions) do p.jump(group:tag('div'), region.id, region.name) end
end

-- 可以搜索的名称：区域、分区与点位。只比对名称和拼音，匹配由 Reader 的查询内核完成。
local function named(node, row)
    return node:attr('data-query-row', ''):attr('data-query-readings', row.reading and row.name .. ':' .. row.reading)
end

-- 一个点位：类别、名称、说明、地点，之后是限时活动的日期或副本给出的收藏品。
local function point(list, region, spot)
    local node = list:tag('div'):addClass('pg-spot'):attr('id', 'point-' .. spot.uid):attr('data-layer', spot.layer.id)
        :attr('data-x', spot.x - region.west):attr('data-y', region.north - spot.z)
    glyph(node, 'pg-own', spot.icon)
    node:tag('p'):addClass('pg-kind'):wikitext(spot.kind)
    named(node:tag('h4'):wikitext(spot.target and p.wikilink(spot.target, spot.name) or spot.name), spot)
    if spot.text then node:tag('p'):addClass('pg-brief'):wikitext(spot.text) end
    if spot.from then node:tag('p'):addClass('pg-from'):wikitext(spot.from) end
    if spot.event then node:tag('p'):addClass('pg-when'):wikitext(day(spot.event.start) .. ' – ' .. day(spot.event.finish)) end
    if spot.gains then node:tag('p'):addClass('pg-gains'):tag('span'):wikitext('收藏品'):done():wikitext(table.concat(spot.gains, '、')) end
end

function p.page(frame)
    local common, regions, spots, layers = mw.loadData('Module:TD2进度数据/目录'), mw.loadData('Module:TD2地图数据/区域'), {}, {}
    for _, region in ipairs(regions) do spots[region.id] = {} end
    local root = mw.html.create('div'):addClass('td2-st-detail td2-query pg-cards pg-atlas'):attr('data-map', '')
        :attr('data-query-placeholder', '搜索地点'):attr('data-query-unit', '个地点')
    rail(root, regions)
    local panel = root:tag('div'):addClass('pg-layers'):attr('role', 'group'):attr('aria-label', '图层')
    for _, group in ipairs(mw.loadData('Module:TD2地图数据/图层')) do
        local block = panel:tag('div'):addClass('pg-layer-group'):attr('data-group', group.id):attr('data-cluster', group.cluster and ''):attr('data-small', group.small and ''):attr('data-off', group.off and '')
        block:tag('span'):addClass('pg-layer-name'):wikitext(group.name)
        for _, layer in ipairs(group.layers) do
            local event = layer.page and period(layer.page)
            local label = block:tag('span'):addClass('pg-layer'):attr('data-layer', layer.id):attr('data-detailed', layer.detailed and '')
            if event then label:attr('data-start', event.start):attr('data-finish', event.finish) end
            glyph(label, 'sd-icon', layer.icon)
            label:tag('span'):wikitext(layer.name)
            layers[layer.id] = {id = layer.id, name = layer.name, group = group, event = event, page = layer.page, collectibles = layer.collectibles}
        end
    end
    local sources = mw.loadData('Module:TD2进度数据/获取方式')
    for _, set in ipairs(common.sets) do
        local layer = layers[set.id]
        if layer and layer.collectibles then
            local address = clock.address(frame, 'progress-collectibles-' .. set.id)
            for _, group in ipairs(mw.loadData('Module:TD2进度数据/收藏品/' .. set.name)) do
                for _, part in ipairs(group.subsets) do
                    for _, row in ipairs(part.rows) do
                        local source = sources[row.uid]
                        if source and source.region then
                            table.insert(spots[source.region], {uid = row.uid, layer = layer, x = source.x, z = source.z, name = row.name, reading = row.reading, text = row.about or row.text,
                                kind = set.name == part.name and set.name or set.name .. ' · ' .. part.name, target = address .. '#entry-' .. row.uid, from = p.origin(source, common.maps)})
                        end
                    end
                end
            end
        end
    end
    local names = {}
    for _, region in ipairs(regions) do names[region.id] = region.name end
    for _, place in ipairs(mw.loadData('Module:TD2地图数据/地点')) do
        local layer, gains = layers[place.layer], place.gains and {}
        for _, row in ipairs(place.gains or {}) do
            gains[#gains + 1] = p.wikilink(clock.address(frame, 'progress-collectibles-' .. row.set, 'entry-' .. row.uid), row.name)
        end
        -- page 是这个地点自己的页面。副本还没有专题页，名称先链接到“进度”里的同一个任务；限时活动的点位链接到活动页面。
        local page = place.page or layer.page or place.task and 'progress-index'
        local area = place.area and names[place.region] .. ' · ' .. place.area or names[place.region]
        for _, other in ipairs(place.other_tasks or {}) do
            area = area .. ' · ' .. p.wikilink(clock.address(frame, 'progress-index', other.anchor), other.name)
        end
        table.insert(spots[place.region], {uid = place.uid, layer = layer, x = place.x, z = place.z, name = place.name, reading = place.reading, text = place.text, event = layer.event, gains = gains, icon = place.icon,
            kind = place.kind or layer.event and layer.group.name .. ' · ' .. layer.name or layer.name, target = page and clock.address(frame, page, page == 'progress-index' and place.task or nil),
            from = area})
    end
    local view = root:tag('div'):addClass('sd-view')
    for _, region in ipairs(regions) do
        local block = view:tag('div'):addClass('sd-section'):attr('id', region.id):attr('data-width', region.width):attr('data-height', region.height)
        local head = block:tag('div'):addClass('pg-head')
        named(head:tag('h3'):wikitext(region.name), region)
        head:tag('span'):addClass('pg-base'):wikitext('[[Media:' .. region.file .. '|地图]]')
        for _, district in ipairs(region.districts) do
            named(head:tag('span'):addClass('pg-district'), district):attr('data-x', district.x):attr('data-y', district.y):attr('data-outline', district.outline):attr('data-dark', district.dark and ''):wikitext(district.name)
        end
        local list = block:tag('div'):addClass('pg-spots')
        for _, spot in ipairs(spots[region.id]) do point(list, region, spot) end
    end
    return tostring(root)
end

return p
