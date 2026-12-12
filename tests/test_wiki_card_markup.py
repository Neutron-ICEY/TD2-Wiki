"""Check expanded Wiki markup before it reaches the site's HTML filter."""
from html.parser import HTMLParser
from pathlib import Path
import re
import unittest

from tools.brand_sets.dependencies import active_wikitext
from tools.equipment.wikitext import WikiSubset
from tools.frontend_review import PREVIEW_DATE
from tools.identity import registry


ROOT = Path(__file__).resolve().parents[1]
SLOTS = ('mask', 'backpack', 'chest', 'gloves', 'holster', 'kneepads')
ESCAPED_TAGS = {'section', 'details', 'summary', 'article'}


def gear_models(*fields):
    items = ''.join('{{装备组装备|装备部位=mask|装备名称=示例' + str(i) + '|' + value + '}}'
                    for i, value in enumerate(fields, 1))
    return WikiSubset(ROOT).expand(
        '{{#invoke:TD2装备组投影|equipment|entity=set:4cdce5b25bc1f2cc0002efead01ec184'
        '|equipment=' + items + '}}', {})


class CardMarkup(HTMLParser):
    """Only reject structural tags confirmed to appear as text on the site."""

    def __init__(self, source, markup):
        super().__init__()
        self.source = source
        self.cards = []
        self.feed(active_wikitext(markup, keep_positions=True))
        self.close()

    def check_tag(self, tag):
        if tag in ESCAPED_TAGS:
            line, column = self.getpos()
            raise AssertionError(f'{self.source} expanded at {line}:{column+1}: <{tag}> is escaped by the Wiki')

    def handle_starttag(self, tag, attrs):
        self.check_tag(tag)
        attrs = dict(attrs)
        if 'td2-equipment-card' in attrs.get('class', '').split():
            self.cards.append((tag, attrs.get('data-slot'), attrs.get('id')))

    def handle_endtag(self, tag):
        self.check_tag(tag)


class WikiCardTests(unittest.TestCase):
    def test_registered_page_outputs(self):
        reader = WikiSubset(ROOT, today=PREVIEW_DATE)
        counts = {'NUMBEROFARTICLES:R': 123, 'NUMBEROFEDITS:R': 456, 'NUMBEROFFOLLOWERS': 78}
        entries = registry(ROOT)
        styles = {row['title'] for row in entries if row['namespace'] == 274}

        def style_call(match):
            self.assertIn('Html:' + match[1], styles)
            return ''

        families = set()
        for row in entries:
            if row['kind'] != 'pages':
                continue
            family = row['title'].partition('/')[0]
            families.add(family)
            with self.subTest(page=row['title']):
                raw = (ROOT / row['source']).read_text('utf8')
                if row['namespace'] == 274 or row.get('content_model') == 'css':
                    # Html: style payloads and plain CSS never enter the wikitext filter.
                    self.assertTrue(raw.strip())
                    continue
                reader.page_title = row['title']
                reader.namespace = row['namespace']
                raw = re.sub(r'\{\{#html:([^|{}]+)\|\{\}\s*\}\}', style_call, raw)
                if row['id'] == 'td2-home':
                    for word, count in counts.items():
                        raw = raw.replace('{{' + word + '}}', str(count))
                body = reader.expand(raw, {})
                self.assertNotIn('td2-data-error', body)
                checked = CardMarkup(row['source'], body)
                if family == '常规装备':
                    self.assertEqual(checked.cards, [('div', slot, 'gear-' + slot) for slot in SLOTS]
                                     + [('div', None, None)] * len(SLOTS))
                elif family == '装备组':
                    self.assertTrue(checked.cards)
        self.assertTrue({'常规装备', '装备组', '奇特装备', '常规武器', '技能', '首页'} <= families)

    def test_only_confirmed_structural_tags_are_rejected(self):
        CardMarkup('article', '<div><time datetime="2026-01-01">日期</time></div>'
                   '{{#html:TD2首页样式|{} }}<siteactivity/><references/>'
                   '<!-- <section> --><span title="&lt;details&gt;">&lt;section&gt;</span>')
        for tag in ('<SECTION class="td2-equipment-card">', '</section>', '<details open>', '</details>',
                    '<summary>', '</article>'):
            with self.subTest(tag=tag), self.assertRaisesRegex(AssertionError, 'template.wiki expanded at 2:1'):
                CardMarkup('template.wiki', '<div>\n' + tag)

    def test_unsupported_tag_generators_do_not_silently_pass(self):
        reader = WikiSubset(ROOT)
        for tag in ESCAPED_TAGS:
            with self.subTest(tag=tag), self.assertRaisesRegex(ValueError, '#tag:' + tag):
                reader.expand('{{#tag:' + tag + '|内容}}', {})

    def test_gear_notes_nested_in_their_own_model(self):
        markup = gear_models('核心属性规则=核心说明|次属性规则=次属性说明|来源说明=来源甲',
                             '来源说明=  ', '来源说明=来源乙')
        CardMarkup('TD2装备组投影', markup)
        self.assertEqual(markup.count('td2-gear-notes'), 2)
        self.assertNotIn('td2-models', markup)
        self.assertEqual(markup.count('mw-collapsible mw-collapsed'), 2)
        notes = ('<div><div class="td2-gear-notes mw-collapsible mw-collapsed" '
                 'data-expandtext="补充资料" data-collapsetext="补充资料">'
                 '<div class="mw-collapsible-content">')
        self.assertIn('<div role="heading" aria-level="3" class="a-sh">装备型号</div><ul class="td2-equipment-models a-models">'
                      '<li>示例1' + notes + '核心说明<br>次属性说明<br>来源甲</div></div></div></li>'
                      '<li>示例2</li><li>示例3' + notes + '来源乙</div></div></div></li></ul></div>', markup)
        empty = gear_models('核心属性规则= |次属性规则= |来源说明= ')
        self.assertNotIn('td2-gear-notes', empty)
        self.assertNotIn('mw-collapsible', empty)
        self.assertIn('<div role="heading" aria-level="3" class="a-sh">装备型号</div><ul class="td2-equipment-models a-models">', empty)

    def test_gear_note_body_still_passes_through_the_markup_guard(self):
        markup = gear_models('来源说明=<details><summary>不支持</summary>正文</details>')
        with self.assertRaisesRegex(AssertionError, 'TD2装备组投影.*<details>'):
            CardMarkup('TD2装备组投影', markup)

    def test_examples_are_inert_and_later_diagnostics_keep_original_positions(self):
        for tag in ('nowiki', 'pre', 'syntaxhighlight', 'source'):
            example = f'<{tag}>\n<section><details/></section>\n</{tag}>'
            with self.subTest(tag=tag):
                CardMarkup('example', example)
                with self.assertRaisesRegex(AssertionError, 'example expanded at 4:3: <details>'):
                    CardMarkup('example', example + '\n  <details>')
