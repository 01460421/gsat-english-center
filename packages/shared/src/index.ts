// 共用套件的單一入口。前端與 Worker 都從 '@gsat/shared' 匯入，不直接 import 子路徑，
// 之後要拆檔或搬移時只需要改這裡。
export * from './account';
export * from './api';
export * from './bank';
export * from './exam';
export * from './features';
export * from './tiers';
export * from './vocab';
export * from './writing';
// 學生文字的正規化與大小寫、標點檢查。從入口直接轉匯出、不經 writing.ts：writing.ts 首頁就用得到，
// 由它轉匯出會讓打包工具把主程式拆成好幾個一開始就要載入的小檔（docs/design/bank-writing.md §2.3）。
export * from './writing-mechanics';
// 英文作文自訂題目的輸入規則與文案：同樣直接轉匯出、不經 writing.ts（只有自訂題頁用到；docs/design/custom-essay.md §2.2）。
export * from './custom-essay';
// 計分、走訪考卷、自組卷的題號重編與字母交換、題庫題組檔的代號與守衛：網站與 Worker（學習助手）共用的純函式
// （docs/design/learning-assistant.md §4.2、§4.5）。
export * from './exam-scoring';
export * from './exam-iterate';
export * from './bank-mock-text';
export * from './bank-practice-file';
// 學習助手的型別、代碼清單與檢查（同樣直接轉匯出、不經 writing.ts：只有學習助手的頁面與入口用到）。
export * from './assist-codes';
export * from './assist';
// 學習助手的科目設定檔與國文的資料、規則、畫面形狀（docs/design/assistant-subjects.md §2.2）。
export * from './assist-subjects';
export * from './assist-zh';
export * from './assist-zh-data';
// 學習報告：方法庫、計畫骨架、facts 與報告內容的型別（docs/design/learning-assistant.md §3）。
export * from './assist-methods';
export * from './assist-report';
// 國寫方法卡與附段落的程式檢查（docs/design/assistant-subjects.md 實作備註）。
export * from './assist-methods-zh';
// 國寫範文：畫面形狀、字數與格數、避用清單（docs/design/assistant-subjects.md「國寫範文」）。
export * from './assist-zh-exemplar';
// 國寫範文的獨立頁：歷屆國寫題目檔的型別與守衛、貼上題目的組裝、API 型別（同上「國寫範文」的「獨立頁」小節）。
export * from './zh-writing-prompts';
// 作文範文：三個層級的規格、字數目標、對照數字與 API 型別（同樣直接轉匯出、不經 writing.ts；docs/design/model-essays.md §7.2）。
export * from './connectives';
export * from './exemplars';
// 加強卷：技能代碼的別名表、題目來源契約（docs/design/weak-paper.md §5.2、§8.2）。
export * from './skill-aliases';
export * from './item-source';
// 學測數學歷屆試題（gsat-math-exam/v1）：型別、選填 template 與題幹標記的切分、官方計分方式的批改（docs/design/math.md §5）。
export * from './math-exam';
// 學測國綜歷屆試題：型別、文字標記、段落指稱、著作權登記、批改，與本站詳解的型別。
export * from './chinese-exam';
// 學習聊天：上限、站內連結代碼與 API 型別（docs/design/chat.md）。
export * from './chat';
// 聊天教學：站內題目的代號與候選索引（docs/design/chat-teaching.md）。
export * from './chat-teach';
// AI 家教：科目、單元與題目格式、批改、提示檢查；單元課、複習、計畫的規則與紀錄（docs/design/tutor.md）。
export * from './tutor-items';
export * from './answer';
export * from './notes';
export * from './tutor';
// 學測社會科歷屆試題：型別、題文標記、單選批改（gsat-social-exam/v1）。
export * from './social-exam';
// 學測社會科本站詳解：型別與檢查（gsat-social-solutions/v1）。
export * from './social-solutions';
// 自然科歷屆試題與詳解（學測自然、分科物理／化學／生物）：型別、單元清單、題文切分、批改（gsat-science-exam/v1、gsat-science-solutions/v1）。
export * from './science-exam';
