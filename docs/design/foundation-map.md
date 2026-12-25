# 基礎能力表

> 由 `node tools/validate_foundation.mjs --map` 從 `data/foundation/*/skills.json` 與 `unit-links.json` 產生，**不要手改**。規則見 `foundation.md` §3。
> 階段 1 國中打底、2 國中完成、3 高中必修，只給排序與老師看，學生畫面不顯示。題目：算＝程式計算、抽＝查證過的表、固＝固定題。

共 184 個能力，對應 162 個單元。

## 英文（`en`）

| 檢查路線 | 種類 | 站 | 都會時接到的單元 |
|---|---|---|---|
| 句子 | 階梯 | 找出主詞與動詞 → 連接詞與副詞子句 → 關係子句 | en/sentence、en/clauses |
| 動詞 | 階梯 | 動詞三態與第三人稱單數 → 現在、過去、未來與進行式 → 被動語態 | en/tense_voice |
| 閱讀 | 階梯 | 代名詞與所有格 → 代名詞指誰、句子怎麼接 → 在文章裡找到題目問的那一句 | en/reading_detail |
| 進階句型（再找一塊） | 抽樣 | 名詞子句與間接問句 → 分詞修飾與分詞構句 → 假設語氣：和事實相反 | en/nonfinite、en/comparison_subjunctive |
| 讀懂整段（再找一塊） | 抽樣 | 轉折、因果、舉例的訊號字 → 段落主旨與主題句 → 分辨推論、過度推論與沒提到 | en/reading_main、en/connectors |

**字詞**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.en.parts-of-speech` | 詞性與短片語 | 1 | 抽 | — | — | en/word_forms、en/word_bank |
| `f.en.word-forms` | 詞性變化：字尾與句中功能 | 2 | 抽 | 找出主詞與動詞 `en.sentence-core` | — | en/word_forms、en/word_bank、en/mixed |
| `f.en.collocation` | 常見搭配與片語動詞 | 3 | 抽 | 時間、地點與常用介系詞 `en.prepositions` | — | en/collocation、en/cloze、en/word_bank |
| `f.en.context-meaning` | 從上下文推字義 | 3 | 固 | 找出主詞與動詞 `en.sentence-core` | 轉折、因果、舉例的訊號字 `en.connectives` | en/context_meaning |

**句子**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.en.sentence-core` | 找出主詞與動詞 | 1 | 抽 | 詞性與短片語 `en.parts-of-speech` | — | en/sentence、en/cloze |
| `f.en.be-do` | be 動詞、助動詞、否定與疑問 | 1 | 抽 | 找出主詞與動詞 `en.sentence-core` | — | en/sentence |
| `f.en.noun-article` | 單複數、可數與冠詞 | 1 | 抽 | 詞性與短片語 `en.parts-of-speech` | — | en/sentence |
| `f.en.pronouns` | 代名詞與所有格 | 1 | 抽 | 單複數、可數與冠詞 `en.noun-article` | — | （後面的能力會用到） |
| `f.en.verb-forms` | 動詞三態與第三人稱單數 | 1 | 抽 | 找出主詞與動詞 `en.sentence-core` | — | en/tense_voice |
| `f.en.tense-basic` | 現在、過去、未來與進行式 | 1 | 抽 | 動詞三態與第三人稱單數 `en.verb-forms`、be 動詞、助動詞、否定與疑問 `en.be-do` | — | en/tense_voice |
| `f.en.tense-perfect` | 完成式與時間線索 | 2 | 抽 | 現在、過去、未來與進行式 `en.tense-basic` | — | en/tense_voice、en/translation |
| `f.en.prepositions` | 時間、地點與常用介系詞 | 1 | 抽 | 詞性與短片語 `en.parts-of-speech` | — | en/collocation |
| `f.en.agreement` | 長主詞與動詞一致 | 2 | 抽 | 動詞三態與第三人稱單數 `en.verb-forms`、單複數、可數與冠詞 `en.noun-article`、時間、地點與常用介系詞 `en.prepositions` | — | en/sentence、en/composition |
| `f.en.passive` | 被動語態 | 2 | 抽 | 現在、過去、未來與進行式 `en.tense-basic` | — | en/tense_voice、en/translation |
| `f.en.comparison` | 比較級、最高級與倍數 | 2 | 抽 | 找出主詞與動詞 `en.sentence-core` | — | en/comparison_subjunctive |
| `f.en.to-ing` | 不定詞與動名詞 | 2 | 抽 | 動詞三態與第三人稱單數 `en.verb-forms` | — | en/nonfinite |
| `f.en.conjunctions` | 連接詞與副詞子句 | 2 | 抽 | 現在、過去、未來與進行式 `en.tense-basic` | — | en/clauses、en/connectors |
| `f.en.relative` | 關係子句 | 2 | 抽 | 連接詞與副詞子句 `en.conjunctions`、代名詞與所有格 `en.pronouns` | — | en/clauses、en/translation |
| `f.en.noun-clause` | 名詞子句與間接問句 | 2 | 抽 | 連接詞與副詞子句 `en.conjunctions` | — | en/clauses |
| `f.en.conditional-real` | 真的可能發生的條件句 | 2 | 抽 | 連接詞與副詞子句 `en.conjunctions` | — | en/comparison_subjunctive |
| `f.en.subjunctive` | 假設語氣：和事實相反 | 3 | 抽 | 真的可能發生的條件句 `en.conditional-real`、完成式與時間線索 `en.tense-perfect` | — | en/comparison_subjunctive |
| `f.en.participle` | 分詞修飾與分詞構句 | 3 | 抽 | 被動語態 `en.passive`、連接詞與副詞子句 `en.conjunctions` | — | en/nonfinite |

