local p = {}
local clock = require('Module:TD2首页时间')
local parts = require('Module:TD2赛季专题')
local timeline = mw.loadData('Module:TD2赛季目录')
local picture = parts.picture

local categories = {limited = '限时活动', project = '限时计划', global = '全域事件', rotation = '轮换活动', notice = '预告', season = '赛季更新'}
local sections = {
    {key = 'overview', label = '总览'},
    {key = 'modifiers', label = '赛季改装', glyph = parts.icons.modifiers},
    {key = 'journey', label = '旅程任务', glyph = parts.icons.journey},
    {key = 'pass', label = '季票', glyph = parts.icons.seasonPass},
    {key = 'manhunt', label = '猎捕行动', glyph = parts.icons.manhunt},
    {key = 'calendar', label = '活动日程', glyph = parts.icons.calendar}
}

local function context(frame)
    local cache = {}
    return {
        frame = frame, now = tonumber(frame.args['时刻']) or os.time(),
        link = function(id, text, anchor)
            if not id then return text end
            if not cache[id] then cache[id] = clock.address(frame, id) end
            return '[[' .. cache[id] .. (anchor and '#' .. anchor or '') .. '|' .. text .. ']]'
        end
    }
end

local function number(value)
    return (tostring(value):reverse():gsub('(%d%d%d)', '%1,'):reverse():gsub('^,', ''))
end

local function beijing(format, time)
    return os.date('!' .. format, time + 28800)
end

local function instant(node, timestamp, clockOnly)
    node:tag('time'):attr('datetime', os.date('!%Y-%m-%dT%H:%M:%SZ', timestamp))
        :attr('data-instant', timestamp):wikitext(beijing(clockOnly and '%H:%M' or '%Y.%m.%d %H:%M', timestamp))
end

-- 无脚本时按北京时间，Reader 使用首页的时区换算。
local function period(node, row, grouped)
    local range = node:tag('span'):addClass('td2-st-period')
    if grouped then range:addClass('td2-st-until') end
    instant(range, row.start, grouped)
    range:tag('span'):wikitext(' 至 ')
    instant(range, row.finish)
end

-- 已经过去的起止日期不需要时刻。
local function dates(node, row)
    local finish = beijing('%Y', row.start) == beijing('%Y', row.finish) and '%m.%d' or '%Y.%m.%d'
    node:tag('span'):addClass('td2-st-dates'):attr('data-start', row.start):attr('data-end', row.finish)
        :wikitext(beijing('%Y.%m.%d', row.start) .. ' 至 ' .. beijing(finish, row.finish))
end

local function window(ctx, node, row, show)
    local state = clock.state(row, ctx.now)
    node:attr('data-window', row.id):attr('data-start', row.start):attr('data-end', row.finish)
        :attr('data-state', state)
    if show then
        node:attr('data-show', show)
        if show ~= state then node:addClass('td2-st-hidden') end
    end
    return state
end

local function timer(ctx, node, row, nextScout)
    local left = node:tag('span'):addClass('td2-st-remaining')
    if nextScout then left:attr('data-next-scout', '1') end
    if clock.state(row, ctx.now) == 'active' then
        local value = clock.remaining(row.finish - ctx.now)
        left:wikitext(nextScout and value .. '后更新' or '剩余 ' .. value)
    end
end

local function empty(root, text, found)
    local message = root:tag('p'):addClass('td2-st-empty'):wikitext(text)
    if found then message:addClass('td2-st-hidden') end
end

local function newest(items)
    local rows = {}
    for _, item in ipairs(items) do table.insert(rows, 1, item) end
    return ipairs(rows)
end

local function badge(ctx, when, row)
    local state = clock.state(row, ctx.now)
    local label = state == 'archived' and '已归档' or state == 'active' and '进行中' or '即将开放'
    when:tag('span'):addClass('td2-st-tag td2-st-status'):attr('data-archive', '1'):wikitext(label)
end

local function findSeason(code)
    if code == '' then return end
    for _, season in ipairs(timeline) do if season.title == code then return season end end
end

-- 每一页的栏目条位置相同，下面接赛季横幅。历史赛季有自己的一套栏目，不混入当前赛季的内容。
-- active 是当前栏目；inside 表示正在看该栏目下的子页，栏目名仍可点击，也不当作当前页。
local function tabs(ctx, node, season, active, inside)
    local nav = node:tag('div'):addClass('td2-st-tabs'):attr('role', 'navigation'):attr('aria-label', '赛季资料')
    local function add(key, label, glyph, page, anchor)
        local tab = nav:tag('span')
        picture(tab, glyph, 'td2-st-glyph', '64')
        if key == active then tab:attr('aria-current', inside and 'true' or 'page') end
        tab:tag('span'):wikitext(ctx.link((inside or key ~= active) and page, label, anchor))
        return tab
    end
    if season then
        for _, section in ipairs(sections) do
            local page = season.tabs[section.key]
            if page then add(section.key, section.label, section.glyph or season.icon, page) end
        end
    else
        add('overview', '当前赛季', nil, 'season-current')
        add('calendar', '活动日程', parts.icons.calendar, 'event-index')
    end
    if season and season.passLevels then
        add('archive', '往期赛季', parts.icons.calendar, 'season-current', 'timeline')
        return
    end
    add('atlas', '活动图鉴', parts.icons.atlas, 'event-global')
    if not season then return end
    for _, event in ipairs(season.events or {}) do
        window(ctx, add(event.target, event.name, event.icon, event.target),
               {id = 'tab', start = event.start, finish = event.finish}, 'active')
    end
