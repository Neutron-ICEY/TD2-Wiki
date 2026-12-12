"""Compile the readings of Wiki search labels using the build host's ICU."""
import ctypes
import re
import shutil
import subprocess
import sys
import unicodedata

HAN = re.compile(r'[\u3400-\u9fff]')
# Only contextual readings needed by current Wiki names.
READINGS = {'重整': 'chong zheng', '重型': 'zhong xing', '负重': 'fu zhong',
            '警长': 'jing zhang', '队长': 'dui zhang', '百夫长': 'bai fu zhang',
            '长程': 'chang cheng', '长途': 'chang tu', '长耳': 'chang er', '长棍': 'chang gun',
            '邮差': 'you chai', '信差': 'xin chai', '弹弓': 'dan gong', '薄暮': 'bo mu',
            '皇朝': 'huang chao', '霰弹': 'xian dan', '调校': 'tiao jiao', '软肋': 'ruan lei',
            '远地点': 'yuan di dian', '重新': 'chong xin', '长存': 'chang cun'}

def han_latin(text):
    if exe := shutil.which('uconv'):
        return subprocess.run([exe, '-f', 'UTF-8', '-t', 'UTF-8', '-x', 'Han-Latin'],
                              input=text, text=True, encoding='utf8', capture_output=True, check=True).stdout
    if sys.platform != 'win32':
        raise RuntimeError('Install the ICU uconv command to generate the Wiki pinyin index')
    # Windows ships ICU as a system DLL. UChar strings use UTF-16 code units.
    from ctypes import c_int32, c_void_p, byref
    icu = ctypes.CDLL('icu.dll')
    icu.utrans_openU.argtypes = [c_void_p, c_int32, c_int32, c_void_p, c_int32, c_void_p, c_void_p]
    icu.utrans_openU.restype = c_void_p
    icu.utrans_transUChars.argtypes = [c_void_p, c_void_p, c_void_p, c_int32, c_int32, c_void_p, c_void_p]
    icu.utrans_close.argtypes = [c_void_p]
    error = c_int32()
    trans = icu.utrans_openU('Han-Latin'.encode('utf-16le'), 9, 0, None, 0, None, byref(error))
    if not trans or error.value > 0:
        raise ValueError(f'ICU Han-Latin unavailable ({error.value})')
    try:
        raw = text.encode('utf-16le')
        length = c_int32(len(raw) // 2)
        limit = c_int32(length.value)
        capacity = 12 * length.value + 1
        buffer = ctypes.create_string_buffer(raw, capacity * 2)
        icu.utrans_transUChars(trans, buffer, byref(length), capacity, 0, byref(limit), byref(error))
        if error.value > 0:
            raise ValueError(f'ICU Han-Latin conversion failed ({error.value})')
        return buffer.raw[:2 * length.value].decode('utf-16le')
    finally:
        icu.utrans_close(trans)


def search_index(aliases):
    labels = {label for names in aliases.values() for label in names}
    chars = sorted({char for label in labels for char in HAN.findall(label)})
    def syllable(value):
        # Keep ü distinct from u (lü, lǜ -> lv).
        decomposed = unicodedata.normalize('NFD', value.lower()).replace('u\u0308', 'v')
        result = ''.join(c for c in decomposed if not unicodedata.combining(c))
        if not re.fullmatch('[a-z]+', result):
            raise ValueError(f'Unknown pinyin reading: {value}')
        return result
    default = dict(zip(chars, map(syllable, han_latin('\n'.join(chars)).splitlines()), strict=True)) if chars else {}
    readings = {}
    for name in sorted(labels):
        if not HAN.search(name):
            continue
        tokens = [default.get(c, '') for c in name]
        for phrase, reading in READINGS.items():
            for match in re.finditer(phrase, name):
                tokens[match.start():match.end()] = reading.split()
        readings[name] = ' '.join(t for t in tokens if t)
    return {'aliases': aliases, 'readings': readings}
