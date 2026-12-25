"""tools/check_hint_corrections.py 的測試：在暫存的 git 倉庫裡改檔，不動真的題庫。"""
import contextlib
import io
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import check_hint_corrections as hc  # noqa: E402

REL = 'data/bank/v1/reading/top/ai.rd.0a1b2c@1.json'


def bank():
    item = {'explanation_zh': '見第二段。', 'evidence': ['x'], 'hints': ['看第二段', '(A) 問什麼？', '先圈出數字']}
    return {'uid': 'ai.rd.0a1b2c', 'version': 1, 'section_type': 'reading', 'status': 'verified',
            'group': {'questions': [{'no': 1, 'answer': 'B', 'points': 2}]},
            'annotations': {'explanations': {'items': {'1': item}}}}


class HintCorrectionTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root)
        self.git('init', '-q', '-b', 'main')
        self.write(bank())
        self.commit()
        self.git('branch', 'base')

    def git(self, *args):
        subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', *args],
                       cwd=self.root, check=True, capture_output=True)

    def commit(self):
        self.git('add', '-A')
        self.git('commit', '-q', '-m', 'x')

    def write(self, d, rel=REL):
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

    def run_tool(self, *args, base='base'):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = hc.main(['--root', str(self.root), '--base', base, *args])
        return code, out.getvalue()

    def edit(self, fn):
        d = bank()
        fn(d, d['annotations']['explanations']['items']['1'])
        self.write(d)

    def test_hint_change_needs_a_log_entry(self):
        self.assertEqual(self.run_tool()[0], 0)
        self.edit(lambda d, it: it['hints'].__setitem__(0, '看第三段'))
        code, out = self.run_tool()
        self.assertEqual(code, 1)
        self.assertIn('沒有登記', out)
        self.assertEqual(self.run_tool('--record', '--reason', '提示說出答案')[0], 0)
        self.commit()
        self.assertEqual(self.run_tool()[0], 0)
        # 登記之後又改：最後一行的雜湊對不上
        self.edit(lambda d, it: it['hints'].__setitem__(0, '看第四段'))
        self.assertEqual(self.run_tool()[0], 1)

    def test_later_correction_needs_a_new_entry(self):
        self.edit(lambda d, it: it['hints'].__setitem__(0, '看第三段'))
        self.run_tool('--record', '--reason', '第一次')
        self.commit()
        self.git('branch', 'base2')
        self.edit(lambda d, it: it['hints'].__setitem__(0, '看第四段'))
        self.assertEqual(self.run_tool(base='base2')[0], 1)
        self.assertEqual(self.run_tool('--record', '--reason', '第二次', base='base2')[0], 0)
        log = self.root / hc.LOG
        self.assertEqual(len(log.read_text(encoding='utf-8').splitlines()), 2)
        log.write_text(log.read_text(encoding='utf-8').replace('第一次', '改寫'), encoding='utf-8')
        code, out = self.run_tool(base='base2')
        self.assertEqual(code, 1)
        self.assertIn('只能往後加', out)

    def test_other_changes_are_errors(self):
        cases = {
            'answer': lambda d, it: d['group']['questions'][0].__setitem__('answer', 'C'),
            'points type': lambda d, it: d['group']['questions'][0].__setitem__('points', 2.0),
            'explanation': lambda d, it: it.__setitem__('explanation_zh', '見第三段。'),
            'status': lambda d, it: d.__setitem__('status', 'rejected'),
            'fewer layers': lambda d, it: it['hints'].pop(),
            'no hints': lambda d, it: it.pop('hints'),
            'empty layer': lambda d, it: it['hints'].__setitem__(0, ' '),
            'reading letters': lambda d, it: it['hints'].__setitem__(1, '選項問什麼？'),
        }
        for name, fn in cases.items():
            with self.subTest(name):
                self.edit(fn)
                code, _ = self.run_tool('--record', '--reason', 'x')
                self.assertEqual(code, 1)
                self.assertFalse((self.root / hc.LOG).exists())

    def test_delete_and_rename_are_errors_but_new_version_is_fine(self):
        d = bank()
        d['version'] = 2
        self.write(d, REL.replace('@1', '@2'))
        self.commit()
        self.assertEqual(self.run_tool()[0], 0)
        (self.root / REL).unlink()
        self.assertEqual(self.run_tool()[0], 1)
        (self.root / hc.TAKEDOWNS).write_text(json.dumps({'path': REL}) + '\n', encoding='utf-8')
        self.assertEqual(self.run_tool()[0], 0)

    def test_unknown_base_is_not_a_pass(self):
        self.assertEqual(self.run_tool(base='nope')[0], 2)

    def test_letters_follow_the_site_rule(self):
        self.assertEqual(hc.mentioned_letters('(A) 和 Ｂ，Plan C；A dog，IBM，E'), {'A', 'B', 'C'})


if __name__ == '__main__':
    unittest.main()
