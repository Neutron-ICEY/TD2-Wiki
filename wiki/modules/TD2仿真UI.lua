-- 仿真界面功能块：固定壳体（preset）加引线标注。参数写在 Module:TD2仿真UI/<数据页>，
-- 调用 {{#invoke:TD2仿真UI|render|<数据页>|<功能块>}}。
-- 灰机 MediaWiki 约束：整块输出一行（解析器不会插入 <p>），只用 div/span/ol/li 与 [[File:]]，
-- 宽度与折线偏移只用离散 class（行内自定义属性会被 Sanitizer 剥离）。样式在 Reader「仿真界面与引线标注」。
local p = {}

local WIDTHS = {[320] = true, [360] = true, [400] = true, [440] = true}
local STYLES = {line = true, key = true}
local OFFSETS = {[-12] = 'n12', [-8] = 'n8', [-4] = 'n4', [4] = '4', [8] = '8', [12] = '12'}
local COLORS = {red = true, blue = true, yellow = true, proto = true, gear_set = true, shd = true}
local QUALITIES = {exotic = true, named = true, high_end = true, gear_set = true, prototype = true}

local CORE = {
	red = '[[File:TD2-UI-Red-Icon.png|20px|link=|alt=]]',
	blue = '[[File:TD2-UI-Blue-Icon.png|20px|link=|alt=]]',
	yellow = '[[File:TD2-UI-Yellow-Icon.png|20px|link=|alt=]]',
}
local MINOR = {
	red = '[[File:TD2-UI-CoreMinorRed-Icon.png|20px|link=|alt=]]',
	blue = '[[File:TD2-UI-CoreMinorBlue-Icon.png|20px|link=|alt=]]',
	yellow = '[[File:TD2-UI-CoreMinorYellow-Icon.png|20px|link=|alt=]]',
}
local MOD = {
	red = '[[File:TD2-UI-ModOffense-Icon.png|20px|link=|alt=]]',
	blue = '[[File:TD2-UI-ModDefense-Icon.png|20px|link=|alt=]]',
	yellow = '[[File:TD2-UI-ModUtility-Icon.png|20px|link=|alt=]]',
	empty = '[[File:TD2-UI-GearModSlot-Icon.png|20px|link=|alt=]]',
}
local GEAR = {
	mask = '[[File:TD2-Gear-Mask-Icon.png|40px|link=|alt=]]',
	chest = '[[File:TD2-Gear-Chest-Icon.png|40px|link=|alt=]]',
	backpack = '[[File:TD2-Gear-Backpack-Icon.png|40px|link=|alt=]]',
	gloves = '[[File:TD2-Gear-Gloves-Icon.png|40px|link=|alt=]]',
	holster = '[[File:TD2-Gear-Holster-Icon.png|40px|link=|alt=]]',
	kneepads = '[[File:TD2-Gear-Kneepads-Icon.png|40px|link=|alt=]]',
}
local WEAPON_ATTRIBUTE = {
	core = '[[File:TD2-UI-CoreAttributeWeapon-Icon.png|20px|link=|alt=]]',
	minor = '[[File:TD2-UI-AttributeWeapon-Icon.png|20px|link=|alt=]]',
}
local TALENT = '[[File:TD2-UI-TalentSlot-Icon.png|20px|link=|alt=]]'
local SPACER = '<span class="co-sp"><span class="co-pin"></span></span>'

local function fail(message)
	error('TD2仿真UI：' .. message, 0)
end

-- 读者文案只作纯文字：转义后不再被解析为链接、模板或加粗，也不得换行。
local function text(value, field)
	if type(value) == 'number' then value = tostring(value) end
	if type(value) ~= 'string' or value == '' then fail('缺少 ' .. field) end
	if value:find('[\r\n]') then fail(field .. ' 不能换行') end
	return mw.text.nowiki(value)
end

local function pick(map, key, field)
	local value = map[key]
	if not value then fail(field .. ' 不支持：' .. tostring(key)) end
	return value
end

local function list(value, field, low, high)
	if type(value) ~= 'table' then fail('缺少 ' .. field) end
	local out = {}
	for _, item in ipairs(value) do out[#out + 1] = item end
	if #out < low or #out > high then fail(field .. ' 数量须为 ' .. low .. '–' .. high) end
	return out
end

local function percent(value, field)
	local n = tonumber(value)
	if not n or n < 0 or n > 100 then fail(field .. ' 须为 0–100') end
	return ' style="width:' .. (math.floor(n * 10 + .5) / 10) .. '%"'
end

local function span(class, inner)
	return '<span class="' .. class .. '">' .. inner .. '</span>'
end

local function div(class, inner)
	return '<div class="' .. class .. '">' .. inner .. '</div>'
end

local PRESETS, SLOTS = {}, {}

SLOTS['loadout-compare'] = {'build1', 'build2', 'build3', 'build4', 'tools', 'stats1', 'stats2', 'stats3', 'stats4'}
function PRESETS.loadoutCompare(item, A)
	local out = {}
	for i, build in ipairs(list(item.builds, 'builds', 1, 4)) do
		local pills = {}
		for _, group in ipairs({{build.cores, CORE, 'cores'}, {build.minors, MINOR, 'minors'}}) do
			local counts = list(group[1], group[3], 3, 3)
			local cells = {}
			for j, color in ipairs({'red', 'blue', 'yellow'}) do
				cells[j] = span('mk-pill', span('mk-pico', group[2][color]) .. text(counts[j], group[3]))
			end
			pills[#pills + 1] = span('mk-pgroup', table.concat(cells))
		end
		pick(COLORS, build.color, 'color')
		out[#out + 1] = div('mk-tab mk-c-' .. build.color,
			span('mk-tab-body', span('mk-tab-name', text(build.name, 'name')) .. span('mk-tab-sub', text(build.weapon, 'weapon'))
				.. span('mk-pills', table.concat(pills)))
			.. (i == 1 and span('mk-star', '★') or '') .. A('build' .. i))
	end
	out[#out + 1] = div('mk-tools', span('mk-btn', '+ 复制当前配装') .. span('mk-btn', '+ 新建基准') .. A('tools'))
	out[#out + 1] = div('mk-section', '属性汇总')
	local stats = list(item.stats, 'stats', 2, 8)
	if #stats % 2 == 1 then fail('stats 须成对排列') end
	for row = 1, #stats / 2 do
		local cells = {}
		for k = 0, 1 do
			local stat = stats[row * 2 - 1 + k]
			cells[#cells + 1] = span('mk-stat', span('mk-sl', text(stat.label, 'label'))
				.. span(stat.emph and 'mk-sv is-emph' or 'mk-sv', text(stat.value, 'value')))
		end
		out[#out + 1] = div('mk-stats', table.concat(cells) .. A('stats' .. row))
	end
	return div('mk mk-compare', table.concat(out))
end

SLOTS['gear-slot'] = {'quality', 'core', 'attr1', 'attr2', 'attr3', 'mod', 'talent'}
function PRESETS.gearSlot(item, A)
	pick(QUALITIES, item.quality, 'quality')
	local core = item.core or fail('缺少 core')
	local out = {
		div('mk-head', span('mk-head-ico', pick(GEAR, item.slot, 'slot'))
			.. div('mk-title', div('mk-name', text(item.name, 'name')) .. div('mk-sub', text(item.sub, 'sub'))) .. A('quality')),
		div('mk-row mk-core', span('mk-ico', pick(CORE, core.color, 'core.color')) .. span('mk-k', text(core.label, 'core.label'))
			.. span('mk-v', text(core.value, 'core.value')) .. A('core')),
		div('mk-section', '属性'),
	}
	for i, attr in ipairs(list(item.attrs, 'attrs', 1, 3)) do
		out[#out + 1] = div('mk-row', span('mk-ico', pick(MINOR, attr.color, 'attrs.color')) .. span('mk-k', text(attr.label, 'attrs.label'))
			.. span('mk-v', text(attr.value, 'attrs.value')) .. A('attr' .. i))
	end
	if item.mod then
		local mod = item.mod
		out[#out + 1] = div('mk-row', span('mk-ico', pick(MOD, mod.color or 'empty', 'mod.color')) .. span('mk-k', text(mod.label, 'mod.label'))
			.. span(mod.color and 'mk-v' or 'mk-v is-dim', text(mod.value, 'mod.value')) .. A('mod'))
	end
	if item.talent then
		out[#out + 1] = div('mk-row mk-talent', span('mk-ico', TALENT) .. span('mk-k', text(item.talent, 'talent')) .. A('talent'))
	end
	return div('mk mk-gear mk-q-' .. item.quality, table.concat(out))
end

SLOTS['weapon-drawer'] = {'head', 'expertise', 'roll1', 'roll2', 'roll3', 'talent', 'mods', 'search'}
function PRESETS.weaponDrawer(item, A)
	local expertise = tonumber(item.expertise)
	if not expertise or expertise < 0 or expertise > 30 then fail('expertise 须为 0–30') end
	local out = {
		div('mk-dhead', div('mk-title', div('mk-kicker', text(item.kicker, 'kicker')) .. div('mk-name', text(item.name, 'name')))
			.. span('mk-btn', '完成') .. A('head')),
		div('mk-section', '武器属性、专精与天赋'),
		div('mk-row', span('mk-k', '武器专精等级') .. span('mk-field', text(expertise, 'expertise'))
			.. span('mk-slide', span('mk-bar', '<span' .. percent(expertise / 30 * 100, 'expertise') .. '></span>')
				.. span('mk-range', '范围：0 – 30')) .. A('expertise')),
	}
	for i, roll in ipairs(list(item.rolls, 'rolls', 1, 3)) do
		out[#out + 1] = div('mk-row mk-roll', span('mk-ico', WEAPON_ATTRIBUTE[i == 1 and 'core' or 'minor'])
			.. span('mk-select', text(roll.label, 'rolls.label')) .. span('mk-field', text(roll.value, 'rolls.value'))
			.. span('mk-slide', span('mk-bar', '<span' .. percent(roll.fill, 'rolls.fill') .. '></span>')
				.. span('mk-range', '范围：' .. text(roll.range, 'rolls.range'))) .. A('roll' .. i))
	end
	out[#out + 1] = div('mk-row', span('mk-ico', TALENT) .. span('mk-k mk-narrow', '固定天赋')
		.. span('mk-select', text(item.talent, 'talent')) .. A('talent'))
	out[#out + 1] = div('mk-section', '武器配件插槽')
	local mods = {}
	for _, mod in ipairs(list(item.mods, 'mods', 1, 4)) do
		mods[#mods + 1] = span('mk-mod', span('mk-mod-slot', text(mod.slot, 'mods.slot') .. (mod.fixed and span('mk-chip', '固定') or ''))
			.. span('mk-mod-v', text(mod.value, 'mods.value')))
	end
	out[#out + 1] = div('mk-mods', span('mk-mod-grid', table.concat(mods)) .. A('mods'))
	out[#out + 1] = div('mk-section', '更换武器')
	out[#out + 1] = div('mk-row', span('mk-search', '搜索武器名、型号或拼音…'))
	out[#out + 1] = div('mk-row', span('mk-select', '全部类别') .. span('mk-select', '全部品质') .. A('search'))
	return div('mk mk-drawer', table.concat(out))
end

SLOTS['batch'] = {'core', 'minor', 'mods', 'proto', 'expertise', 'scale'}
local BATCH = {
	{'core', '核心属性', {{'全火', 'red'}, {'全蓝', 'blue'}, {'全黄', 'yellow'}}},
	{'minor', '次要属性', {{'暴击机率', 'select'}, {'设次要1'}, {'设次要2'}}},
	{'mods', '装备插件', {{'暴击伤害', 'select'}, {'应用全部'}}},
	{'proto', '原型品质', {{'全原型', 'proto'}, {'全常规'}}},
	{'expertise', '武器专精', {{'0级'}, {'15级'}, {'25级'}, {'30级'}}},
	{'scale', '词条数值', {{'100%'}, {'95%'}, {'75%'}, {'50%'}}},
}
-- 批量设置的行与按钮即模拟器界面本身，参数只提供标注。
function PRESETS.batch(_, A)
	local out = {}
	for _, row in ipairs(BATCH) do
		local controls = {}
		for _, control in ipairs(row[3]) do
			local kind = control[2]
			controls[#controls + 1] = span(kind == 'select' and 'mk-select' or kind and 'mk-btn mk-t-' .. kind or 'mk-btn', control[1])
		end
		out[#out + 1] = div('mk-row mk-batch', span('mk-k mk-narrow', row[2]) .. span('mk-controls', table.concat(controls)) .. A(row[1]))
	end
	return div('mk mk-batch-panel', div('mk-dhead', div('mk-name', '批量设置')) .. table.concat(out))
end

SLOTS['result-compare'] = {'scenario', 'status', 'header', 'delta1', 'delta2', 'delta3', 'delta4', 'band'}
function PRESETS.resultCompare(item, A)
	local chips = {}
	for _, chip in ipairs(list(item.scenario, 'scenario', 1, 6)) do chips[#chips + 1] = span('mk-chip', text(chip, 'scenario')) end
	local series = list(item.series, 'series', 2, 2)
	local heads = {}
	for i, s in ipairs(series) do
		pick(COLORS, s.color, 'series.color')
		local name = text(s.name, 'series.name'):gsub(' · (.+)$', span('mk-sep', ' · ') .. span('mk-model', '%1'))
		heads[i] = span('mk-th mk-end mk-series mk-c-' .. s.color, span('mk-t', name))
	end
	local cells = {span('mk-th', span('mk-t', '指标')), heads[1], heads[2], span('mk-th mk-d', span('mk-t', '差值') .. A('header'))}
	for i, row in ipairs(list(item.rows, 'rows', 1, 4)) do
		local trend = row.better and 'mk-up' or 'mk-down'
		cells[#cells + 1] = span('mk-td', text(row.label, 'rows.label'))
		cells[#cells + 1] = span('mk-td mk-end', text(row.v1, 'rows.v1'))
		cells[#cells + 1] = span('mk-td mk-end', text(row.v2, 'rows.v2'))
		cells[#cells + 1] = span('mk-td mk-d ' .. trend, span('mk-dv', text(row.delta, 'rows.delta')) .. A('delta' .. i))
	end
	local band = {}
	for _, segment in ipairs(list(item.band, 'band', 1, 12)) do
		pick(COLORS, segment.color, 'band.color')
		band[#band + 1] = '<span class="mk-c-' .. segment.color .. '"' .. percent(segment.width, 'band.width') .. '></span>'
	end
	return div('mk mk-result', div('mk-strip', table.concat(chips) .. A('scenario'))
		.. div('mk-status', span('mk-dot', '') .. span('mk-k', text(item.status, 'status')) .. A('status'))
		.. div('mk-tbl', table.concat(cells))
		.. div('mk-band-row', span('mk-lab', '累计伤害领先') .. span('mk-band', table.concat(band)) .. A('band')))
end

SLOTS['threat-timeline'] = {'enemy1', 'enemy2', 'enemy3', 'enemy4'}
function PRESETS.threatTimeline(item, A)
	local colors = {P1 = 'red', P2 = 'blue', D1 = 'decoy'}
	local ticks = {}
	for t = 0, 60, 10 do ticks[#ticks + 1] = span('mk-tick', tostring(t)) end
	local rows = {div('mk-section', '仇恨归属'), div('mk-row', span('mk-lab', '秒')
		.. span('mk-axis', table.concat(ticks)) .. SPACER)}
	for i, track in ipairs(list(item.tracks, 'tracks', 1, 4)) do
		local intervals, start = {}, 0
		for _, segment in ipairs(list(track, 'track', 1, 12)) do
			local target, finish = segment[1], tonumber(segment[2])
			local color = pick(colors, target, 'target')
			if not finish or finish <= start or finish > 60 then fail('锁定区间须按时间递增') end
			intervals[#intervals + 1] = '<span class="mk-c-' .. color .. '"'
				.. percent((finish - start) / 60 * 100, 'duration') .. '>' .. target .. '</span>'
			start = finish
		end
		if start ~= 60 then fail('锁定区间须覆盖 60 秒') end
		rows[#rows + 1] = div('mk-row', span('mk-lab', 'E' .. i)
			.. span('mk-track', table.concat(intervals)) .. A('enemy' .. i))
	end
	return div('mk mk-timeline', table.concat(rows))
end

local RENDER = {
	['threat-timeline'] = PRESETS.threatTimeline,
	['loadout-compare'] = PRESETS.loadoutCompare,
	['gear-slot'] = PRESETS.gearSlot,
	['weapon-drawer'] = PRESETS.weaponDrawer,
	['batch'] = PRESETS.batch,
	['result-compare'] = PRESETS.resultCompare,
}

-- 一个功能块：壳体 + 锚点 + 图例，全部由参数生成。顺序即编号；at 只能是 preset 的语义槽位。
function p.block(data)
	local render = RENDER[data.preset] or fail('未知 preset：' .. tostring(data.preset))
	local style = data.style or 'line'
	if not STYLES[style] then fail('未知 style：' .. tostring(style)) end
	local width = tonumber(data.width)
	if not WIDTHS[width] then fail('width 须为 320、360、400 或 440') end
	local caption = text(data.caption, 'caption')
	local known = {}
	for _, slot in ipairs(SLOTS[data.preset]) do known[slot] = true end
	local anchors, legend, count = {}, {}, 0
	for n, callout in ipairs(list(data.callouts, 'callouts', 1, 9)) do
		local at = callout.at
		if not known[at] then fail('未知槽位：' .. tostring(at)) end
		if anchors[at] then fail('槽位重复：' .. at) end
		local dy = callout.dy and tonumber(callout.dy) or 0
		local class = 'co-a'
		if dy ~= 0 then class = class .. ' co-dy-' .. (OFFSETS[dy] or fail('dy 须为 ±4、±8 或 ±12')) end
		local title, body = text(callout.title, 'title'), text(callout.text, 'text')
		anchors[at] = '<span class="' .. class .. '" data-n="' .. n .. '">' .. span('co-pin', span('co-pn', tostring(n)))
			.. span('co-tag', span('co-nd', '') .. span('co-tt', title) .. span('co-td', body)) .. '</span>'
		legend[n] = '<li>' .. span('co-ln', tostring(n)) .. span('co-lt', title) .. span('co-ld', body) .. '</li>'
		count = n
	end
	local placed = {}
	local shell = render(data.item or {}, function(slot)
		if anchors[slot] then placed[#placed + 1] = slot end
		return anchors[slot] or SPACER
	end)
	-- 槽位合法但壳体里没有对应目标（如只有 2 套配装却标注 build3）时同样报错，不静默丢标注。
	if #placed ~= count then fail('有标注没有对应的壳体目标') end
	return '<div class="co co-w-' .. width .. '" data-style="' .. style .. '" role="figure" aria-label="' .. caption .. '">'
		.. '<div class="co-body"><div class="co-stage"><div class="co-shell" aria-hidden="true">' .. shell .. '</div></div>'
		.. '<ol class="co-legend">' .. table.concat(legend) .. '</ol></div>' .. div('co-cap', caption) .. '</div>'
end

function p.render(frame)
	local page, key = frame.args[1], frame.args[2]
	if not page or page == '' or not key or key == '' then fail('需要数据页与功能块名称') end
	local block = mw.loadData('Module:TD2仿真UI/' .. page)[key]
	if not block then fail('数据页 ' .. page .. ' 中没有功能块 ' .. key) end
	return p.block(block)
end

return p
