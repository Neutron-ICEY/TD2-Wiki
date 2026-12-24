-- 进度、收藏品与功勋。每行两张大卡片，点开是居中的大图与全文；录音在屏幕底部的播放条里播放，视频在浮层里播放。
-- 进度页上方是分类的竖幅展台，所选分类的任务直接写在下方。内容来自 Module:TD2进度数据。
-- 搜索沿用 Module:TD2数据查询 的结构，由 Reader 的查询内核处理；其余操作由 Gadget:TD2Progress.js 处理。
local p = {}
local clock = require('Module:TD2首页时间')
local map = require('Module:TD2地图')
local common = mw.loadData('Module:TD2进度数据/目录')

local function number(value)
    return (tostring(value):reverse():gsub('(%d%d%d)', '%1,'):reverse():gsub('^,', ''))
end

local function count(items)
    local n = 0
    for _ in ipairs(items) do n = n + 1 end
    return n
end

local function duration(value)
    local seconds = math.floor(tonumber(value))
    return string.format('%02d:%02d', math.floor(seconds / 60), seconds % 60)
end

local function file(name, size)
    return '[[File:' .. name .. '|' .. size .. 'px|link=|alt=]]'
end

-- 图标最大 128px，臂章都是 256px。一律引用原图，不另外生成缩略图，同一张图在一页里只下载一次。
local function glyph(parent, class, name, size)
    if name then parent:tag('span'):addClass(class):attr('aria-hidden', 'true'):wikitext(file(name, size or 128)) end
end

local function photo(parent, name, size)
    if name then parent:tag('div'):addClass('pg-photo'):wikitext(file(name, size or 800)) end
end

-- 主导航一行八格：进度、收藏品的六类、功勋。录音的小节页属于它的那一类。
-- current 是当前一格的 aria-current：'page' 是本页，不带链接；'true' 是所属的上级，仍可点击。
local function cell(nav, row, address, current)
    local node = nav:tag('span')
    glyph(node, 'td2-st-glyph', row.icon)
    if current then node:attr('aria-current', current) end
    node:tag('span'):wikitext(current == 'page' and row.name or map.wikilink(address, row.name))
end

local function tabs(root, frame, page)
    local nav = root:tag('div'):addClass('td2-st-header'):tag('div'):addClass('td2-st-tabs pg-tabs'):attr('role', 'navigation'):attr('aria-label', '进度资料')
    for _, tab in ipairs(common.tabs) do
        if tab.id == 'collectibles' then
            for _, set in ipairs(common.sets) do
                cell(nav, set, clock.address(frame, 'progress-collectibles-' .. set.id), set == page.set and (page.subset and 'true' or 'page') or nil)
            end
        else
            cell(nav, tab, clock.address(frame, 'progress-' .. (tab.id == 'progress' and 'index' or tab.id)), tab.id == page.id and 'page' or nil)
        end
    end
end

-- 分类的链接。只有一个分类时不需要。
local function rail(parent, page)
    if not page.sections[2] then return end
    local rail, group, names = parent:tag('div'):addClass('sd-picker'):tag('div'):addClass('sd-rail'):attr('role', 'navigation'):attr('aria-label', '分类'), false, nil
    for _, section in ipairs(page.sections) do
        if section.group ~= group then
            group, names = section.group, rail:tag('div'):addClass('sd-group')
            if group then names:tag('div'):addClass('sd-group-name'):wikitext(group) end
        end
        local item = names:tag('div')
        glyph(item, 'sd-icon', section.icon)
        map.jump(item, section.id, section.short or section.name)
    end
end

local function item(parent, section, row, i)
    local node = parent:tag('div'):addClass('pg-item'):attr('data-query-row', '')
    if row.reading then node:attr('data-query-readings', row.name .. ':' .. row.reading) end
    if section.kind == 'medal' then
        node:attr('data-quality', row.quality)
        for _, mark in ipairs({'retired', 'mission', 'world'}) do if row[mark] then node:attr('data-' .. mark, '') end end
    end
    return node, row.uid and (section.kind == 'medal' and 'commendation-' or 'entry-') .. row.uid or section.id .. '-' .. i
end

local function lines(parent, rows)
    local node = parent:tag('ul'):addClass('pg-lines')
    for _, row in ipairs(rows) do
        local item = node:tag('li')
        item:tag('span'):wikitext(row.text)
        if row.amount then item:tag('b'):wikitext(number(row.amount)) end
    end
