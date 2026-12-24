"""Independent PCM and subtitle checks, using tiny local fixtures without a game install."""
from array import array
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
import wave

from tools.recordings import RATE, captions, mix, resolve, timeline


class RecordingTests(TestCase):
    def test_scoped_join_preserves_speakers_and_untranslated_events(self):
        first, second = 'A'*32, 'B'*32
        text = 'length = 4.0,\n'
        for uid, offset in [(first, 2), (second, 0)]:
            text += ('blockType = 1, elementType = 1, enabled2 = true, loadedingame = true, '
                     f'name = "Actor_{offset}", audioEvent = #&{uid}, timeEnd = {offset+2}, timeStart = {offset},\n')
        result = timeline(text)
        self.assertEqual([e['speaker'] for e in result['events']], ['Actor_0','Actor_2'])
        files = {'oasisids.txt': f'{first},105\n{second},107', 'durations.txt': f'{first},1.5\n{second},2',
                 'english/subtitles.locpack': f'{first},unused,Speech\n',
                 'simplifiedchinese/subtitles.locpack': f'{first},unused,"简中，\n第二行"\n'}
        resolve(lambda name: files[name.split('packages/')[1]], [result])
        self.assertEqual([e['oasis'] for e in result['events']], [107,105])
        self.assertEqual(result['events'][0]['subtitles'], {})
        self.assertEqual(captions(result), [(2,3.5,'简中，\n第二行')])
        self.assertEqual(captions(result, 'en'), [(2,3.5,'Speech')])
        files['oasisids.txt'] += f'\n{second},201'
        with self.assertRaisesRegex(ValueError, 'Ambiguous'):
            resolve(lambda name: files[name.split('packages/')[1]], [result])
        for changed in (text.replace('timeStart = 2','timeStart = 4'), text.replace('enabled2 = true', 'enabled2 = false')):
            with self.assertRaises(ValueError):
                timeline(changed)

    def test_multiple_splits_uses_relative_ends_without_filling_pauses(self):
        line = '<color name="orange">第一句</color><split time="0.50">下一句<br>换行<split time="1.75">尾句'
        event = dict(start=8.0, end=12, duration=2.25, subtitles={'zh': line})
        track = dict(events=[event, dict(start=9, end=12, duration=2, subtitles={'zh': '交叠<split time="1">'})])
        self.assertEqual(captions(track), [(8,8.5,'<color name="orange">第一句</color>'), (8.5,9.75,'下一句<br>换行'),
                                          (9,10,'交叠'), (9.75,10.25,'尾句')])
        for bad in ('0.50', '0.10', '3.00', 'unresolved'):
            event['subtitles']['zh'] = line.replace('1.75', bad)
            with self.assertRaises(ValueError):
                captions(track)

    def test_colour_survives_splits_and_a_gap_does_not_extend_a_phrase(self):
        text = '<color name="orange">原文<split time="0.5"><split time="1.5">下一行<br>结束<split time="2"></color>'
        event = dict(start=5, end=9, duration=3, subtitles={'zh': text})
        track = dict(events=[event])
        self.assertEqual(captions(track), [(5, 5.5, '<color name="orange">原文</color>'),
                                           (6.5, 7, '<color name="orange">下一行<br>结束</color>')])
        for bad in (text[:-8], '</color>' + text):
            event['subtitles']['zh'] = bad
            with self.assertRaisesRegex(ValueError, 'colour'):
                captions(track)

    def test_mix_places_tracks_by_sample_and_rejects_bad_sources(self):
        def line(uid, start):
            return dict(guid=str(uid)*32, oasis=uid, start=start/RATE, end=(start+240)/RATE, duration=240/RATE)
        with TemporaryDirectory() as tmp:
            def wav(name, value, rate=RATE):
                path = Path(tmp, name + '.wav')
                with wave.open(str(path), 'wb') as out:
                    out.setparams((1,2,rate,0,'NONE','not compressed'))
                    out.writeframes(array('h', [value]*240).tobytes())
                return path
            a, b = wav('voice_1', 10), wav('voice_2', 5)
            sequence = dict(duration=480/RATE, events=[line(1,48), line(2,168)])
            stream, info = mix(sequence, [b,a])
            self.assertEqual(list(array('h', stream)), [0]*48 + [10]*120 + [15]*120 + [5]*120 + [0]*72)
            self.assertEqual([r['sample'] for r in info['sources']], [48,168])
            self.assertEqual(len(info['peaks']), 96)
            self.assertEqual(info['gain'], 1)
            for inputs in ([a], [a,a,b], [wav('off_1',1,44100),b], [wav('silent_1',0),b]):
                with self.assertRaises(ValueError):
                    mix(sequence, inputs)
            sequence['events'][-1]['end'] -= 2/RATE
            with self.assertRaisesRegex(ValueError, 'timing'):
                mix(sequence,[a,b])
