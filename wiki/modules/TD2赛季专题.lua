local p = {}
local look = mw.loadData('Module:TD2赛季奖励外观')
p.icons = look.icons
local numerals = {'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'}

local function roman(n)
    return numerals[n] or tostring(n)
end

-- mw.loadData arrays support ipairs but not the length operator.
local function count(items)
    local n = 0
    for _ in ipairs(items) do n = n + 1 end
    return n
end

function p.picture(parent, file, class, size)
    if file then
        parent:tag('span'):addClass(class):attr('aria-hidden', 'true')
            :wikitext('[[File:' .. file .. '|' .. size .. 'px|link=|alt=]]')
    end
end

-- 合集图只显示其中一格。位置用百分比表示，格子随版面缩放。
local function sprite(parent, class, sheet, cell, width)
    local columns = sheet.columns
    parent:tag('span'):addClass(class .. ' sd-art'):attr('aria-hidden', 'true')
        :tag('span'):attr('style', string.format('width:%d%%;left:-%d%%;top:-%d%%',
            columns * 100, cell % columns * 100, math.floor(cell / columns) * 100))
        :wikitext('[[File:' .. sheet.file .. '|' .. width * columns .. 'px|link=|alt=]]')
end
p.sprite = sprite

-- 物品图依次取：条目自带的图、所在栏目的合集图、奖励外观合集图。
-- 外观合集图按游戏奖励格的取景排好，整格显示即可。通用武器皮肤与装备染色是贴图，用圆形的一张；改模型的皮肤直接显示整枪。
local widths = {tile = 256, list = 128, disc = 112}

function p.art(parent, class, item, size, sheet)
    local known = item.uid and look.items[item.uid]
    local shared = known and known.sheet
    if shared == 'disc' or shared and not item.image and not (sheet and item.cell) then
        sprite(parent, class .. (shared == 'disc' and ' sd-disc' or ' sd-look'), look.sheets[shared], known.cell, widths[shared] or widths.tile)
    elseif item.image then p.picture(parent, item.image, class, size)
    elseif sheet and item.cell then sprite(parent, class, sheet, item.cell, 128) end
end

function p.quality(item)
    local known, product = item.uid and look.items[item.uid], item.blueprint and look.items[item.blueprint]
    return item.quality or known and known.quality or product and product.quality
end

-- 三级结构：顶部栏目 → 左侧选择 → 右侧内容。右侧一次只展开选中的一项。
local function split(root)
    local layout = root:tag('div'):addClass('sd-split')
    local picker = layout:tag('div'):addClass('sd-picker')
    return picker, layout:tag('div'):addClass('sd-view')
end

-- 标题行右侧留给本节的摘要。
local function part(root, id, title)
    local block = root:tag('div'):addClass('sd-section'):attr('id', id)
    local head = block:tag('div'):addClass('sd-head')
    head:tag('h3'):wikitext(title)
    return block, head
end

local function rail(root, name)
    return root:tag('div'):addClass('sd-rail'):attr('role', 'navigation'):attr('aria-label', name)
end

local function jump(nav, id, text)
    nav:wikitext('[[#' .. id .. '|' .. text .. ']]')
end

local function guide(ctx, node, id)
    local text = ctx.frame:expandTemplate{title = ctx.guide, args = {[1] = id}}
    if mw.text.trim(text) ~= '' then node:tag('div'):addClass('sd-guide'):wikitext(text) end
end

-- 随机掉落沿用游戏奖励栏的称呼与图标。
local pools = {
    ['装备池'] = {name = '装备物品', quality = 'Orange', image = look.icons.gear},
    ['装备与配件池'] = {name = '装备物品', quality = 'Orange', image = look.icons.gear},
    ['制作材料池'] = {name = '制作材料', image = look.icons.material}
}

-- 与游戏相同：品质色条、图标、数量、名称。
local function grant(ctx, node, item)
    node:addClass('sd-grant'):attr('data-quality', p.quality(item))
    local known = item.uid and look.items[item.uid]
    if item.uid then node:attr('data-grant', item.uid) end
    if item.xp then node:attr('data-xp', item.xp) end
    if item.kind then node:attr('data-kind', item.kind) end
    -- 套装部件画所属套装的徽记，装备照片缩到这个大小看不清。
    if known and known.brand then
        node:tag('span'):addClass('sd-icon sd-brand'):attr('aria-hidden', 'true')
            :wikitext(ctx.frame:expandTemplate{title = 'TD2品牌图片', args = {['品牌'] = known.brand, ['用途'] = 'icon', ['链接'] = ''}})
    elseif known and known.row then sprite(node, 'sd-icon sd-look', look.sheets.list, known.row, widths.list)
    else p.art(node, 'sd-icon', item, '64') end
    if item.amount then node:tag('span'):addClass('sd-quantity'):wikitext(ctx.number(item.amount)) end
    node:tag('span'):addClass('sd-grant-name'):wikitext(item.section
        and '[[#' .. item.section .. '|' .. item.name .. ']]' or ctx.link(item.target, item.name, item.anchor))
