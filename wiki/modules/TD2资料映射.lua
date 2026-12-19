local p = {}
local data = mw.loadData('Module:TD2装备映射')
local qualities = {Grey='破旧',Green='标准',Blue='特殊',Purple='精良',Orange='顶级',
    GearSet='装备组',Prototype='原型',Named='具名',Unknown='外观品质未确认'}

function p.english(name, en)
    local value = mw.text.trim(en or '')
    if value ~= '' and value ~= mw.text.trim(name or '') then return value end
end

function p.appearanceCards(uid, name, en, supplement, stableId)
    local named = stableId and data.named[stableId]
    local key = mw.text.trim((named and named['装备UID']) or uid or ''):upper()
    local cards = {}
    local variants = key ~= '' and data.models[key] or {{}}
    for index, variant in ipairs(variants) do
        local card = mw.html.create('div'):addClass('td2-look')
        if variant.quality then
            card:attr('data-quality',variant.quality):attr('title',qualities[variant.quality])
        end
        if variant.image then
            card:tag('span'):addClass('td2-look-visual'):wikitext('[[File:' .. variant.image .. '|link=|alt=]]')
        end
        local copy = card:tag('div'):addClass('td2-look-copy')
        copy:tag('span'):addClass('td2-look-name'):wikitext(mw.text.nowiki(variant.zh or name))
        local english = p.english(variant.zh or name, variant.en or en)
        if english then
            copy:tag('span'):addClass('td2-look-en'):attr('lang','en'):wikitext(mw.text.nowiki(english))
        end
        if index == 1 and supplement then copy:wikitext(supplement) end
        cards[#cards+1] = {quality=variant.quality or 'Unknown', html=tostring(card)}
    end
    return cards
end

function p.appearanceList(groups)
    local buckets, cards = {}, {}
    for _, group in ipairs(groups) do
        for _, card in ipairs(group) do
            local bucket = buckets[card.quality] or {}
            bucket[#bucket+1] = card.html
            buckets[card.quality] = bucket
        end
    end
    for _, quality in ipairs({'Grey','Green','Blue','Purple','Orange','GearSet','Prototype','Named','Unknown'}) do
        if buckets[quality] then cards[#cards+1] = table.concat(buckets[quality]) end
    end
    local body = table.concat(cards)
    if body == '' then return '' end
    return '<div role="heading" aria-level="3" class="a-sh td2-looks-heading">外观收藏品</div>'
        .. '<div class="td2-looks">' .. body .. '</div>'
end

function p.nameNotice(frame, subject, section)
    local uid=tostring(subject or ''):match('(%x+)$')
    local review=uid and (data.nameNotices or {})[uid:upper()]
    if not review then return '' end
    local out={}
    if section then
        for _,name in ipairs(review.anchors or {}) do
            local id=mw.text.trim(name):gsub('[%s_]+','_')
            out[#out+1]=tostring(mw.html.create('span'):attr('id',id))
        end
    end
    if review.untranslated then out[#out+1]=frame:expandTemplate{title='未汉化',args={}} end
    return table.concat(out)
end
function p.acquisitionText(subject,purpose)
    local facts=(data.acquisition or {})[subject] or {}
    local result={}
    for _,row in ipairs(facts[purpose] or {}) do
        result[#result+1]=row.text
    end
    if #result>0 then return table.concat(result,'\n') end
    return purpose=='blueprint' and facts.hasBlueprint==false and '无制作图纸' or '暂无获取资料'
end
function p.coreValue(frame,core)
    local typeCount=0
    if core then for _ in ipairs(core.types) do typeCount=typeCount+1 end end
    if not core or core.count<1 or typeCount==0 then error('核心配置未确认') end
    local values={}
    for _,kind in ipairs(core.types) do
        values[#values+1]=frame:expandTemplate{title=core.selection=='fixed' and 'TD2主属性显示' or 'TD2图标',args=core.selection=='fixed' and {[1]=kind} or {['类别']='state',['键']=kind}}
    end
    if core.selection=='fixed' then
        if core.count~=typeCount then error('固定核心数量不一致') end
        return table.concat(values,'<br>')
    end
    if core.selection~='random' or core.count>typeCount then error('随机核心数量不合法') end
    local row='<span class="td2-major-random">' .. table.concat(values) .. '<span>随机加成</span></span>'
    local rows={};for i=1,core.count do rows[#rows+1]=row end
    return table.concat(rows,'<br>')
end
function p.core(frame)
    local entity=data.entities[frame.args['资料ID']]
    return p.coreValue(frame,entity and entity.rules[frame.args['规则']] and entity.rules[frame.args['规则']].core)
end
function p.namedCore(frame,id)
    local row=data.named[id]
    local entity=row and data.entities[row['资料ID']]
    local rule=entity and entity.rules and entity.rules['named:'..id]
    if not rule or not rule.core then error('具名主核心映射缺失：' .. id) end
    return p.coreValue(frame,rule.core)
end
local function merge(frame, input, fixed)
    local args = {}
    for key,value in pairs(input) do args[key]=value end
    for key,value in pairs(fixed) do args[key]=frame:preprocess(value) end
    return args
end
function p.named(frame)
    local input=frame:getParent().args
    local row=data.named[mw.text.trim(input.stable_id or '')]
    if not row then error('具名装备身份未配置') end
    local args=merge(frame,input,row)
    args['名称标记']=p.nameNotice(frame,row['装备UID'],true)
    return frame:expandTemplate{title='品牌装备摘要内容',args=args}
end
function p.render(frame)
    local input=frame:getParent().args
    local entity=data.entities[mw.text.trim(input['资料ID'] or '')]
    if not entity then error('装备身份未配置') end
    local args=merge(frame,input,entity.fields)
    if entity.template=='品牌套装信息' then
        local rows={}
        for _,id in ipairs(entity.named) do rows[#rows+1]=frame:expandTemplate{title='品牌装备摘要',args={stable_id=id}} end
        args['具名装备资料']=table.concat(rows,'\n')
    end
    local template=entity.template=='品牌套装信息' and '品牌套装内容' or '装备组内容'
    return p.nameNotice(frame,input['资料ID'])..frame:expandTemplate{title=template,args=args}
end
return p
