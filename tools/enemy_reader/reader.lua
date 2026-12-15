local hero = TD2_ATLAS_HERO
local p = {}
function p.render()
    local title = mw.text.nowiki(hero.title)
    local cover = hero.poster and '[[File:' .. hero.poster .. '|' .. hero.width .. 'px|link=|alt=' .. title .. ']]' or ''
    return '<div class="td2-atlas" data-atlas="1" data-detail="d-0" data-metric="' .. hero.metric .. '"><div class="ea-static"><h2>'
        .. title .. '</h2>' .. cover .. '<p>' .. mw.text.nowiki(hero.text) .. '</p></div></div>'
end
return p
