local p = {}
local pages = {
    ['talent-index'] = 'talents',
    ['specialization-index'] = 'specializations',
    ['expertise-index'] = 'expertise'
}

function p.render(frame)
    local current = pages[frame.args[1]]
    if not current then error('未知成长资料页') end
    local mode = current ~= 'expertise' and ' data-td2-growth-mode="PvE"' or ''
    return '<div class="td2-growth td2-control-palette">' ..
        '<div id="td2-' .. current .. '"' .. mode .. '>' .. frame.args[2] .. '</div></div>'
end

return p