**閱讀**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.en.connectives` | 轉折、因果、舉例的訊號字 | 2 | 抽 | 連接詞與副詞子句 `en.conjunctions` | — | en/context_meaning、en/connectors、en/cloze、en/structure、en/reading_main |
| `f.en.reference` | 代名詞指誰、句子怎麼接 | 2 | 固 | 代名詞與所有格 `en.pronouns` | — | en/cloze、en/structure、en/reading_detail |
| `f.en.locate-detail` | 在文章裡找到題目問的那一句 | 2 | 固 | 代名詞指誰、句子怎麼接 `en.reference` | — | en/reading_detail、en/mixed |
| `f.en.clause-split` | 把長句拆開讀 | 3 | 固 | 關係子句 `en.relative`、名詞子句與間接問句 `en.noun-clause`、分詞修飾與分詞構句 `en.participle`、時間、地點與常用介系詞 `en.prepositions` | — | en/reading_main、en/reading_detail |
| `f.en.main-idea` | 段落主旨與主題句 | 3 | 固 | 轉折、因果、舉例的訊號字 `en.connectives`、代名詞指誰、句子怎麼接 `en.reference` | — | en/structure、en/reading_main |
| `f.en.inference` | 分辨推論、過度推論與沒提到 | 3 | 固 | 在文章裡找到題目問的那一句 `en.locate-detail` | 段落主旨與主題句 `en.main-idea`、把長句拆開讀 `en.clause-split` | en/reading_detail |

**寫作**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.en.translate-order` | 中翻英：排好詞序、補上關鍵字 | 3 | 抽 | 完成式與時間線索 `en.tense-perfect`、被動語態 `en.passive`、單複數、可數與冠詞 `en.noun-article`、時間、地點與常用介系詞 `en.prepositions` | 關係子句 `en.relative` | en/translation、en/composition |
| `f.en.paragraph-order` | 排好一段英文的順序 | 3 | 固 | 段落主旨與主題句 `en.main-idea` | — | en/structure、en/composition |

## 國文（`zh`）

| 檢查路線 | 種類 | 站 | 都會時接到的單元 |
|---|---|---|---|
| 白話閱讀 | 階梯 | 找出回答問題的那一句 → 抓出一段的重點 → 白話散文與小說的寫作手法 | zh/prose_fiction、zh/info_text |
| 文言 | 階梯 | 文言實詞：古今義與一詞多義 → 文言虛詞：之、其、而、以、於、為 → 文言句式與倒裝 | zh/classical_unseen、zh/classical_core |
| 字詞與句子 | 抽樣 | 關聯詞與句子的邏輯 → 語序、病句與文意銜接 → 詞語與成語用得對 | zh/words_idioms、zh/grammar_rhetoric |

**字詞與句子**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.zh.char-sound` | 字音與形近字 | 1 | 抽 | — | — | zh/glyph_sound、zh/words_idioms |
| `f.zh.words-idioms` | 詞語與成語用得對 | 2 | 抽 | — | 字音與形近字 `zh.char-sound` | zh/words_idioms、zh/culture_practical |
| `f.zh.logic-links` | 關聯詞與句子的邏輯 | 1 | 抽 | — | — | zh/grammar_rhetoric、zw/analytic |
| `f.zh.sentence-fit` | 語序、病句與文意銜接 | 2 | 固 | 關聯詞與句子的邏輯 `zh.logic-links` | — | zh/grammar_rhetoric |
| `f.zh.rhetoric` | 修辭：是什麼、有什麼效果 | 2 | 固 | — | 詞語與成語用得對 `zh.words-idioms` | zh/grammar_rhetoric、zh/poetry_classical、zh/prose_fiction、zh/poetry_modern、zw/expressive |

**白話閱讀**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.zh.locate` | 找出回答問題的那一句 | 2 | 固 | — | 關聯詞與句子的邏輯 `zh.logic-links` | zh/info_text、zh/mixed_short |
| `f.zh.paragraph-gist` | 抓出一段的重點 | 2 | 固 | 找出回答問題的那一句 `zh.locate` | — | zh/prose_fiction、zw/expressive |
| `f.zh.para-links` | 段落之間的關係 | 2 | 固 | 抓出一段的重點 `zh.paragraph-gist` | — | zh/prose_fiction、zw/expressive |
| `f.zh.info-text` | 圖文與知識性文本 | 3 | 固 | 找出回答問題的那一句 `zh.locate`、讀折線圖、長條圖與圓餅圖 `common.read-chart` | — | zh/info_text |
| `f.zh.modern-prose` | 白話散文與小說的寫作手法 | 3 | 固 | 抓出一段的重點 `zh.paragraph-gist`、修辭：是什麼、有什麼效果 `zh.rhetoric` | — | zh/prose_fiction |
| `f.zh.modern-poetry` | 讀現代詩的意象 | 3 | 固 | 修辭：是什麼、有什麼效果 `zh.rhetoric` | 白話散文與小說的寫作手法 `zh.modern-prose` | zh/poetry_modern |

**文言與詩歌**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.zh.wy-content` | 文言實詞：古今義與一詞多義 | 2 | 抽 | — | — | zh/classical_core、zh/poetry_classical |
| `f.zh.wy-function` | 文言虛詞：之、其、而、以、於、為 | 2 | 抽 | 文言實詞：古今義與一詞多義 `zh.wy-content` | — | zh/classical_core、zh/classical_unseen |
| `f.zh.wy-segment` | 斷句與補出省略的主詞 | 3 | 固 | 文言虛詞：之、其、而、以、於、為 `zh.wy-function` | — | zh/classical_unseen |
| `f.zh.wy-syntax` | 文言句式與倒裝 | 3 | 固 | 文言虛詞：之、其、而、以、於、為 `zh.wy-function` | 斷句與補出省略的主詞 `zh.wy-segment` | zh/classical_core、zh/classical_unseen |
| `f.zh.wy-read` | 讀懂一段沒看過的文言文 | 3 | 固 | 斷句與補出省略的主詞 `zh.wy-segment`、文言句式與倒裝 `zh.wy-syntax` | — | zh/classical_unseen |
| `f.zh.poetry` | 古典詩詞：意象、情感與格律常識 | 3 | 固 | 文言實詞：古今義與一詞多義 `zh.wy-content`、修辭：是什麼、有什麼效果 `zh.rhetoric` | — | zh/poetry_classical |
| `f.zh.culture` | 文化常識與應用文 | 2 | 抽 | — | — | zh/classical_core、zh/culture_practical |

**表達**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.zh.short-answer` | 挑出可以當依據的句子 | 3 | 固 | 找出回答問題的那一句 `zh.locate`、分辨事實、主張與推論 `common.claim-evidence` | — | zh/mixed_short |
| `f.zh.essay-plan` | 國寫：看懂題目、排好段落 | 3 | 固 | 抓出一段的重點 `zh.paragraph-gist` | — | zw/analytic、zw/expressive |

## 數學（`math`）

