-- 配装伤害模拟器使用指南的图解参数，由 Module:TD2仿真UI 渲染。
-- 界面文字与数值取自默认两套配装（常规AR突袭、原型压力突袭）在无敌靶子默认场景下的结果；
-- 模拟器界面、默认配装或计算规则变化时同步复核。
return {
	loadout = {
		preset = 'loadout-compare',
		width = 400,
		caption = '配装标签与属性汇总',
		item = {
			builds = {
				{name = '常规AR突袭', weapon = '圣艾尔莫引擎', color = 'red', cores = {6, 0, 0}, minors = {8, 0, 0}},
				{name = '原型压力突袭', weapon = '莱克星顿', color = 'blue', cores = {6, 0, 0}, minors = {7, 0, 1}},
			},
			stats = {
				{label = '面板单发/齐射', value = '121,987', emph = true},
				{label = '每分钟射速', value = '1,020'},
				{label = '弹匣容量', value = '70'},
				{label = '暴击机率', value = '49.0%'},
			},
		},
		callouts = {
			{at = 'build1', title = '基准配装', text = '最左侧、带星标，其余配装的差值都以它为参照。'},
			{at = 'build2', title = '属性计数', text = '按颜色统计防具的主属性与次属性数量。'},
			{at = 'tools', title = '新增配装', text = '复制当前配装做对照，或基于默认基准新增一套，最多 4 套。'},
			{at = 'stats1', title = '属性汇总', text = '开火前的静态面板，不含战斗中触发的天赋。'},
		},
	},
	gear = {
		preset = 'gear-slot',
		width = 360,
		caption = '装备槽卡：“土狼”的面具',
		item = {
			slot = 'mask',
			quality = 'exotic',
			name = '“土狼”的面具',
			sub = '奇特 · 面具',
			core = {color = 'red', label = '武器伤害', value = '15%'},
			attrs = {
				{color = 'red', label = '暴击机率', value = '6%'},
				{color = 'red', label = '暴击伤害', value = '12%'},
			},
			mod = {color = 'red', label = '暴击机率', value = '6%'},
			talent = '群体本能',
		},
		callouts = {
			{at = 'quality', title = '品质与部位', text = '色条与底色表示品质，点击卡片打开编辑抽屉。'},
			{at = 'core', title = '主属性', text = '颜色区分攻击、防御与效能。'},
			{at = 'attr1', title = '次属性', text = '每行一条属性及当前数值。'},
			{at = 'mod', title = '插件', text = '插件槽与已装插件的属性。'},
			{at = 'talent', title = '天赋', text = '开关与策略在「已激活套装与天赋」中设置。'},
		},
	},
	weapon = {
		preset = 'weapon-drawer',
		width = 400,
		caption = '武器编辑抽屉：圣艾尔莫引擎',
		item = {
			kicker = '主武器',
			name = '圣艾尔莫引擎',
			expertise = 30,
			rolls = {
				{label = '突击步枪伤害', value = 15, fill = 100, range = '0 – 15%'},
				{label = '生命值伤害', value = 21, fill = 100, range = '0 – 21%'},
				{label = '对离开掩体目标的伤害', value = 10, fill = 100, range = '2 – 10%'},
			},
			talent = '谢幕',
			mods = {
				{slot = '光学仪器', value = '暴击伤害 15%', fixed = true},
				{slot = '弹匣', value = '子弹 40', fixed = true},
				{slot = '下枪管', value = '武器控制力 10%', fixed = true},
				{slot = '枪口', value = '暴击机率 15%', fixed = true},
			},
		},
		callouts = {
			{at = 'expertise', title = '专精等级', text = '0–30 级，数值框与滑杆同步。'},
			{at = 'roll1', title = '武器词条', text = '下拉选择属性，范围按该武器的可取值。'},
			{at = 'talent', title = '天赋', text = '固定天赋只读，可选天赋时为下拉选择。'},
			{at = 'mods', title = '配件插槽', text = '只列实际生效的属性；标「固定」的配件不可更换。'},
			{at = 'search', title = '更换武器', text = '按名称、型号或拼音搜索，可按类别和品质筛选。'},
		},
	},
	batch = {
		preset = 'batch',
		width = 400,
		caption = '批量设置',
		callouts = {
			{at = 'core', title = '核心属性', text = '非固定核心改为全火、全蓝或全黄。'},
			{at = 'minor', title = '次要属性', text = '统一设到次要 1 或次要 2。'},
			{at = 'mods', title = '装备插件', text = '统一装入同一插件或全部清空。'},
			{at = 'proto', title = '原型品质', text = '统一切换为原型或常规。'},
			{at = 'expertise', title = '武器专精', text = '专精设为 0、15、25 或 30 级。'},
			{at = 'scale', title = '词条数值', text = '非固定词条按比例缩放。'},
		},
	},
	result = {
		preset = 'result-compare',
		width = 440,
		caption = '战斗场景与结果对比：无敌靶子',
		item = {
			scenario = {'命中 100%', '爆头 10%', '15 米', '掩体外 100%', '无敌靶子'},
			status = '模拟已完成',
			series = {{name = '常规AR突袭', color = 'red'}, {name = '原型压力突袭', color = 'blue'}},
			rows = {
				{label = '实战平均 DPS', v1 = '7.54M', v2 = '18.60M', delta = '+11.07M', better = true},
				{label = '理论爆发DPS', v1 = '11.87M', v2 = '23.77M', delta = '+11.90M', better = true},
				{label = '总伤害', v1 = '452.1M', v2 = '1.12G', delta = '+664.0M', better = true},
				{label = '射击占比', v1 = '69.0%', v2 = '89.3%', delta = '+20.25%', better = true},
			},
			band = {{color = 'blue', width = 100}},
		},
		callouts = {
			{at = 'scenario', dy = -4, title = '战斗场景', text = '所有配装共用同一组条件。'},
			{at = 'status', title = '自动模拟', text = '改动后自动重算。'},
			{at = 'delta1', title = '差值', text = '相对基准：绿色更好，红色更差。'},
			{at = 'band', title = '领先色带', text = '曲线下方标出每一时刻累计伤害领先的配装。'},
		},
	},
}