end

local function header(ctx, root, season, active, inside)
    local node = root:tag('div'):addClass('td2-st-header')
    window(ctx, node, season)
    if not season.banner then node:addClass('td2-st-text') end
    tabs(ctx, node, season, active, inside)
    local stage = node:tag('div'):addClass('td2-st-stage')
    picture(stage, season.banner, 'td2-st-keyart', '1600')
    local band = stage:tag('div'):addClass('td2-st-band')
    picture(band, season.icon, 'td2-st-emblem', '192')
    local title = band:tag('div'):addClass('td2-st-season')
    title:tag('strong'):wikitext(ctx.link(ctx.dynamic and season.target, season.name))
    if not season.passLevels then title:tag('span'):addClass('td2-st-code'):wikitext(season.title) end
    local when = title:tag('div'):addClass('td2-st-when')
    badge(ctx, when, season)
    timer(ctx, when, season)
    period(when, season)
    return stage, node
end

-- 总览的页头下方列出这个赛季独有的内容，每一格都通向对应栏目。
local function cell(parent, label)
    local node = parent:tag('div'):addClass('td2-st-cell')
    node:tag('div'):addClass('td2-st-label'):wikitext(label)
    return node
end

local function scout(ctx, box, season)
    local page = season.tabs.manhunt
    local weeks = season.scouts
    for i, week in ipairs(weeks) do
        local row = box:tag('div'):addClass('td2-st-line')
        local finish = weeks[i + 1] and weeks[i + 1].start or season.finish
        window(ctx, row, {id = 'scout', start = week.start, finish = finish}, 'active')
        row:tag('strong'):wikitext(ctx.link(page, week.title, string.format('scout-%02d', week.week)))
        if weeks[i + 1] then timer(ctx, row, {start = week.start, finish = finish}, true) end
    end
end

local function hero(ctx, stage, node, season)
    node:addClass('td2-st-hero')
    local cells = stage:tag('div'):addClass('td2-st-cells')
    if season.passLevels then
        cell(cells, '季票'):tag('strong'):wikitext(ctx.link(season.tabs.pass, season.passLevels .. ' 级'))
    end
    if season.core then
        local box = cell(cells, '全域改装')
        parts.sprite(box, 'td2-st-core-icon', {file = season.core.file, columns = 9}, season.core.cell, 96)
        box:tag('strong'):wikitext(ctx.link(season.tabs.modifiers, season.core.name, 'modifier-' .. season.core.uid))
    end
    if season.prime then cell(cells, '主要目标'):tag('strong'):wikitext(ctx.link(season.tabs.manhunt, season.prime)) end
    if season.scouts and season.scouts[1] then
        local box = cell(cells, '本周侦察')
        window(ctx, box, season, 'active')
        scout(ctx, box, season)
    end
end

-- 限时活动期间在总览里单独占一条横幅，平时没有。
local function promotions(ctx, root, season)
    for _, event in ipairs(season.events or {}) do
        local node = root:tag('div'):addClass('td2-st-promo')
        window(ctx, node, {id = 'promo', start = event.start, finish = event.finish}, 'active')
        picture(node, event.art or event.image, 'td2-st-banner', '1024')
        picture(node, event.icon, 'td2-st-emblem', '112')
        local text = node:tag('div')
        text:tag('div'):addClass('td2-st-label'):wikitext('限时活动')
        text:tag('strong'):wikitext(ctx.link(event.target, event.name))
        timer(ctx, node, event)
    end
end

-- 公告按原始发布日期展示，不跟随玩家时区换日。
local function published(node, date)
    node:tag('time'):attr('datetime', date):wikitext((date:gsub('-', '.')))
end

local function updatePanel(ctx, panel, updates)
    local sheet = panel:tag('div'):addClass('td2-st-sheet')
    local notes = sheet:tag('div'):addClass('td2-st-notes')
    local changes = notes:tag('div'):addClass('td2-st-new')
    if updates.highlights[1] then
        changes:tag('div'):addClass('td2-st-label'):wikitext('主要更新')
        local highlights = changes:tag('ul')
        for _, text in ipairs(updates.highlights) do highlights:tag('li'):wikitext(text) end
    end
    for _, group in ipairs(updates.gear) do
        changes:tag('div'):addClass('td2-st-label'):wikitext('新增' .. group.label)
        local links = changes:tag('p')
        for _, item in ipairs(group.items) do links:tag('span'):wikitext(ctx.link(item.page, item.name)) end
    end
    if not updates.notices[1] then return end
    local log = notes:tag('div'):addClass('td2-st-log')
    log:tag('div'):addClass('td2-st-label'):wikitext('官方公告')
    local list = log:tag('ol')
    for _, entry in ipairs(updates.notices) do
        local row = list:tag('li'):tag('div')
        published(row, entry.date)
        row:tag('b'):wikitext('[' .. entry.url .. ' ' .. entry.title .. ']')
        if entry.summary then row:tag('span'):wikitext(entry.summary) end
    end
end