| 檢查路線 | 種類 | 站 | 都會時接到的單元 |
|---|---|---|---|
| 方程與坐標 | 階梯 | 分數與小數運算 → 一元一次方程式 → 坐標描點與一次函數圖形 | ma/line_ineq、ma/circle、ma/matrix_system |
| 比例與圖形 | 階梯 | 比、比例與百分率 → 相似形與面積比 → 直角三角形的三角比 | ma/trig、mb/trig_periodic |
| 式子 | 階梯 | 代數式的化簡與展開 → 乘法公式與因式分解 → 一元二次方程式 | ma/poly_func、ma/numbers |
| 資料與機率（再找一塊） | 抽樣 | 加法原理與乘法原理 → 機率與期望值 → 平均、中位數與百分位數 | ma/logic_count、ma/probability、ma/statistics |
| 數列與函數（再找一塊） | 抽樣 | 等差、等比與求和 → 二次函數：頂點、對稱軸與最大最小 → 指數與對數的意義 | ma/sequence、ma/exp_log、ma/poly_func |
| 向量與空間（再找一塊） | 抽樣 | 斜率與直線方程式 → 平面向量的加減與分點 → 空間中的線與面：看圖找垂直與距離 | ma/vector_plane、ma/space_vector、ma/plane_line |
| 微積分的起步（再找一塊） | 抽樣 | 用圖讀出方程式與不等式的解 → 平均變化率與它靠近的數 → 圖形下的面積與正負 | mj/limit_function、mj/derivative、my/poly_derivative、mj/integral |

**數與式**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.math.integers` | 正負數與四則運算 | 1 | 算 | — | — | （後面的能力會用到） |
| `f.math.order-ops` | 運算順序與代入求值 | 1 | 算 | 正負數與四則運算 `math.integers` | — | （後面的能力會用到） |
| `f.math.fractions` | 分數與小數運算 | 1 | 算 | 正負數與四則運算 `math.integers` | — | ma/numbers、ma/probability、mj/integral、mj/random_variable、my/limit_series、my/poly_integral、my/random_variable |
| `f.math.ratio` | 比、比例與百分率 | 1 | 算 | 分數與小數運算 `math.fractions` | — | mb/vector_ratio、mb/matrix_table、ph/gravitation、ph/thermal_gas、ch/gas、so/civ08 |
| `f.math.exponents` | 指數律與科學記號 | 1 | 算 | 正負數與四則運算 `math.integers` | — | ma/numbers、ma/exp_log、ma/sequence、mj/derivative、mj/binomial_geometric、my/limit_series、my/binomial、ns/earth_space、ph/gravitation、ph/electrostatics、ch/kinetics |
| `f.math.radicals` | 平方根與根式化簡 | 2 | 算 | 指數律與科學記號 `math.exponents`、分數與小數運算 `math.fractions`、代數式的化簡與展開 `math.algebra-expr` | 乘法公式與因式分解 `math.factoring` | ma/numbers、ma/statistics、my/complex_poly |
| `f.math.algebra-expr` | 代數式的化簡與展開 | 1 | 算 | 運算順序與代入求值 `math.order-ops` | — | （後面的能力會用到） |
| `f.math.factoring` | 乘法公式與因式分解 | 2 | 算 | 代數式的化簡與展開 `math.algebra-expr` | — | ma/poly_func、mj/limit_function、mj/derivative、my/poly_derivative、my/poly_integral |
| `f.math.complete-square` | 配方法 | 2 | 算 | 乘法公式與因式分解 `math.factoring`、分數與小數運算 `math.fractions` | — | ma/circle、mj/conics |
| `f.math.poly-division` | 多項式除法、餘式與因式定理 | 3 | 算 | 乘法公式與因式分解 `math.factoring` | — | ma/poly_func、my/complex_poly |

**方程與不等式**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.math.linear-eq` | 一元一次方程式 | 1 | 算 | 代數式的化簡與展開 `math.algebra-expr`、分數與小數運算 `math.fractions` | — | ch/gas |
| `f.math.modeling` | 把文字題列成式子 | 2 | 算 | 一元一次方程式 `math.linear-eq`、比、比例與百分率 `math.ratio` | — | ma/matrix_system、mj/derivative_use、my/linear_program、my/synthesis |
| `f.math.linear-system` | 聯立方程式 | 1 | 算 | 一元一次方程式 `math.linear-eq` | — | ma/line_ineq、ma/plane_line、ma/matrix_system、mb/matrix_table、my/linear_program、ph/statics、ph/circuits |
| `f.math.inequality` | 一次不等式與數線 | 2 | 算 | 一元一次方程式 `math.linear-eq` | — | ma/line_ineq、mj/derivative_use、my/linear_program |
| `f.math.abs-value` | 絕對值與數線上的距離 | 3 | 算 | 一次不等式與數線 `math.inequality` | — | ma/numbers |
| `f.math.quadratic-eq` | 一元二次方程式 | 2 | 算 | 乘法公式與因式分解 `math.factoring`、平方根與根式化簡 `math.radicals`、一元一次方程式 `math.linear-eq` | 配方法 `math.complete-square` | ma/poly_func、mj/derivative_use、mj/conics、mj/complex、my/complex_poly、ch/equilibrium |

