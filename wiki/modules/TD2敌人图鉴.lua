local hero = {
  title = "净化者 · 肉盾",
  text = "－净化者的肉盾有重型装甲，而且会一边手持火焰喷射器逼近目标、一边投掷汽油弹。\n－摧毁他们的燃料槽可造成大量伤害，即便他们存活也将被迫使用斧头战斗。\n－必须先摧毁装甲才能对肉盾造成伤害。\n－摧毁他们装满汽油弹的袋子就能让他们和周遭陷入火海。\n－摧毁背部的氧气瓶就能让他们喘不过气，直到他们脱下面罩。",
  metric = "m-0",
  poster = "TD2-Enemy-CleTank-Angle000-View.webp",
  width = 1080,
}
local p = {}
function p.render()
    local title = mw.text.nowiki(hero.title)
    local cover = hero.poster and '[[File:' .. hero.poster .. '|' .. hero.width .. 'px|link=|alt=' .. title .. ']]' or ''
    return '<div class="td2-atlas" data-atlas="1" data-detail="d-0" data-metric="' .. hero.metric .. '"><div class="ea-static"><h2>'
        .. title .. '</h2>' .. cover .. '<p>' .. mw.text.nowiki(hero.text) .. '</p></div></div>'
end
return p
