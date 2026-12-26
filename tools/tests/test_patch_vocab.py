"""tools/patch_vocab.py 與修補後單字資料的測試：禁用字詞、錯字清單、固定短釋義、重跑結果不變。"""
import copy
import json
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import patch_vocab as pv  # noqa: E402

PATCHES = pv.load_patches()
TEXT = pv.LEXICON.read_text(encoding='utf-8')
ENTRIES = json.loads(TEXT)
BY_ID = {e['entry_id']: e for e in ENTRIES}

# 單字庫與測驗用的短釋義（第一行詞類相符的釋義）。這些字曾經排錯詞性或寫錯意思。
SHORT = {
    'conserve|v./n.|6': '節約, 保護, 保存',
    'exploit|v./n.|5': '利用, 剝削, 開發',
    'cola|n.|2': '可樂',
    'scary|adj.|3': '嚇人的, 可怕的',
    'commute|v.|5': '通勤',
    'have|aux./v.|1': '有, 擁有, 吃(喝)',
    'that|conj./pron./adv./adj.|1': '那, 那個, (引導子句)',
    'do|aux./v.|1': '做, 進行, 完成',
    'hand|n./v.|1': '手, (鐘錶的)指針, 幫助',
    'either|adv./pron./adj./conj.|1': '(兩者之中)任一',
    'nobody|pron./n.|1': '沒有人',
    'word|n.|1': '字, 詞, 話',
    'like|prep./v./n.|1': '像, 如同',
    'bear|v./n.|1': '忍受, 承擔, 生(小孩)',
    'conduct|v./n.|5': '進行, 指揮, 引導',
    'wrap|v./n.|3': '包裝, 包, 裹',
}


def first_gloss(e):
    return next(z['text'] for z in e['zh'] if z['match'])


def word_forms(e):
    forms = [e['word'], *e['variants'], *(f for f in e['forms'].values() if f)]
    return [f.lower() for f in forms]


class CleanDataTest(unittest.TestCase):
    def test_lexicon_is_patched_and_reapplying_changes_nothing(self):
        again = copy.deepcopy(ENTRIES)
        pv.apply(again, PATCHES)
        self.assertEqual(pv.dump(again), TEXT, 'lexicon.json 還沒套用 patches.json，請執行 python3 tools/patch_vocab.py')

    def test_no_banned_or_misspelled_text(self):
        self.assertEqual(pv.problems(ENTRIES, PATCHES), [])

    def test_removed_sentences_are_gone(self):
        ids = {str(x['tatoeba_id']) for e in ENTRIES for x in e['examples']}
        self.assertEqual(sorted(ids & set(PATCHES['remove_examples'])), [])

    def test_fixed_short_glosses(self):
        self.assertEqual({k: first_gloss(BY_ID[k]) for k in SHORT}, SHORT)

    def test_every_entry_has_gloss_ipa_and_example(self):
        self.assertEqual([e['entry_id'] for e in ENTRIES if not first_gloss(e).strip()], [])
        self.assertEqual([e['entry_id'] for e in ENTRIES if not e['ipa']], [])
        self.assertEqual([e['entry_id'] for e in ENTRIES if not e['examples'] and not e.get('site_examples')], [])

    def test_site_examples(self):
        seen = {}
        for e in ENTRIES:
            for x in e.get('site_examples', ()):
                where = f"{e['entry_id']}：{x['en']}"
                self.assertEqual(set(x), {'en', 'zh'}, where)
                self.assertRegex(x['en'], r'^["“\'A-Z0-9].*[.?!]["”\']?$', where)
                self.assertRegex(x['zh'], r'[。？！」]$', where)
                self.assertNotRegex(x['zh'], r'[\u4e00-\u9fff][,?!;:]', where)
                forms = '|'.join(re.escape(f) for f in word_forms(e))
                self.assertRegex(x['en'].lower(), rf"(?<![a-z])(?:{forms})(?![a-z])", where)
                self.assertNotIn(x['en'], seen, f"{where}（和 {seen.get(x['en'])} 重複）")
                seen[x['en']] = e['entry_id']


    def test_first_example_contains_the_word(self):
        """第一個例句要真的用到這個字（含變化形；複數、所有格與 -ed、-ing 的規則變化也算）。"""
        bad = []
        for e in ENTRIES:
            first = [*e.get('site_examples', ()), *e['examples']][0]
            text = first['en'].lower().replace('’', "'").replace('ï', 'i')
            forms = {f.replace('’', "'") for f in word_forms(e)} | {v['form'].lower() for v in e.get('variant_info') or ()}
            stems = '|'.join(re.escape(f) + r'(?:' + re.escape(f[-1]) + r')?' for f in forms) + '|' + '|'.join(re.escape(f[:-1]) for f in forms if f[-1] in 'ey' and len(f) > 2)
            if not re.search(rf"(?<![a-z])(?:{stems})(?:s|es|ies|d|ed|ied|ing|r|er|ier|st|est|iest)?(?![a-z])", text):
                bad.append(f"{e['entry_id']}：{first['en']}")
        self.assertEqual(bad, [])

    def test_english_definition_matches_the_main_meaning(self):
        for eid, part in {'airline|n.|3': 'scheduled flights', 'bank|n./v.|1': 'financial institution', 'plant|n./v.|1': 'living organism',
                          'orange|adj./n.|1': 'citrus', 'table|n.|1': 'furniture'}.items():
            self.assertIn(part, BY_ID[eid]['en_def'], eid)
        self.assertNotIn('air hose', json.dumps(BY_ID['airline|n.|3']['wordnet'], ensure_ascii=False))
        for eid, sense in PATCHES['first_sense'].items():
            self.assertEqual(BY_ID[eid]['wordnet']['senses'][0]['synset_id'], sense, eid)
        for eid in PATCHES['hide_en_def']:
            self.assertIsNone(BY_ID[eid]['en_def'], eid)

    def test_no_vulgar_synonyms_or_junk_glosses(self):
        bad = set(PATCHES['drop_related'])
        for e in ENTRIES:
            wn = e.get('wordnet') or {'senses': [], 'antonyms': []}
            shown = {r['word'].lower() for s in wn['senses'] for r in s['synonyms']} | {r['word'].lower() for r in wn['antonyms']}
            self.assertEqual(shown & bad, set(), e['entry_id'])
            for z in e['zh']:
                self.assertTrue(z['match'] or not any(p in z['text'] for p in PATCHES['drop_gloss_parts']), f"{e['entry_id']}：{z['text']}")