**函數與數列**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.math.function-graph` | 坐標描點與一次函數圖形 | 2 | 算 | 一元一次方程式 `math.linear-eq` | — | mb/trig_periodic、mj/limit_function、mj/integral、my/poly_integral、ph/lab、so/civ06 |
| `f.math.quadratic-fn` | 二次函數：頂點、對稱軸與最大最小 | 3 | 算 | 坐標描點與一次函數圖形 `math.function-graph`、配方法 `math.complete-square` | — | ma/poly_func、mj/derivative_use、mj/integral_use、mj/synthesis、my/poly_derivative、my/synthesis |
| `f.math.exp-log` | 指數與對數的意義 | 3 | 算 | 指數律與科學記號 `math.exponents`、坐標描點與一次函數圖形 `math.function-graph` | — | ma/exp_log、mj/limit_function、my/synthesis、ch/acid_base |
| `f.math.sequence` | 等差、等比與求和 | 2 | 算 | 一元一次方程式 `math.linear-eq`、指數律與科學記號 `math.exponents` | — | ma/sequence、mj/limit_function、mj/integral、my/limit_series |
| `f.math.graph-solve` | 用圖讀出方程式與不等式的解 | 3 | 算 | 坐標描點與一次函數圖形 `math.function-graph`、一次不等式與數線 `math.inequality` | 乘法公式與因式分解 `math.factoring` | ma/line_ineq、mj/integral_use |
| `f.math.change-rate` | 平均變化率與它靠近的數 | 3 | 算 | 斜率與直線方程式 `math.coord-line`、乘法公式與因式分解 `math.factoring` | — | mj/derivative、my/limit_series、my/poly_derivative |
| `f.math.area-under` | 圖形下的面積與正負 | 3 | 算 | 坐標描點與一次函數圖形 `math.function-graph` | — | mj/integral、mj/integral_use、my/poly_integral |

**幾何與三角**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.math.plane-angles` | 角度、平行線與三角形內角 | 1 | 算 | — | — | （後面的能力會用到） |
| `f.math.pythagoras` | 畢氏定理與特殊直角三角形 | 2 | 算 | 平方根與根式化簡 `math.radicals` | — | ma/trig、ma/space_vector |
| `f.math.similarity` | 相似形與面積比 | 2 | 算 | 比、比例與百分率 `math.ratio`、角度、平行線與三角形內角 `math.plane-angles` | — | ma/trig、mb/vector_ratio、mb/conics_view |
| `f.math.circle-basic` | 圓心角、圓周角與切線 | 2 | 算 | 角度、平行線與三角形內角 `math.plane-angles` | 畢氏定理與特殊直角三角形 `math.pythagoras` | ma/circle、mb/space_sphere、mj/integral_use |
| `f.math.coord-distance` | 坐標上的距離與中點 | 3 | 算 | 畢氏定理與特殊直角三角形 `math.pythagoras` | — | ma/circle、ma/vector_plane、mj/conics |
| `f.math.coord-line` | 斜率與直線方程式 | 3 | 算 | 聯立方程式 `math.linear-system`、坐標描點與一次函數圖形 `math.function-graph` | — | ma/line_ineq、ma/circle、ma/statistics、mj/derivative、my/poly_derivative、my/linear_program |
| `f.math.trig-ratio` | 直角三角形的三角比 | 3 | 算 | 相似形與面積比 `math.similarity`、畢氏定理與特殊直角三角形 `math.pythagoras` | — | ma/trig、mb/trig_periodic、ph/optics |
| `f.math.trig-general` | 廣義角與坐標上的三角比 | 3 | 算 | 直角三角形的三角比 `math.trig-ratio`、坐標描點與一次函數圖形 `math.function-graph` | — | ma/trig、ma/vector_plane、mb/trig_periodic、mj/complex、mj/synthesis、ph/circular_shm |
| `f.math.space-basic` | 空間中的線與面：看圖找垂直與距離 | 3 | 算 | 畢氏定理與特殊直角三角形 `math.pythagoras` | — | ma/space_vector、ma/plane_line、mb/space_sphere、mb/conics_view、ch/bond_structure |
| `f.math.view-ratio` | 縮放、比例與透視圖（數B） | 3 | 算 | 相似形與面積比 `math.similarity` | — | mb/conics_view |
| `f.math.vector` | 平面向量的加減與分點 | 3 | 算 | 坐標上的距離與中點 `math.coord-distance`、比、比例與百分率 `math.ratio` | — | ma/vector_plane、ma/space_vector、ma/plane_line、mb/vector_ratio、mj/complex、mj/synthesis、ph/momentum |

**資料與機率**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.math.set-logic` | 集合與「若…則…」 | 3 | 抽 | — | 一次不等式與數線 `math.inequality` | ma/logic_count |
| `f.math.counting` | 加法原理與乘法原理 | 3 | 算 | 正負數與四則運算 `math.integers` | — | ma/logic_count |
| `f.math.perm-comb` | 排列與組合 | 3 | 算 | 加法原理與乘法原理 `math.counting` | — | ma/logic_count、ma/probability、mj/binomial_geometric、my/binomial |
| `f.math.probability` | 機率與期望值 | 3 | 算 | 加法原理與乘法原理 `math.counting`、分數與小數運算 `math.fractions` | — | ma/probability、mj/random_variable、mj/binomial_geometric、mj/synthesis、my/random_variable、my/binomial、my/synthesis、bi/genetics |
| `f.math.data-summary` | 平均、中位數與百分位數 | 2 | 算 | 分數與小數運算 `math.fractions` | — | ma/statistics、mj/random_variable、my/random_variable |
| `f.math.matrix-read` | 矩陣的列、行與列乘行 | 3 | 算 | 運算順序與代入求值 `math.order-ops` | 聯立方程式 `math.linear-system` | ma/matrix_system、mb/matrix_table |

## 物理（`phy`）

| 檢查路線 | 種類 | 站 | 都會時接到的單元 |
|---|---|---|---|
| 運動與力 | 階梯 | 單位換算、數量級與科學記號 → 位移、速度與加速度 → 用 F = ma 算一條直線上的運動 | ns/phy_motion_force、ph/kinematics、ph/newton |
| 能量、電與熱 | 抽樣 | 溫度、熱量與比熱 → 電流、電壓、電阻與電功率 → 功、動能與位能 | ns/phy_energy、ns/phy_em、ph/circuits |
| 波、光與流體 | 抽樣 | 密度、壓力與浮力 → 波長、頻率與波速 → 光的反射、折射與成像 | ns/phy_wave_light、ph/waves、ph/optics |
| 測量與圖（再找一塊） | 抽樣 | 用單位檢查式子（因次） → 讀懂位置圖與速度圖 → 測量的平均、誤差與修正 | ph/lab、ph/kinematics |
| 向量、動量與光子（再找一塊） | 抽樣 | 把斜的向量分解與合成 → 動量、衝量與碰撞 → 光子的能量與能階 | ph/newton、ph/momentum、ph/modern |

**測量**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.phy.units` | 單位換算、數量級與科學記號 | 1 | 算 | 指數律與科學記號 `math.exponents`、分數與小數運算 `math.fractions` | — | ns/phy_motion_force、ns/phy_energy、ns/phy_quantum_matter、ph/waves、ph/modern |
| `f.phy.dimensions` | 用單位檢查式子（因次） | 2 | 抽 | 單位換算、數量級與科學記號 `phy.units` | — | ph/lab |
| `f.phy.sig-figs` | 有效數字的位數與計算 | 2 | 算 | 單位換算、數量級與科學記號 `phy.units` | — | （後面的能力會用到） |
| `f.phy.measure-error` | 測量的平均、誤差與修正 | 2 | 算 | 有效數字的位數與計算 `phy.sig-figs` | 平均、中位數與百分位數 `math.data-summary` | ph/lab |
| `f.phy.density-pressure` | 密度、壓力與浮力 | 2 | 算 | 單位換算、數量級與科學記號 `phy.units`、比、比例與百分率 `math.ratio` | — | ph/thermal_gas、ch/gas |