end

local function score(parent, value)
    local node = parent:tag('span'):addClass('pg-score')
    glyph(node, 'sd-icon', common.score)
    node:tag('b'):wikitext(number(value))
end

local function reward(parent, section)
    if not section.reward then return end
    local node = parent:tag('div'):addClass('pg-reward')
    node:tag('span'):addClass('td2-st-label'):wikitext('集齐奖励')
    node:tag('span'):wikitext('<b>' .. number(common.completion.credits) .. '</b> E点数')
    node:tag('span'):wikitext('<b>' .. number(common.completion.xp) .. '</b> 经验值')
    for _, gift in ipairs(section.additional or {}) do node:tag('span'):wikitext(gift) end
end

-- 少数功勋在游戏里没有臂章。这一列仍然保留，只放很淡的分类图标，标题与其他卡片对齐。
local function patch(parent, section, row)
    glyph(parent, row.patch and 'pg-patch' or 'pg-patch pg-blank', row.patch or section.icon, row.patch and 256)
end

-- 名称。录音不在本页时链接到它所在的小节页，脚本从那里取来播放器。
local function title(parent, page, section, row)
    local name = row.name
    if row.time and not page.subset and section.target then name = map.wikilink(section.target .. '#recording-' .. row.uid, name) end
    return parent:tag('h4'):wikitext(name)
end

-- 录音与完整字幕。小节页写出全部；分类页只写第一条，其余由脚本按需取来。
local function radio(node, page, section, row)
    if not page.subset and not page.opening then return end
    page.opening = false
    if not section.recordings then
        section.recordings = {}
        for _, clip in ipairs(mw.loadData('Module:TD2进度数据/录音/' .. page.set.name .. '/' .. section.name:gsub('/', '／'))) do section.recordings[clip.uid] = clip end
    end
    local clip = section.recordings[row.uid]
    require('Module:TD2通讯').render(node, {uid = row.uid, title = row.name, duration = row.time,
        file = clip.file, voice = clip.voice, turns = clip.turns}, row.icon or section.icon)
end

local function copy(row)
    local result = {}
    for key, value in pairs(row) do result[key] = value end
    return result
end

local load = {}