class DetectionTest(unittest.TestCase):
    """清單真的擋得住：把不該有的內容放進去，problems() 要報。"""

    def entry(self, **over):
        e = {'entry_id': 'desk|n.|1', 'word': 'desk', 'zh': [{'pos': 'n.', 'text': '書桌', 'match': True}],
             'examples': [{'tatoeba_id': 1, 'en': 'This is my desk.', 'zh': '這是我的書桌。'}]}
        return {**e, **over}

    def found(self, **over):
        return pv.problems([self.entry(**over)], PATCHES)

    def test_clean_entry_passes(self):
        self.assertEqual(self.found(), [])

    def test_banned_english_and_chinese(self):
        for en, zh in [('He committed suicide.', '他死了。'), ('She wanted to kill herself.', '她很難過。'),
                       ('They had sex.', '他們在一起。'), ('Long live the king!', '國王！'), ('He is a bastard.', '他是壞人。'),
                       ('He died.', '他自殺了。'), ('He shot at random.', '他胡亂打槍。'), ('We love our country.', '我們愛祖國。')]:
            with self.subTest(en=en, zh=zh):
                self.assertTrue(self.found(examples=[{'tatoeba_id': 1, 'en': en, 'zh': zh}]))

    def test_allow_list_is_by_sentence(self):
        sid = PATCHES['banned']['allow'][0]
        row = {'en': 'The word sex is on the form.', 'zh': '表格上有這個字。'}
        self.assertEqual(self.found(examples=[{'tatoeba_id': sid, **row}]), [])
        self.assertTrue(self.found(examples=[{'tatoeba_id': 1, **row}]))

    def test_every_wrong_word_is_caught_in_glosses_and_translations(self):
        for w in PATCHES['wrong_text']:
            with self.subTest(w=w):
                self.assertTrue(self.found(zh=[{'pos': 'n.', 'text': w, 'match': True}]))
                self.assertTrue(self.found(examples=[{'tatoeba_id': 1, 'en': 'A desk.', 'zh': f'{w}。'}]))
                self.assertTrue(self.found(site_examples=[{'en': 'A desk.', 'zh': f'{w}。'}]))

    def test_site_example_may_use_its_own_headword_only(self):
        row = [{'en': 'Suicide is a serious public health problem.', 'zh': '這是嚴重的公共衛生問題。'}]
        self.assertEqual(self.found(word='suicide', site_examples=row), [])
        self.assertTrue(self.found(site_examples=row))


class ApplyTest(unittest.TestCase):
    def test_tidy_zh(self):
        self.assertEqual(pv.tidy_zh('你好,"小明"來了', 'Hello, Ming is here.'), '你好，「小明」來了。')
        self.assertEqual(pv.tidy_zh('真的 嗎', 'Really?'), '真的嗎？')
        self.assertEqual(pv.tidy_zh('可惜。。。這只是感覺。。。', 'A pity...'), '可惜……這只是感覺……')
        self.assertEqual(pv.tidy_zh('現在是3:30。', 'It is 3:30.'), '現在是3:30。')

    def test_drop_parts(self):
        self.assertEqual(pv.drop_parts('打電話給, 叫; DOS批次檔命令:從一個批次檔中, 呼叫另一個', ['DOS']), '打電話給, 叫')
        self.assertEqual(pv.drop_parts('DOS內部命令:用於清除螢幕', ['DOS']), '')
        self.assertEqual(pv.drop_parts('軟設備, 軟體', ['軟設備']), '軟體')
        self.assertEqual(pv.drop_parts('一般, 說明; 不動', ['DOS']), '一般, 說明; 不動')

    def test_missing_sense_is_an_error(self):
        e = copy.deepcopy(BY_ID['airline|n.|3'])
        with self.assertRaises(SystemExit):
            pv.patch_senses(e, {**PATCHES, 'first_sense': {'airline|n.|3': '00000000-n'}})

    def test_unknown_entry_is_an_error(self):
        bad = {**PATCHES, 'glosses': {'nope|n.|1': [{'pos': 'n.', 'text': 'x'}]}}
        with self.assertRaises(SystemExit):
            pv.apply(copy.deepcopy(ENTRIES[:1]), {**{k: ({} if isinstance(v, dict) and k != 'banned' else v) for k, v in PATCHES.items()}, 'glosses': bad['glosses']})

    def test_changed_translation_is_marked(self):
        e = {'entry_id': 'a|n.|1', 'examples': [{'tatoeba_id': 9, 'en': 'A cat.', 'zh': '一隻狗。', 'zh_converted': False}]}
        p = {'remove_examples': {}, 'unlink_examples': {}, 'example_zh': {'9': '一隻貓。'}, 'terms': [], 'first_example': {}}
        pv.patch_examples(e, p)
        self.assertEqual((e['examples'][0]['zh'], e['examples'][0]['zh_converted']), ('一隻貓。', True))


if __name__ == '__main__':
    unittest.main()
