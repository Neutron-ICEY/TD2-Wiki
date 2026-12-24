local p = {}

local languages = {{key = 'zh', lang = 'zh-CN'}, {key = 'en', lang = 'en'}}

-- 原生媒体和双语逐句文本在 Reader 挂载前即可使用。
function p.render(root, clip, icon, corners)
    local node = root:tag('div'):addClass('td2-radio'):attr('id', 'recording-' .. clip.uid)
    if not clip.description then node:attr('data-reading', '') end
    local console = node:tag('div'):addClass('sd-console')
    local label = console:tag('div'):addClass('sd-title')
    label:tag('h4'):wikitext((clip.description and '通讯 · ' or '') .. clip.title)
    if clip.description then label:tag('p'):wikitext(clip.description) end
    if clip.file then
        console:addClass('td2-frame'):wikitext(corners)
        node:attr('data-duration', clip.duration):attr('data-voice', clip.voice)
        if icon then console:tag('span'):addClass('sd-badge'):attr('aria-hidden', 'true'):wikitext('[[File:' .. icon .. '|96px|link=|alt=]]') end
        console:tag('div'):addClass('sd-player'):wikitext('[[File:' .. clip.file .. '|noicon|英文原声]]')
    end
    if clip.turns[1] then
        local script, who = node:tag('div'):addClass('sd-script'):attr('id', 'transcript-' .. clip.uid), nil
        local named
        for _, turn in ipairs(clip.turns) do named = named or turn.who end
        -- 一行是一句配音。两种语言断句不同，各自按原生时刻分段。
        for i, turn in ipairs(clip.turns) do
            local row = script:tag('div'):addClass('sd-turn')
            if turn.who ~= who or named and i == 1 then
                who = turn.who
                row:tag('div'):addClass('sd-who'):wikitext(who or named and '未署名' or '')
            end
            for _, language in ipairs(languages) do
                local text = row:tag('div'):addClass('sd-said'):attr('lang', language.lang)
                for i, cue in ipairs(turn[language.key] or {}) do
                    if i > 1 and language.key == 'en' then text:wikitext(' ') end
                    text:tag('span'):addClass('sd-line'):attr('data-at', cue.at):attr('data-until', cue.stop):wikitext(cue.text)
                end
            end
        end
    end
end

return p