function load.progress(page)
    page.placeholder, page.unit = '搜索任务、活动或目标', '项'
    for _, track in ipairs(mw.loadData('Module:TD2进度数据/进度')) do
        local section = copy(track)
        section.kind = 'track'
        page.sections[#page.sections + 1] = section
    end
end

function load.collectibles(page, frame)
    local title = page.subset or page.set.name
    page.placeholder, page.unit, page.opening = '搜索' .. (title:find('^%w') and ' ' or '') .. title, '件', true
    for _, group in ipairs(mw.loadData('Module:TD2进度数据/收藏品/' .. page.set.name)) do
        for _, part in ipairs(group.subsets) do
            if not page.subset or part.name == page.subset then
                local section = copy(part)
                section.kind, section.group = page.set.id, not page.subset and group.name or nil
                section.icon = section.icon or page.set.icon  -- 图标的原图没有导出时，用所属类别的图标。
                section.target = part.page and clock.address(frame, 'progress-collectibles-' .. part.page)
                for _, row in ipairs(part.rows) do section.pictures = section.pictures or row.image and true end
                page.sections[#page.sections + 1] = section
            end
        end
    end
end

function load.commendations(page)
    page.placeholder, page.unit = '搜索功勋名称或要求', '项'
    local data = mw.loadData('Module:TD2进度数据/功勋')
    for _, group in ipairs(data.groups) do
        local section = copy(group)
        section.kind = 'medal'
        page.sections[#page.sections + 1] = section
    end
    page.sections[#page.sections + 1] = {id = 'tiers', name = '阶级奖励', icon = common.score, kind = 'tier', rows = data.tiers}
end

local function words(panel, name)
    local text = panel:tag('div'):addClass('pg-words')
    text:tag('div'):addClass('pg-name'):wikitext(name)
    return text
end

-- 卡片只写名称、分数和主要求，分项写在浮层里。游戏没有写主要求而只有一个分项时，这个分项就是主要求。
local function medal(node, main, section, row)
    local rules = row.rules and count(row.rules) or 0
    patch(main, section, row)
    local text = main:tag('div'):addClass('pg-text')
    text:tag('h4'):wikitext(row.name)
    if row.condition then text:tag('p'):addClass('pg-brief'):wikitext(row.condition)
    elseif rules == 1 then lines(text:tag('div'):addClass('pg-brief'), row.rules) end
    if rules > (row.condition and 0 or 1) then text:tag('p'):addClass('pg-hint'):wikitext('共 ' .. rules .. ' 项条件') end
    score(main, row.score)
    local panel = node:tag('div'):addClass('pg-more')
    patch(panel, section, row)
    text = words(panel, row.name)
    score(text, row.score)
    if row.retired then text:tag('p'):addClass('pg-about'):wikitext('不再开放') end
    if row.condition then text:tag('p'):wikitext(row.condition) end
    if row.need then text:tag('p'):wikitext('完成其中 ' .. row.need .. ' 项：') end
    if row.rules then lines(text, row.rules) end
    for _, key in ipairs({'about', 'quote'}) do if row[key] then text:tag('p'):addClass('pg-about'):wikitext(row[key]) end end
end

-- 视频写成文件链接，脚本用它建立播放器。没有脚本时点链接直接打开文件。
local function film(panel, row, clip)
    local box = panel:tag('div'):addClass('pg-film'):attr('data-duration', clip.duration)
    photo(box, row.image)
    box:tag('div'):addClass('pg-film-file'):wikitext('[[Media:' .. clip.file .. '|播放视频]]')
end

local function transcript(text, clip)
    if not clip.turns[1] then return end
    local list, who = text:tag('div'):addClass('pg-said'), nil
    for _, turn in ipairs(clip.turns) do
        local line = list:tag('div'):addClass('pg-line'):attr('data-at', turn.at):attr('data-until', turn.stop)
        if turn.who then line:attr('data-who', turn.who) end
        if turn.who and turn.who ~= who then line:tag('div'):addClass('pg-who'):wikitext(turn.who) end
        who = turn.who
        for _, language in ipairs({{'zh', 'zh-CN'}, {'en', 'en'}}) do line:tag('p'):attr('lang', language[2]):wikitext(turn[language[1]]) end
    end
end

-- 获取方式里能打开的：自己的坐标、所在的副本或首领的地点、猎捕所在的赛季页。
local function origin(frame, page, uid)
    local source = mw.loadData('Module:TD2进度数据/获取方式')[uid]
    local from = map.origin(source, common.maps)
    if not from then return end
    if source.region then return map.wikilink(map.link(frame, source.region, page.set.id, uid), from) end
    if source.place then return map.wikilink(map.link(frame, source.place.region, source.place.layer, source.place.uid), from) end
    if source.page then return map.wikilink(clock.address(frame, source.page, source.anchor), from) end
    return from
end

local function record(node, main, frame, page, section, row)
    local from = origin(frame, page, row.uid)
    local clip = page.set.id == 'foundfootage' and mw.loadData('Module:TD2进度数据/视频')[row.uid]
    if row.time then node:attr('data-spoken', '') end
    if row.image then photo(main, row.image) else glyph(main, 'pg-cue', row.icon or section.icon) end
    local text = section.pictures and main:tag('div'):addClass('pg-text') or main
    title(text, page, section, row)
    if row.about or row.text then text:tag('p'):addClass('pg-brief'):wikitext(row.about or row.text) end
    if from then text:tag('p'):addClass('pg-from'):wikitext(from) end
    if row.time then
        main:tag('span'):addClass('pg-time'):wikitext(duration(row.time))
        return radio(node, page, section, row)
    end
    if not row.image and not row.text then return end
    local panel = node:tag('div'):addClass('pg-more')
    if clip then film(panel, row, clip) else photo(panel, row.image) end
    text = words(panel, row.name)
    if row.about then text:tag('p'):addClass('pg-about'):wikitext(row.about) end
    if row.text then text:tag('p'):wikitext(row.text) end
    if from then text:tag('p'):addClass('pg-about pg-from'):tag('span'):wikitext('获取方式'):done():wikitext(from) end
    if clip then transcript(text, clip) end
end

-- 展台与分类栏是同一种导航：每个分类是一条竖幅，选中的一条展开，脚本切换下方的任务。
local function stage(body, page)
    local rail = body:tag('div'):addClass('pg-stage'):tag('div'):addClass('sd-picker'):tag('div'):addClass('sd-rail'):attr('role', 'navigation'):attr('aria-label', '分类')
    for _, section in ipairs(page.sections) do
        local panel = rail:tag('div'):addClass('pg-panel')
        photo(panel, section.banner, 512)
        glyph(panel, 'pg-cue', section.icon)
        map.jump(panel, section.id, section.name)
    end
end

local function tasks(list, frame, section)
    for i, row in ipairs(section.rows) do
        local task = list:tag('div'):addClass('pg-task'):attr('id', section.id .. '-' .. i):attr('data-query-row', '')
        if row.reading then task:attr('data-query-readings', row.name .. ':' .. row.reading) end
        glyph(task, 'sd-icon', row.icon)
        local body = task:tag('div'):addClass('pg-text')
        body:tag('div'):addClass('pg-task-name'):wikitext(row.name)
        if row.text then body:tag('p'):wikitext(row.text) end
        if row.boss then body:tag('p'):wikitext('目标：' .. row.boss) end
        if row.tasks then lines(body, row.tasks) end
        if row.place then body:tag('p'):addClass('pg-from'):wikitext(map.wikilink(map.link(frame, row.place.region, row.place.layer, row.place.uid), row.place.name)) end
    end
end

local function tiers(list, section)
    for i, tier in ipairs(section.rows) do
        local main = list:tag('div'):addClass('pg-item'):attr('data-query-row', ''):attr('data-quality', tier.rewards[1].quality):tag('div'):addClass('pg-main')
        main:tag('span'):addClass('pg-step-no'):wikitext(i)
        local text = main:tag('div'):addClass('pg-text')
        for _, reward in ipairs(tier.rewards) do
            local item = text:tag('h4'):wikitext(reward.name)
            if reward.kind then item:tag('small'):wikitext(reward.kind) end
        end
        score(main, tier.score)
    end
end

local function draw(root, page, frame)
    local body = root:tag('div'):addClass('td2-st-detail td2-query pg-cards'):attr('data-progress', page.id)
        :attr('data-query-placeholder', page.placeholder):attr('data-query-unit', page.unit)
        :attr('data-query-noun', page.set and '收藏品' or page.id == 'commendations' and '功勋' or '任务')
    if page.set then body:attr('data-set', page.set.id) end
    body:tag('div'):addClass('td2-query-facets')
    if page.id == 'progress' then stage(body, page) else rail(body, page) end
    local view = body:tag('div'):addClass('sd-view')
    for _, section in ipairs(page.sections) do
        local block = view:tag('div'):addClass('sd-section'):attr('id', section.id)
        local head = block:tag('div'):addClass('pg-head')
        head:tag('h3'):wikitext(section.name)
        head:tag('span'):addClass('pg-total'):wikitext(section.total .. ' ' .. page.unit)
        reward(head, section)
        local kind = section.kind
        local list = block:tag('div'):addClass('pg-list')
            :attr('data-kind', (kind == 'track' or kind == 'medal' or kind == 'tier') and kind or section.pictures and 'photo' or 'text')
        if kind ~= 'track' then list:attr('data-pair', '') end
        if kind == 'medal' then list:attr('data-sortable', '') end
        if kind == 'track' then tasks(list, frame, section) elseif kind == 'tier' then tiers(list, section) else
            for i, row in ipairs(section.rows) do
                local node, id = item(list, section, row, i)
                local main = node:tag('div'):addClass('pg-main'):attr('id', id)
                if kind == 'medal' then medal(node, main, section, row) else record(node, main, frame, page, section, row) end
            end
        end
    end
end

-- 页面 = 栏目、分类和条目。
function p.page(frame)
    local page = {sections = {}, subset = frame.args['小节'] ~= '' and frame.args['小节'] or nil}
    for _, tab in ipairs(common.tabs) do if tab.name == frame.args['栏目'] then page.id = tab.id end end
    for _, set in ipairs(common.sets) do if set.name == frame.args['分类'] then page.set = set end end
    local root = mw.html.create('div')
    tabs(root, frame, page)
    load[page.id](page, frame)
    for _, section in ipairs(page.sections) do section.total = count(section.rows) end
    draw(root, page, frame)
    return tostring(root)
end

return p
