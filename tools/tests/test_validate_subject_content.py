"""tools/validate_subject_content.mjs 的提示規則（每一題都要剛好三層提示，手寫題也算）與選項長度規則。

檢查程式以自己的位置找專案根目錄，所以把它複製到暫存資料夾，配一個真的單元改壞再跑，不動真的題庫。
需要 node 和已安裝的 katex（npm ci）；沒有的話略過。
"""
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
KATEX = next((p for p in (ROOT / 'node_modules/katex', ROOT / 'apps/web/node_modules/katex') if p.exists()), None)
SUBJECT, UNIT = 'ma', 'exp_log'
MESSAGE = '提示要剛好三層'


@unittest.skipUnless(shutil.which('node') and KATEX, '需要 node 和 katex')
class HintLayerTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root)
        (self.root / 'tools').mkdir()
        shutil.copy(ROOT / 'tools/validate_subject_content.mjs', self.root / 'tools')
        (self.root / 'node_modules').mkdir()
        (self.root / 'node_modules/katex').symlink_to(KATEX.resolve(), target_is_directory=True)
        shutil.copytree(ROOT / 'data/subjects' / SUBJECT, self.root / 'data/subjects' / SUBJECT)
        self.bank = self.root / 'data/subjects' / SUBJECT / 'bank-src' / f'{UNIT}.json'

    def run_with(self, qtype=None, hints=None):
        """把第一題 qtype 的 hints 換掉（'missing' 是整個欄位拿掉），回傳（結束碼, 輸出, 題號）。"""
        key = None
        if qtype:
            d = json.loads(self.bank.read_text(encoding='utf-8'))
            g, i = next((g, i) for g in d['groups'] for i in g['items'] if i['type'] == qtype)
            key = f"{g['key']}#{i['no']}"
            if hints == 'missing':
                i.pop('hints')
            else:
                i['hints'] = hints
            self.bank.write_text(json.dumps(d, ensure_ascii=False), encoding='utf-8')
        r = subprocess.run(['node', 'tools/validate_subject_content.mjs', '--check', SUBJECT, UNIT],
                           cwd=self.root, capture_output=True, text=True)
        return r.returncode, r.stdout + r.stderr, key

    def test_real_unit_passes(self):
        code, out, _ = self.run_with()
        self.assertEqual(code, 0, out)

    def test_every_type_needs_three_layers(self):
        good = ['先看題目給的條件。', '想想用哪個公式。', '先寫下第一個式子。']
        bad = {'兩層': good[:2], '四層': good + ['再多一層提示。'], '沒有提示': [], '缺欄位': 'missing',
               '空白': [good[0], good[1], '   '], '重複': [good[0], good[1], good[1]], '不是文字': [good[0], good[1], 3]}
        for qtype in ('single', 'constructed'):
            for name, hints in bad.items():
                with self.subTest(type=qtype, case=name):
                    code, out, key = self.run_with(qtype, hints)
                    self.assertEqual(code, 1, out)
                    self.assertIn(f'{key}：{MESSAGE}', out)
            with self.subTest(type=qtype, case='三層'):
                code, out, _ = self.run_with(qtype, good)
                self.assertEqual(code, 0, out)

    def test_longest_option_must_not_give_the_answer_away(self):
        d = json.loads(self.bank.read_text(encoding='utf-8'))
        for g in d['groups']:
            for i in g['items']:
                if i['type'] == 'single':
                    i['options'][i['answer']] += '，這一句特別長' * 12
        self.bank.write_text(json.dumps(d, ensure_ascii=False), encoding='utf-8')
        code, out, _ = self.run_with()
        self.assertEqual(code, 1, out)
        self.assertIn('永遠選最長的選項可以得 100.0%', out)


if __name__ == '__main__':
    unittest.main()
