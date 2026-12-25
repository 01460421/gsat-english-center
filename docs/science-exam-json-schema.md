# 自然科歷屆試題 JSON 格式（`gsat-science-exam/v1`）與詳解格式（`gsat-science-solutions/v1`）

學測自然（111 起）、分科測驗物理、化學、生物（111 起）與指定科目考試的同三科（101–110）共用一種格式。每份考卷一個檔案：`data/exams/parsed-science/{id}.json`，圖檔在 `data/exams/figures-science/{id}/`，本站詳解在 `data/exams/science-solutions/{id}.json`。

格式沿用社會科的 [`gsat-social-exam/v1`](social-exam-json-schema.md)（parts／sections／groups／items、表格合併、圖、標記），加上多選題與官方的部分給分、`$…$` 公式、領域與單元標籤、非選擇題的小題配分、封面參考資料。要轉錄考卷的人請看[轉錄指南](science-transcription-guide.md)。

| 考科 | id | `exam` | `subject` | 滿分／時間 | 題數（111–115） |
|---|---|---|---|---|---|
| 學測自然 | `gsat-nat-{學年度}` | `gsat` | `science` | 128 分／110 分鐘 | 60、60、56、57、56 |
| 分科物理 | `ast-phy-{學年度}` | `ast` | `physics` | 100 分／80 分鐘 | 每年 26 |
| 分科化學 | `ast-chem-{學年度}` | `ast` | `chemistry` | 100 分／80 分鐘 | 30、31、27、31、30 |
| 分科生物 | `ast-bio-{學年度}` | `ast` | `biology` | 100 分／80 分鐘 | 47、48、49、49、49 |

