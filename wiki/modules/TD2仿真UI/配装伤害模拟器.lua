-- 配装伤害模拟器使用指南的图解参数，由 Module:TD2仿真UI 渲染。
-- 界面文字与数值取自默认两套配装（常规突袭 · 雷神、原型突袭 · 压力莱克星顿）在无敌靶子默认场景下的结果；
-- 模拟器界面、默认配装或计算规则变化时同步复核。
return {
	loadout = {
		preset = 'loadout-compare',
		width = 400,
		caption = '配装标签与属性汇总',
		item = {
			builds = {
				{name = '常规突袭 · 雷神', weapon = '圣艾尔莫引擎', color = 'red', cores = {6, 0, 0}, minors = {8, 0, 0}},
				{name = '原型突袭 · 压力莱克星顿', weapon = '莱克星顿', color = 'blue', cores = {6, 0, 0}, minors = {7, 0, 1}},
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
			{at = 'build2', title = '属性计数', text = '前一组是防具核心属性，后一组是次要属性。'},
			{at = 'tools', title = '新增配装', text = '可复制当前配装，也可添加常规突袭基准，最多 4 套。'},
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
			sub = '奇特',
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
			{at = 'roll3', title = '武器词条', text = '前两条类型固定。第三条可换类型，数值范围随之改变。'},
			{at = 'talent', title = '天赋', text = '这把武器固定为「谢幕」，不能替换。'},
			{at = 'mods', title = '配件插槽', text = '只列实际生效的属性；标「固定」的配件不可更换。'},
			{at = 'search', title = '更换武器', text = '按名称、型号或拼音搜索，可按类别和品质筛选。'},
		},
	},
	batch = {
		preset = 'batch',
		width = 400,
		caption = '批量设置',
		callouts = {
			{at = 'core', title = '核心属性', text = '把可改的核心属性统一为火力、装甲或技能分阶。'},
			{at = 'minor', title = '次要属性', text = '选择属性，再指定第一个或第二个次要栏位。'},
			{at = 'mods', title = '装备插件', text = '统一装入同一插件或全部清空。'},
			{at = 'proto', title = '原型品质', text = '切换支持原型的武器和防具。'},
			{at = 'expertise', title = '武器专精', text = '专精设为 0、15、25 或 30 级。'},
			{at = 'scale', title = '词条数值', text = '按可调范围取值，50% 对应范围中点。'},
		},
	},
	result = {
		preset = 'result-compare',
		width = 440,
		caption = '无敌靶子下的默认结果（节选）',
		item = {
			scenario = {'命中 100%', '爆头 10%', '15 米', '掩体外 100%', '无敌靶子'},
			status = '模拟已完成',
			series = {{name = '常规突袭 · 雷神', color = 'red'}, {name = '原型突袭 · 压力莱克星顿', color = 'blue'}},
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
			{at = 'delta1', title = '差值', text = '按未取整的结果和基准相比，绿色更好，红色更差。'},
			{at = 'band', title = '领先色带', text = '这里只画累计伤害的领先色带，蓝色表示第二套配装领先。'},
		},
	},
}
