from pathlib import Path
import unittest

from wiki_subset import WikiSubset


ROOT = Path(__file__).resolve().parents[1]


class ReferenceBoundaryTests(unittest.TestCase):
    def test_conditionals_trim_only_the_expanded_selected_branch(self):
        view = WikiSubset(ROOT, existing_files={'File:known'})
        for call in ('#if:1', '#ifeq: x | x ', '#ifexist: File:known ', '#ifexpr:2>1'):
            with self.subTest(call=call):
                source = 'A{{' + call + '| \t{{{value}}} \n|{{unselected}}}}B'
                self.assertEqual(view.expand(source, {'value': '\n inner space \t'}), 'Ainner spaceB')
        for call in ('#if:', '#ifeq:x|y', '#ifexist:File:unknown', '#ifexpr:1>2'):
            with self.subTest(call=call):
                self.assertEqual(view.expand('A {{' + call + '|{{unselected}}| no }} B', {}), 'A no B')
        self.assertEqual(view.expand('A{{#switch:x|x= \u00a0yes\u00a0 }}B', {}), 'A\u00a0yes\u00a0B')
        self.assertEqual(view.expand('A{{{value| default }}}B', {}), 'A default B')

    def test_ref_tag_expands_named_and_unnamed_arguments(self):
        view = WikiSubset(ROOT)
        for name in ('', 'note<&"'):
            text = view.expand('{{#tag:ref|NON-GAME-FACT {{#if:1|body|unused}}|name={{{名称|}}}}}', {'名称': name})
            self.assertEqual(view.ref_calls[-1], {'body': 'NON-GAME-FACT body', 'attributes': {'name': name}})
            self.assertIn('>NON-GAME-FACT body</ref>', text)
            self.assertEqual('name=' in text, bool(name))
            if name:
                self.assertIn('name="note&lt;&amp;&quot;"', text)

    def test_unimplemented_extension_attributes_are_not_silently_accepted(self):
        with self.assertRaisesRegex(AssertionError, 'ref 属性'):
            WikiSubset(ROOT).expand('{{#tag:ref|NON-GAME-FACT|unhandled=value}}', {})