end

local function rewardList(ctx, parent, title, rows)
    local group = parent:tag('div'):addClass('sd-rewards')
    group:tag('h4'):wikitext(title)
    local list, lines, order = group:tag('ul'), {}, {}
    for _, source in ipairs(rows) do
        local item = source.pool and pools[source.name] or source
        -- 没有数量的同一物品，以及同类随机掉落，合并后注明件数。
        local key = source.pool and item.name or not item.amount and item.uid
        if key and lines[key] then lines[key].count = lines[key].count + (source.pool and source.amount or 1)
        else
            local line = {item = item, count = source.pool and source.amount or 1}
            order[#order + 1] = line
            if key then lines[key] = line end
        end
    end
    for _, line in ipairs(order) do
        local node = list:tag('li')
        grant(ctx, node, line.item)
        if line.count > 1 then node:tag('span'):addClass('sd-count'):wikitext('× ' .. line.count) end
    end
    return list
end

-- 目标数量补足两位，补位的零调暗，与游戏的计数写法一致。
function p.amount(node, value, number)
    local cell = node:tag('b'):addClass('sd-amount')
    if value < 10 then cell:tag('i'):attr('aria-hidden', 'true'):wikitext('0') end
    cell:wikitext(number(value))
end

-- 同一周的侦察目标通常给相同奖励。相同部分只说一次，差异留在各自的目标上。
local function splitRewards(tasks)
    local total, seen = count(tasks), {}
    local function signature(item)
        return (item.uid or item.xp or item.name) .. '/' .. (item.amount or 1)
    end
    for _, task in ipairs(tasks) do
        local once = {}
        for _, item in ipairs(task.rewards) do
            local id = signature(item)
            if not once[id] then
                once[id] = true
                seen[id] = (seen[id] or 0) + 1
            end
        end
    end
    local shared, extras = {}, {}
    for i, task in ipairs(tasks) do
        extras[i] = {}
        for _, item in ipairs(task.rewards) do
            if seen[signature(item)] < total then
                table.insert(extras[i], item)
            elseif i == 1 then
                shared[#shared + 1] = item
            end
        end
    end
    return shared, extras
end

-- 原说明用空行分段。“名称（时间）：”引出的效果各占一行，“持续时间：”“冷却时间：”这类短行排成参数。文字与顺序不变。
local function plain(text)
    return mw.text.trim((text:gsub('<[^>]+>', '')))
end

local function balanced(text)
    return select(2, text:gsub('<span', '')) == select(2, text:gsub('</span', ''))
end

local function labelled(text)
    local colon = text:find('：', 1, true)
    if not colon then return end
    local head, body = text:sub(1, colon - 1), text:sub(colon + #'：')
    local name = plain(head)
    if plain(body) ~= '' and name ~= '' and not name:find('，', 1, true) and not name:find('。', 1, true)
        and not head:find('<br>', 1, true) and balanced(head) then return head, body end
end

local function parameter(line)
    local head, body = labelled(line)
    local name = head and plain(head):gsub('（.*', '')
    if head and (name:find('时间', 1, true) or name:find('冷却', 1, true) or name:find('消耗', 1, true))
        and #plain(line) <= 90 then return head, body end
end

local function copy(node, text)
    -- 原文有时在半句话中间换行，紧接着是强调色。只有前面是句号或冒号时才算另起一行。
    text = text:gsub('(...)(<span class="sd%-emphasis">)<br>', function(before, tag)
        if before ~= '。' and before ~= '：' and before ~= 'br>' then return before .. tag end
    end)
    -- 星号紧跟前面的数值，不单独换行。
    text = text:gsub('(%d)</b>(%d+)', '%1%2</b>'):gsub('%*', '&#8288;*'):gsub('<br>%s*<br>', '<br><br>'):gsub('<br><br>%s*<br>', '<br><br>') .. '<br><br>'
    local list
    for paragraph in text:gmatch('(.-)<br><br>') do
        local lines, facts, parallel = {}, {}, 0
        -- “名称：”单独成行时，后面各行都是它的内容。
        local joined, headed = paragraph:gsub('^([^<]*：)<br>', '%1')
        if headed > 0 and labelled((joined:gsub('<br>.*', ''))) then paragraph = joined else headed = 0 end
        for line in (paragraph .. '<br>'):gmatch('(.-)<br>') do
            local head, body = parameter(line)
            if head then facts[#facts + 1] = {head, body}
            elseif plain(line) ~= '' then
                lines[#lines + 1] = line
                if labelled(line) then parallel = parallel + 1 end
            end
        end
        local rest = table.concat(lines, '<br>')
        if rest ~= '' then
            list = nil
            local head, body = labelled(rest)
            -- 几行各有名称时是并列的条目，保持原样。
            if head and (headed > 0 or parallel < 2) then
                local row = node:tag('div'):addClass('sd-effect')
                row:tag('div'):addClass('sd-effect-name'):wikitext(head):tag('span'):wikitext('：')
                row:tag('div'):wikitext(body)
            else
                node:tag('p'):wikitext(rest)
            end
        end
        if facts[1] then
            list = list or node:tag('div'):addClass('sd-facts')
            for _, fact in ipairs(facts) do
                local line = list:tag('div')
                line:tag('span'):wikitext(fact[1]):tag('i'):wikitext('：')
                line:tag('b'):wikitext(fact[2])
            end
        end
    end
end

p.split, p.rail, p.jump, p.count = split, rail, jump, count

-- 赛季特有的机制写在全域改装的说明下面。以后的赛季有别的机制时，在这里加一种画法。
local mechanics = {
    ranges = function(card, stages)
        local list = card:tag('div'):addClass('sd-mechanic')
        list:tag('h5'):wikitext('增强轨道'):tag('span'):wikitext('基础区间')
        local track = list:tag('div'):addClass('sd-ranges')
        for stage, values in ipairs(stages) do
            local cell = track:tag('div'):addClass('sd-range')
            cell:tag('b'):wikitext(roman(stage))
            for _, value in ipairs(values) do
                local line = cell:tag('div')
                line:tag('span'):wikitext(value.name)
                line:tag('strong'):wikitext(value.low .. '%–' .. value.high .. '%')
            end
        end
    end
}

-- 主动改装每升一级得到的效果。
local function upgrades(card, rows)
    local list = card:tag('div'):addClass('sd-upgrades')
    list:tag('h5'):wikitext('效果')
    for _, row in ipairs(rows) do
        local line = list:tag('div')
        line:tag('b'):wikitext('<small>等级</small> <i>0</i>' .. row.level)
        line:tag('div'):wikitext(row.text)
    end
end

local function modifier(ctx, list, entry, sheet, kind)
    local card = list:tag('div'):addClass('sd-mod'):attr('id', 'modifier-' .. entry.uid)
    local head = card:tag('div'):addClass('sd-mod-head')
    p.art(head, 'sd-icon', entry, '160', sheet)
    local title = head:tag('div')
    title:tag('h4'):wikitext(entry.name)
    -- 没有收录旅程的赛季不写解锁方式。
    if ctx.journey and (entry.stage or kind == 'active') then
        title:tag('div'):addClass('sd-unlocked'):wikitext(entry.stage
            and ctx.link(ctx.journey, '旅程 ' .. roman(entry.stage) .. ' 解锁', string.format('journey-%02d', entry.stage))
            or '默认解锁')
    end
    local body = card:tag('div'):addClass('sd-mod-body')
    copy(body:tag('div'):addClass('sd-copy'), entry.description)
    if entry.effects then upgrades(body, entry.effects) end
    if entry.surge then
        local line = body:tag('div'):addClass('sd-surge')
        line:tag('h5'):wikitext('涌动')
        line:tag('p'):wikitext(entry.surge)
    end
    if entry.stats then
        local grid = body:tag('div'):addClass('sd-stats'):tag('table'):attr('aria-label', entry.name .. '各等级效果')
        local head = grid:tag('tr')
        head:tag('th'):attr('scope', 'col'):wikitext('属性')
        for level = 1, entry.maximum do head:tag('th'):attr('scope', 'col'):wikitext('等级 ' .. level) end
        for _, stat in ipairs(entry.stats) do
            local row = grid:tag('tr')
            row:tag('th'):attr('scope', 'row'):wikitext(stat.name)
            for _, value in ipairs(stat.values) do row:tag('td'):wikitext(value .. (stat.unit or '')) end
        end
    end
    return body
end

-- 全部改装列在一页：全域改装占满一行，主动改装每项一行，被动与敌方改装排成两列。
local kinds = {['全域改装'] = 'global', ['主动改装'] = 'active', ['被动改装'] = 'passive', ['敌方改装'] = 'enemy'}

function p.modifiers(ctx, root, data)
    local last, section
    for i, group in ipairs(data.groups) do
        local kind, series = group.title:match('^(.-) · (.+)$')
        kind = kind or group.title
        if kind ~= last then
            last, section = kind, root:tag('div'):addClass('sd-mods'):attr('data-kind', kinds[kind])
            section:tag('h2'):wikitext(kind)
        end
        local block = section:tag('div'):addClass('sd-mod-group'):attr('id', 'modifiers-' .. i)
        if series then block:tag('h3'):wikitext(series) end
        local list = block:tag('div'):addClass('sd-mod-list')
        for _, entry in ipairs(group.items) do
            local body = modifier(ctx, list, entry, data.sheet, kinds[kind])
            if kinds[kind] == 'global' then
                for key, draw in pairs(mechanics) do
                    if data[key] and data[key][1] then draw(body, data[key]) end
                end
            end
        end
        if group.note then block:tag('p'):addClass('sd-note'):wikitext(group.note) end
    end
end

local objectives = {
    ['战斗'] = look.icons.combat, ['开放世界'] = look.icons.world, ['活动'] = look.icons.activities,
    ['进度'] = look.icons.progression, ['装备'] = look.icons.equipment
}

function p.journey(ctx, root, data)
    local picker, stages = split(root)
    root:addClass('sd-narrow')
    local nav = rail(picker, '旅程阶段')
    for i, stage in ipairs(data.stages) do
        local id = string.format('journey-%02d', i)
        jump(nav, id, roman(i))
        local block, head = part(stages, id, stage.title)
        head:tag('span'):addClass('sd-need'):wikitext('完成 ' .. count(stage.tasks) .. ' 项中的 ' .. stage.required .. ' 项')
        block:addClass('sd-stage')
        local tasks = block:tag('div'):addClass('sd-objectives')
        for _, task in ipairs(stage.tasks) do
            local goal = tasks:tag('div'):addClass('sd-goal')
            local row = goal:tag('div'):addClass('sd-objective'):attr('id', 'objective-' .. task.uid)
            if task.amount >= 1000 then tasks:addClass('sd-large-count') end
            row:tag('b'):addClass('sd-amount'):wikitext(ctx.number(task.amount))
            local text = row:tag('div'):addClass('sd-objective-text'):tag('div'):addClass('sd-condition')
            if task.requires[1] then jump(text, string.format('journey-%02d', task.requires[1]), task.task)
            else text:wikitext(task.task) end
            if task.kind then
                local kind = row:tag('span'):addClass('sd-kind')
                p.picture(kind, objectives[task.kind], 'sd-icon', '64')
                kind:tag('span'):wikitext(task.kind)
            end
            local detail = goal:tag('div'):addClass('sd-objective-detail')
            if task.rewards[1] then rewardList(ctx, detail, '目标奖励', task.rewards) end
            guide(ctx, detail, task.uid)
        end
        local side = block:tag('div'):addClass('sd-side')
        if stage.unlocks[1] then
            local unlock = side:tag('div'):addClass('sd-rewards sd-unlock')
            unlock:tag('h4'):wikitext('解锁改装')
            local list = unlock:tag('ul')
            for _, entry in ipairs(stage.unlocks) do
                local line = list:tag('li'):addClass('sd-grant')
                p.art(line, 'sd-icon', entry, '64', data.sheet)
                line:tag('span'):addClass('sd-grant-name')
                    :wikitext(ctx.link(ctx.modifiers, entry.name, 'modifier-' .. entry.uid))
            end
        end
        rewardList(ctx, side, '阶段奖励', stage.rewards)
        guide(ctx, block, stage.uid)
    end
end

-- 季票、活动通行证、里程碑、星级与活动奖励共用的奖励格，每格高度相同。
-- 季票格（mark）按游戏季票：底色取第一项奖励的品质，免费与多重奖励各有一条横幅，免费优先。
-- 活动格按游戏活动页：顶端是条件，中间是图，底部是品质色条、名称与类别。
local vanity = {
    ['服装'] = true, ['武器皮肤'] = true, ['装备染色'] = true, ['武器外观'] = true, ['技能外观'] = true,
    ['臂章'] = true, ['背包挂饰'] = true
}

-- 一项奖励的图、名称与类别。
local function reward(ctx, node, tile, item, plan, times, cell)
    local face, known = node:tag('div'):addClass('sd-face'), item.uid and look.items[item.uid]
    -- 季票合图把同级的几件物品画在一起，也不区分贴图皮肤，这两种情况改用这一项自己的图。
    if cell and not (known and known.sheet == 'disc') then sprite(face, 'sd-picture', tile.sheet, cell, 256)
    else p.art(face, item.kind == '臂章' and 'sd-single sd-patch' or 'sd-single', item, '256') end
    if tile.mark then face:tag('b'):addClass('sd-mark'):wikitext(tile.mark) end
    local list = node:tag('div'):addClass('sd-items')
    local text = list:tag('div'):attr('data-grant', item.uid)
    local name = text:tag('span'):wikitext(ctx.link(item.target, item.name, item.anchor))
    local amount = item.amount or (times or 1) > 1 and times
    if amount then name:tag('b'):wikitext(' × ' .. ctx.number(amount)) end
    if item.kind and item.kind ~= '贮藏箱' and not (item.blueprint and item.name:find('图纸')) then
        local kind = text:tag('small'):wikitext(item.kind)
        if plan then kind:tag('span'):attr('data-grant', plan.uid):attr('title', plan.name):wikitext(' + 图纸') end
    end
    return face, list
end

local function tone(item)
    return (vanity[item.kind] or item.amount) and 'Vanity' or p.quality(item)
end

function p.tile(ctx, grid, tile)
    -- 图纸跟着同级的成品写，不另占一项；重复的同一物品合成一项。
    local rows, plans, times = {}, {}, {}
    for _, item in ipairs(tile.rewards) do
        for _, other in ipairs(tile.rewards) do
            if item.blueprint and item.blueprint == other.uid then plans[other.uid] = item end
        end
    end
    for _, item in ipairs(tile.rewards) do
        if item.uid and not item.amount then times[item.uid] = (times[item.uid] or 0) + 1 end
        if not (item.blueprint and plans[item.blueprint]) and (times[item.uid] or 1) == 1 then rows[#rows + 1] = item end
    end
    local first, several = rows[1], #rows > 1
    local node = grid:tag('div'):addClass('sd-level'):attr('id', tile.id):attr('data-track', tile.track)
        :attr('data-quality', tile.quality)
    if not tile.mark then node:addClass('sd-step') end
    if tile.need or tile.label then
        local head = node:tag('div'):addClass('sd-step-head')
        if tile.label then head:tag('span'):wikitext(tile.label) end
        if tile.need then
            local need = head:tag('b'):wikitext(tile.need)
            if tile.star then p.picture(need, look.icons.star, 'sd-icon', '32') end
        end
    end
    local free = tile.track == 'free'
    local band = free and '免费物品' or tile.mark and (several or tile.rewards[2]) and '多重奖励'
    if band then node:tag('div'):addClass('sd-band'):attr('data-band', free and 'free' or tile.track):wikitext(band) end
    local face, list = reward(ctx, node, tile, first, plans[first.uid], times[first.uid], not several and tile.cell)
    if tile.alternate then
        list:tag('div'):addClass('sd-alternate'):wikitext('替代奖励 ' .. ctx.link(tile.alternate.target, tile.alternate.name))
    end
    -- 多重奖励在格子里只画第一项并写明还有几项。全部奖励跟在后面，脚本把它收成点开的浮层。
    if several then
        face:tag('b'):addClass('sd-plus'):wikitext('+' .. #rows - 1)
        local all = node:tag('div'):addClass('sd-all')
        for i, item in ipairs(rows) do
            reward(ctx, all:tag('div'):addClass('sd-cell'):attr('data-quality', tone(item)),
                {mark = i == 1 and tile.mark}, item, plans[item.uid], times[item.uid])
        end
    end
end

function p.pass(ctx, root, data)
    local book = root:tag('div'):addClass('sd-pass sd-book')
    local nav = book:tag('div'):addClass('sd-tiers'):attr('role', 'navigation'):attr('aria-label', '季票等级')
    local pages = book:tag('div'):addClass('sd-pages')
    local grid
    for i, tier in ipairs(data.levels) do
        if (i - 1) % 10 == 0 then
            local id = string.format('levels-%03d', i)
            jump(nav, id, i .. '–' .. math.min(i + 9, count(data.levels)))
            grid = pages:tag('div'):addClass('sd-page'):attr('id', id)
        end
        local first = tier.rewards[1]
        p.tile(ctx, grid, {id = string.format('level-%03d', i), track = tier.track, cell = tier.cell, sheet = data.sheet,
            quality = tone(first) or tier.quality,
            mark = tostring(i), rewards = tier.rewards})
    end
end

local function week(ctx, root, data, entry)
    local block = root:tag('div'):addClass('sd-section sd-scout'):attr('id', string.format('scout-%02d', entry.week))
        :attr('data-release', entry.start):attr('data-hvt', entry.hvt and '1' or '0')
    local brief = block:tag('div'):addClass('sd-brief')
    brief:tag('h3'):wikitext(entry.title)
    if entry.start then
        local timing = brief:tag('div'):addClass('sd-timing')
        timing:tag('span'):addClass('sd-release'):wikitext(ctx.now < entry.start and '尚未开放' or '开放时间')
        ctx.period(timing:tag('span'):addClass('td2-st-from'), {start = entry.start, finish = ctx.season.finish})
    end
    brief:tag('div'):addClass('sd-intel'):wikitext(entry.intel)

    local shared, extras = splitRewards(entry.tasks)
    local tasks = block:tag('div'):addClass('sd-tasks')
    for i, task in ipairs(entry.tasks) do
        local row = tasks:tag('div'):addClass('sd-task'):attr('id', 'objective-' .. task.uid)
        row:tag('span'):addClass('sd-number'):wikitext(tostring(i))
        local text = row:tag('div'):addClass('sd-task-text')
        text:tag('div'):addClass('sd-answer'):tag('strong'):wikitext(task.task)
        text:tag('div'):addClass('sd-clue'):wikitext(task.clue)
        guide(ctx, text, task.uid)
        row:tag('b'):addClass('sd-amount'):wikitext('×' .. ctx.number(task.amount))
    end
    guide(ctx, tasks, entry.uid)
    if entry.recording then require('Module:TD2通讯').render(block, entry.recording, look.comms[entry.recording.uid], ctx.corners) end
    local side = block:tag('div'):addClass('sd-side')
    -- 录音本身是这一周的收藏品奖励，排在随机掉落之前。
    local rewards, comms = {}, entry.recording and {name = '收藏品', image = look.icons.recording,
        section = 'recording-' .. entry.recording.uid}
    for _, item in ipairs(entry.rewards) do
        if comms and item.pool then rewards[#rewards + 1], comms = comms, nil end
        rewards[#rewards + 1] = item
    end
    rewards[#rewards + 1] = comms
    rewardList(ctx, side, '本周奖励', rewards)
    if shared[1] or extras[1][1] then
        local list = rewardList(ctx, side, shared[1] and '每项目标奖励' or '目标奖励', shared)
        for i, items in ipairs(extras) do
            for _, item in ipairs(items) do
                local line = list:tag('li')
                grant(ctx, line, item)
                line:tag('span'):addClass('sd-count'):wikitext('目标 ' .. i)
            end
        end
    end
end

function p.manhunt(ctx, root, data)
    ctx.corners = ctx.frame:expandTemplate{title = 'TD2边框角节点', args = {}}
    local picker, view = split(root)
    local target = picker:tag('div'):addClass('sd-target')
    target:tag('span'):wikitext('主要目标')
    target:tag('strong'):wikitext(data.target)
    local nav = rail(picker, '侦察周次')
    p.picture(view, ctx.season.dossier, 'sd-dossier', '1024')
    for _, entry in ipairs(data.weeks) do
        local opens = mw.html.create('span'):addClass('sd-week-day')
        if entry.start then ctx.day(opens, entry.start) end
        jump(nav, string.format('scout-%02d', entry.week),
            '<span class="sd-week">' .. entry.title .. '</span>' .. tostring(opens))
        week(ctx, view, data, entry)
    end
    if data.extra and data.extra[1] then
        jump(nav, 'manhunt-comms', '<span class="sd-week">其他通讯</span>')
        local block = part(view, 'manhunt-comms', '其他通讯')
        block:addClass('sd-other-comms')
        for _, clip in ipairs(data.extra) do
            require('Module:TD2通讯').render(block, clip, look.comms[clip.uid], ctx.corners)
        end
    end
end

return p