**運動與向量**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.phy.motion` | 位移、速度與加速度 | 2 | 算 | 單位換算、數量級與科學記號 `phy.units`、一元一次方程式 `math.linear-eq` | — | ns/phy_motion_force、ph/kinematics、ph/momentum |
| `f.phy.motion-graph` | 讀懂位置圖與速度圖 | 2 | 算 | 位移、速度與加速度 `phy.motion`、坐標描點與一次函數圖形 `math.function-graph` | — | ns/phy_motion_force、ph/kinematics |
| `f.phy.components` | 把斜的向量分解與合成 | 3 | 算 | 直角三角形的三角比 `math.trig-ratio` | 單位換算、數量級與科學記號 `phy.units` | ph/kinematics、ph/newton、ph/statics |

**力與能量**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.phy.forces` | 找出物體受的力與合力 | 2 | 算 | 單位換算、數量級與科學記號 `phy.units` | — | ph/newton、ph/statics、ph/circular_shm、ph/electrostatics、ph/magnetism_induction |
| `f.phy.newton` | 用 F = ma 算一條直線上的運動 | 2 | 算 | 找出物體受的力與合力 `phy.forces`、位移、速度與加速度 `phy.motion` | — | ns/phy_motion_force、ph/newton、ph/momentum、ph/circular_shm、ph/gravitation、ph/energy |
| `f.phy.momentum` | 動量、衝量與碰撞 | 3 | 算 | 位移、速度與加速度 `phy.motion` | 用 F = ma 算一條直線上的運動 `phy.newton` | ph/momentum |
| `f.phy.work-energy` | 功、動能與位能 | 2 | 算 | 找出物體受的力與合力 `phy.forces`、位移、速度與加速度 `phy.motion` | 用 F = ma 算一條直線上的運動 `phy.newton` | ns/phy_energy、ph/energy、ph/electrostatics、ph/modern |
| `f.phy.heat` | 溫度、熱量與比熱 | 2 | 算 | 單位換算、數量級與科學記號 `phy.units`、一元一次方程式 `math.linear-eq` | — | ns/phy_energy、ns/chem_energy_organic、ph/thermal_gas、ch/thermochem |

**電、波與光**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.phy.circuit` | 電流、電壓、電阻與電功率 | 2 | 算 | 單位換算、數量級與科學記號 `phy.units`、比、比例與百分率 `math.ratio` | — | ns/phy_em、ph/circuits、ph/magnetism_induction、ch/redox_electro |
| `f.phy.magnetism` | 電流的磁效應與電磁感應的方向 | 2 | 抽 | — | 電流、電壓、電阻與電功率 `phy.circuit` | ns/phy_em、ph/magnetism_induction |
| `f.phy.waves` | 波長、頻率與波速 | 2 | 算 | 單位換算、數量級與科學記號 `phy.units` | — | ns/phy_wave_light、ns/phy_quantum_matter、ph/waves、ph/optics、ph/modern |
| `f.phy.doppler` | 都卜勒效應 | 2 | 算 | 波長、頻率與波速 `phy.waves` | — | ns/phy_wave_light、ph/waves |
| `f.phy.light-rays` | 光的反射、折射與成像 | 2 | 抽 | — | 波長、頻率與波速 `phy.waves` | ns/phy_wave_light、ph/optics |
| `f.phy.photon` | 光子的能量與能階 | 3 | 算 | 波長、頻率與波速 `phy.waves` | 功、動能與位能 `phy.work-energy` | ns/phy_quantum_matter、ph/modern |

## 化學（`chem`）

| 檢查路線 | 種類 | 站 | 都會時接到的單元 |
|---|---|---|---|
| 化學計量 | 階梯 | 原子、離子與同位素 → 化學式的寫法與讀法 → 莫耳、質量與粒子數 | ns/chem_formula_stoich、ch/stoich_solution |
| 反應 | 抽樣 | 平衡化學反應式 → 常見反應類型與沉澱 → 氧化數與氧化還原 | ns/chem_reaction、ch/redox_electro |
| 溶液 | 抽樣 | 質量百分濃度與稀釋 → 溶解度與結晶 → 酸鹼性質、pH 與中和 | ch/acid_base、ch/solubility |
| 週期表與鍵結（再找一塊） | 抽樣 | 週期表與元素性質 → 化學鍵與物質的性質 → 價電子與路易斯結構 | ns/chem_bond_periodic、ch/bond_structure |
| 速率與平衡（再找一塊） | 抽樣 | 反應速率 → 動態平衡與平衡移動 | ch/kinetics、ch/equilibrium |
| 實驗與有機（再找一塊） | 抽樣 | 純物質、混合物與分離方法 → 常用實驗器材與操作 → 有機化合物的命名 | ch/lab、ch/organic |

**物質與粒子**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.chem.matter` | 純物質、混合物與分離方法 | 1 | 抽 | — | — | ns/chem_matter_atom、ch/phase_solution |
| `f.chem.symbols` | 元素符號與中文名稱 | 1 | 抽 | — | 純物質、混合物與分離方法 `chem.matter` | ns/chem_matter_atom |
| `f.chem.lab-tools` | 常用實驗器材與操作 | 1 | 抽 | — | 純物質、混合物與分離方法 `chem.matter` | ch/lab |
| `f.chem.atom` | 原子、離子與同位素 | 2 | 算 | — | 純物質、混合物與分離方法 `chem.matter`、元素符號與中文名稱 `chem.symbols` | ns/phy_quantum_matter、ns/chem_matter_atom、ch/atom_periodic |
| `f.chem.periodic` | 週期表與元素性質 | 2 | 抽 | 原子、離子與同位素 `chem.atom` | — | ns/chem_bond_periodic、ch/atom_periodic、ch/bond_structure、ch/elements_complex |
| `f.chem.ionization` | 游離能的大小與大跳升 | 3 | 抽 | 週期表與元素性質 `chem.periodic` | — | ch/atom_periodic |
| `f.chem.valence` | 離子的價數 | 2 | 抽 | 原子、離子與同位素 `chem.atom`、元素符號與中文名稱 `chem.symbols` | — | ns/chem_bond_periodic、ch/atom_periodic |
| `f.chem.formula` | 化學式的寫法與讀法 | 2 | 算 | 離子的價數 `chem.valence` | — | ns/chem_formula_stoich、ns/chem_energy_organic、ch/organic、ch/polymer_bio |
| `f.chem.bond` | 化學鍵與物質的性質 | 3 | 抽 | 週期表與元素性質 `chem.periodic`、化學式的寫法與讀法 `chem.formula` | — | ns/chem_bond_periodic、ch/bond_structure、ch/elements_complex、ch/organic、ch/polymer_bio |
| `f.chem.lewis` | 價電子與路易斯結構 | 3 | 抽 | 週期表與元素性質 `chem.periodic`、化學式的寫法與讀法 `chem.formula` | 化學鍵與物質的性質 `chem.bond` | ns/chem_bond_periodic、ch/bond_structure |
| `f.chem.organic-naming` | 有機化合物的命名 | 3 | 抽 | 化學式的寫法與讀法 `chem.formula` | 價電子與路易斯結構 `chem.lewis` | ns/chem_energy_organic、ch/organic |