101–110 的 id 是 `ast-phy-101` 到 `ast-bio-110`，109 補考是 `ast-phy-109r`、`ast-chem-109r`、`ast-bio-109r`；`exam` 也是 `ast`，滿分與時間相同，多出的欄位見[101–110 的考卷](#101110-的考卷)。

## 工具

| 指令或檔案 | 用途 |
|---|---|
| `python3 -I tools/import_science_exam.py --paper {id} --src <題本資料夾>` | 轉錄稿 → JSON，並從題本 PDF 裁圖 |
| `npm run import:science -- --all --check` | 檢查 `parsed-science/` 和轉錄稿同步（不需要 PDF） |
| `npm run validate:science` | 檢查試題：結構、配分、答案、文字、公式、圖檔 |
| `npm run validate:science-solutions` | 檢查詳解 |
| `npm run test:science` | 工具的單元測試 |
| `tools/science_import/drafts/{id}.json` | 轉錄稿，是唯一要人工編輯的檔案 |
| `tools/science_import/papers.json` | 每份考卷的大題結構、配分、說明文字、官方 PDF 的 SHA-256 |
| `tools/science_import/answer-keys.json` | 官方選擇題答案；依題號排列、空格分開，`／` 是非選擇題，`BE\|ABE` 是兩種答案都給分，`*` 是官方公布無答案；`notes` 是後兩種的原因 |
| `tools/science_import/stats.json` | 官方答對率與鑑別度（目前只有學測自然） |
| `tools/science_import/units.json` | 單元清單 |

不要直接改 `parsed-science/`，下次匯入會被蓋掉。學測自然與分科三科的五年都已匯入，npm script 帶 `--require gsat-nat --require ast-`，少了檔案就會擋下來。

**不收錄的東西**：官方的非選擇題參考答案與評分原則。非選擇題只記題目、配分、作答方式與作答表格。validator 看到 `rubric`、`reference_answer` 等欄位，或文字裡出現官方機構名稱，就報 error。

## 頂層

```jsonc
{
  "schema": "gsat-science-exam/v1",
  "id": "gsat-nat-115", "exam": "gsat", "subject": "science", "year": 115, "session": "regular",
  "title": "115學年度學科能力測驗自然考科", "time_minutes": 110, "full_score": 128,
  "sources": { "paper": { "name": "nat/115-paper.pdf", "sha256": "…" }, "answer": { … } },
  "scoring_rules": { "single": "…", "multi": "…", "constructed": "…" },
  "reference": null,                  // 化學封面的「參考資料」：{ stem, figures, tables }
  "parts": [ { "title": "第壹部分、選擇題（占72分）", "points": 72, "sections": ["s1"] }, … ],
  "sections": [ … ],
  "extraction": { "method": "…", "corrections": [], "pages_checked": [2, 3, …], "reviewed": true }
}
```

`reviewed` 是有沒有第二個人對照題本看過；`false` 時 validator 給 warning。

## section（大題）

`id`、`type`、`title`、`instructions`、`points_total`、`groups`。

| `type` | 意思 | 例子 |
|---|---|---|
| `single` | 全部單選 | 分科物理、化學「一、單選題」；111 分科生物「三、實驗題」 |
| `multi` | 全部多選 | 分科物理、化學「二、多選題」 |
| `choice` | 單選與多選並存 | 學測自然第壹部分；分科生物「一、選擇題」「二、閱讀題」 |
| `mixed` | 選擇題與非選擇題並存 | 各科第貳部分 |

111–115 的 20 份考卷都**沒有選填題、機器計分的配合題，也沒有「任選幾題作答」**。填空、勾選、填表都是人工閱卷的非選擇題，用 `constructed.parts[].response` 記。將來真的出現時再加新題型，不要硬塞進現有的。

## group（題組）

和社會科相同。`group_label` 是「37-39題為題組」；分科生物的閱讀題是「閱讀一」。單題也包成一個 group，`stem` 與 `group_label` 是 `null`。共用題文只存在 group，不在小題重複。

## item（小題）

```jsonc
{
  "no": 23, "label": "23",
  "type": "multi",                    // single | multi | constructed
  "field": "chemistry",               // physics | chemistry | biology | earth_science
  "stem": "圖9為週期表的一部分，…哪些正確？（應選2項）\n[[FIG:1]]",
  "options": { "A": "…", …, "E": "…" },   // A 起連續，4 到 6 個；非選擇題 null
  "options_figures": { "A": figure, … },  // 選項是圖時才有，對應的選項文字是 ""
  "select_count": 2,                  // 只有多選有：題幹印的「應選 N 項」；分科不印，是 null
  "answer": ["A", "E"],               // 單選 "C"；多選陣列；非選擇題 null
  "points": 2,
  "tags": { "units": ["chem_atomic"] },
  "stats": { "P": 0.62, "D": 0.54 },  // 有官方統計的選擇題才有；多選的 P 是得分率
  "constructed": {                    // 只有非選擇題有
    "official_answer_stored": false,  // 固定 false
    "has_drawing": true,              // parts 裡有 draw
    "sheet_only": false,              // 作答表格、方格紙或作圖底圖只印在答題卷，題本沒有
    "parts": [ { "label": "a", "points": 2, "response": ["calculate"] }, … ]
  },
  "figures": [], "tables": []
}
```

- `field` 依題目內容標，不是官方分類；分科的題目一律等於考科。
- `parts` 對應題本的（a）（b）或（1）（2）；整題只有一問、或沒有編號時是一項，`label` 為 `null`。

| `response` | 作答方式 |
|---|---|
| `check` | 勾選、圈選、從幾項裡挑 |
| `fill` | 填一個詞、數字、符號或名稱 |
| `formula` | 寫化學式、反應式、數學關係式 |
| `calculate` | 要列計算過程 |
| `explain` | 用文字說明理由、方法或現象 |
| `draw` | 畫圖、作圖、在圖上標示、畫結構式 |

### 計分（111–115 題本封面，20 份考卷相同）

- 單選：答對得全分；答錯、未作答、劃記多於一個選項，0 分。
- 多選：$n$ 個選項各自判定，全對得全分，答錯 $k$ 個得該題分數的 $\frac{n-2k}{n}$；低於 0 或所有選項都沒作答，0 分。
- $n$ 是**該題**的選項數。學測 2 分、5 個選項的題目依序是 2、1.2、0.4、0；112 第 6、8 題有 6 個選項。
- 非選擇題不自動給分。

程式在 `packages/shared/src/science-exam.ts`：`gradeScienceSingle`、`gradeScienceMulti`、`scoreSciencePaper`（另外分領域、分單元統計）。

## 101–110 的考卷

舊課程的指定科目考試，`papers.json` 的 `curriculum` 是 `pre108`。和 111 起的格式相同，多了這些：

| 欄位 | 內容 |
|---|---|
| 頂層 `curriculum` | `"pre108"`；111 起沒有這個欄位 |
| 頂層 `session` | 補考（109r）是 `"makeup"`，其他是 `"regular"`。補考的 `year` 也是 109，畫面與網址要用 `id` 分辨 |
| `item.label` | 非選擇題是題本的大題與子題「一、2」，`no` 接在選擇題後面。**畫面顯示題號用 `label`，不用 `no`** |
| `group_label` | 非選擇題的大題是「第一大題」 |
| `item.out_of_syllabus` | 現行課程學不到時才有，值是給學生看的理由。整份考卷照常出題；依主題挑歷屆題、單元統計與推薦題目要略過，用 `scienceInSyllabus()` 判斷 |
| `item.grading` | 官方特別公布的給分：`{ "void": true, "note": "…" }` 是無答案、全部給分（`answer` 是 `null`）；`{ "accepted": ["A", "B"], "note": "…" }` 是幾種答案都給分（第一種和 `answer` 相同，多選每一種是陣列）。`note` 要顯示給學生 |

大題結構（`papers.json`）多了：

| 欄位 | 內容 |
|---|---|
| `choice_points` | 同一大題單選與多選不同分時是 `{ "single": 2, "multi": 3 }`（101–105 生物閱讀題） |
| `partial_credit` | 題本印的多選得分：全對、答錯 1 個、答錯 2 個。測試確認和 $\frac{n-2k}{n}$（$n=5$）相同 |
| `items` | 非選擇題各子題的 `no`、`label`、`points`。題本有些只印大題的總分，所以配分以這裡為準 |

封面只有考試時間、作答方式與化學的參考資料，計分規則印在各大題的說明，已經存在 `instructions`。待決事項每份考卷一個檔案：`data/exams/parsed-science-todo/{id}.json`。單元標籤用同一份清單。

## 文字與公式

題幹是純文字，換行用 `\n`，另外只有這些標記：

| 標記 | 意思 |
|---|---|
| `$…$` | 公式，LaTeX，要能用 KaTeX 排版；不用 `$$` |
| `[[TABLE:k]]`、`[[FIG:k]]` | 本區塊的第 k 個表、圖（1 起算），各出現一次 |
| `<u>…</u>`、`<b>…</b>` | 題本的底線、粗體；「錯誤」通常兩個都有：`<u><b>錯誤</b></u>` |
| `<i>…</i>` | 題本的斜體字：學名、基因名稱。變數用公式，不用斜體 |

- 選項、表格格子可以有公式與 `<u>`、`<b>`、`<i>`，不能有 `[[…]]`。替代文字只能有公式。
- 化學式用一般 LaTeX：`$\mathrm{SO_4^{2-}}$`、`$\mathrm{N_2(g)+3H_2(g)\rightleftharpoons 2NH_3(g)}$`、`${}^{238}_{92}\mathrm{U}$`。**不能用 `\ce`、`\pu`**，網站沒有載入 mhchem。
- 前端用 `parseScienceText()` 拆成片段再畫，不要把字串當 HTML 塞進頁面。

## table 與 figure

表格和社會科相同，差別有三個：`caption` 可以是「表1」或「表二」（照題本）；`header_rows` 可以是 0；資料表真的有留白時，在 `note` 說明。

```jsonc
{
  "id": "f13a",               // 見下表
  "label": "圖6",             // 「圖6」「圖19（a）」「式（1）」；沒有是 null
  "kind": "diagram",          // chart | diagram | apparatus | circuit | structure | map | photo | illustration | table_image
  "alt": "…",
  "file": "data/exams/figures-science/gsat-nat-115/f13a.png", "width": 709, "height": 420,
  "source": { "page": 6, "bbox_pt": [296, 108, 526, 238], "mask_pt": [[…]] },
  "rights_check": true,       // 第三方照片或圖像，公開前要確認
  "removed": true             // 已下架：file 是空字串，畫面顯示替代文字
}
```

| id | 圖在哪裡 |
|---|---|
| `g37a`、`g37b` | 第 37 題起的題組共用題文 |
| `f13a` | 第 13 題的題幹 |
| `o13a` | 第 13 題的選項 (A) |
| `ra` | 封面參考資料 |

**圖號不在圖檔裡**（和社會科相反），畫面要把 `label` 印在圖下面。圖檔是灰階：線條圖 16 階 PNG，照片在 JPEG 較小時存 `.jpg`；寬度上限 1000，每張不超過 350 KB。

## 單元標籤（封閉清單）

`tags.units` 每題 1 到 3 個：第一個要屬於 `field`，其餘可以跨領域。`common` 三個只能當附加標籤，不能排第一。這是本站自訂的分類，依 108 課綱自然領域的學習內容歸納，不是官方資料。要加單元時，同時改 `tools/science_import/units.json`、`science-exam.ts` 的 `SCIENCE_UNITS` 與這裡，測試會比對三處。

**`physics`**

| 代號 | 名稱 | 涵蓋 |
|---|---|---|
| `phy_measurement` | 物理量、單位與測量 | 因次、數量級、有效數字、不確定度、數據作圖 |
| `phy_kinematics` | 運動學 | 位移、速度、加速度、運動圖形、拋體、圓周與簡諧運動 |
| `phy_newton` | 力與牛頓運動定律 | 合力、摩擦力、彈力、浮力、阻力、向心力 |
| `phy_statics` | 力矩與靜力平衡 | 力矩、重心、平衡條件 |
| `phy_gravitation` | 萬有引力與天體運動 | 重力場、克卜勒定律、衛星、拉格朗日點 |
| `phy_momentum` | 動量與角動量 | 衝量、動量守恆、碰撞、角動量、質心 |
| `phy_energy` | 功與能量 | 動能、位能、功率、力學能守恆、能量轉換效率 |
| `phy_thermal` | 熱學與氣體動力論 | 溫度、比熱、熱傳播、理想氣體、內能 |
| `phy_waves` | 波動與聲波 | 波速、疊加、駐波、共鳴、都卜勒效應 |
| `phy_optics` | 光學 | 反射、折射、透鏡、干涉、繞射、偏振 |
| `phy_electrostatics` | 靜電學 | 庫侖力、電場、電位、電容 |
| `phy_circuits` | 電流與電路 | 歐姆定律、串並聯、電功率、內電阻、電表 |
| `phy_magnetism` | 磁場與磁力 | 磁鐵、電流磁效應、帶電粒子受磁力、質譜 |
| `phy_induction` | 電磁感應與電磁波 | 法拉第定律、冷次定律、發電機、變壓器、電磁波譜 |
| `phy_modern` | 量子現象與近代物理 | 光電效應、光子、能階、物質波、X 光 |
| `phy_particles` | 物質組成與基本交互作用 | 原子結構、原子核、四種交互作用、核反應、質能互換 |

**`chemistry`**

| 代號 | 名稱 | 涵蓋 |
|---|---|---|
| `chem_matter` | 物質的分類與分離 | 混合物、純物質、過濾、結晶、萃取、層析 |
| `chem_stoichiometry` | 化學式與化學計量 | 莫耳、反應式平衡、限量試劑、產率、基本定律 |
| `chem_atomic` | 原子結構與週期性 | 電子組態、同位素、週期表、游離能、原子半徑 |
| `chem_bonding` | 化學鍵、分子結構與作用力 | 離子鍵、共價鍵、金屬鍵、路易斯結構、混成、分子間作用力、晶體 |
| `chem_states` | 物質狀態與氣體 | 相圖、理想氣體、分壓、擴散 |
| `chem_solutions` | 溶液 | 濃度、溶解度、膠體、依數性質 |
| `chem_thermo` | 化學反應與熱 | 反應熱、赫斯定律、鍵能、燃燒熱 |
| `chem_kinetics` | 反應速率 | 速率定律、活化能、碰撞學說、催化 |
| `chem_equilibrium` | 化學平衡 | 平衡常數、勒沙特列原理、溶度積 |
| `chem_acid_base` | 酸鹼反應 | pH、指示劑、滴定、緩衝溶液、解離常數、鹽類 |
| `chem_redox` | 氧化還原與電化學 | 氧化數、氧化還原滴定、電池、電解 |
| `chem_inorganic` | 元素與無機化合物 | 金屬、非金屬、過渡元素、錯合物 |
| `chem_organic` | 有機化合物 | 官能基、異構物、命名、有機反應 |
| `chem_biopolymer` | 生物分子與聚合物 | 醣類、蛋白質、核酸、油脂、塑膠、橡膠 |
| `chem_applied` | 能源、材料與環境化學 | 化石燃料、電池材料、奈米、空氣與水污染、綠色化學 |
| `chem_lab` | 化學實驗 | 器材、步驟、觀察、檢驗、實驗安全 |

**`biology`**

| 代號 | 名稱 | 涵蓋 |
|---|---|---|
| `bio_cell` | 細胞的構造與組成 | 胞器、細胞膜與物質運輸、細胞學說、生物分子 |
| `bio_metabolism` | 酵素與能量代謝 | ATP、酵素、光合作用、呼吸作用、發酵 |
| `bio_cell_division` | 細胞週期與分裂 | 有絲分裂、減數分裂、細胞分化 |
| `bio_genetics` | 遺傳 | 孟德爾定律、譜系、性聯、連鎖、血型、突變 |
| `bio_molecular` | 基因表現與生物技術 | DNA 複製、轉錄、轉譯、基因調控、重組 DNA、PCR |
| `bio_evolution` | 演化與親緣關係 | 天擇、共同祖先、親緣關係樹、族群遺傳 |
| `bio_diversity` | 生物分類與多樣性 | 分類系統、學名、原核與真核生物、病毒 |
| `bio_plant` | 植物的構造與生理 | 營養與水分運輸、氣孔、激素、向性、生殖、逆境 |
| `bio_transport` | 循環與氣體交換 | 心臟、血管、血液、淋巴、呼吸運動 |
| `bio_homeostasis` | 消化、排泄與恆定 | 消化吸收、腎臟、血糖、體溫與水分恆定 |
| `bio_nerve_endocrine` | 神經與內分泌 | 神經訊息、反射、感覺、運動、激素與回饋 |
| `bio_immunity` | 免疫 | 先天與後天免疫、抗體、疫苗、過敏與自體免疫 |
| `bio_reproduction` | 生殖與發生 | 配子形成、月經週期、受精、胚胎發育、性別決定 |
| `bio_ecology` | 生態 | 族群、群集、食物網、能量流動、物質循環、保育 |
| `bio_lab` | 生物實驗 | 顯微鏡、玻片製作、DNA 萃取、色素層析、解剖觀察 |

**`earth_science`**

| 代號 | 名稱 | 涵蓋 |
|---|---|---|
| `earth_solar_system` | 太陽系與地球的運動 | 行星、月球、隕石、自轉公轉、四季、天球 |
| `earth_universe` | 恆星與宇宙 | 星等、光譜、恆星演化、星系、宇宙膨脹、天文觀測 |
| `earth_interior` | 地球內部與板塊運動 | 地球分層、板塊邊界、地磁、地殼均衡 |
| `earth_quake_volcano` | 地震、海嘯與火山 | 震波、震度、規模、預警、火山活動 |
| `earth_rocks_history` | 岩石、地層與地球歷史 | 岩石礦物、地質構造、化石、定年、地質年代 |
| `earth_atmosphere` | 大氣的組成與水氣 | 大氣分層、輻射、溼度、飽和水氣壓、穩定度、雲與降水 |
| `earth_weather` | 風與天氣系統 | 氣壓、風、鋒面、氣旋、颱風、季風、天氣圖 |
| `earth_ocean` | 海洋 | 海水性質、洋流、波浪、潮汐、海氣交互作用 |
| `earth_climate` | 氣候與氣候變遷 | 溫室效應、碳循環、古氣候、聖嬰現象 |
| `earth_resources` | 地球資源與環境 | 地下水、礦產、能源、地質災害、遙測與地圖判讀 |

**`common`**

| 代號 | 名稱 | 涵蓋 |
|---|---|---|
| `sci_inquiry` | 探究與實作 | 變因、對照組、實驗設計、從圖表歸納與推論 |
| `sci_history` | 科學史與科學本質 | 重要發現、科學家、科學方法 |
| `sci_society` | 科技、社會與永續 | 能源政策、再生能源、公共議題、科技應用 |

## 詳解（`gsat-science-solutions/v1`）

```jsonc
{
  "schema": "gsat-science-solutions/v1",
  "paper_id": "gsat-nat-115",
  "note": "本站自撰詳解；選擇題經兩位獨立解題者與官方答案比對。",
  "items": [
    {
      "no": 23, "type": "multi",
      "key_idea": "先從位置認出五個元素，再用週期表的趨勢比較。",
      "steps": [ "甲在第 1 族第三週期，是 $\\mathrm{Na}$。…", "…" ],
      "options": {                      // 選擇題：每個選項都要有；非選擇題 null
        "A": { "select": true,  "reason": "鈉失去一個價電子形成 $\\mathrm{Na^+}$。" },
        "B": { "select": false, "reason": "…" }
      },
      "parts": null,                    // 非選擇題：每個小題一項；選擇題 null
      "common_mistake": "…",            // 沒有值得提醒的就寫 null，不要硬湊
      "difficulty": { "level": "進階練習", "official_p": 0.62, "basis": "官方答對率" },
      "check": { "official": "AE", "solver_a": "AE", "solver_b": "AE", "agree": true },
      "flags": []
    },
    {
      "no": 46, "type": "constructed", "options": null,
      "parts": [
        { "label": "a", "points": 2, "answer": "…",
          "scoring_points": [ { "points": 1, "text": "列式正確" }, { "points": 1, "text": "數值與單位正確" } ] }
      ],
      "check": { "official": null, "solver_a": "…", "solver_b": "…", "agree": true }
      // 其餘欄位和上面相同
    }
  ]
}
```

- `options[].select` 是**要不要選這個選項**，不是敘述對不對。題目問「何者錯誤」時，敘述錯的選項才是 `true`。`reason` 要說清楚敘述本身對或錯、為什麼。
- `parts` 的示範作答與給分點是本站自己寫的，配分加總要等於小題配分。
- `check`：兩位解題者各自解題，寫的是解題當下的答案，解題時不看官方答案。選擇題的 `agree` 要等於「兩人都和官方相同」；非選擇題 `official` 是 `null`，`agree` 表示兩人的結論相同。
- `check.verified`：只在這題**不能寫「已獨立驗算」**時寫 `false`，平常不寫。用在兩種情況：解題者事先看過結論，又沒有第三位補做；或沒看過答案的解題者沒有解出官方答案。原因寫在 `flags`。
- 網站上的「已獨立驗算」：`agree` 是 `true`，或 `flags` 全部是 `resolved`；只要有一條 `owner_review` 或 `verified: false` 就不寫。
- 官方公布好幾種答案都給分時，`check.official` 寫 `A|B`，選到其中一種就算和官方相同；官方公布無答案時寫 `*`，兩位相同就是 `agree`。這兩種都要有 `flags` 說明原因。
- `agree` 是 `false` 時一定要有 `flags`：`resolved` 是重新解題後已經釐清，`owner_review` 是還沒解決、要站主決定。
- `disputed`（可省略，只用在選擇題）：有爭議的選項代號，由小到大，例如 `["C","D"]`。官方答案以外還有說得通的讀法時一定要寫，頁面靠它在題目旁說明。計分照官方答案，`options` 的 `select` 也照官方答案；`steps` 與該選項的 `reason` 要直接寫「有爭議」和兩種讀法。有這個欄位時要有一項 `owner_review` 的 `flags`，而且要包含兩位解題者和官方不同的所有選項。兩位都答對、但選項仍有爭議的題目（例如 `ast-chem-110` 第 9 題）從 `check` 看不出來，只能靠這個欄位。
- 非選擇題有別的可接受答案時，寫在 `steps` 與 `scoring_points`，不用 `disputed`。
- `level`：`穩定基礎`、`進階練習`、`超越頂標`。`official_p` 等於試題的 `stats.P`；沒有統計時是 `null`，`basis` 寫「本站估計」。

TypeScript 型別是 `ScienceSolutionFile`，檢查用 `isScienceSolutionFile()`。

## 網站用的輸出

`npm run build` 用 `apps/web/scripts/lib/science-data.mjs` 產生 `/data/science/`：`index.json`（卷子與單元的題數）、每份卷子一個檔、每份詳解一個檔、圖檔。卷子的每一題多一個 `level`（從詳解來，給篩選用）；詳解不輸出 `check`、`flags`、`note`。頁面的決定寫在 [design/science.md](design/science.md)。

## 加新年度或新考卷

1. `papers.json` 加大題結構、說明文字、兩個 PDF 的雜湊；說明文字照題本抄。
2. `answer-keys.json` 加一行，直接看官方答案檔抄；有統計就加 `stats.json`。
3. 照[轉錄指南](science-transcription-guide.md)寫轉錄稿、匯入、複核。
4. `test_science_tools.py` 裡的考卷份數（53）跟著改，然後跑 `npm run test:science`、`npm run validate:science`、`npm run test:data -w @gsat/shared`。
