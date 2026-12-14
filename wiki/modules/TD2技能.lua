local p = {}
local records = require('Module:TD2资料记录')
local modes = {'pve', 'pvp'}
local modeName = {pve='PvE', pvp='PvP', shared='通用'}

local function esc(s)
    return (tostring(s or ''):gsub('&','&amp;'):gsub('<','&lt;'):gsub('>','&gt;'):gsub('"','&quot;'))
end
-- 图片不带替代文字；无相邻名称的图标由容器 role="img" 与 aria-label 提供名称。
local function picture(file, size)
    return '[[File:' .. file .. (size and '|' .. size or '') .. '|link=|alt=]]'
end
local function labelled(text)
    return ' role="img" aria-label="' .. esc(text) .. '" title="' .. esc(text) .. '"'
end
local function title(text)
    return '<h2>' .. esc(text) .. '</h2>'
end
local function railCard(corners, heading, body, icon)
    return '<div class="td2-skill-rail-card td2-frame td2-surface">' .. corners ..
        '<div class="td2-skill-card-head">' .. heading .. (icon or '') .. '</div><div class="td2-skill-card-body">' .. body .. '</div></div>'
end
local function controlList(shared, extra)
    local lines = {}
    for _, list in ipairs({shared, extra}) do
        for _, r in ipairs(list) do
            local name = (r.category ~= '' and esc(r.category) .. ' · ' or '') .. esc(r.name)
            lines[#lines+1] = '<div class="td2-skill-action"><span>' .. name .. '</span><span>' ..
                (r.prompt ~= '' and esc(r.prompt) .. ' ' or '') .. '技能键</span></div>'
        end
    end
    return table.concat(lines)
end
local function rail(frame, family, corners)
    local count = 0
    for _ in ipairs(family.variants) do count = count + 1 end
    local out = {'<div class="td2-skill-rail"><div class="td2-frame td2-surface td2-skill-family">' .. corners ..
        '<div class="td2-skill-card-head"><span>' .. esc(family.name) .. '</span><span class="td2-skill-english" lang="en">' ..
        esc(family.english) .. '</span></div><div class="td2-skill-banner">' ..
        picture(family.banner,'440px') .. '</div><span class="td2-skill-family-count" title="变体数">' .. string.format('%02d',count) .. '</span></div>'}
    local badge = frame:expandTemplate{title='TD2图标',args={['类别']='state',['键']='proficient'}}
    for _,v in ipairs(family.variants) do
        out[#out+1] = '<div class="td2-skill-rail-variant" data-for-variant="' .. v.id .. '"><div class="td2-skill-fallback-name">' .. esc(v.name) .. '</div>'
        local lines = {}
        for _,e in ipairs(v.expertise) do
            lines[#lines+1] = '<div class="td2-equipment-row"><span class="td2-row-label">每级加成：</span><span class="td2-row-value"><strong>' ..
                esc(e.value) .. '</strong> ' .. esc(e.name) .. '</span></div>'
        end
        if #lines > 0 then
            lines[#lines+1] = '<div class="td2-equipment-row"><span class="td2-row-label">等级上限：</span><span class="td2-row-value">' ..
                esc(family.expertise_cap) .. '级</span></div>'
            out[#out+1] = railCard(corners,'专精','<div class="td2-expertise-card">' .. table.concat(lines) .. '</div>',badge)
        end
        local keyboard = controlList(family.controls,v.controls)
        if keyboard ~= '' then out[#out+1] = railCard(corners,'控制',keyboard) end
        out[#out+1] = '</div>'
    end
    return table.concat(out) .. '</div>'
end
local function note(frame, args, id, mode)
    if not id then return '' end
    local row = {['效果ID']=id,['模式']=modeName[mode]}
    local text = records.note(args,row)
    if text == '' then return '' end
    local ref = {name='td2-note-' .. id .. '-' .. mode}
    if mode ~= 'shared' then ref.group = modeName[mode] end
    return frame:extensionTag('ref',text,ref)
end
local function tierName(i)
    return i == 8 and '超载' or '分阶 ' .. (i-1)
end
local function stats(data, marker)
    local out = {'<div role="heading" aria-level="3" class="td2-talent-section-title td2-skill-stats-head">数值' .. marker .. '<span class="td2-skill-level">分阶 0</span></div>',
        '<dl class="td2-weapon-stats">'}
    for _,a in ipairs(data.stats) do
        local values = {}
        for _,value in ipairs(a.values) do values[#values+1] = value end
        local suffix = a.unit ~= '' and '<small' .. (values[1]=='—' and ' hidden' or '') .. '>' .. esc(a.unit) .. '</small>' or ''
        out[#out+1] = '<div class="td2-weapon-stat" data-attribute="' .. a.uid .. '"><dt>' .. esc(a.name) .. '</dt><dd><span data-tier-values="' ..
            esc(table.concat(values,'|')) .. '">' .. esc(values[1]) .. '</span>' .. suffix .. '</dd></div>'
    end
    return table.concat(out) .. '</dl>'
end
local function tierTable(frame, args, v, data, mode, meterStyle, tierNote)
    local meter = '<span class="td2-skill-meter" role="img" aria-label="分阶 0" title="分阶 0" style="' ..
        esc(meterStyle) .. '">' .. string.rep('<i></i>',data.segments) .. '</span>'
    local out = {'<div role="heading" aria-level="3" class="td2-talent-section-title td2-skill-tiers-head">技能分阶' .. tierNote ..
        '<span class="td2-skill-tier-hint">点击切换数值</span></div><div class="td2-skill-tierbar">' .. meter ..
        '<span class="td2-skill-level">分阶 0</span></div><div class="td2-skill-scroll"><table class="td2-skill-tiers" aria-label="' .. esc(v.name) .. ' ' ..
        modeName[mode] .. ' 技能分阶"><tr><th scope="col">分阶</th>'}
    for _,name in ipairs(data.columns) do
        out[#out+1] = '<th scope="col">' .. esc(name) .. '</th>'
    end
    out[#out+1] = '</tr>'
    for i,fields in ipairs(data.rows) do
        out[#out+1] = '<tr data-tier="' .. (i-1) .. '"><th scope="row"><span class="td2-skill-tier-row">' ..
            '<span class="td2-skill-tier-label">' .. tierName(i) .. '</span></span></th>'
        for j,val in ipairs(fields) do
            local highlight = i==8 and val ~= data.rows[i-1][j]
            out[#out+1] = '<td' .. (highlight and ' class="td2-skill-boost"' or '') .. '>' .. esc(val) .. '</td>'
        end
        out[#out+1] = '</tr>'
    end
    out[#out+1] = '</table></div>'
    for i,talents in ipairs(data.talents) do
        for _,t in ipairs(talents) do
            out[#out+1] = '<div class="td2-skill-tier-talent" data-talent-tier="' .. i .. '"><div class="td2-skill-unlock">' .. tierName(i+1) .. ' 解锁</div>' .. frame:expandTemplate{title='TD2天赋资料',
                args={['名称']=esc(t.name) .. note(frame,args,v.id..'-'..t.id,mode),['描述']=frame:preprocess(t.description)}} .. '</div>'
        end
    end
    return table.concat(out)
end
local function workbench(frame,args,f,corners)
    local out = {'<div class="td2-skill-workbench">',rail(frame,f,corners),'<div class="td2-skill-main">',
        '<div class="td2-skill-tabs td2-control-palette" aria-label="技能变体">'}
    for _,v in ipairs(f.variants) do
        out[#out+1] = '<div class="td2-navbox-card td2-frame td2-skill-tab" data-variant="' .. v.id .. '">' .. corners ..
            '<span class="td2-navbox-icon">' .. picture(v.icon) .. '</span><span class="td2-navbox-name">[[#' .. (v.anchor or v.name) .. '|' ..
            esc(v.name) .. ']]<small lang="en">' .. esc(v.english) .. '</small></span></div>'
    end
    out[#out+1] = '</div>'
    for _,v in ipairs(f.variants) do
        local copy = frame:preprocess(v.description):gsub('\n\n+','</p><p>'):gsub('\n','<br>')
        local descriptionNote = note(frame,args,v.id,'shared')
        local anchors = {}
        for _,alias in ipairs(v.aliases) do anchors[#anchors+1] = '<span id="' .. esc(alias) .. '"></span>' end
        out[#out+1] = '<div class="td2-skill-variant" data-panel="' .. v.id .. '" id="' .. esc(v.anchor or v.name) .. '"><div role="heading" aria-level="3" class="td2-skill-fallback-name">' .. esc(v.name) .. '</div>' ..
            table.concat(anchors) ..
            '<div class="td2-skill-inspector-head">' .. picture(v.icon,'72px') .. '<div><div class="td2-skill-inspector-name">' ..
            esc(v.name) .. '</div><div class="td2-skill-inspector-family">' .. esc(f.name) .. ' · 技能</div><div class="td2-skill-inspector-en" lang="en">' .. esc(v.english) .. '</div></div>' ..
            (v.spec_icon and '<span class="td2-skill-inspector-spec"' .. labelled(v.spec) .. '>' ..
                picture(v.spec_icon,'48px') .. '</span>' or '') .. '</div>' ..
            (v.untranslated and frame:expandTemplate{title='未汉化',args={}} or '') ..
            '<div class="td2-talent-description td2-skill-overview"><p>' .. copy .. descriptionNote .. '</p></div>'
        if v.status[1] then
            local names = {}
            for _,name in ipairs(v.status) do names[#names+1] = esc(name) end
            out[#out+1] = '<div class="td2-skill-status">状态效果 · ' .. table.concat(names,'、') .. '</div>'
        end
        for _,mode in ipairs(modes) do
            out[#out+1] = '<div class="td2-brand-panel td2-brand-' .. mode .. ' td2-skill-mode" data-skill-mode="' .. mode .. '">' ..
                stats(v.modes[mode],note(frame,args,v.id,mode)) .. tierTable(frame,args,v,v.modes[mode],mode,f.meter_style,note(frame,args,f.tier_note_id,'shared')) .. '</div>'
        end
        local source = v.source
        local icon = source.icon and '<span class="td2-icon" aria-hidden="true">' .. picture(source.icon) .. '</span>' or ''
        out[#out+1] = '<div role="heading" aria-level="3" class="td2-talent-section-title">获取</div>' ..
            '<div class="td2-inspector-source td2-skill-source"><div class="td2-source-heading"><span class="td2-icon" aria-hidden="true">' ..
            picture(v.icon) .. '</span> ' .. esc(v.name) .. '</div><div class="td2-acquisition-result"><p>' ..
            esc(source.prefix) .. icon .. esc(source.text) .. '</p></div></div></div>'
    end
    return table.concat(out) .. '</div></div>'
end
local function attachments(frame,args,f,corners)
    local out = {'<div class="a-hr" aria-hidden="true"></div>', title('改造模块'), '<div class="td2-skill-mods">'}
    local variants = {}
    for _,v in ipairs(f.variants) do variants[v.id] = v end
    for _,s in ipairs(f.mods) do
        out[#out+1] = '<div class="td2-skill-mod td2-frame">' .. corners .. '<div role="heading" aria-level="3" class="td2-source-heading">' .. esc(s.name) .. '</div>'
        for _,a in ipairs(s.attributes) do
            local ids = {}
            for _,id in ipairs(a.variants) do ids[#ids+1] = id end
            local subset = #ids > 0 and f.variants[#ids+1] ~= nil
            local hint = #ids == 0 and ' <small title="适用变体未核实">[—]</small>' or ''
            local scope = ''
            if a.inactive then
                hint = ' <small>当前版本未生效</small>' .. note(frame,args,a.note_id,'shared')
            elseif subset then
                local icons = {}
                for _,id in ipairs(ids) do
                    local v = variants[id]
                    icons[#icons+1] = '<span class="td2-icon"' .. labelled(v.name) .. '>' .. picture(v.icon) .. '</span>'
                end
                scope = ' <span class="td2-skill-mod-variants">' .. table.concat(icons) .. '</span>'
            end
            out[#out+1] = '<div class="td2-skill-mod-line"' .. (subset and ' data-linked-variants="'..table.concat(ids,' ')..'"' or '') .. '><span>' ..
                esc(a.name) .. hint .. '</span>' .. scope .. '</div>'
        end
        local models = {}
        for _,m in ipairs(s.models) do
            local spec = m.spec_icon ~= '' and '<span class="td2-icon"' .. labelled(m.spec) .. '>' ..
                picture(m.spec_icon) .. '</span>' or ''
            local bonuses = {}
            for _,text in ipairs(m.bonuses) do bonuses[#bonuses+1] = esc(text) end
            if m.availability == 'unconfirmed' then bonuses[#bonuses+1] = '获取来源未证实' end
            models[#models+1] = '<li><span class="td2-skill-mod-name">' .. esc(m.name) .. spec .. '</span><small class="td2-skill-mod-effects">' ..
                (#bonuses > 0 and table.concat(bonuses,'<br>') or '—') .. '</small></li>'
        end
        local label = '插件型号 · ' .. #models .. (f.mod_level and ' · ' .. esc(f.mod_level) .. ' 级 · 橙色品质' or '')
        out[#out+1] = '<div class="td2-skill-models mw-collapsible mw-collapsed" data-expandtext="' .. label .. '" data-collapsetext="' ..
            label .. '"><div class="mw-collapsible-content"><ul>' .. table.concat(models) .. '</ul></div></div></div>'
    end
    return table.concat(out) .. '</div>'
end
function p.render(frame)
    local args = frame:getParent().args
    local f = mw.loadData('Module:TD2技能映射')[args['资料ID']]
    if not f then error('技能族资料身份未配置') end
    local corners = frame:expandTemplate{title='TD2边框角节点',args={}}
    local out = {f.untranslated and frame:expandTemplate{title='未汉化',args={}} or '',
        '<div class="td2-brand td2-skills td2-control-palette td2-inspector" data-td2-inspector="skill" data-brand="' .. esc(f.page) .. '">',
        title('技能属性'), workbench(frame,args,f,corners), attachments(frame,args,f,corners)}
    if f.skins[1] then
        out[#out+1] = title('技能外观') .. '<ul class="td2-skill-skins">'
        for _,s in ipairs(f.skins) do
            out[#out+1] = '<li class="td2-skill-skin td2-frame">' .. corners ..
                '<div class="td2-skill-ring">' .. picture(s.image) .. '</div><div class="td2-skill-skin-name">' .. esc(s.name) .. '</div></li>'
        end
        out[#out+1] = '</ul>'
    end
    if mw.text.trim(args['其他机制'] or '') ~= '' then
        out[#out+1] = title('其他资料') .. frame:preprocess(args['其他机制'])
    end
    for key,value in pairs(args) do
        if tostring(key):match('^天赋脚注:.+:通用$') and mw.text.trim(value) ~= '' then
            out[#out+1] = frame:extensionTag('references','',{})
            break
        end
    end
    out[#out+1] = records.references(frame)
    out[#out+1] = frame:expandTemplate{title='TD2技能导航',args={}} .. '</div>'
    return table.concat(out)
end
return p