**計量與溶液**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.chem.balance` | 平衡化學反應式 | 2 | 算 | 化學式的寫法與讀法 `chem.formula` | — | ns/chem_formula_stoich、ch/thermochem、ch/equilibrium、ch/redox_electro |
| `f.chem.mole` | 莫耳、質量與粒子數 | 2 | 算 | 化學式的寫法與讀法 `chem.formula`、比、比例與百分率 `math.ratio`、指數律與科學記號 `math.exponents` | — | ns/chem_formula_stoich、ch/stoich_solution、ch/gas |
| `f.chem.stoich` | 用反應式計算用量與限量試劑 | 3 | 算 | 平衡化學反應式 `chem.balance`、莫耳、質量與粒子數 `chem.mole` | — | ns/chem_formula_stoich、ns/chem_energy_organic、ch/stoich_solution、ch/thermochem |
| `f.chem.mass-percent` | 質量百分濃度與稀釋 | 2 | 算 | 比、比例與百分率 `math.ratio` | — | ch/stoich_solution、ch/phase_solution |
| `f.chem.molarity` | 體積莫耳濃度 | 3 | 算 | 莫耳、質量與粒子數 `chem.mole` | 質量百分濃度與稀釋 `chem.mass-percent` | ch/stoich_solution、ch/kinetics、ch/equilibrium、ch/solubility、ch/acid_base、ch/lab |
| `f.chem.solubility` | 溶解度與結晶 | 2 | 算 | 比、比例與百分率 `math.ratio` | 質量百分濃度與稀釋 `chem.mass-percent` | ch/solubility |

**反應**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.chem.reactions` | 常見反應類型與沉澱 | 2 | 抽 | 化學式的寫法與讀法 `chem.formula` | — | ns/chem_reaction、ch/solubility、ch/elements_complex |
| `f.chem.acid-base` | 酸鹼性質、pH 與中和 | 3 | 算 | 化學式的寫法與讀法 `chem.formula`、指數律與科學記號 `math.exponents` | 體積莫耳濃度 `chem.molarity` | ns/chem_reaction、ch/acid_base |
| `f.chem.redox` | 氧化數與氧化還原 | 3 | 算 | 化學式的寫法與讀法 `chem.formula` | 平衡化學反應式 `chem.balance` | ns/chem_reaction、ch/redox_electro |
| `f.chem.electrolysis` | 電解：兩極產物與電量 | 3 | 算 | 氧化數與氧化還原 `chem.redox`、莫耳、質量與粒子數 `chem.mole` | — | ch/redox_electro |
| `f.chem.rate` | 反應速率 | 3 | 算 | 平衡化學反應式 `chem.balance` | 體積莫耳濃度 `chem.molarity` | ch/kinetics |
| `f.chem.equilibrium` | 動態平衡與平衡移動 | 3 | 抽 | 平衡化學反應式 `chem.balance` | 反應速率 `chem.rate` | ch/equilibrium |

## 生物（`bio`）

| 檢查路線 | 種類 | 站 | 都會時接到的單元 |
|---|---|---|---|
| 細胞與能量 | 抽樣 | 細胞的構造與分工 → 物質怎麼進出細胞 → 光合作用與呼吸作用 | ns/bio_cell_energy、bi/cell_transport、bi/enzyme_metabolism |
| 遺傳 | 抽樣 | 有絲分裂與減數分裂 → 遺傳法則與棋盤方格 → 從 DNA 到蛋白質 | ns/bio_genetics、bi/genetics、bi/gene_expression |
| 生物與環境 | 抽樣 | 食物網與能量傳遞 → 看懂分類與親緣關係樹 → 人體系統怎麼維持恆定 | ns/bio_evolution_diversity、bi/ecology |

**細胞與能量**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.bio.cell` | 細胞的構造與分工 | 1 | 抽 | — | — | ns/bio_cell_energy、bi/cell_transport、bi/cell_division、bi/gene_expression、bi/biotech、bi/plant_growth、bi/immunity |
| `f.bio.transport` | 物質怎麼進出細胞 | 2 | 固 | 細胞的構造與分工 `bio.cell` | — | ns/bio_cell_energy、bi/cell_transport、bi/plant_transport、bi/circulation_respiration、bi/digestion_excretion、bi/nervous |
| `f.bio.enzyme` | 酵素怎麼加快反應 | 2 | 固 | — | 細胞的構造與分工 `bio.cell` | ns/bio_cell_energy、bi/enzyme_metabolism、bi/digestion_excretion |
| `f.bio.photo-resp` | 光合作用與呼吸作用 | 2 | 固 | 細胞的構造與分工 `bio.cell` | 酵素怎麼加快反應 `bio.enzyme` | ns/bio_cell_energy、bi/enzyme_metabolism、bi/plant_transport、bi/plant_growth |

**遺傳**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.bio.division` | 有絲分裂與減數分裂 | 2 | 算 | 細胞的構造與分工 `bio.cell` | — | ns/bio_genetics、bi/cell_division、bi/genetics、bi/endocrine_reproduction |
| `f.bio.mendel` | 遺傳法則與棋盤方格 | 2 | 算 | 比、比例與百分率 `math.ratio` | 有絲分裂與減數分裂 `bio.division` | ns/bio_genetics、ns/bio_evolution_diversity、bi/genetics、bi/evolution_diversity |
| `f.bio.gene` | 從 DNA 到蛋白質 | 3 | 算 | 細胞的構造與分工 `bio.cell` | 有絲分裂與減數分裂 `bio.division` | ns/bio_genetics、bi/gene_expression、bi/biotech |

