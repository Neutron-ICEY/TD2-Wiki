"""Assemble the loading indicator before the on-demand entertainment Gadget runs."""
import re

from tools.publish import require


def tool_style_page(root, folder):
    shared = root / 'ui/calculators'
    glyphs = re.findall(r'native:\s*`([^`]+)`', (shared / 'loader.js').read_text('utf8'))
    require(len(glyphs) == 1 and '${' not in glyphs[0], 'Check the calculator native loading glyph')
    css = (shared / 'loader.css').read_text('utf8')
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S).strip()
    local = (root / 'ui' / folder / 'style.css').read_text('utf8')
    return (f'<style>\n{css}\n{local}</style>\n'
            '<div class="td2-tier-loading td2-calculator-status" role="status">\n'
            f'<span class="td2-loader td2-loader--native" aria-hidden="true">{glyphs[0]}</span>\n'
            '<span class="td2-calculator-status-label">正在加载</span>\n</div>\n')