local function latest(ctx, parent, season)
    local updates = season.updates
    if not updates then return end
    local panel = parent:tag('div'):addClass('td2-st-updates'):attr('data-section', 'updates-' .. season.id)
    local bar = panel:tag('div'):addClass('td2-st-latest'):attr('id', 'updates-' .. season.id)
    local title = bar:tag('div')
    local label = title:tag('div'):addClass('td2-st-label')
    local patch
    for _, entry in ipairs(updates.notices) do
        if entry.patch then patch = entry break end
    end
    if patch then
        window(ctx, label:tag('span'):wikitext('最近更新'), season, 'active')
        window(ctx, label:tag('span'):wikitext('最终版本'), season, 'archived')
        title:tag('strong'):wikitext(patch.title)
        if patch.summary then bar:tag('p'):wikitext(patch.summary) end
        published(bar, patch.date)
    else
        label:wikitext(season.passLevels and '活动内容' or '主要更新')
        local text = {}
        for _, value in ipairs(updates.highlights) do text[#text + 1] = value end
        title:tag('strong'):wikitext(table.concat(text, '、'))
        if updates.notices[1] then published(bar, updates.notices[1].date) end
    end
    updatePanel(ctx, panel, updates)
end

-- 已有专题时整行通向总览，更新记录只在总览页头出现。早期赛季直接在行内展开。
local function era(ctx, list, season, selected, active)
    local brief = not season.tabs and season.updates
    if brief then list = list:tag('div'):addClass('td2-st-updates'):attr('data-section', 'notes-' .. season.id) end
    local node = list:tag('div'):addClass('td2-st-era')
    if active then window(ctx, node, season)
    else window(ctx, node:attr('id', season.id), season, 'archived') end
    if not season.tabs then node:addClass('td2-st-brief')
    else
        picture(node, season.banner, 'td2-st-banner', '720')
        picture(node, season.icon, 'td2-st-emblem', '112')
    end
    if selected then node:attr('aria-current', 'true') end
    local title = node:tag('div'):addClass('td2-st-name')
    title:tag('strong'):wikitext(ctx.link(not selected and season.tabs and season.tabs.overview, season.name))
    if season.title ~= '' and (season.title:sub(1, 1) == 'Y' or not season.banner) then
        title:tag('span'):addClass('td2-st-code'):wikitext(season.title)
    end
    if active then timer(ctx, node, season) else dates(node, season) end
    if season.prime then node:tag('div'):addClass('td2-st-prime'):wikitext(season.prime) end
    if brief then updatePanel(ctx, list, season.updates) end
end

local function overview(ctx, root, season)
    local stage, node = header(ctx, root, season, 'overview')
    hero(ctx, stage, node, season)
    latest(ctx, node, season)
    promotions(ctx, root, season)
end

local function archive(ctx, root, selected)
    local year, list
    root:tag('h2'):attr('id', 'timeline'):wikitext('往期赛季')
    for _, row in newest(timeline) do
        if row.year ~= year then
            year = row.year
            local block = root:tag('div'):addClass('td2-st-year')
            block:tag('h3'):wikitext('第 <b>' .. year .. '</b> 年')
            list = block:tag('div')
        end
        era(ctx, list, row, selected and row.id == selected.id)
    end
    if not list then empty(root, '暂无赛季记录') end
end

-- 只在有另一季开放时显示切换卡。标题与卡片同一时间窗，避免换季空档留下空标题。
local function switcher(ctx, root, selected)
    for _, row in ipairs(timeline) do
        if row.scheduled and row.tabs and row.id ~= selected.id and row.finish > ctx.now then
            local group = root:tag('div'):addClass('td2-st-now')
            window(ctx, group, row, 'active')
            group:tag('h2'):wikitext('当前赛季')
            era(ctx, group, row, false, true)
        end
    end
end

-- 预置已审核的下季入口。固定页只引用本季资料，公共入口可在换季时切换。
local function current(ctx, root, mode)
    local group = root:tag('div'):addClass('td2-st-filter td2-st-now')
    local found = false
    ctx.dynamic = true
    for _, row in ipairs(timeline) do
        if row.scheduled and row.tabs and row.finish > ctx.now then
            local block = group:tag('div'):addClass('td2-st-current')
            if window(ctx, block, row, 'active') == 'active' then found = true end
            if mode == 'overview' then overview(ctx, block, row)
            elseif mode == 'calendar' then header(ctx, block, row, 'calendar', true)
            else tabs(ctx, block, row, 'atlas', mode ~= 'global') end
        end
    end
    if mode == 'overview' then
        empty(group, '当前没有进行中的赛季', found)
    else
        local other = group:tag('div'):addClass('td2-st-inactive')
        if found then other:addClass('td2-st-hidden') end
        tabs(ctx, other, nil, mode == 'calendar' and 'calendar' or 'atlas', mode == 'rotation')
    end
end

local function card(ctx, group, event)
    local node = group:tag('div'):addClass('td2-st-card'):attr('data-category', event.category)
    if window(ctx, node, event, 'active') == 'active' then node:attr('id', 'event-' .. event.id) end
    if event.target then
        node:tag('span'):addClass('td2-st-card-link'):wikitext(ctx.link(event.target, event.name, event.anchor))
    end
    if not event.image then node:addClass('td2-st-text') end
    picture(node, event.image, 'td2-st-poster', '640')
    local status = node:tag('div'):addClass('td2-st-card-status')
    status:tag('span'):wikitext(event.category == 'notice' and '预告' or '进行中')
    timer(ctx, status, event)
    period(node, event)
    local caption = node:tag('div'):addClass('td2-st-caption')
    local text = caption:tag('div')
    text:tag('span'):addClass('td2-st-card-kind'):wikitext(event.category == 'limited' and categories.limited or event.kind)
    text:tag('span'):addClass('td2-st-card-title'):wikitext(event.name)
    picture(caption, event.icon, 'td2-st-card-icon', '96')
end

local function entry(ctx, list, event, show, grouped)
    local row = list:tag('div'):addClass('td2-st-entry'):attr('data-category', event.category)
    if window(ctx, row, event, show) == show then row:attr('id', 'event-' .. event.id) end
    if grouped then row:attr('data-date', beijing('%Y.%m.%d', event.start))
    else row:addClass('td2-st-row') end
    picture(row, event.icon, 'td2-st-icon', '64')
    row:tag('strong'):wikitext(ctx.link(event.target, event.name, event.anchor))
    row:tag('span'):addClass('td2-st-kind'):wikitext(event.parent and event.parent .. '期间' or categories[event.category])
    if event.category ~= 'season' then
        period(row, event, grouped)
    end
end

local weekdays = {'周日', '周一', '周二', '周三', '周四', '周五', '周六'}

-- 日程逐月排列，同一天开始的活动归在同一个日期下。赛季更新与其他活动并列。
local function schedule(ctx, root, events)
    local month, day, months, entries
    for _, event in ipairs(events) do
        if month ~= beijing('%Y%m', event.start) then
            month, day = beijing('%Y%m', event.start), nil
            local block = root:tag('div'):addClass('td2-st-month')
            local head = block:tag('h3')
            head:tag('b'):wikitext(tostring(tonumber(beijing('%m', event.start))))
            head:tag('span'):wikitext('月')
            head:tag('small'):wikitext(beijing('%Y', event.start))
            months = block:tag('div')
        end
        if day ~= beijing('%d', event.start) then
            day = beijing('%d', event.start)
            local block = months:tag('div'):addClass('td2-st-day')
            local label = block:tag('div'):addClass('td2-st-date')
            label:tag('b'):wikitext(day)
            label:tag('span'):wikitext(weekdays[tonumber(beijing('%w', event.start)) + 1])
            entries = block:tag('div'):addClass('td2-st-entries')
        end
        entry(ctx, entries, event, 'upcoming', true)
    end
end

-- 有当季排期的按开始时间，其次是有奖励记录的往期事件，再保留原图鉴顺序。
local function ordered(ctx, events)
    local rows, order = {}, {}
    for i, row in ipairs(events) do
        local run = ctx.picks[row.definition]
        local event = run and run.event
        rows[i] = row
        order[row] = event and ctx.now < event.finish and event.start
            or event and event.target and event.target ~= 'event-global' and 1e12 - event.finish or 1e13 + i
    end
    table.sort(rows, function(a, b)
        if order[a] == order[b] then return a.definition < b.definition end
        return order[a] < order[b]
    end)
    return rows
end

local function heading(root, id, title, note)
    local node = root:tag('h2'):attr('id', id):wikitext(title)
    if note then node:tag('small'):wikitext(note) end
end

-- 单季预告可在开季前查阅。归档后只留下历史，活动中心不受单季窗口限制。
local function calendarPanel(ctx, root, season, kind)
    if not season then return root end
    local start = kind == 'active' and season.start or 0
    local group = root:tag('div'):attr('data-calendar', kind):attr('data-from', start):attr('data-until', season.finish)
    if ctx.now < start or ctx.now >= season.finish then group:addClass('td2-st-hidden') end
    return group
end

-- 单季日程的原始顺序是开场时间。海报与首页按同一优先级排列，跨时刻只切换显隐。
local function liveCards(ctx, group, rows)
    heading(group, 'active', '进行中')
    local live = group:tag('div'):addClass('td2-st-filter td2-st-cards')
    table.sort(rows, function(a, b)
        if a.priority ~= b.priority then return a.priority < b.priority end
        if a.finish ~= b.finish then return a.finish < b.finish end
        if a.start ~= b.start then return a.start < b.start end
        return a.id < b.id
    end)
    local active = false
    for _, event in ipairs(rows) do
        card(ctx, live, event)
        if ctx.now >= event.start then active = true end
    end
    empty(live, '当前没有进行中的活动', active)
end

local function events(ctx, root, season)
    local upcoming, history, posters, past = {}, {}, {}, false
    if not timeline[1] then empty(root, '暂无赛季日程') return end
    if not season then current(ctx, root, 'calendar') end
    -- 保留旧日程书签，只有直接访问旧锚点时才显示对应链接。
    root:tag('span'):attr('id', 'global'):addClass('td2-st-shortlink'):wikitext(ctx.link('event-global', '全域事件'))
    root:tag('span'):attr('id', 'rotation'):addClass('td2-st-shortlink'):wikitext(ctx.link('event-rotation', '轮换活动'))
    local calendar
    if season then calendar = mw.loadData('Module:TD2赛季数据/' .. season.title).calendar
    else calendar = mw.loadData('Module:TD2活动日程') end
    for _, event in ipairs(calendar) do
        history[#history + 1] = event
        if ctx.now < event.finish then
            posters[#posters + 1] = event
            if ctx.now < event.start then upcoming[#upcoming + 1] = event end
        else past = true end
    end
    liveCards(ctx, calendarPanel(ctx, root, season, 'active'), posters)
    if not season then
        for _, row in ipairs(timeline) do
            if row.scheduled and ctx.now < row.start then
                upcoming[#upcoming + 1] = {
                    id = row.id, category = 'season', start = row.start, finish = row.start,
                    name = row.title .. ' · ' .. row.name, target = row.target, icon = row.icon
                }
            end
        end
    end
    table.sort(upcoming, function(a, b)
        if a.start ~= b.start then return a.start < b.start end
        if a.finish ~= b.finish then return a.finish < b.finish end
        return a.id < b.id
    end)
    local forecast = calendarPanel(ctx, root, season, 'upcoming')
    heading(forecast, 'calendar', '接下来')
    local list = forecast:tag('div'):addClass('td2-st-schedule td2-st-filter')
    schedule(ctx, list, upcoming)
    empty(list, '尚未公布后续活动', upcoming[1] ~= nil)
    table.sort(history, function(a, b)
        if a.finish ~= b.finish then return a.finish > b.finish end
        if a.start ~= b.start then return a.start > b.start end
        return a.id < b.id
    end)
    local panel = root:tag('div'):addClass('td2-st-fold td2-st-history'):attr('data-section', 'history')
    heading(panel, 'history', '已结束')
    local pastRows = panel:tag('div'):addClass('td2-st-list td2-st-filter')
    for _, event in ipairs(history) do entry(ctx, pastRows, event, 'archived') end
    empty(pastRows, '暂无历史活动', past)
end

local function detail(ctx, root, season, key, label)
    root:addClass('td2-st-detail'):attr('data-season-section', key)
    header(ctx, root, season, key)
    ctx.season, ctx.number, ctx.period = season, number, period
    ctx.journey = season.tabs.journey
    ctx.modifiers = season.tabs.modifiers
    ctx.day = function(node, time) node:tag('time'):attr('data-day', time):wikitext(beijing('%m.%d', time)) end
    ctx.guide = 'TD2赛季补充/' .. season.title .. '/' .. label
    parts[key](ctx, root, mw.loadData('Module:TD2赛季数据/' .. season.title .. '/' .. label))
end

function p.page(frame)
    local ctx, root = context(frame), mw.html.create('div')
    local label, code, key = mw.text.trim(frame.args['栏目'] or ''), mw.text.trim(frame.args['赛季'] or ''), nil
    for _, section in ipairs(sections) do if section.label == label then key = section.key end end
    local season = findSeason(code)
    if key == 'calendar' and code == '' then
        events(ctx, root:addClass('td2-st-events td2-st-full'))
    elseif key == 'overview' then
        root:addClass('td2-st-overview')
        if code == '' then current(ctx, root, 'overview')
        else
            assert(season and season.tabs, '未收录的赛季')
            overview(ctx, root, season)
            switcher(ctx, root, season)
        end
        archive(ctx, root, season)
    else
        assert(season and key and season.tabs and season.tabs[key], '未收录的赛季栏目')
        if key == 'calendar' then
            root:addClass('td2-st-events td2-st-full')
            header(ctx, root, season, key)
            events(ctx, root, season)
        else detail(ctx, root, season, key, label) end
    end
    return tostring(root)
end

-- 限时活动：一份模板对应所有活动，只显示数据里有的部分，顺序固定。
local blocks = {}

local function grid(root)
    return root:tag('div'):addClass('sd-pass'):tag('div'):addClass('sd-page')
end

-- 每一节都用同一种奖励格：顶端是条件，中间是图，底部是品质色条、名称与类别。
local function tile(ctx, list, item, label, need, quantity)
    parts.tile(ctx, list, {quality = parts.quality(item), label = label, need = need, rewards = {{uid = item.uid, name = item.name,
        kind = item.kind, target = item.target, image = item.image, amount = quantity and quantity > 1 and quantity or nil}}})
end

blocks[1] = {key = 'core', id = 'rewards', title = '活动奖励', draw = function(ctx, root, data)
    local list = grid(root):addClass('sd-core')
    for _, item in ipairs(data.core) do tile(ctx, list, item, nil, item.origin) end
end}

blocks[2] = {key = 'keys', id = 'keys', title = '活动钥匙', draw = function(ctx, root, data)
    local list = root:tag('div'):addClass('td2-st-keys')
    for _, entry in ipairs(data.keys) do
        local node = list:tag('div')
        node:tag('h3'):wikitext(entry.name)
        for _, field in ipairs({{'来源', entry.source}, {'用途', entry.use}, {'过期', entry.expiry}}) do
            if field[2] then
                local line = node:tag('div')
                line:tag('span'):addClass('td2-st-label'):wikitext(field[1])
                line:tag('span'):wikitext(field[2])
            end
        end
    end
end}

blocks[3] = {key = 'milestones', id = 'milestones', title = '个人里程碑', draw = function(ctx, root, data)
    local list = grid(root)
    for i, entry in ipairs(data.milestones) do
        tile(ctx, list, entry.item, string.format('%02d', i), number(entry.threshold) .. ' 把', entry.quantity)
    end
end}

blocks[4] = {key = 'challenges', id = 'community', title = '社区挑战', draw = function(ctx, root, data)
    local names, described, text = {}, {}
    for _, challenge in ipairs(data.challenges) do
        if challenge.goal then names[challenge.goal] = challenge.name end
        if challenge.description and not described[challenge.description] then
            text = text or root:tag('div'):addClass('td2-st-aside')
            text:tag('p'):wikitext(challenge.description)
            described[challenge.description] = true
        end
    end
    local list = grid(root):addClass('sd-community')
    for _, goal in ipairs(data.goals or {}) do tile(ctx, list, goal.item, names[goal.goal] or '', number(goal.goal) .. ' 把') end
end}

-- 活动期间另外开放的每日计划，有自己的开始时间。
blocks[5] = {key = 'project', id = 'project', draw = function(ctx, root, data)
    local project = data.project
    heading(root, 'project', project.name, project.description)
    local list = root:tag('div'):addClass('td2-st-days')
    for _, day in ipairs(project.days) do
        local node = list:tag('div'):addClass('td2-st-today')
        window(ctx, node, {id = 'project', start = day.start, finish = project.window.finish})
        local head = node:tag('div')
        head:tag('h3'):wikitext('第 ' .. day.day .. ' 天')
        head:tag('time'):attr('data-day', day.start):wikitext(beijing('%m.%d', day.start))
        local tasks = node:tag('div'):addClass('td2-st-tasks')
        for i, task in ipairs(day.tasks) do
            if day.any and i > 1 then tasks:tag('span'):addClass('td2-st-or'):wikitext('或') end
            tasks:tag('p'):wikitext(task)
        end
    end
    local reward = root:tag('div'):addClass('td2-st-daily-reward')
    reward:tag('span'):addClass('td2-st-label'):wikitext('每日奖励')
    picture(reward, parts.icons.bounty, 'td2-st-icon', '48')
    reward:tag('span'):wikitext('悬赏“' .. project.bounty .. '”')
end}

blocks[6] = {key = 'collection', id = 'collection', title = '服装贮藏箱', draw = function(ctx, root, data)
    for _, group in ipairs(data.collection) do
        local set = root:tag('div'):addClass('td2-st-set')
        set:tag('h3'):wikitext(group.title)
        local list = set:tag('div'):addClass('sd-page')
        for _, item in ipairs(group.items) do tile(ctx, list, item) end
    end
end}

-- 活动页的主视觉：图标、名称与时间在左，活动图在右，说明在名称下方。
local function eventStage(ctx, root, event, art, portrait, description)
    local node = root:tag('div'):addClass('td2-st-stage td2-st-event')
    if portrait then node:addClass('td2-st-portrait') end
    picture(node, art, 'td2-st-keyart', '1024')
    local head = node:tag('div'):addClass('td2-st-lead')
    picture(head, event.icon, 'td2-st-emblem', '192')
    local when = head:tag('div')
    when:tag('strong'):wikitext(event.name)
    if description then node:tag('p'):wikitext((description:gsub('\n', '<br>'))) end
    return node, when:tag('div'):addClass('td2-st-when')
end

function p.limited(frame)
    local ctx, root = context(frame), mw.html.create('div'):addClass('td2-st-detail td2-st-limited')
    local data = mw.loadData('Module:TD2活动数据/' .. frame.args['活动'])
    root:attr('data-season-section', 'limited')
    local event, season = data.event, nil
    for _, row in ipairs(timeline) do if row.id == data.season.id then season = row end end
    ctx.number = number
    local head = root:tag('div'):addClass('td2-st-header')
    tabs(ctx, head, season, event.target)
    local node, when = eventStage(ctx, head, event, data.art or event.image, not data.art, data.description)
    window(ctx, node, event)
    badge(ctx, when, event)
    timer(ctx, when, event)
    period(when, event)
    local map = require('Module:TD2地图')
    local layers = map.event(event.target)
    if layers then node:tag('div'):addClass('td2-st-more td2-st-where'):wikitext(map.wikilink(map.link(frame, nil, layers), '活动地图')) end
    for _, block in ipairs(blocks) do
        if data[block.key] and (data[block.key][1] or not block.title) then
            if block.title then heading(root, block.id, block.title) end
            block.draw(ctx, root, data)
        end
    end
    return tostring(root)
end

-- 全域事件会反复开放。玩法与数值每次相同，全部写在总页；奖励与每日挑战随每次开放更换，写在各自的页面。
-- 两个手册共享开放窗口。规则跨季保留，只有当季的场次参与当前与下一场的选择。
local function scheduleBook(ctx, category)
    local lookup = {}
    for _, season in ipairs(timeline) do
        if season.scheduled then lookup[season.id] = season end
    end
    ctx.runs, ctx.picks = {}, {}
    for _, event in ipairs(mw.loadData('Module:TD2活动日程')) do
        if event.category == category then
            local list = ctx.runs[event.definition] or {}
            ctx.runs[event.definition] = list
            for _, id in ipairs(event.seasons) do
                local season = lookup[id]
                if season then
                    list[#list + 1] = {season = season, event = event}
                end
            end
        end
    end
    local function earlier(a, b)
        if a.start ~= b.start then return a.start < b.start end
        return a.id < b.id
    end
    -- 按开始时间排序后，本季首个未结束的场次优先。往季记录只给无本季排期的详情补日期。
    for definition, list in pairs(ctx.runs) do
        table.sort(list, function(a, b) return earlier(a.event, b.event) end)
        local pick, past
        for _, run in ipairs(list) do
            if clock.state(run.season, ctx.now) == 'active' then
                if run.event.finish > ctx.now then
                    pick = run
                    break
                end
                if not pick or run.event.finish > pick.event.finish then pick = run end
            elseif run.event.finish <= ctx.now and (not past or run.event.finish > past.event.finish) then
                past = run
            end
        end
        ctx.picks[definition] = pick or past
    end
end

local function familyId(group)
    return group.key == 'expedition' and 'kenly' or group.key
end

-- 图鉴沿用两个独立地址。页内分类直接跳到对应原文，跨页分类使用相同的固定锚点。
local function families(ctx, head, category, definition)
    local bar = head:tag('div'):addClass('sd-families'):attr('role', 'navigation'):attr('aria-label', '活动分类')
    local function categoryLink(page, id, label, items)
        local text = label .. '<small>' .. parts.count(items) .. '</small>'
        if page == category then parts.jump(bar, id, text)
        else bar:wikitext(ctx.link('event-' .. page, text, id)) end
    end
    categoryLink('global', definition and 'global-' .. definition or 'event-list', '全域事件', mw.loadData('Module:TD2全域事件').events)
    for _, group in ipairs(mw.loadData('Module:TD2轮换活动').groups) do
        categoryLink('rotation', familyId(group), group.title, group.events)
    end
end

local bookState = {active = '进行中', upcoming = '即将推出', archived = '已结束'}
local bookAction, pastAction = '奖励与每日挑战', '查看往期奖励与挑战'

local function bookHeader(ctx, root, category)
    scheduleBook(ctx, category)
    root:attr('data-season-section', category):addClass('td2-st-book')
    if category == 'global' then root:attr('data-action', bookAction):attr('data-past-action', pastAction) end
    local head = root:tag('div'):addClass('td2-st-header')
    current(ctx, head, category)
    families(ctx, head, category)
end

local function bookItem(ctx, list, id, row, hint)
    local item = list:tag('div')
    picture(item, row.icon, 'sd-icon', '64')
    local run = ctx.picks[row.definition]
    local scheduled = run and clock.state(run.season, ctx.now) == 'active' and run.event
    local state = scheduled and clock.state(scheduled, ctx.now) or 'none'
    local text = mw.html.create('span'):addClass('sd-event-label')
    text:tag('span'):wikitext(row.name)
    text:tag('small'):attr('data-phase', state):wikitext(state == 'upcoming'
        and bookState.upcoming .. ' · ' .. beijing('%m.%d', scheduled.start) or bookState[state] or '')
    parts.jump(item, id, tostring(text) .. (hint and '<span class="sd-event-hint">' .. hint .. '</span>' or ''))
end

local function bookDates(ctx, parent, row)
    local runs = ctx.runs[row.definition]
    if not runs then return end
    local date = parent:tag('div'):addClass('td2-st-openings')
    for _, run in ipairs(runs) do
        local scope = date:tag('div')
        window(ctx, scope, run.season)
        if run ~= ctx.picks[row.definition] then scope:addClass('td2-st-hidden') end
        local node = scope:tag('div'):addClass('td2-st-run')
        local state = window(ctx, node, run.event)
        node:tag('span'):addClass('td2-st-status'):attr('data-soon', bookState.upcoming):wikitext(bookState[state])
        period(node, run.event)
        local past = node:tag('span'):addClass('td2-st-last'):attr('title', bookState.archived):wikitext('上次开放 ')
        dates(past, run.event)
        -- 地址属于具体开放记录，不把同名活动的另一版奖励套到本次。
        local target = run.event.target
        if run.event.category == 'global' and target and target ~= 'event-global' then
            node:tag('span'):addClass('td2-st-more'):wikitext(ctx.link(target, state == 'archived' and pastAction or bookAction))
        end
    end
end

local function handbook(ctx, root)
    local data = mw.loadData('Module:TD2全域事件')
    bookHeader(ctx, root, 'global')
    local picker, view = parts.split(root)
    picker:attr('id', 'event-list')
    local list = parts.rail(picker, '全域事件'):tag('div'):addClass('sd-group')
    for _, row in ipairs(ordered(ctx, data.events)) do
        local id = 'global-' .. row.definition
        bookItem(ctx, list, id, row)
        local block = view:tag('div'):addClass('sd-section'):attr('id', id)
        local _, when = eventStage(ctx, block, row, row.art)
        bookDates(ctx, when, row)
        local intro = block:tag('div'):addClass('td2-st-rules')
        local copy = intro:tag('div')
        for _, paragraph in ipairs(row.description) do copy:tag('p'):wikitext(paragraph) end
        local effects = intro:tag('div'):addClass('td2-st-effects')
        for _, group in ipairs(row.effects) do
            local node = effects:tag('div')
            node:tag('h3'):wikitext(group.name)
            for _, value in ipairs(group.values) do
                local line = node:tag('div')
                line:tag('span'):wikitext(value.name)
                line:tag('b'):wikitext(value.value)
            end
        end
    end
    heading(root, 'participation', '参与规则')
    local common = root:tag('div'):addClass('td2-st-common')
    for _, rule in ipairs(data.rules) do
        local node = common:tag('div')
        node:tag('h3'):wikitext(rule.name)
        for _, line in ipairs(rule.text) do node:tag('p'):wikitext(line) end
    end
    return tostring(root)
end

local function rotationReward(ctx, node, row)
    local reward = node:tag('div'):addClass('td2-st-bonus'):tag('div'):addClass('sd-grant')
    reward:attr('data-grant', row.reward.uid):attr('data-quality', parts.quality(row.reward))
    parts.art(reward, 'sd-icon', row.reward, '192')
    local name = reward:tag('span'):wikitext(ctx.link(row.reward.target, row.reward.name))
    if row.earned then name:tag('small'):wikitext('满额奖励') end
end

local function rotationLevel(node, level, track)
    local stats = node:tag('div'):addClass('td2-st-metrics')
    stats:tag('b'):wikitext('×' .. level.rate)
    if not track then stats:tag('strong'):wikitext(level.name) end
    local function value(label, amount)
        local cell = stats:tag('span')
        cell:tag('small'):wikitext(label)
        cell:tag('span'):wikitext(amount)
    end
    if level.levels then value('额外等级上限', number(level.levels) .. ' 级') end
    if level.each then value('每级经验', number(level.each)) end
end

local function yields(ctx, block, sheet, group)
    local node = block:tag('div'):addClass('td2-st-yield')
    local head = node:tag('div'):addClass('td2-st-effect')
    head:tag('strong'):wikitext(group.title or '材料')
    if group.whole then head:tag('small'):wikitext('共 ' .. group.whole .. ' 种') end
    head:tag('b'):wikitext('×' .. group.rate)
    if group.items and group.items[1] then
        local list = node:tag('ul')
        for _, item in ipairs(group.items) do
            local row = list:tag('li'):attr('data-quality', item.quality)
            parts.sprite(row, 'sd-icon', sheet, item.cell, 64)
            row:tag('span'):wikitext(ctx.link(item.target, item.name, item.anchor))
        end
    end
    local missing = {}
    for _, name in ipairs(group.missing or {}) do missing[#missing + 1] = name end
    if missing[1] then node:tag('p'):wikitext('不含' .. table.concat(missing, '、')) end
end

local function rotationCard(ctx, list, row, label)
    local block = list:tag('div'):addClass('sd-section td2-st-rotation'):attr('id', 'rotation-' .. row.definition)
    picture(block, row.image, 'td2-st-poster', '320')
    local title = block:tag('div'):addClass('td2-st-intro')
    if label then title:tag('small'):wikitext(label) end
    title:tag('h3'):wikitext(row.name)
    bookDates(ctx, title, row)
    for _, paragraph in ipairs(row.description) do title:tag('p'):wikitext(paragraph) end

    local details = block:tag('div'):addClass('td2-st-benefits')
    for _, group in ipairs(row.yields or {}) do yields(ctx, details, ctx.sheet, group) end
    local index = row.index
    if index then details:tag('p'):wikitext(ctx.link(index.target, index.label, index.anchor)) end
    for _, buff in ipairs(row.buffs or {}) do
        local effect = details:tag('div'):addClass('td2-st-effect')
        effect:tag('span'):wikitext(buff.name)
        effect:tag('b'):wikitext(buff.value)
    end
    if row.outside then details:tag('p'):wikitext('暗区与冲突战中不生效') end
    for _, level in ipairs(row.levels or {}) do rotationLevel(details, level, label == level.name) end
    if row.reward then rotationReward(ctx, details, row) end
end

local function rotationHint(row)
    if row.levels and row.levels[1] then return '×' .. row.levels[1].rate end
    local total = 0
    for _, group in ipairs(row.yields or {}) do
        if group.whole then total = total + group.whole
        elseif group.items and group.items[1] then
            for _ in ipairs(group.items) do total = total + 1 end
        else return nil end
    end
    if total > 0 then return total .. ' 种' end
end

function p.rotation(frame)
    local ctx, root = context(frame), mw.html.create('div'):addClass('td2-st-detail td2-st-rotations')
    local data = mw.loadData('Module:TD2轮换活动')
    ctx.sheet = data.sheet
    bookHeader(ctx, root, 'rotation')
    local picker, view = parts.split(root)
    local rail = parts.rail(picker, '轮换活动')
    for _, group in ipairs(data.groups) do
        local id = familyId(group)
        local list = rail:tag('div'):addClass('sd-group'):attr('data-family', id)
        local section = view:tag('div'):addClass('sd-family'):attr('id', id):attr('data-group', group.key)
        section:tag('h2'):wikitext(group.title)
        for _, row in ipairs(group.events) do
            bookItem(ctx, list, 'rotation-' .. row.definition, row, rotationHint(row))
            local label
            if group.key == 'xp' then
                label = row.definition:match('^(.+)%-x%d+$') and row.levels[1].name or group.title
            end
            rotationCard(ctx, section, row, label)
        end
    end
    return tostring(root)
end

function p.global(frame)
    local ctx, root = context(frame), mw.html.create('div'):addClass('td2-st-detail td2-st-limited')
    local name = mw.text.trim(frame.args['活动'] or '')
    if name == '' then return handbook(ctx, root) end
    local data = mw.loadData('Module:TD2全域事件数据/' .. name)
    ctx.number = number
    local head = root:tag('div'):addClass('td2-st-header')
    tabs(ctx, head, findSeason(string.upper(data.event.seasons[1])), 'atlas', true)
    families(ctx, head, nil, data.definition)
    local node, when = eventStage(ctx, head, data, data.art, false, data.summary)
    window(ctx, node, data.event)
    badge(ctx, when, data.event)
    timer(ctx, when, data.event)
    period(when, data.event)
    node:tag('div'):addClass('td2-st-more'):wikitext(ctx.link('event-global', '玩法与数值', 'global-' .. data.definition))

    heading(root, 'rewards', '活动奖励', '累计获得的星星')
    local list = grid(root)
    for i, entry in ipairs(data.track) do
        parts.tile(ctx, list, {quality = parts.quality(entry.item), label = string.format('%02d', i), star = i > 1,
            need = i > 1 and number(entry.threshold) or '参与活动', rewards = {entry.item}, alternate = entry.alternate})
    end

    local total = 0
    for _, day in ipairs(data.days) do for _, task in ipairs(day.tasks) do total = total + task.stars end end
    heading(root, 'challenges', '每日挑战', '全部完成共 ' .. total .. ' 颗星星')
    local days = root:tag('div'):addClass('td2-st-daily')
    for _, day in ipairs(data.days) do
        local node = days:tag('div')
        node:tag('h3'):wikitext('第 ' .. day.day .. ' 天')
        for _, task in ipairs(day.tasks) do
            local row = node:tag('div'):addClass('sd-objective'):attr('id', 'challenge-' .. task.uid)
            parts.amount(row, task.amount, number)
            row:tag('div'):wikitext(task.task)
            local stars = row:tag('div'):addClass('td2-st-stars'):attr('title', task.stars .. ' 颗星星')
            stars:tag('span'):wikitext(tostring(task.stars))
            picture(stars, parts.icons.star, 'td2-st-icon', '32')
        end
    end
    return tostring(root)
end

return p