**個體與環境**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.bio.tree-reading` | 看懂分類與親緣關係樹 | 2 | 抽 | — | — | ns/bio_evolution_diversity、bi/evolution_diversity |
| `f.bio.body` | 人體系統怎麼維持恆定 | 2 | 固 | — | 細胞的構造與分工 `bio.cell` | bi/circulation_respiration、bi/digestion_excretion、bi/immunity、bi/nervous、bi/endocrine_reproduction |
| `f.bio.food-web` | 食物網與能量傳遞 | 1 | 算 | — | — | ns/bio_evolution_diversity、bi/ecology |

## 地科（`earth`）

| 檢查路線 | 種類 | 站 | 都會時接到的單元 |
|---|---|---|---|
| 固體地球 | 抽樣 | 地球內部與板塊邊界 → 礦物、岩石與地質構造 → 地層先後與地質年代 | ns/earth_solid、ns/earth_history_change |
| 大氣 | 階梯 | 大氣分層、氣壓與水氣 → 風、鋒面、颱風與天氣圖 | ns/earth_atmosphere、ns/earth_ocean |
| 太空與海洋 | 抽樣 | 晝夜長短與四季 → 月相與潮汐 → 海水的溫度、鹽度與洋流 | ns/earth_space、ns/earth_ocean |

**固體地球**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.earth.structure` | 地球內部與板塊邊界 | 2 | 抽 | — | — | ns/earth_solid |
| `f.earth.quake` | 地震波、規模與震度 | 3 | 算 | 一元一次方程式 `math.linear-eq` | 地球內部與板塊邊界 `earth.structure` | ns/earth_solid |
| `f.earth.rocks` | 礦物、岩石與地質構造 | 2 | 抽 | — | 地球內部與板塊邊界 `earth.structure` | ns/earth_solid |
| `f.earth.geo-time` | 地層先後與地質年代 | 3 | 算 | 分數與小數運算 `math.fractions` | 礦物、岩石與地質構造 `earth.rocks` | ns/earth_history_change |

**大氣與海洋**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.earth.atmosphere` | 大氣分層、氣壓與水氣 | 2 | 算 | 比、比例與百分率 `math.ratio` | — | ns/earth_atmosphere、ns/earth_ocean、ns/earth_history_change |
| `f.earth.weather` | 風、鋒面、颱風與天氣圖 | 2 | 固 | 大氣分層、氣壓與水氣 `earth.atmosphere` | — | ns/earth_atmosphere |
| `f.earth.ocean` | 海水的溫度、鹽度與洋流 | 2 | 固 | — | 風、鋒面、颱風與天氣圖 `earth.weather` | ns/earth_ocean |

**地球與太空**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.earth.seasons` | 晝夜長短與四季 | 2 | 抽 | — | — | ns/earth_space |
| `f.earth.moon` | 月相與潮汐 | 2 | 抽 | — | 晝夜長短與四季 `earth.seasons` | ns/earth_space、ns/earth_ocean |

## 歷史（`his`）

| 檢查路線 | 種類 | 站 | 都會時接到的單元 |
|---|---|---|---|
| 讀資料 | 抽樣 | 資料是誰說的、什麼時候、站在哪裡 → 分辨事實、主張與推論 → 原因、結果與改變 | so/his01 |
| 臺灣與東亞 | 抽樣 | 年代換算與先後順序 → 臺灣史的分期與轉折 → 近代東亞大事的先後與因果 | so/his02、so/his03、so/his08、so/his09 |
| 中國與世界 | 抽樣 | 中國朝代順序與制度大變化 → 世界史的分期與轉折 | so/his04、so/his07、so/his10 |

**時間架構**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.his.timeline` | 年代換算與先後順序 | 1 | 算 | — | — | so/his01、so/his02、so/his07 |
| `f.his.tw-periods` | 臺灣史的分期與轉折 | 1 | 抽 | — | 年代換算與先後順序 `his.timeline` | so/his02、so/his03、so/his05、so/his08 |
| `f.his.china-periods` | 中國朝代順序與制度大變化 | 2 | 抽 | — | 年代換算與先後順序 `his.timeline` | so/his03、so/his04、so/his05、so/his09 |
| `f.his.world-periods` | 世界史的分期與轉折 | 2 | 抽 | — | 年代換算與先後順序 `his.timeline` | so/his06、so/his07、so/his10 |
| `f.his.modern-asia` | 近代東亞大事的先後與因果 | 3 | 抽 | — | 中國朝代順序與制度大變化 `his.china-periods` | so/his09、so/his10 |

## 地理（`geo`）

| 檢查路線 | 種類 | 站 | 都會時接到的單元 |
|---|---|---|---|
| 讀資料與地圖 | 抽樣 | 讀折線圖、長條圖與圓餅圖 → 比例尺與方位 → 等高線與地形剖面 | so/geo01、so/geo06 |
| 自然 | 階梯 | 經緯度與時區 → 影響氣候的因素 | so/geo04、so/geo09、so/geo10 |
| 人文 | 抽樣 | 人口指標與人口金字塔 → 工廠、農田與商店為什麼在那裡 → 都市、聚落與服務範圍 | so/geo02、so/geo05、so/geo08 |

**地圖**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.geo.world-map` | 各大洲、大洋與主要地形的位置 | 1 | 抽 | — | — | so/his05、so/his06、so/geo09、so/geo10 |
| `f.geo.map-scale` | 比例尺與方位 | 1 | 算 | 比、比例與百分率 `math.ratio` | — | so/geo01、so/geo07 |
| `f.geo.latlon` | 經緯度與時區 | 1 | 算 | 正負數與四則運算 `math.integers` | — | mb/space_sphere、so/geo01、so/geo04 |
| `f.geo.contour` | 等高線與地形剖面 | 2 | 算 | 比例尺與方位 `geo.map-scale` | — | so/geo01、so/geo06 |

**自然**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.geo.climate-factor` | 影響氣候的因素 | 2 | 固 | 經緯度與時區 `geo.latlon` | — | so/geo04 |
| `f.geo.wind-belts` | 氣壓帶與行星風帶 | 2 | 抽 | 經緯度與時區 `geo.latlon` | 影響氣候的因素 `geo.climate-factor` | ns/earth_atmosphere、so/geo04 |
| `f.geo.climate-chart` | 讀氣候圖、判斷氣候類型 | 2 | 抽 | 讀折線圖、長條圖與圓餅圖 `common.read-chart` | 影響氣候的因素 `geo.climate-factor` | so/geo04、so/geo07、so/geo09、so/geo10 |
| `f.geo.landform` | 地形怎麼形成 | 2 | 抽 | — | 等高線與地形剖面 `geo.contour` | so/geo06、so/geo07、so/geo09、so/geo10 |

**人文**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.geo.population` | 人口指標與人口金字塔 | 2 | 算 | 比、比例與百分率 `math.ratio` | — | so/geo03、so/geo05、so/geo08 |
| `f.geo.industry-location` | 工廠、農田與商店為什麼在那裡 | 3 | 固 | — | 比例尺與方位 `geo.map-scale` | so/geo02、so/geo03 |
| `f.geo.settlement` | 都市、聚落與服務範圍 | 3 | 固 | — | 人口指標與人口金字塔 `geo.population` | so/geo05 |

## 公民（`civ`）

| 檢查路線 | 種類 | 站 | 都會時接到的單元 |
|---|---|---|---|
| 讀資料 | 抽樣 | 讀表格：欄、列與單位 → 讀折線圖、長條圖與圓餅圖 → 分辨事實、主張與推論 | so/civ07 |
| 政府與法律 | 抽樣 | 基本權利與它的限制 → 中央政府怎麼分工與制衡 → 分清民事、刑事與行政 | so/civ01、so/civ03、so/civ09、so/civ10 |
| 經濟 | 抽樣 | 機會成本與比較利益 → 供給、需求與均衡價格 → 成長率、物價與匯率換算 | so/civ02、so/civ06、so/civ08 |

**社會與政治**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.civ.norms` | 社會規範與角色 | 1 | 固 | — | — | so/civ04、so/civ05 |
| `f.civ.rights` | 基本權利與它的限制 | 2 | 固 | — | 社會規範與角色 `civ.norms` | so/civ03、so/civ04、so/civ05、so/civ09 |
| `f.civ.powers` | 中央政府怎麼分工與制衡 | 2 | 抽 | — | — | so/civ01 |
| `f.civ.law-rank` | 法律的位階與制定 | 2 | 抽 | — | 中央政府怎麼分工與制衡 `civ.powers` | so/civ03、so/civ10 |
| `f.civ.law-types` | 分清民事、刑事與行政 | 2 | 固 | — | 法律的位階與制定 `civ.law-rank` | so/civ03、so/civ09、so/civ10 |
| `f.civ.voting` | 得票、席次與公民投票門檻 | 2 | 算 | 比、比例與百分率 `math.ratio` | 中央政府怎麼分工與制衡 `civ.powers` | so/civ01 |

**經濟**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.civ.opp-cost` | 機會成本與比較利益 | 2 | 算 | 分數與小數運算 `math.fractions` | — | so/civ02、so/civ06、so/civ08 |
| `f.civ.supply-demand` | 供給、需求與均衡價格 | 3 | 算 | 坐標描點與一次函數圖形 `math.function-graph` | 機會成本與比較利益 `civ.opp-cost` | so/civ06 |
| `f.civ.gdp` | GDP 算什麼、不算什麼 | 2 | 算 | — | 機會成本與比較利益 `civ.opp-cost` | so/civ08 |
| `f.civ.growth-price` | 成長率、物價與匯率換算 | 3 | 算 | 比、比例與百分率 `math.ratio` | — | so/civ08 |

## 讀題與讀資料（`common`）

| 檢查路線 | 種類 | 站 | 都會時接到的單元 |
|---|---|---|---|
| 讀題與讀資料 | 抽樣 | 找出題目問什麼、給了什麼 → 讀折線圖、長條圖與圓餅圖 | so/his01、so/geo01 |
| 實驗與推理 | 抽樣 | 分辨事實、主張與推論 → 變因、對照與公平的比較 | ns/inquiry |

**讀題**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.common.stem` | 找出題目問什麼、給了什麼 | 1 | 固 | — | — | en/mixed、zh/mixed_short |

**讀圖表**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.common.read-table` | 讀表格：欄、列與單位 | 1 | 固 | — | — | mb/matrix_table、ns/inquiry、ch/lab、bi/lab |
| `f.common.read-chart` | 讀折線圖、長條圖與圓餅圖 | 1 | 固 | — | 讀表格：欄、列與單位 `common.read-table` | en/mixed、en/composition、ns/earth_ocean、ns/earth_history_change、ns/inquiry、ch/phase_solution、ch/kinetics、bi/enzyme_metabolism、bi/nervous、bi/endocrine_reproduction、bi/ecology、bi/lab、so/his08、so/geo01、so/geo02、so/geo03、so/geo08、so/civ05、so/civ07、zh/info_text、zw/analytic |
| `f.common.variables` | 變因、對照與公平的比較 | 2 | 固 | — | 讀表格：欄、列與單位 `common.read-table` | ns/inquiry、ph/lab、ch/lab、bi/plant_growth、bi/lab |

**讀文字資料**

| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |
|---|---|---|---|---|---|---|
| `f.common.source-who` | 資料是誰說的、什麼時候、站在哪裡 | 2 | 固 | — | 找出題目問什麼、給了什麼 `common.stem` | so/his01、so/his02、so/his03、so/his09、so/civ07 |
| `f.common.claim-evidence` | 分辨事實、主張與推論 | 2 | 固 | — | 找出題目問什麼、給了什麼 `common.stem` | ns/inquiry、so/his01、so/geo08、so/civ04、so/civ07、zh/info_text、zh/mixed_short、zw/analytic |
| `f.common.cause-change` | 原因、結果與改變 | 2 | 固 | — | 分辨事實、主張與推論 `common.claim-evidence` | so/his01、so/his04、so/his06、so/his08、so/his10、so/civ02 |
