# 國文專區的內容從哪裡來

這份清單由 `node tools/chinese_library_sources.mjs` 產生，不要直接改。改完資料要重跑；CI 用 `--check` 檢查內容與清單。

共 1374 筆：

| 來源 | 筆數 | 說明 |
|---|---|---|
| 公有領域的古典原文 | 169 | 原文是公有領域；語譯、注釋、解讀與題目是本站寫的 |
| 本站自己寫的 | 1172 | 文章、卡片、國寫題目與示範；引用的句子都出自公有領域作品 |
| 外部連結 | 33 | 只有介紹與網址，不轉載對方的內容 |

- 沒有全文收錄或摘錄還在著作權保護期的作品。現代作家只在文學史的卡片裡提到名字、篇名與年份。
- 歷屆考卷的現代選文（101–115 學年度）都沒有收進來。15 篇推薦選文和古籍名句本來就是公有領域，考卷也引用過。
- 沒有出版社、補習班的內容或名稱。圖都是本站畫的 SVG，檔名和那一篇的代號相同。
- 辭典只用來查讀音與字義，解釋是自己寫的。

## 1870 年以後過世的作者

著作財產權存續到作者過世後第 50 年的年底。下面全文收錄的都已經過期；其他引用過的是 陳天華（1905 年過世）、李寶嘉（1906 年過世）、吳沃堯（1910 年過世）、王國維（1927 年過世）、連橫（1936 年過世）、魯迅（1936 年過世）、張我軍（1955 年過世）、胡適（1962 年過世）。

| 篇名 | 作者 | 過世 | 保護期到 |
|---|---|---|---|
| 畫菊自序 | 張李德和 | 1972 | 2022 年底 |
| 鹿港乘桴記 | 洪繻 | 1929 | 1979 年底 |
| 春愁 | 丘逢甲 | 1912 | 1962 年底 |
| 出獄歸家 | 賴和 | 1943 | 1993 年底 |
| 臺灣竹枝詞（相思樹底說相思） | 梁啟超 | 1929 | 1979 年底 |

## 一、公有領域的古典原文（169 筆）

### 推薦選文（15）

| 代號 | 篇名 | 作者 | 時代 | 原文核對 |
|---|---|---|---|---|
| `core-chibi` | 赤壁賦 | 蘇軾 | 北宋 | zh.wikisource.org |
| `core-chushibiao` | 出師表 | 諸葛亮 | 三國 | zh.wikisource.org、cerclearning.tp.edu.tw |
| `core-datong` | 大同與小康 | 作者不詳（出自《禮記》） | 先秦至西漢 | zh.wikisource.org |
| `core-hongmen` | 鴻門宴 | 司馬遷 | 西漢（記秦末史事） | zh.wikisource.org |
| `core-huaju` | 畫菊自序 | 張李德和 | 日治至戰後 | cerclearning.tp.edu.tw、vocus.cc |
| `core-jianzhuke` | 諫逐客書 | 李斯 | 戰國末年．秦 | zh.wikisource.org |
| `core-laoshan` | 勞山道士 | 蒲松齡 | 清 | zh.wikisource.org、cerclearning.tp.edu.tw、commons.wikimedia.org |
| `core-liuqiao` | 晚遊六橋待月記 | 袁宏道 | 明 | zh.wikisource.org、cerclearning.tp.edu.tw、commons.wikimedia.org |
| `core-lugang` | 鹿港乘桴記 | 洪繻 | 日治時期 | zh.wikisource.org、cerclearning.tp.edu.tw |
| `core-qiuranke` | 虯髯客傳 | 杜光庭 | 唐末五代 | zh.wikisource.org |
| `core-quanhe` | 勸和論 | 鄭用錫 | 清 | zh.wikisource.org |
| `core-shishuo` | 師說 | 韓愈 | 唐 | zh.wikisource.org、cerclearning.tp.edu.tw |
| `core-taohuayuan` | 桃花源記 | 陶淵明 | 東晉 | zh.wikisource.org、cerclearning.tp.edu.tw |
| `core-xiangjixuan` | 項脊軒志 | 歸有光 | 明 | zh.wikisource.org、cerclearning.tp.edu.tw |
| `core-zhuzhiwu` | 燭之武退秦師 | 左丘明（傳統說法） | 春秋 | zh.wikisource.org |

### 課外文言（73）

| 代號 | 篇名 | 作者 | 時代 | 原文核對 |
|---|---|---|---|---|
| `extra-1-fan-bi` | 張釋之論犯蹕 | 司馬遷 | 西漢 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-1-gan-mao` | 甘茂與息壤之盟 | 劉向（編） | 戰國（西漢編成） | zh.wikisource.org、raw.githubusercontent.com |
| `extra-1-jiang-shi` | 匠石運斤 | 莊子 | 戰國 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-1-jiu-fang-gao` | 九方皋相馬 | 舊題列禦寇 | 先秦（今本編成於魏晉） | zh.wikisource.org、raw.githubusercontent.com |
| `extra-1-li-qiu` | 黎丘丈人 | 呂不韋及其門客 | 戰國 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-1-lun-bian` | 輪扁論讀書 | 莊子 | 戰國 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-1-meng-gou` | 狗猛酒酸 | 韓非 | 戰國 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-1-ning-yue` | 甯越苦學 | 呂不韋及其門客 | 戰國 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-1-qiang-xiang` | 強項令董宣 | 范曄 | 南朝宋 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-1-xiang-xiao` | 子產不毀鄉校 | 舊題左丘明 | 春秋戰國之際 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-1-you-zuo` | 宥坐之器 | 荀子 | 戰國 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-1-zhu-zou` | 晏子數燭鄒 | 作者不詳 | 先秦 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-2-bingji` | 丙吉問牛喘 | 班固 | 東漢 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-2-caopi` | 與吳質書（節錄） | 曹丕 | 東漢末年 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-2-changan` | 長安何如日遠 | 劉義慶 | 南朝宋 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-2-dongyu` | 董遇談讀書三餘 | 魚豢 | 三國魏 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-2-gongsui` | 龔遂治渤海 | 班固 | 東漢 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-2-huatuo` | 華佗談五禽之戲 | 陳壽 | 西晉 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-2-mayuan` | 誡兄子嚴敦書 | 馬援 | 東漢 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-2-songdingbo` | 宋定伯賣鬼 | 干寶 | 東晉 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-2-taokan` | 陶侃惜物 | 劉義慶 | 南朝宋 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-2-wujun` | 與朱元思書 | 吳均 | 南朝梁 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-2-xunjubo` | 荀巨伯不棄病友 | 劉義慶 | 南朝宋 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-2-zhangzhu` | 張助種李 | 干寶 | 東晉 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-3-cai-yao` | 採藥不拘定月（節錄） | 沈括 | 北宋 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-3-fu-ban` | 蝜蝂傳 | 柳宗元 | 唐 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-3-gui-lai-tang` | 金石錄後序（節錄） | 李清照 | 宋 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-3-he-yiyu` | 書何易于（節錄） | 孫樵 | 唐 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-3-huo-lin` | 獲麟解 | 韓愈 | 唐 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-3-jia-shuo` | 稼說（節錄） | 蘇軾 | 北宋 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-3-leng-quan` | 冷泉亭記（節錄） | 白居易 | 唐 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-3-li-he` | 李賀小傳（節錄） | 李商隱 | 唐 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-3-mu-niu-tu` | 跋唐人暮雨牧牛圖 | 朱熹 | 南宋 | raw.githubusercontent.com |
| `extra-3-wu-daozi` | 書吳道子畫後 | 蘇軾 | 北宋 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-3-xue-cunyi` | 送薛存義序 | 柳宗元 | 唐 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-3-yangyu-ji` | 養魚記 | 歐陽脩 | 北宋 | zh.wikisource.org |
| `extra-4-jinshan-yexi` | 金山夜戲 | 張岱 | 明末清初 | zh.wikisource.org、www.gutenberg.org |
| `extra-4-leihuo` | 假雷殺人案 | 紀昀 | 清代 | zh.wikisource.org、www.gutenberg.org、www.diancang.xyz |
| `extra-4-liu-yuchong` | 劉羽沖泥古 | 紀昀 | 清代 | zh.wikisource.org、www.gutenberg.org、www.diancang.xyz |
| `extra-4-maya` | 罵鴨 | 蒲松齡 | 清代 | zh.wikisource.org、www.gutenberg.org、www.diancang.xyz |
| `extra-4-meihuahe` | 梅花盒 | 沈復 | 清代 | www.gutenberg.org、zh.wikisource.org、www.diancang.xyz |
| `extra-4-puzhongqian` | 濮仲謙雕刻 | 張岱 | 明末清初 | zh.wikisource.org、www.gutenberg.org |
| `extra-4-weijiao` | 委腳與分科 | 江盈科 | 明代 | zh.wikisource.org、commons.wikimedia.org |
| `extra-4-wensanlao` | 事要好，問三老 | 陸容 | 明代 | raw.githubusercontent.com、zh.wikisource.org |
| `extra-4-xu-nanjin` | 許南金不畏鬼 | 紀昀 | 清代 | zh.wikisource.org、www.gutenberg.org、www.diancang.xyz |
| `extra-4-yuanzi` | 袁滋稱金 | 鄭克 | 宋代（故事發生在唐代） | zh.wikisource.org、raw.githubusercontent.com |
| `extra-4-yujiaochang` | 御教場小記 | 袁宏道 | 明代 | zh.wikisource.org、www.gutenberg.org |
| `extra-4-yuqian` | 雨錢 | 蒲松齡 | 清代 | zh.wikisource.org、www.gutenberg.org、www.diancang.xyz |
| `extra-5-cangming` | 滄溟紀險（節選） | 蔡廷蘭 | 清道光 | zh.wikisource.org、臺灣文獻叢刊 |
| `extra-5-dongfan` | 東番記（節選） | 陳第 | 明萬曆 | zh.wikisource.org、臺灣文獻叢刊、cerclearning.tp.edu.tw |
| `extra-5-gaochao` | 夢溪筆談．高超合龍門 | 沈括 | 北宋 | zh.wikisource.org |
| `extra-5-huashui` | 書蒲永昇畫後（節選） | 蘇軾 | 北宋 | zh.wikisource.org |
| `extra-5-lianliu` | 裨海紀遊．煉硫（節選） | 郁永河 | 清康熙 | zh.wikisource.org、臺灣文獻叢刊 |
| `extra-5-shuishalian` | 紀水沙連（節選） | 藍鼎元 | 清康熙 | zh.wikisource.org、臺灣文獻叢刊 |
| `extra-5-shuzengjuan` | 書繒卷後 | 黃庭堅 | 北宋 | zh.wikisource.org |
| `extra-5-taiyi` | 噶瑪蘭颱異記（節選） | 姚瑩 | 清道光 | zh.wikisource.org、臺灣文獻叢刊 |
| `extra-5-wenchangge` | 新建文昌閣碑記（節選） | 陳璸 | 清康熙 | zh.wikisource.org、臺灣文獻叢刊 |
| `extra-5-yongyao` | 用藥如用兵論（節選） | 徐大椿 | 清 | zh.wikisource.org |
| `extra-5-yushan` | 望玉山記（節選） | 陳夢林 | 清康熙 | zh.wikisource.org |
| `extra-5-zhen` | 天工開物．針 | 宋應星 | 明末 | zh.wikisource.org |
| `extra-6-chao-cuo` | 鼂錯是忠還是錯：司馬遷與班固 | 司馬遷；班固 | 漢 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-6-gui-shen` | 人死後有沒有鬼：子產與王充 | 子產；王充 | 春秋；東漢 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-6-jing-ke` | 荊軻刺秦值得嗎：司馬遷與司馬光 | 司馬遷；司馬光 | 西漢；北宋 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-6-luo-bang` | 高山上為什麼有貝殼：沈括與朱熹 | 沈括；朱熹 | 北宋；南宋 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-6-mei-hua` | 怎樣的梅花才美：范成大與龔自珍 | 范成大；龔自珍 | 南宋；清 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-6-meng-chang` | 養士與納諫：司馬光兩評孟嘗君 | 司馬光 | 北宋 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-6-she-jian` | 節儉一定好嗎：司馬光與陸楫 | 司馬光；陸楫 | 北宋；明 | zh.wikisource.org、raw.githubusercontent.com、www.aisixiang.com |
| `extra-6-wen-zhang` | 文章能讓人不朽嗎：曹丕與曹植 | 曹丕；曹植 | 東漢末至三國 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-6-xiang-yu` | 項羽為什麼敗：司馬遷與揚雄 | 司馬遷；揚雄 | 西漢 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-6-xing-shu` | 法律要不要公布：叔向與《商君書》 | 叔向；《商君書》作者 | 春秋；戰國 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-6-yin-yue` | 音樂是浪費嗎：墨子與荀子 | 墨子；荀子 | 戰國 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-6-zhi-xing` | 知和行哪個先：朱熹與王守仁 | 朱熹；王守仁 | 南宋；明 | zh.wikisource.org、raw.githubusercontent.com |
| `extra-xiaogang-duzhe` | 小港渡者 | 周容 | 明末清初 | zh.wikisource.org、www.wenyiso.com |

### 古典詩詞曲（81）

| 代號 | 篇名 | 作者 | 時代 | 原文核對 |
|---|---|---|---|---|
| `poem-1-chilege` | 敕勒歌 | 無名氏 | 北朝 | zh.wikisource.org |
| `poem-1-guan-canghai` | 觀滄海 | 曹操 | 東漢末 | zh.wikisource.org、raw.githubusercontent.com |
| `poem-1-guoshang` | 國殤 | 屈原 | 戰國 | raw.githubusercontent.com、zh.wikisource.org |
| `poem-1-jingnu` | 靜女 | 無名氏 | 周代 | zh.wikisource.org、raw.githubusercontent.com |
| `poem-1-junzi-yuyi` | 君子于役 | 無名氏 | 東周 | zh.wikisource.org、raw.githubusercontent.com |
| `poem-1-jusong` | 橘頌 | 屈原 | 戰國 | raw.githubusercontent.com、zh.wikisource.org |
| `poem-1-moshangsang` | 陌上桑 | 無名氏 | 漢代 | zh.wikisource.org、raw.githubusercontent.com |
| `poem-1-ni-xinglunan` | 擬行路難（對案不能食） | 鮑照 | 南朝宋 | raw.githubusercontent.com、zh.wikisource.org |
| `poem-1-qiai-shi` | 七哀詩（西京亂無象） | 王粲 | 東漢末 | raw.githubusercontent.com、zh.wikisource.org |
| `poem-1-shangye` | 上邪 | 無名氏 | 漢代 | zh.wikisource.org、raw.githubusercontent.com |
| `poem-1-shejiang-cai-furong` | 涉江采芙蓉 | 無名氏 | 東漢 | zh.wikisource.org、raw.githubusercontent.com |
| `poem-1-shibi-jingshe` | 石壁精舍還湖中作 | 謝靈運 | 南朝宋 | raw.githubusercontent.com、zh.wikisource.org |
| `poem-1-shiwu-congjun` | 十五從軍征 | 無名氏 | 漢代 | zh.wikisource.org |
| `poem-1-shuli` | 黍離 | 無名氏 | 東周 | zh.wikisource.org、raw.githubusercontent.com |
| `poem-1-xibei-gaolou` | 西北有高樓 | 無名氏 | 東漢 | raw.githubusercontent.com、zh.wikisource.org |
| `poem-1-yetian-huangque` | 野田黃雀行 | 曹植 | 三國魏 | zh.wikisource.org、raw.githubusercontent.com |
| `poem-1-yiju` | 移居（昔欲居南村） | 陶淵明 | 東晉 | raw.githubusercontent.com、zh.wikisource.org |
| `poem-1-yonghuai` | 詠懷詩（夜中不能寐） | 阮籍 | 三國魏 | raw.githubusercontent.com、zh.wikisource.org |
| `poem-1-yongshi-jiandisong` | 詠史（鬱鬱澗底松） | 左思 | 西晉 | raw.githubusercontent.com、zh.wikisource.org |
| `poem-1-zhihu` | 陟岵 | 無名氏 | 周代 | zh.wikisource.org、raw.githubusercontent.com |
| `poem-2-baixuege` | 白雪歌送武判官歸京 | 岑參 | 盛唐 | zh.wikisource.org |
| `poem-2-bie-dongda` | 別董大（其一） | 高適 | 盛唐 | zh.wikisource.org |
| `poem-2-bingchexing` | 兵車行 | 杜甫 | 盛唐 | zh.wikisource.org |
| `poem-2-chan-lishangyin` | 蟬 | 李商隱 | 晚唐 | zh.wikisource.org |
| `poem-2-changganxing` | 長干行（其一） | 李白 | 盛唐 | zh.wikisource.org |
| `poem-2-chou-letian` | 酬樂天揚州初逢席上見贈 | 劉禹錫 | 中唐 | zh.wikisource.org |
| `poem-2-congjunxing` | 從軍行（其四） | 王昌齡 | 盛唐 | zh.wikisource.org |
| `poem-2-deng-liuzhou` | 登柳州城樓寄漳汀封連四州 | 柳宗元 | 中唐 | zh.wikisource.org |
| `poem-2-guanlie` | 觀獵 | 王維 | 盛唐 | zh.wikisource.org |
| `poem-2-jingtingshan` | 獨坐敬亭山 | 李白 | 盛唐 | zh.wikisource.org |
| `poem-2-maitanweng` | 賣炭翁 | 白居易 | 中唐 | zh.wikisource.org |
| `poem-2-qiangcun` | 羌村（其一） | 杜甫 | 唐 | zh.wikisource.org |
| `poem-2-qiusi-zhangji` | 秋思 | 張籍 | 中唐 | zh.wikisource.org |
| `poem-2-ti-wujiangting` | 題烏江亭 | 杜牧 | 晚唐 | zh.wikisource.org |
| `poem-2-weichuan-tianjia` | 渭川田家 | 王維 | 盛唐 | zh.wikisource.org |
| `poem-2-xinglunan` | 行路難（其一） | 李白 | 盛唐 | zh.wikisource.org |
| `poem-2-yonghuai-mingfei` | 詠懷古跡（其三） | 杜甫 | 唐 | zh.wikisource.org |
| `poem-2-yuweng-liuzongyuan` | 漁翁 | 柳宗元 | 中唐 | zh.wikisource.org |
| `poem-2-zaiyu-yongchan` | 在獄詠蟬 | 駱賓王 | 初唐 | zh.wikisource.org |
| `poem-2-zuoqian-languan` | 左遷至藍關示姪孫湘 | 韓愈 | 中唐 | zh.wikisource.org |
| `poem-3-deng-kuaige` | 登快閣 | 黃庭堅 | 北宋 | zh.wikisource.org |
| `poem-3-hanshi-yu` | 寒食雨二首（其二） | 蘇軾 | 北宋 | zh.wikisource.org |
| `poem-3-jiangchengzi` | 江城子（乙卯正月二十日夜記夢） | 蘇軾 | 北宋 | zh.wikisource.org |
| `poem-3-jiangshang-yuzhe` | 江上漁者 | 范仲淹 | 北宋 | zh.wikisource.org |
| `poem-3-linan-chunyu` | 臨安春雨初霽 | 陸游 | 南宋 | zh.wikisource.org |
| `poem-3-lingdingyang` | 過零丁洋 | 文天祥 | 南宋 | zh.wikisource.org |
| `poem-3-linjiangxian` | 臨江仙（夢後樓臺高鎖） | 晏幾道 | 北宋 | zh.wikisource.org |
| `poem-3-nanxiangzi` | 南鄉子（登京口北固亭有懷） | 辛棄疾 | 南宋 | zh.wikisource.org |
| `poem-3-pusaman` | 菩薩蠻（人人盡說江南好） | 韋莊 | 五代．前蜀 | zh.wikisource.org |
| `poem-3-queqiaoxian` | 鵲橋仙（纖雲弄巧） | 秦觀 | 北宋 | zh.wikisource.org |
| `poem-3-quetazhi` | 鵲踏枝（誰道閒情拋棄久） | 馮延巳 | 五代．南唐 | zh.wikisource.org |
| `poem-3-shanyuan-xiaomei` | 山園小梅二首（其一） | 林逋 | 北宋 | zh.wikisource.org |
| `poem-3-sumuzhe` | 蘇幕遮（燎沉香） | 周邦彥 | 北宋 | zh.wikisource.org |
| `poem-3-tianyuan` | 四時田園雜興（晝出耘田夜績麻） | 范成大 | 南宋 | zh.wikisource.org |
| `poem-3-wanghaichao` | 望海潮（東南形勝） | 柳永 | 北宋 | zh.wikisource.org |
| `poem-3-wanghulou` | 六月二十七日望湖樓醉書五首（其一） | 蘇軾 | 北宋 | zh.wikisource.org |
| `poem-3-xida-yuanzhen` | 戲答元珍 | 歐陽脩 | 北宋 | zh.wikisource.org |
| `poem-3-yueke` | 約客 | 趙師秀 | 南宋 | zh.wikisource.org |
| `poem-3-yumeiren` | 虞美人（春花秋月何時了） | 李煜 | 五代．南唐 | zh.wikisource.org |
| `poem-3-zuihuayin` | 醉花陰（薄霧濃雲愁永晝） | 李清照 | 宋 | zh.wikisource.org |
| `poem-4-bieqing` | 四塊玉．別情 | 關漢卿 | 元 | raw.githubusercontent.com、zh.wikisource.org |
| `poem-4-bieyunjian` | 別雲間 | 夏完淳 | 明末清初 | zh.wikisource.org、sou-yun.cn |
| `poem-4-changxiangsi` | 長相思 | 納蘭性德 | 清 | zh.wikisource.org、sou-yun.cn |
| `poem-4-chunchou` | 春愁 | 丘逢甲 | 清末 | zh.wikisource.org、sou-yun.cn |
| `poem-4-chuyu` | 出獄歸家 | 賴和 | 日治時期 | zh.wikisource.org、epaper.mc.ntu.edu.tw |
| `poem-4-gaozu` | 哨遍．高祖還鄉 | 睢景臣 | 元 | raw.githubusercontent.com |
| `poem-4-guisi-chuxi` | 癸巳除夕偶成（其一） | 黃景仁 | 清 | zh.wikisource.org、sou-yun.cn |
| `poem-4-heishuigou` | 渡黑水溝 | 郁永河 | 清 | zh.wikisource.org、sou-yun.cn |
| `poem-4-huaigu-maihuasheng` | 賣花聲．懷古 | 張可久 | 元 | raw.githubusercontent.com、zh.wikisource.org |
| `poem-4-jihai-125` | 己亥雜詩（九州生氣恃風雷） | 龔自珍 | 清 | raw.githubusercontent.com、zh.wikisource.org、sou-yun.cn |
| `poem-4-jingwei` | 精衛 | 顧炎武 | 明末清初 | raw.githubusercontent.com、sou-yun.cn |
| `poem-4-laba` | 朝天子．詠喇叭 | 王磐 | 明 | zh.wikisource.org |
| `poem-4-lunshi` | 論詩 | 趙翼 | 清 | zh.wikisource.org、sou-yun.cn |
| `poem-4-meitan` | 詠煤炭 | 于謙 | 明 | zh.wikisource.org、sou-yun.cn |
| `poem-4-sigui` | 思歸（其三） | 沈光文 | 明鄭時期 | zh.wikisource.org、sou-yun.cn |
| `poem-4-weixian-zhu` | 濰縣署中畫竹呈年伯包大中丞括 | 鄭燮 | 清 | zh.wikisource.org、sou-yun.cn |
| `poem-4-yeyu` | 水仙子．夜雨 | 徐再思 | 元 | raw.githubusercontent.com、sou-yun.cn |
| `poem-4-yufu` | 沉醉東風．漁夫 | 白樸 | 元 | zh.wikisource.org、sou-yun.cn |
| `poem-4-yuhuatai` | 登金陵雨花臺望大江 | 高啟 | 明 | raw.githubusercontent.com、sou-yun.cn |
| `poem-4-zhuzhici` | 臺灣竹枝詞（相思樹底說相思） | 梁啟超 | 日治時期 | zh.wikisource.org、sou-yun.cn |
| `poem-minchi-huaijiu` | 和子由澠池懷舊 | 蘇軾 | 北宋 | zh.wikisource.org |

## 二、本站自己寫的（1172 筆）

### 現代閱讀（39）

| 代號 | 題目 | 引用的公有領域文字 |
|---|---|---|
| `modern-1-blue` | 失手調出來的藍 | 沒有 |
| `modern-1-braess` | 多一條路，慢了九分鐘 | 沒有 |
| `modern-1-co2` | 鋸齒裡的呼吸 | 沒有 |
| `modern-1-commons` | 誰的草地 | 沒有 |
| `modern-1-food` | 番茄走了多遠 | 沒有 |
| `modern-1-isbn` | 最後一個數字 | 沒有 |
| `modern-1-leap` | 多出來的一秒 | 沒有 |
| `modern-1-rain` | 三成的雨 | 沒有 |
| `modern-1-statue` | 白色是後來的顏色 | 沒有 |
| `modern-1-wage` | 平均的人在哪裡 | 沒有 |
| `modern-2-chuang` | 讓出一扇窗 | 沒有 |
| `modern-2-denggaoxian` | 等高線 | 沒有 |
| `modern-2-duiwu` | 隊伍 | 沒有 |
| `modern-2-shiwu` | 失物招領 | 沒有 |
| `modern-2-taifeng` | 颱風前一天 | 沒有 |
| `modern-2-tiaoyin` | 每個音都讓一點 | 沒有 |
| `modern-2-tingdian` | 停電 | 沒有 |
| `modern-2-waisong` | 外送 | 沒有 |
| `modern-2-xiaojie` | 那位小姐 | 沒有 |
| `modern-2-zuojiu` | 做舊 | 沒有 |
| `modern-3-broadcast` | 站著改的稿子 | 沒有 |
| `modern-3-keys` | 兩把進門的方法 | 〈烏衣巷〉 |
| `modern-3-library` | 延長開放半年以後 | 沒有 |
| `modern-3-measure` | 一隻鳥，停在手上 | 〈赤壁賦〉 |
| `modern-3-neighbor` | 愚公的鄰居 | 《列子．湯問》 |
| `modern-3-venue` | 星期六下午的場地 | 沒有 |
| `modern-4-ballot` | 選票沒有變，贏家變了 | 沒有 |
| `modern-4-digit` | 被翻舊的前幾頁 | 沒有 |
| `modern-4-dimlight` | 看一眼，少一點 | 沒有 |
| `modern-4-dongzhi` | 冬至那天，天黑得最早嗎 | 沒有 |
| `modern-4-ferry` | 十二點的船為什麼不開 | 沒有 |
| `modern-4-gongbulan` | 公布欄 | 沒有 |
| `modern-4-gujia` | 估價 | 沒有 |
| `modern-4-jiaojie` | 交接簿 | 沒有 |
| `modern-4-kezhou` | 水底的來信 | 《呂氏春秋．卷十五》〈察今〉 |
| `modern-4-louceng` | 同一棟樓（二首） | 沒有 |
| `modern-4-pond` | 沒看見的，也算得出來 | 沒有 |
| `modern-4-yongchi` | 沒有水的泳池 | 沒有 |
| `modern-shihu` | 石頭圍出來的時間 | 沒有 |

### 國寫練習（21）

| 代號 | 題目 | 引用的公有領域文字 |
|---|---|---|
| `writing-1-apology` | 這句道歉是誰寫的 | 沒有 |
| `writing-1-book-truck` | 書車停在哪裡 | 沒有 |
| `writing-1-defaults` | 早就選好的選項 | 沒有 |
| `writing-1-mend` | 修好以後，要不要看得出來 | 沒有 |
| `writing-1-report` | 把出錯說出來 | 沒有 |
| `writing-1-reward` | 贖人的錢，救人的牛 | 呂氏春秋．先識覽．察微、呂氏春秋（四部叢刊本）卷第十六 |
| `writing-1-silence` | 沒有人反映的時候 | 沒有 |
| `writing-1-speed` | 按下快轉的時候 | 沒有 |
| `writing-1-visitors` | 在別人的日常裡作客 | 沒有 |
| `writing-1-weak-ties` | 不太熟的人帶來的消息 | 沒有 |
| `writing-2-beginner` | 還不會的時候 | 沒有 |
| `writing-2-borrowed` | 還回去以前 | 〈黃生借書說〉 |
| `writing-2-extrahour` | 多出來的一小時 | 沒有 |
| `writing-2-footsteps` | 我認得的聲音 | 〈項脊軒志〉 |
| `writing-2-marks` | 我長大的刻度 | 沒有 |
| `writing-2-mended` | 補過的地方 | 沒有 |
| `writing-2-mymap` | 我的私人地圖 | 沒有 |
| `writing-2-otherside` | 換他來說那一天 | 沒有 |
| `writing-2-taste` | 再吃一次 | 《朝花夕拾．小引》、《朝花夕拾》電子書 |
| `writing-2-waiting` | 我在等的時候 | 沒有 |
| `writing-bench-divider` | 長椅中間的扶手 | 沒有 |

### 成語（501）

哀鴻遍野 `idiom-aihongbianye`、愛屋及烏 `idiom-aiwujiwu`、按部就班 `idiom-anbujiuban`、安貧樂道 `idiom-anpinledao`、百廢待舉 `idiom-baifeidaiju`、百感交集 `idiom-baiganjiaoji`、百折不撓 `idiom-baizhebunao`、八面玲瓏 `idiom-bamianlinglong`、班門弄斧 `idiom-banmennongfu`、半途而廢 `idiom-bantuerfei`、包羅萬象 `idiom-baoluowanxiang`、暴殄天物 `idiom-baotiantianwu`、暴跳如雷 `idiom-baotiaorulei`、杯弓蛇影 `idiom-beigongsheying`、杯水車薪 `idiom-beishuijuxin`、背水一戰 `idiom-beishuiyizhan`、比比皆是 `idiom-bibijieshi`、篳路藍縷 `idiom-bilulanlu`、兵不血刃 `idiom-bingbuxueren`、兵荒馬亂 `idiom-binghuangmaluan`、並駕齊驅 `idiom-bingjiaqiqu`、伯仲之間 `idiom-bozhongzhijian`、不卑不亢 `idiom-bubeibukang`、不恥下問 `idiom-buchixiawen`、不共戴天 `idiom-bugongdaitian`、不寒而慄 `idiom-buhanerli`、不絕如縷 `idiom-bujuerulu`、不拘小節 `idiom-bujuxiaojie`、不可一世 `idiom-bukeyishi`、不求甚解 `idiom-buqiushenjie`、不勝枚舉 `idiom-bushengmeiju`、不修邊幅 `idiom-buxiubianfu`、不學無術 `idiom-buxuewushu`、才高八斗 `idiom-caigaobadou`、滄海桑田 `idiom-canghaisangtian`、滄海一粟 `idiom-canghaiyisu`、草木皆兵 `idiom-caomujiebing`、層出不窮 `idiom-cengchubuqiong`、瞠目結舌 `idiom-chengmujieshe`、成人之美 `idiom-chengrenzhimei`、車水馬龍 `idiom-cheshuimalong`、充耳不聞 `idiom-chongerbuwen`、川流不息 `idiom-chuanliubuxi`、初出茅廬 `idiom-chuchumaolu`、出爾反爾 `idiom-chuerfaner`、吹毛求疵 `idiom-chuimaoqiuci`、垂頭喪氣 `idiom-chuitousangqi`、觸景生情 `idiom-chujingshengqing`、出類拔萃 `idiom-chuleibacui`、觸類旁通 `idiom-chuleipangtong`、春風化雨 `idiom-chunfenghuayu`、春寒料峭 `idiom-chunhanliaoqiao`、脣亡齒寒 `idiom-chunwangchihan`、綽綽有餘 `idiom-chuochuoyouyu`、出奇制勝 `idiom-chuqizhisheng`、從善如流 `idiom-congshanruliu`、摧枯拉朽 `idiom-cuikulaxiu`、大刀闊斧 `idiom-dadaokuofu`、大放厥辭 `idiom-dafangjueci`、大公無私 `idiom-dagongwusi`、當仁不讓 `idiom-dangrenburang`、道貌岸然 `idiom-daomaoanran`、道聽塗說 `idiom-daotingtushuo`、大器晚成 `idiom-daqiwancheng`、大勢所趨 `idiom-dashisuoqu`、大同小異 `idiom-datongxiaoyi`、大相逕庭 `idiom-daxiangjingting`、大智若愚 `idiom-dazhiruoyu`、德高望重 `idiom-degaowangzhong`、登峰造極 `idiom-dengfengzaoji`、得心應手 `idiom-dexinyingshou`、東山再起 `idiom-dongshanzaiqi`、東施效顰 `idiom-dongshixiaopin`、獨當一面 `idiom-dudangyimian`、對牛彈琴 `idiom-duiniutanqin`、咄咄逼人 `idiom-duoduobiren`、多如牛毛 `idiom-duoruniumao`、獨善其身 `idiom-dushanqishen`、耳濡目染 `idiom-errumuran`、耳提面命 `idiom-ertimianming`、爾虞我詐 `idiom-eryuwozha`、反脣相稽 `idiom-fanchunxiangji`、方興未艾 `idiom-fangxingweiai`、反目成仇 `idiom-fanmuchengchou`、反求諸己 `idiom-fanqiuzhuji`、飛揚跋扈 `idiom-feiyangbahu`、分崩離析 `idiom-fenbenglixi`、分道揚鑣 `idiom-fendaoyangbiao`、焚膏繼晷 `idiom-fengaojigui`、風馳電掣 `idiom-fengchidianche`、風和日麗 `idiom-fengherili`、鳳毛麟角 `idiom-fengmaolinjiao`、風起雲湧 `idiom-fengqiyunyong`、風聲鶴唳 `idiom-fengshengheli`、風雨飄搖 `idiom-fengyupiaoyao`、分庭抗禮 `idiom-fentingkangli`、負荊請罪 `idiom-fujingqingzui`、俯拾即是 `idiom-fushijishi`、覆水難收 `idiom-fushuinanshou`、扶搖直上 `idiom-fuyaozhishang`、改弦易轍 `idiom-gaixianyiche`、甘拜下風 `idiom-ganbaixiafeng`、肝膽相照 `idiom-gandanxiangzhao`、剛愎自用 `idiom-gangbiziyong`、剛正不阿 `idiom-gangzhengbue`、高風亮節 `idiom-gaofengliangjie`、高山流水 `idiom-gaoshanliushui`、格格不入 `idiom-gegeburu`、耿耿於懷 `idiom-genggengyuhuai`、根深柢固 `idiom-genshendigu`、割席分坐 `idiom-gexifenzuo`、功敗垂成 `idiom-gongbaichuicheng`、功虧一簣 `idiom-gongkuiyikui`、刮目相看 `idiom-guamuxiangkan`、光風霽月 `idiom-guangfengjiyue`、光怪陸離 `idiom-guangguailuli`、光明磊落 `idiom-guangmingleiluo`、古道熱腸 `idiom-gudaorechang`、鬼斧神工 `idiom-guifushengong`、孤陋寡聞 `idiom-gulouguawen`、沽名釣譽 `idiom-gumingdiaoyu`、過河拆橋 `idiom-guohechaiqiao`、固若金湯 `idiom-guruojintang`、孤注一擲 `idiom-guzhuyizhi`、邯鄲學步 `idiom-handanxuebu`、沆瀣一氣 `idiom-hangxieyiqi`、汗流浹背 `idiom-hanliujiabei`、汗牛充棟 `idiom-hanniuchongdong`、含沙射影 `idiom-hanshasheying`、好高騖遠 `idiom-haogaowuyuan`、浩如煙海 `idiom-haoruyanhai`、和光同塵 `idiom-heguangtongchen`、鶴立雞群 `idiom-helijiqun`、恆河沙數 `idiom-hengheshashu`、後來居上 `idiom-houlaijushang`、後生可畏 `idiom-houshengkewei`、患得患失 `idiom-huandehuanshi`、怙惡不悛 `idiom-huebuquan`、諱疾忌醫 `idiom-huijijiyi`、諱莫如深 `idiom-huimorushen`、囫圇吞棗 `idiom-huluntunzao`、魂不守舍 `idiom-hunbushoushe`、禍不單行 `idiom-huobudanxing`、豁然開朗 `idiom-huorankailang`、假公濟私 `idiom-jiagongjisi`、劍拔弩張 `idiom-jianbanuzhang`、見風轉舵 `idiom-jianfengzhuanduo`、江河日下 `idiom-jiangherixia`、江郎才盡 `idiom-jianglangcaijin`、見利忘義 `idiom-jianliwangyi`、見賢思齊 `idiom-jianxiansiqi`、見異思遷 `idiom-jianyisiqian`、見義勇為 `idiom-jianyiyongwei`、腳踏實地 `idiom-jiaotashidi`、教學相長 `idiom-jiaoxuexiangzhang`、駕輕就熟 `idiom-jiaqingjiushu`、桀驁不馴 `idiom-jieaobuxun`、結草銜環 `idiom-jiecaoxianhuan`、嫉惡如仇 `idiom-jieruchou`、急公好義 `idiom-jigonghaoyi`、岌岌可危 `idiom-jijikewei`、急流勇退 `idiom-jiliuyongtui`、敬而遠之 `idiom-jingeryuanzhi`、驚弓之鳥 `idiom-jinggongzhiniao`、兢兢業業 `idiom-jingjingyeye`、井然有序 `idiom-jingranyouxu`、驚濤駭浪 `idiom-jingtaohailang`、涇渭分明 `idiom-jingweifenming`、精益求精 `idiom-jingyiqiujing`、斤斤計較 `idiom-jinjinjijiao`、寄人籬下 `idiom-jirenlixia`、九牛一毛 `idiom-jiuniuyimao`、繼往開來 `idiom-jiwangkailai`、舉案齊眉 `idiom-juanqimei`、捲土重來 `idiom-juantuchonglai`、鞠躬盡瘁 `idiom-jugongjincui`、聚精會神 `idiom-jujinghuishen`、舉一反三 `idiom-juyifansan`、舉足輕重 `idiom-juzuqingzhong`、開誠布公 `idiom-kaichengbugong`、開卷有益 `idiom-kaijuanyouyi`、開門見山 `idiom-kaimenjianshan`、侃侃而談 `idiom-kankanertan`、克己奉公 `idiom-kejifenggong`、克紹箕裘 `idiom-keshaojiqiu`、空前絕後 `idiom-kongqianjuehou`、口蜜腹劍 `idiom-koumifujian`、口若懸河 `idiom-kouruoxuanhe`、口是心非 `idiom-koushixinfei`、苦口婆心 `idiom-kukoupoxin`、苦心孤詣 `idiom-kuxinguyi`、狼狽為奸 `idiom-langbeiweijian`、濫竽充數 `idiom-lanyuchongshu`、老生常談 `idiom-laoshengchangtan`、樂不可支 `idiom-lebukezhi`、樂不思蜀 `idiom-lebusishu`、樂極生悲 `idiom-lejishengbei`、冷嘲熱諷 `idiom-lengchaorefeng`、兩敗俱傷 `idiom-liangbaijushang`、兩面三刀 `idiom-liangmiansandao`、兩袖清風 `idiom-liangxiuqingfeng`、良藥苦口 `idiom-liangyaokukou`、良莠不齊 `idiom-liangyoubuqi`、寥寥無幾 `idiom-liaoliaowuji`、寥若晨星 `idiom-liaoruochenxing`、聊勝於無 `idiom-liaoshengyuwu`、鱗次櫛比 `idiom-lincijiebi`、琳瑯滿目 `idiom-linlangmanmu`、禮尚往來 `idiom-lishangwanglai`、流離失所 `idiom-liulishisuo`、流言蜚語 `idiom-liuyanfeiyu`、爐火純青 `idiom-luhuochunqing`、屢見不鮮 `idiom-lujianbuxian`、落井下石 `idiom-luojingxiashi`、絡繹不絕 `idiom-luoyibujue`、屢試不爽 `idiom-lushibushuang`、麻木不仁 `idiom-mamuburen`、滿腹經綸 `idiom-manfujinglun`、滿目瘡痍 `idiom-manmuchuangyi`、毛骨悚然 `idiom-maogusongran`、貌合神離 `idiom-maoheshenli`、茅塞頓開 `idiom-maosedunkai`、毛遂自薦 `idiom-maosuizijian`、每況愈下 `idiom-meikuangyuxia`、美中不足 `idiom-meizhongbuzu`、門可羅雀 `idiom-menkeluoque`、門庭若市 `idiom-mentingruoshi`、民不聊生 `idiom-minbuliaosheng`、名存實亡 `idiom-mingcunshiwang`、名列前茅 `idiom-minglieqianmao`、名落孫山 `idiom-mingluosunshan`、明哲保身 `idiom-mingzhebaoshen`、漠不關心 `idiom-mobuguanxin`、摩肩接踵 `idiom-mojianjiezhong`、莫逆之交 `idiom-monizhijiao`、墨守成規 `idiom-moshouchenggui`、目不識丁 `idiom-mubushiding`、目瞪口呆 `idiom-mudengkoudai`、沐猴而冠 `idiom-muhouerguan`、目空一切 `idiom-mukongyiqie`、目無全牛 `idiom-muwuquanniu`、惱羞成怒 `idiom-naoxiuchengnu`、牛刀小試 `idiom-niudaoxiaoshi`、怒髮衝冠 `idiom-nufachongguan`、藕斷絲連 `idiom-ouduansilian`、嘔心瀝血 `idiom-ouxinlixue`、排山倒海 `idiom-paishandaohai`、盤根錯節 `idiom-pangencuojie`、旁敲側擊 `idiom-pangqiaoceji`、旁若無人 `idiom-pangruowuren`、鵬程萬里 `idiom-pengchengwanli`、否極泰來 `idiom-pijitailai`、平步青雲 `idiom-pingbuqingyun`、平分秋色 `idiom-pingfenqiuse`、萍水相逢 `idiom-pingshuixiangfeng`、平易近人 `idiom-pingyijinren`、破釜沉舟 `idiom-pofuchenzhou`、破鏡重圓 `idiom-pojingchongyuan`、破涕為笑 `idiom-potiweixiao`、迫在眉睫 `idiom-pozaimeijie`、撲朔迷離 `idiom-pushuomili`、千變萬化 `idiom-qianbianwanhua`、牽腸掛肚 `idiom-qianchangguadu`、淺嘗輒止 `idiom-qianchangzhezhi`、強詞奪理 `idiom-qiangciduoli`、強弩之末 `idiom-qiangnuzhimo`、前功盡棄 `idiom-qiangongjinqi`、千鈞一髮 `idiom-qianjunyifa`、千頭萬緒 `idiom-qiantouwanxu`、潛移默化 `idiom-qianyimohua`、巧言令色 `idiom-qiaoyanlingse`、泣不成聲 `idiom-qibuchengsheng`、切磋琢磨 `idiom-qiecuozhuomo`、鍥而不捨 `idiom-qieerbushe`、旗鼓相當 `idiom-qiguxiangdang`、歧路亡羊 `idiom-qiluwangyang`、情不自禁 `idiom-qingbuzijin`、青出於藍 `idiom-qingchuyulan`、青黃不接 `idiom-qinghuangbujie`、青梅竹馬 `idiom-qingmeizhuma`、杞人憂天 `idiom-qirenyoutian`、七上八下 `idiom-qishangbaxia`、欺世盜名 `idiom-qishidaoming`、秋高氣爽 `idiom-qiugaoqishuang`、犬牙交錯 `idiom-quanyajiaocuo`、群龍無首 `idiom-qunlongwushou`、趨炎附勢 `idiom-quyanfushi`、屈指可數 `idiom-quzhikeshu`、燃眉之急 `idiom-ranmeizhiji`、忍俊不禁 `idiom-renjunbujin`、任勞任怨 `idiom-renlaorenyuan`、忍辱負重 `idiom-renrufuzhong`、人聲鼎沸 `idiom-renshengdingfei`、人云亦云 `idiom-renyunyiyun`、仁至義盡 `idiom-renzhiyijin`、任重道遠 `idiom-renzhongdaoyuan`、日薄西山 `idiom-riboxishan`、日新月異 `idiom-rixinyueyi`、如出一轍 `idiom-ruchuyiche`、如釋重負 `idiom-rushizhongfu`、如坐針氈 `idiom-ruzuozhenzhan`、三緘其口 `idiom-sanjianqikou`、三人成虎 `idiom-sanrenchenghu`、三思而行 `idiom-sansierxing`、色厲內荏 `idiom-selineiren`、稍縱即逝 `idiom-shaozongjishi`、生靈塗炭 `idiom-shenglingtutan`、盛氣凌人 `idiom-shengqilingren`、身先士卒 `idiom-shenxianshizu`、設身處地 `idiom-sheshenchudi`、事半功倍 `idiom-shibangongbei`、勢不兩立 `idiom-shibuliangli`、恃才傲物 `idiom-shicaiaowu`、石沉大海 `idiom-shichendahai`、舐犢情深 `idiom-shiduqingshen`、食古不化 `idiom-shigubuhua`、時過境遷 `idiom-shiguojingqian`、勢均力敵 `idiom-shijunlidi`、拾人牙慧 `idiom-shirenyahui`、勢如破竹 `idiom-shirupozhu`、視死如歸 `idiom-shisirugui`、尸位素餐 `idiom-shiweisucan`、師心自用 `idiom-shixinziyong`、食言而肥 `idiom-shiyanerfei`、手不釋卷 `idiom-shoubushijuan`、受寵若驚 `idiom-shouchongruojing`、首當其衝 `idiom-shoudangqichong`、守口如瓶 `idiom-shoukouruping`、首屈一指 `idiom-shouquyizhi`、手舞足蹈 `idiom-shouwuzudao`、水到渠成 `idiom-shuidaoqucheng`、水滴石穿 `idiom-shuidishichuan`、水落石出 `idiom-shuiluoshichu`、水深火熱 `idiom-shuishenhuore`、熟能生巧 `idiom-shunengshengqiao`、瞬息萬變 `idiom-shunxiwanbian`、碩果僅存 `idiom-shuoguojincun`、死灰復燃 `idiom-sihuifuran`、司空見慣 `idiom-sikongjianguan`、四面楚歌 `idiom-simianchuge`、隨波逐流 `idiom-suibozhuliu`、隨遇而安 `idiom-suiyueran`、所向披靡 `idiom-suoxiangpimi`、曇花一現 `idiom-tanhuayixian`、談虎色變 `idiom-tanhusebian`、忐忑不安 `idiom-tantebuan`、韜光養晦 `idiom-taoguangyanghui`、特立獨行 `idiom-teliduxing`、天衣無縫 `idiom-tianyiwufeng`、鐵石心腸 `idiom-tieshixinchang`、鋌而走險 `idiom-tingerzouxian`、啼笑皆非 `idiom-tixiaojiefei`、同病相憐 `idiom-tongbingxianglian`、同仇敵愾 `idiom-tongchoudikai`、同床異夢 `idiom-tongchuangyimeng`、同甘共苦 `idiom-tonggangongku`、同流合汙 `idiom-tongliuhewu`、同舟共濟 `idiom-tongzhougongji`、投筆從戎 `idiom-toubicongrong`、投桃報李 `idiom-toutaobaoli`、土崩瓦解 `idiom-tubengwajie`、突飛猛進 `idiom-tufeimengjin`、推己及人 `idiom-tuijijiren`、推心置腹 `idiom-tuixinzhifu`、脫穎而出 `idiom-tuoyingerchu`、兔死狗烹 `idiom-tusigoupeng`、兔死狐悲 `idiom-tusihubei`、外強中乾 `idiom-waiqiangzhonggan`、望塵莫及 `idiom-wangchenmoji`、望穿秋水 `idiom-wangchuanqiushui`、忘恩負義 `idiom-wangenfuyi`、望風披靡 `idiom-wangfengpimi`、忘年之交 `idiom-wangnianzhijiao`、妄自菲薄 `idiom-wangzifeibo`、妄自尊大 `idiom-wangzizunda`、萬籟俱寂 `idiom-wanlaijuji`、萬人空巷 `idiom-wanrenkongxiang`、玩世不恭 `idiom-wanshibugong`、玩物喪志 `idiom-wanwusangzhi`、萬紫千紅 `idiom-wanziqianhong`、韋編三絕 `idiom-weibiansanjue`、微不足道 `idiom-weibuzudao`、為虎作倀 `idiom-weihuzuochang`、蔚然成風 `idiom-weiranchengfeng`、危如累卵 `idiom-weiruleiluan`、畏首畏尾 `idiom-weishouweiwei`、蔚為大觀 `idiom-weiweidaguan`、危言聳聽 `idiom-weiyansongting`、未雨綢繆 `idiom-weiyuchoumou`、文過飾非 `idiom-wenguoshifei`、聞過則喜 `idiom-wenguozexi`、溫故知新 `idiom-wenguzhixin`、刎頸之交 `idiom-wenjingzhijiao`、聞雞起舞 `idiom-wenjiqiwu`、無地自容 `idiom-wudizirong`、無動於衷 `idiom-wudongyuzhong`、五花八門 `idiom-wuhuabamen`、物換星移 `idiom-wuhuanxingyi`、吳下阿蒙 `idiom-wuxiaameng`、烏煙瘴氣 `idiom-wuyanzhangqi`、瑕不掩瑜 `idiom-xiabuyanyu`、相敬如賓 `idiom-xiangjingrubin`、先聲奪人 `idiom-xianshengduoren`、蕭規曹隨 `idiom-xiaoguicaosui`、笑裡藏刀 `idiom-xiaolicangdao`、喜出望外 `idiom-xichuwangwai`、興高采烈 `idiom-xinggaocailie`、星火燎原 `idiom-xinghuoliaoyuan`、星羅棋布 `idiom-xingluoqibu`、形影不離 `idiom-xingyingbuli`、信口雌黃 `idiom-xinkoucihuang`、信口開河 `idiom-xinkoukaihe`、心曠神怡 `idiom-xinkuangshenyi`、欣欣向榮 `idiom-xinxinxiangrong`、心有餘悸 `idiom-xinyouyuji`、兄弟鬩牆 `idiom-xiongdixiqiang`、胸無點墨 `idiom-xiongwudianmo`、休戚與共 `idiom-xiuqiyugong`、懸梁刺股 `idiom-xuanliangcigu`、學富五車 `idiom-xuefuwuju`、雪上加霜 `idiom-xueshangjiashuang`、雪中送炭 `idiom-xuezhongsongtan`、虛懷若谷 `idiom-xuhuairuogu`、循規蹈矩 `idiom-xunguidaoju`、循序漸進 `idiom-xunxujianjin`、循循善誘 `idiom-xunxunshanyou`、虛與委蛇 `idiom-xuyuweiyi`、揠苗助長 `idiom-yamiaozhuzhang`、言不由衷 `idiom-yanbuyouzhong`、掩耳盜鈴 `idiom-yanerdaoling`、眼高手低 `idiom-yangaoshoudi`、陽奉陰違 `idiom-yangfengyinwei`、仰人鼻息 `idiom-yangrenbixi`、言過其實 `idiom-yanguoqishi`、言簡意賅 `idiom-yanjianyigai`、偃旗息鼓 `idiom-yanqixigu`、鴉雀無聲 `idiom-yaquewusheng`、睚眥必報 `idiom-yazibibao`、夜郎自大 `idiom-yelangzida`、一敗塗地 `idiom-yibaitudi`、一波三折 `idiom-yibosanzhe`、義不容辭 `idiom-yiburongci`、一成不變 `idiom-yichengbubian`、一觸即發 `idiom-yichujifa`、以德報怨 `idiom-yidebaoyuan`、一帆風順 `idiom-yifanfengshun`、義憤填膺 `idiom-yifentianying`、一鼓作氣 `idiom-yiguzuoqi`、一見如故 `idiom-yijianrugu`、一落千丈 `idiom-yiluoqianzhang`、一毛不拔 `idiom-yimaobuba`、一鳴驚人 `idiom-yimingjingren`、因材施教 `idiom-yincaishijiao`、因地制宜 `idiom-yindizhiyi`、一諾千金 `idiom-yinuoqianjin`、一盤散沙 `idiom-yipansansha`、一暴十寒 `idiom-yipushihan`、一日千里 `idiom-yiriqianli`、一日三秋 `idiom-yirisanqiu`、以身作則 `idiom-yishenzuoze`、一絲不苟 `idiom-yisibugou`、義無反顧 `idiom-yiwufangu`、一瀉千里 `idiom-yixieqianli`、一言九鼎 `idiom-yiyanjiuding`、以逸待勞 `idiom-yiyidailao`、一意孤行 `idiom-yiyiguxing`、義正辭嚴 `idiom-yizhengciyan`、一針見血 `idiom-yizhenjianxie`、一知半解 `idiom-yizhibanjie`、有教無類 `idiom-youjiaowulei`、遊刃有餘 `idiom-yourenyouyu`、優柔寡斷 `idiom-yourouguaduan`、有條不紊 `idiom-youtiaobuwen`、憂心如焚 `idiom-youxinrufen`、怨天尤人 `idiom-yuantianyouren`、鷸蚌相爭 `idiom-yubangxiangzheng`、越俎代庖 `idiom-yuezudaipao`、雨後春筍 `idiom-yuhouchunsun`、魚目混珠 `idiom-yumuhunzhu`、運籌帷幄 `idiom-yunchouweiwo`、語無倫次 `idiom-yuwulunci`、再接再厲 `idiom-zaijiezaili`、雜亂無章 `idiom-zaluanwuzhang`、朝秦暮楚 `idiom-zhaoqinmuchu`、朝三暮四 `idiom-zhaosanmusi`、震耳欲聾 `idiom-zheneryulong`、蒸蒸日上 `idiom-zhengzhengrishang`、趾高氣揚 `idiom-zhigaoqiyang`、志同道合 `idiom-zhitongdaohe`、中飽私囊 `idiom-zhongbaosinang`、眾口鑠金 `idiom-zhongkoushuojin`、中流砥柱 `idiom-zhongliudizhu`、專心致志 `idiom-zhuanxinzhizhi`、惴惴不安 `idiom-zhuizhuibuan`、捉襟見肘 `idiom-zhuojinxianzhou`、助紂為虐 `idiom-zhuzhouweinue`、自暴自棄 `idiom-zibaoziqi`、自慚形穢 `idiom-zicanxinghui`、自怨自艾 `idiom-ziyuanziyi`、孜孜不倦 `idiom-zizibujuan`、左右逢源 `idiom-zuoyoufengyuan`

### 字音字形（301）

伴、拌、絆 `form-1-ban`、暴、爆、曝、瀑 `form-1-bao-pu`、弊、幣、蔽、敝、斃 `form-1-bi`、壁、璧、臂 `form-1-bi-2`、裨、俾、婢、脾 `form-1-bi-pi`、辨、辯、辮、瓣 `form-1-bian-ban`、貶、砭、泛、眨 `form-1-bian-fan-zha`、秉、稟 `form-1-bing`、捕、哺、鋪 `form-1-bu-pu`、採、綵、睬、踩 `form-1-cai`、燦、璨 `form-1-can`、蒼、滄、艙、愴 `form-1-cang-chuang`、拆、折、析 `form-1-chai-zhe-xi`、徹、撤、澈 `form-1-che`、崇、祟 `form-1-chong-sui`、籌、疇、躊 `form-1-chou`、戳、戮 `form-1-chuo-lu`、輟、綴、啜、掇 `form-1-chuo-zhui-duo`、刺、剌 `form-1-ci-la`、悴、粹、瘁、淬、萃 `form-1-cui`、蹉、磋、搓 `form-1-cuo`、殆、怠 `form-1-dai`、殫、憚、彈 `form-1-dan`、檔、擋 `form-1-dang`、諦、締、蒂 `form-1-di`、墮、惰 `form-1-duo`、鋒、峰、蜂、烽、縫 `form-1-feng`、幅、福、輻 `form-1-fu`、釜、斧 `form-1-fu-2`、傅、博、搏、縛、膊 `form-1-fu-bo`、概、慨、溉 `form-1-gai-kai`、綱、網、岡、崗 `form-1-gang-wang`、詬、垢 `form-1-gou`、沽、估、辜、姑 `form-1-gu`、貫、灌、慣 `form-1-guan`、傀、魁、瑰、愧 `form-1-gui-kui`、函、涵 `form-1-han`、悍、捍、焊 `form-1-han-2`、憾、撼 `form-1-han-3`、候、侯 `form-1-hou`、弧、狐、孤 `form-1-hu-gu`、煥、渙、換、喚 `form-1-huan`、恍、晃、幌 `form-1-huang`、惶、遑、徨、煌 `form-1-huang-2`、肓、盲 `form-1-huang-mang`、揮、輝、暉 `form-1-hui`、慧、惠、穗 `form-1-hui-sui`、藉、籍 `form-1-ji`、冀、驥 `form-1-ji-2`、亟、極 `form-1-ji-3`、己、已、巳 `form-1-ji-yi-si`、儉、檢、撿、斂 `form-1-jian-lian`、緘、箴 `form-1-jian-zhen`、矯、驕、嬌、僑 `form-1-jiao-qiao`、竭、歇、揭、遏、謁 `form-1-jie-xie-e-ye`、徑、逕、脛、勁 `form-1-jing`、兢、競、竟 `form-1-jing-2`、灸、炙 `form-1-jiu-zhi`、遽、據、劇、踞 `form-1-ju`、掬、鞠、菊 `form-1-ju-2`、沮、詛、咀、狙、阻 `form-1-ju-zu`、絕、決、訣、抉 `form-1-jue`、厥、蹶、獗、崛、倔 `form-1-jue-2`、楷、揩、諧、偕 `form-1-kai-xie`、誇、跨、胯 `form-1-kua`、匱、潰、簣、饋 `form-1-kui`、濫、籃、襤、藍 `form-1-lan`、絡、烙、酪、駱 `form-1-lao-luo`、厲、勵、礪、歷 `form-1-li`、梁、粱 `form-1-liang`、燎、瞭、嘹、潦、僚 `form-1-liao-lao`、獵、臘、蠟、鬣 `form-1-lie-la`、壟、隴、攏 `form-1-long`、祿、碌、錄 `form-1-lu`、屢、履、縷 `form-1-lv`、漫、慢、蔓、謾 `form-1-man`、靡、糜、麋 `form-1-mi`、棉、綿、錦 `form-1-mian-jin`、謬、繆、寥 `form-1-miu-mou-liao`、磨、摩、魔 `form-1-mo`、摸、模、膜、漠 `form-1-mo-2`、募、幕、暮、慕 `form-1-mu`、撓、饒、僥、驍 `form-1-nao-rao-jiao-xiao`、陪、賠、培、倍、焙 `form-1-pei-bei`、蓬、篷、逢 `form-1-peng`、闢、辟、僻、譬 `form-1-pi-bi`、副、附、赴、付 `form-1-pi-fu`、崎、畸、騎 `form-1-qi-ji`、綺、倚、漪、旖 `form-1-qi-yi`、祈、祉、祇 `form-1-qi-zhi`、洽、恰 `form-1-qia`、歉、謙、嫌、廉 `form-1-qian-xian-lian`、遣、遺 `form-1-qian-yi`、鍥、楔、契 `form-1-qie-xie-qi`、傾、頃 `form-1-qing`、趨、驅 `form-1-qu`、券、卷、倦 `form-1-quan-juan`、濡、孺、儒、懦、蠕 `form-1-ru-nuo`、搔、騷 `form-1-sao`、擅、檀、羶 `form-1-shan-tan`、稍、梢、捎 `form-1-shao`、戍、戌、戊、戎 `form-1-shu-xu-wu-rong`、粟、栗、慄 `form-1-su-li`、溯、塑、朔 `form-1-su-shuo`、沓、踏、杳 `form-1-ta-yao`、謄、騰 `form-1-teng`、挑、眺、窕、跳 `form-1-tiao`、挺、艇、霆、蜓 `form-1-ting`、荼、茶 `form-1-tu-cha`、徒、徙 `form-1-tu-xi`、湍、喘、揣、惴 `form-1-tuan-chuan-chuai-zhui`、蛻、脫、銳、悅 `form-1-tui-tuo-rui-yue`、婉、惋、腕、宛 `form-1-wan`、妄、忘、罔 `form-1-wang`、委、諉、萎 `form-1-wei`、斡、幹 `form-1-wo-gan`、侮、誨、悔、晦 `form-1-wu-hui`、陷、諂、餡 `form-1-xian-chan`、宵、霄 `form-1-xiao`、瀉、洩 `form-1-xie`、懈、邂、蟹 `form-1-xie-2`、形、型、刑、邢 `form-1-xing`、墟、噓 `form-1-xu`、喧、暄、渲 `form-1-xuan`、燻、薰、醺 `form-1-xun`、詢、徇、殉 `form-1-xun-2`、冶、治 `form-1-ye-zhi`、貽、飴、怡 `form-1-yi`、繹、譯、驛 `form-1-yi-2`、奕、弈 `form-1-yi-3`、湮、煙、淹 `form-1-yin-yan`、縈、熒、螢、瑩 `form-1-ying`、贏、羸、嬴 `form-1-ying-lei`、膺、贗、鷹 `form-1-ying-yan`、擁、湧、踴 `form-1-yong`、竽、芋、竿 `form-1-yu-gan`、臟、贓、髒 `form-1-zang`、燥、躁、噪 `form-1-zao`、綻、錠、靛 `form-1-zhan-ding-dian`、瞻、贍 `form-1-zhan-shan`、脹、漲 `form-1-zhang`、帳、障、瘴、嶂 `form-1-zhang-2`、仗、杖 `form-1-zhang-3`、振、震、賑 `form-1-zhen`、偵、禎 `form-1-zhen-2`、諍、猙、掙、錚 `form-1-zheng`、裝、妝 `form-1-zhuang`、諄、淳、醇、敦 `form-1-zhun-chun-dui`、拙、絀、黜、咄 `form-1-zhuo-chu-duo`、綜、縱、蹤 `form-1-zong`、「辟」的讀音 `form-bi-avoid`、「瞥、撇、憋、弊」 `form-bie-family`、「薄」與「薄荷」 `form-bo-thin`、〈捕蛇者說〉難字 `form-bushe-read`、「參」的三種常用讀音 `form-can-join`、「差」的三種讀音 `form-cha-differ`、「徜、敞、棠、淌」 `form-chang-family`、「稱」的兩種讀音 `form-cheng-fit`、「馳、施、迤、弛」 `form-chi-family`、〈赤壁賦〉難字 `form-chibi-read`、「芻、雛、皺、謅、趨」 `form-chu-family`、「處」的兩種讀音 `form-chu-place`、「創」的兩種讀音 `form-chuang-wound`、「啜、輟、綴、掇」 `form-chuo-family`、〈出師表〉難字 `form-chushi-read`、「疵、雌、眥、訾、貲、齜」 `form-ci-family`、「從」的四種讀音 `form-cong-attend`、「聳、慫、縱、蹤」 `form-cong-family`、「措、醋、鵲、籍」 `form-cuo-family`、「擔」的兩種讀音 `form-dan-load`、「當」的三種讀音 `form-dang-right`、「倒」的兩種讀音 `form-dao-reverse`、「砥、詆、胝、祇」 `form-di-family`、〈送東陽馬生序〉難字 `form-dongyang-read`、複姓的讀音 `form-double-surnames`、「湍、惴、揣、喘」 `form-duan-family`、「銳、悅、稅、蛻、脫」 `form-dui-family`、「惡」的三種讀音 `form-e-evil`、「遏、謁、竭、褐」 `form-e-family`、「父」的讀音 `form-fu-elder`、「幅、匐、逼、副」 `form-fu-family`、「夫」的兩種讀音 `form-fu-particle`、「恪、貉、賂、烙」 `form-ge-family`、「賈」的讀音 `form-gu-merchant`、〈歸去來辭〉難字 `form-guiqu-read`、「行」的四種讀音 `form-hang-row`、「號」的兩種讀音 `form-hao-cry`、「好、惡」連用 `form-hao-fond`、「恰、洽、翕、拾」 `form-he-family`、「和」的三種讀音 `form-he-harmony`、〈鴻門宴〉難字 `form-hongmen-read`、北方民族與西域的稱號、國名 `form-hu-names`、「諱、緯、葦、違」 `form-hui-family`、「緘、減、憾、箴」 `form-jian-family`、「間」的兩種讀音 `form-jian-gap`、「餞、棧、盞、箋、踐」 `form-jian-small`、「檻、尷、濫、襤」 `form-jian-watch`、「將」的讀音 `form-jiang-lead`、「解」的三種讀音 `form-jie-escort`、「藉」的兩種讀音 `form-jie-messy`、「禁」的兩種讀音 `form-jin-bear`、「沮、狙、詛、殂、齟」 `form-ju-family`、「抉、訣、缺、袂」 `form-jue-family`、五音裡的「角」與「徵」 `form-jue-zhi-notes`、「落」的三種讀音 `form-la-drop`、「踉、蹌、琅、狼」 `form-lang-family`、〈蘭亭集序〉難字 `form-lanting-read`、「累」的兩種讀音 `form-lei-tired`、「謬、繆、戮、寥、膠」 `form-liao-family`、「寵、龐、壟、襲」 `form-long-family`、「露」的兩種讀音 `form-lou-show`、《孟子》難字：齊人與乞人 `form-mengzi-qi`、「靡」的兩種讀音 `form-mi-wither`、「莫」讀作「暮」 `form-mu-evening`、「內」讀作「納」 `form-na-admit`、「否」的兩種讀音 `form-pi-bad`、「被」讀作「披」 `form-pi-drape`、「罷」讀作「疲」 `form-pi-tired`、「便」的兩種讀音 `form-pian-cheap`、「剽、驃、縹、瓢、鏢」 `form-piao-family`、「屏」的兩種常用讀音 `form-ping-hold`、「綺、倚、畸、崎、犄」 `form-qi-family`、「妻」作動詞 `form-qi-marry`、「強」的三種讀音 `form-qiang-force`、「悄、峭、梢、鞘、霄」 `form-qiao-family`、寫秦國興亡的文章難字 `form-qin-essays`、先秦兩漢的人名 `form-qin-names`、「曲」的兩種讀音 `form-qu-bent`、古文裡的「女」 `form-ru-you`、「喪」的兩種讀音 `form-sang-lose`、「塞」的三種讀音 `form-se-block`、「湯」的讀音 `form-shang-flow`、「折」的三種讀音 `form-she-lose`、「斟、湛、堪、戡、勘」 `form-shen-family`、「乘」的兩種讀音 `form-sheng-ride`、「恃、侍、峙、痔、待」 `form-shi-family`、《詩經》難字 `form-shijing-read`、「燭、濁、觸、躅、獨」 `form-shu-family`、「率」的兩種讀音 `form-shuai-lead`、「數」的讀音 `form-shuo-often`、「食」作「給人吃」 `form-si-feed`、「搜、叟、嫂、瘦」 `form-sou-family`、「宿」的三種讀音 `form-su-lodge`、「弟」讀作「悌」 `form-ti-brother`、「調」的兩種讀音 `form-tiao-adjust`、「誦、慟、踴、痛」 `form-tong-grief`、「婉、惋、腕、豌」 `form-wan-family`、「王」作動詞 `form-wang-rule`、「萎、諉、委、矮」 `form-wei-family`、「為」的讀音 `form-wei-for`、「亡」讀作「無」 `form-wu-without`、遐、瑕、暇 `form-xia-far-flaw-leisure`、「見」讀作「現」 `form-xian-appear`、「諂、掐、焰、陷」 `form-xian-family`、「相」的讀音 `form-xiang-help`、「降」的兩種讀音 `form-xiang-surrender`、〈項脊軒志〉難字 `form-xiangji-read`、「省」的兩種讀音 `form-xing-reflect`、〈始得西山宴遊記〉難字 `form-xishan-read`、「畜」的兩種讀音 `form-xu-livestock`、「削」的兩種讀音 `form-xue-pare`、「殉、絢、詢、筍」 `form-xun-family`、「怏、秧、殃、映」 `form-yang-family`、「撓、僥、澆、驍、饒、翹」 `form-yao-family`、「要」的讀音 `form-yao-invite`、「咽」的三種讀音 `form-ye-choke`、「貽、飴、迨、殆、笞」 `form-yi-family`、「遺」的兩種讀音 `form-yi-left`、「軼、迭、秩、佚」 `form-yi-lost`、「衣」作動詞 `form-yi-wear`、「殷」的兩種讀音 `form-yin-dark-red`、「垠、齦、墾、懇」 `form-yin-family`、「飲」作「給人喝」 `form-yin-give`、「應」的兩種讀音 `form-ying-should`、「諭、覦、渝、輸」 `form-yu-family`、「雨」作動詞 `form-yu-rain`、「語」作動詞 `form-yu-tell`、「與」的三種讀音 `form-yu-with`、「遠」作動詞 `form-yuan-distance`、古文裡的「說」 `form-yue-persuade`、〈岳陽樓記〉難字 `form-yueyang-read`、〈漁父〉難字 `form-yufu-read`、「慍、蘊、媼、溫」 `form-yun-family`、孟子名篇裡的借字 `form-zeng-bi`、「占」的兩種讀音 `form-zhan-divine`、「顫、擅、氈、羶」 `form-zhan-family`、「朝」的兩種讀音 `form-zhao-morning`、「振、娠、蜃、賑」 `form-zhen-family`、「鴆、忱、枕、眈、耽」 `form-zhen-poison`、「嗔、瞋、縝、慎、顛」 `form-zhen-true`、〈鄭伯克段于鄢〉難字 `form-zhengbo-read`、「桎、窒、姪、輊」 `form-zhi-family`、「識」的兩種讀音 `form-zhi-record`、「知」讀作「智」 `form-zhi-wisdom`、「中」的兩種讀音 `form-zhong-hit`、「屬」讀作「囑、矚、接連」 `form-zhu-entrust`、「侏、茱、誅、殊、姝、銖」 `form-zhu-family`、「傳」的兩種讀音 `form-zhuan-biography`、「著」的五種讀音 `form-zhuo-attach`、「灼、酌、妁、芍」 `form-zhuo-family`、〈燭之武退秦師〉難字 `form-zhuzhiwu-read`

### 虛詞與一字多義（149）

而 `word-1-er`、夫 `word-1-fu`、何 `word-1-he`、何以 `word-1-heyi`、乎 `word-1-hu`、可以 `word-1-keyi`、莫 `word-1-mo`、乃 `word-1-nai`、其 `word-1-qi`、且 `word-1-qie`、若 `word-1-ruo`、孰 `word-1-shu`、所 `word-1-suo`、所以 `word-1-suoyi`、為 `word-1-wei`、也 `word-1-ye`、以 `word-1-yi`、矣 `word-1-yi3`、因 `word-1-yin`、以為 `word-1-yiwei`、於 `word-1-yu`、與 `word-1-yu3`、於是 `word-1-yushi`、哉 `word-1-zai`、則 `word-1-ze`、者 `word-1-zhe`、之 `word-1-zhi`、諸 `word-1-zhu`、愛 `word-2-ai4`、安 `word-2-an1`、拜 `word-2-bai4`、薄 `word-2-bao2`、報 `word-2-bao4`、備 `word-2-bei4`、本 `word-2-ben3`、鄙 `word-2-bi3`、比 `word-2-bi3b`、兵 `word-2-bing1`、病 `word-2-bing4`、察 `word-2-cha2`、長 `word-2-chang2`、常 `word-2-chang2b`、朝 `word-2-chao2`、稱 `word-2-cheng1`、誠 `word-2-cheng2`、乘 `word-2-cheng2b`、除 `word-2-chu2`、處 `word-2-chu3`、辭 `word-2-ci2`、次 `word-2-ci4`、從 `word-2-cong2`、殆 `word-2-dai4`、當 `word-2-dang1`、道 `word-2-dao4`、得 `word-2-de2`、度 `word-2-du4`、發 `word-2-fa1`、方 `word-2-fang1`、服 `word-2-fu2`、負 `word-2-fu4`、更 `word-2-geng4`、孤 `word-2-gu1`、固 `word-2-gu4`、顧 `word-2-gu4b`、歸 `word-2-gui1`、國 `word-2-guo2`、過 `word-2-guo4`、害 `word-2-hai4`、好 `word-2-hao4`、恨 `word-2-hen4`、懷 `word-2-huai2`、患 `word-2-huan4`、會 `word-2-hui4`、疾 `word-2-ji2`、及 `word-2-ji2b`、極 `word-2-ji2c`、計 `word-2-ji4`、濟 `word-2-ji4b`、加 `word-2-jia1`、假 `word-2-jia3`、間 `word-2-jian4`、見 `word-2-jian4b`、教 `word-2-jiao4`、節 `word-2-jie2`、解 `word-2-jie3`、經 `word-2-jing1`、景 `word-2-jing3`、居 `word-2-ju1`、舉 `word-2-ju3`、具 `word-2-ju4`、絕 `word-2-jue2`、苦 `word-2-ku3`、類 `word-2-lei4`、理 `word-2-li3`、利 `word-2-li4`、憐 `word-2-lian2`、臨 `word-2-lin2`、名 `word-2-ming2`、明 `word-2-ming2b`、命 `word-2-ming4`、謀 `word-2-mou2`、難 `word-2-nan2`、內 `word-2-nei4`、平 `word-2-ping2`、期 `word-2-qi2`、奇 `word-2-qi2b`、遣 `word-2-qian3`、強 `word-2-qiang2`、親 `word-2-qin1`、輕 `word-2-qing1`、情 `word-2-qing2`、窮 `word-2-qiong2`、求 `word-2-qiu2`、曲 `word-2-qu1`、屈 `word-2-qu1b`、去 `word-2-qu4`、勸 `word-2-quan4`、卻 `word-2-que4`、任 `word-2-ren4`、善 `word-2-shan4`、少 `word-2-shao3`、涉 `word-2-she4`、舍 `word-2-she4b`、生 `word-2-sheng1`、勝 `word-2-sheng4`、師 `word-2-shi1`、施 `word-2-shi1b`、食 `word-2-shi2`、實 `word-2-shi2b`、使 `word-2-shi3`、識 `word-2-shi4`、市 `word-2-shi4b`、事 `word-2-shi4c`、勢 `word-2-shi4d`、適 `word-2-shi4e`、書 `word-2-shu1`、疏 `word-2-shu1b`、屬 `word-2-shu3`、數 `word-2-shu4`、率 `word-2-shuai4`、說 `word-2-shuo1`、私 `word-2-si1`、素 `word-2-su4`、聽 `word-2-ting1`、通 `word-2-tong1`、徒 `word-2-tu2`、亡 `word-2-wang2`、王 `word-2-wang2b`、焉 `word-yan`

### 文學史與文化常識（161）

唐宋八大家 `lore-1-ba-dajia`、白話文運動 `lore-1-baihua-yundong`、盛唐邊塞詩 `lore-1-biansai`、變文：唐代的講唱故事 `lore-1-bianwen`、筆記：隨手記下的學問 `lore-1-biji`、「傳奇」有兩個意思；南戲到崑曲 `lore-1-chuanqi-liangyi`、楚辭：南方的長篇抒情詩 `lore-1-chuci`、初唐詩壇：從華麗走向剛健 `lore-1-chutang`、詞的別名：長短句、詩餘、倚聲 `lore-1-ci-mingcheng`、詞牌和詞題 `lore-1-cipai-citi`、〈典論．論文〉：文學批評的早期名篇 `lore-1-dianlun`、《儒林外史》與譴責小說 `lore-1-fengci-qianze`、賦、比、興：三種寫法 `lore-1-fu-bi-xing`、賦的變化：古賦、俳賦、律賦、文賦 `lore-1-fu-sibian`、詩題裡的歌、行、吟、曲 `lore-1-gexing`、公安派與竟陵派 `lore-1-gongan-jingling`、〈古詩十九首〉：無名文人的五言詩 `lore-1-gushi-shijiushou`、古體詩和近體詩怎麼分 `lore-1-gutishi`、歐陽脩與宋代古文 `lore-1-guwen-song`、唐代古文運動 `lore-1-guwen-tang`、漢代政論：借歷史勸現在 `lore-1-handai-zhenglun`、漢賦：鋪排出來的大場面 `lore-1-hanfu`、韓愈、孟郊、賈島：求奇與苦吟 `lore-1-hanmeng`、《紅樓夢》怎麼讀 `lore-1-hongloumeng`、話本：說書人的底本 `lore-1-huaben`、花間詞與南唐詞 `lore-1-huajian-nantang`、建安文學：亂世裡的慷慨之音 `lore-1-jianan`、黃庭堅與江西詩派 `lore-1-jiangxi-shipai`、近體詩：句數、字數、押韻的規則 `lore-1-jintishi`、《聊齋志異》：用狐鬼寫人 `lore-1-liaozhai`、李白和杜甫：詩仙與詩史 `lore-1-lidu`、柳永的慢詞和蘇軾的「以詩為詞」 `lore-1-liuyong-sushi`、論、說、原、辨：四種說理文 `lore-1-lun-shuo-yuan-bian`、律詩的四聯和對仗 `lore-1-lvshi-silian`、銘和箴：短短的提醒 `lore-1-ming-zhen`、墓誌銘和祭文 `lore-1-muzhi-jiwen`、南北朝民歌：南方婉轉，北方豪邁 `lore-1-nanbei-minge`、南宋詩人：從江西詩派走出來 `lore-1-nansong-shi`、駢文：成雙成對的文章 `lore-1-pianwen`、明代擬古與唐宋派 `lore-1-qizi-nigu`、散曲：小令和套數 `lore-1-sanqu`、三言二拍：明代短篇白話小說 `lore-1-sanyan-erpai`、山水遊記：柳宗元怎麼寫風景 `lore-1-shanshui-youji`、謝靈運與山水詩 `lore-1-shanshuishi`、神話：古人怎麼解釋世界 `lore-1-shenhua`、《詩經》和《楚辭》：兩個源頭 `lore-1-shi-sao-bijiao`、詩話和詞話 `lore-1-shihua-cihua`、《史記》怎麼寫人 `lore-1-shiji-xieren`、風、雅、頌：《詩經》怎麼分類 `lore-1-shijing-fengyasong`、明代四大奇書 `lore-1-sidaqishu`、臺灣古典詩文 `lore-1-taiwan-gudian`、臺灣新文學與賴和 `lore-1-taiwan-xinwenxue`、唐代傳奇：有意寫小說 `lore-1-tang-chuanqi`、唐詩和宋詩有什麼不同 `lore-1-tangshi-songshi`、陶淵明與田園詩 `lore-1-tianyuanshi`、桐城派：清代古文的主流 `lore-1-tongcheng`、王維、孟浩然：盛唐山水田園詩 `lore-1-wangmeng`、晚明小品與張岱 `lore-1-wanming-xiaopin`、婉約與豪放 `lore-1-wanyue-haofang`、《文心雕龍》和《詩品》 `lore-1-wenxin-shipin`、《文選》和《玉臺新詠》 `lore-1-wenxuan`、先秦散文：記事的和說理的 `lore-1-xianqin-sanwen`、先秦寓言：故事後面有道理 `lore-1-xianqin-yuyan`、晚唐詩：李商隱與杜牧 `lore-1-xiaolidu`、小令、中調、長調；上片、下片 `lore-1-xiaoling-changdiao`、白居易、元稹與新樂府 `lore-1-xinyuefu`、永明體：開始講究平上去入 `lore-1-yongming`、詠史詩和懷古詩 `lore-1-yongshi-huaigu`、元雜劇怎麼組成 `lore-1-yuan-zaju`、元曲四大家和王實甫 `lore-1-yuanqu-sidajia`、樂府：從機關名稱到詩體名稱 `lore-1-yuefu`、同樣叫「序」：書序、贈序、宴集序 `lore-1-zengxu`、章回小說：為什麼有「回」 `lore-1-zhanghui`、戰後臺灣的詩社與鄉土文學 `lore-1-zhanhou-shishe`、竹林七賢與阮籍：不能直說的憂慮 `lore-1-zhengshi`、志怪小說：把怪事當真事記 `lore-1-zhiguai`、志人小說：《世說新語》 `lore-1-zhiren`、諸子怎麼說理：五種寫法 `lore-1-zhuzi-xiefa`、奏議：臣子寫給君王的文章 `lore-1-zouyi`、《左傳》的文章：敘事與辭令 `lore-1-zuozhuan`、布衣、黔首、白丁：老百姓的別名 `lore-2-baixing`、本紀、世家、列傳：太史公怎麼決定誰放哪裡 `lore-2-benji`、避諱：不能寫的字，就換一個 `lore-2-bihui`、兵家：最好的勝利是不必打仗 `lore-2-bingjia`、杜工部、柳柳州：一個人有好多稱呼 `lore-2-chengren`、重陽：兩個九為什麼吉利 `lore-2-chongyang`、春聯怎麼貼？上聯在右邊 `lore-2-chunlian`、寫一封讓人願意回的電子郵件 `lore-2-dianzixin`、太守、刺史、知州、知縣：地方官怎麼認 `lore-2-difang`、漢武帝、唐太宗、康熙：三種叫法 `lore-2-diwang`、端午：紀念屈原以外的來歷 `lore-2-duanwu`、「某啟」「康白」「頓首」：古人怎麼開頭 `lore-2-dunshou`、法家的三個字：法、術、勢 `lore-2-fajia`、紫、緋、綠、青：看衣服顏色認官位 `lore-2-fuse`、更、點、刻：晚上沒有鐘，怎麼報時 `lore-2-geng`、冠禮：戴上帽子，就要負起責任 `lore-2-guanli`、坐、跪、跽：古人的坐姿會說話 `lore-2-guizuo`、上巳、寒食、清明：春天的三個節日 `lore-2-hanshi`、公文「函」：主旨、說明、辦法 `lore-2-hanwen`、宜室宜家、弄璋弄瓦：從《詩經》來的祝福 `lore-2-hunyutici`、借據和收據：錢的事寫清楚 `lore-2-jieju`、二十四節氣的名字，分四類就好懂 `lore-2-jieqiming`、陛下、閣下、足下：為什麼都有「下」？ `lore-2-jingcheng`、古人怎麼寫「哪一年」：四種紀年法 `lore-2-jinian`、干支也能記日子：從朔日往後數 `lore-2-jiri`、九流十家：第十家為什麼沒算進去 `lore-2-jiuliu`、公侯伯子男：爵位不是官職 `lore-2-juewei`、老子：凡事反過來想 `lore-2-laozi`、類書和叢書：剪貼簿與套書 `lore-2-leishu`、吏戶禮兵刑工：六部各管什麼 `lore-2-liubu`、婚禮的六個步驟：六禮 `lore-2-liuli`、「六藝」有兩個意思：六種本領、六部經書 `lore-2-liuyi`、朱熹和王守仁：道理要往哪裡找 `lore-2-lixue`、性善與性惡：孟子、荀子其實都重視教育 `lore-2-mengxun`、孟、仲、季：一季三個月的排行 `lore-2-mengzhongji`、孟子的民本：百姓排第一，國君排最後 `lore-2-minben`、名家：為什麼有人說「白馬非馬」 `lore-2-mingjia`、墨家：愛不分親疏，也反對侵略 `lore-2-mojia`、伯仲叔季：名字裡的排行 `lore-2-paihang`、謙稱：說自己，要往低處說 `lore-2-qiancheng`、請柬上的客氣話是什麼意思？ `lore-2-qingjian`、大父、從父、堂兄、表兄：親戚怎麼分 `lore-2-qinshu`、孔子談「仁」：同一個字，每個學生聽到的不同 `lore-2-ren`、拜、除、遷、謫、致仕：官場動詞 `lore-2-renmian`、閏月：農曆怎麼不讓春節跑到夏天 `lore-2-runyue`、三公：秦漢朝廷的三隻腳 `lore-2-sangong`、三禮：誰在管、怎麼做、為什麼 `lore-2-sanli`、三省：一道命令要過三關 `lore-2-sansheng`、上元、中元、下元：三個十五 `lore-2-sanyuan`、夏曆、殷曆、周曆：正月不一定是同一個月 `lore-2-sanzheng`、春秋三傳：同一句話，三種讀法 `lore-2-sanzhuan`、《尚書》：看篇名就知道在說什麼 `lore-2-shangshu`、社日：讀懂「春社」和「社鼓」 `lore-2-sheri`、十二時辰的老名字：雞鳴、平旦、人定 `lore-2-shichen`、「死」有好多說法：崩、薨、卒、不祿 `lore-2-si`、前四史：《史記》和其他三本有什麼不同 `lore-2-sishi`、四書：為什麼是這四本 `lore-2-sishu`、唐代科舉：明經容易，進士難 `lore-2-tangkeju`、尊鑒、膝下、如晤：開頭用哪個？ `lore-2-tichengyu`、《資治通鑑》：把歷史當鏡子 `lore-2-tongjian`、五服：穿什麼喪服，就知道有多親 `lore-2-wufu`、從五經到十三經：儒家的必讀書怎麼變多 `lore-2-wujing`、五禮：婚禮不是「吉禮」 `lore-2-wuli`、五行：古人用五種東西排季節、方位和顏色 `lore-2-wuxing`、姓和氏，本來是兩回事 `lore-2-xingshi`、一封傳統書信有哪些零件？ `lore-2-xinlingjian`、童生、秀才、監生、貢生：還沒中舉的讀書人 `lore-2-xiucai`、從推薦到考試：古代怎麼選人當官 `lore-2-xuancai`、魏晉玄學與清談：讀老莊，也有人反對 `lore-2-xuanxue`、諫官和御史：一個勸皇帝，一個查百官 `lore-2-yanguan`、朋友有幾種？總角、忘年、莫逆、刎頸 `lore-2-youqing`、除夕到元旦：爆竹、屠蘇、桃符 `lore-2-yuanri`、《周易》：一條線、三條線、六條線 `lore-2-zhouyi`、莊子：換一把尺來量 `lore-2-zhuangzi`、抓周：古人怎麼替滿週歲的孩子過生日 `lore-2-zhuazhou`、祝壽詞：椿庭、萱堂、天保九如 `lore-2-zhushou`、經、傳、注、疏：一頁古書裡誰在說話 `lore-2-zhushu`、縱橫家：合縱聯合，連橫拆夥 `lore-2-zongheng`、左祖右社：看懂都城的方位 `lore-2-zongmiao`、座位有學問：東向、南面、虛左 `lore-2-zuoci`、史書的四種寫法 `lore-shishu-tili`

## 三、外部連結（33 筆）

| 代號 | 名稱 | 單位 | 網站 | 對方的授權 |
|---|---|---|---|---|
| `link-archives-teaching` | 檔案支援教學網 | 國家發展委員會檔案管理局 | art.archives.gov.tw | 創用CC 姓名標示 4.0 |
| `link-boch-heritage` | 國家文化資產網 | 文化部文化資產局 | nchdb.boch.gov.tw | 網站資料開放宣告（以官方宣告頁為準） |
| `link-cns11643` | 全字庫 | 數位發展部 | www.cns11643.gov.tw | 政府資料開放授權條款—第1版 |
| `link-cwa-climate` | 氣候月平均 | 交通部中央氣象署 | www.cwa.gov.tw | 政府資料開放授權條款—第1版 |
| `link-dgbas-stat` | 中華民國統計資訊網 | 行政院主計總處 | www.stat.gov.tw | 政府資料開放授權條款—第1版 |
| `link-memory-bank` | 國家文化記憶庫 | 國立臺灣歷史博物館 | tcmb.culture.tw | 每筆素材分別標示授權 |
| `link-moe-concised` | 國語辭典簡編本 | 教育部 | dict.concised.moe.edu.tw | 創用CC 姓名標示—禁止改作 3.0 臺灣 |
| `link-moe-hakka` | 臺灣客語辭典 | 教育部 | hakkadict.moe.edu.tw | 創用CC 姓名標示—禁止改作 3.0 臺灣 |
| `link-moe-idioms` | 成語典 | 教育部 | dict.idioms.moe.edu.tw | 創用CC 姓名標示—禁止改作 3.0 臺灣 |
| `link-moe-mini` | 國語小字典 | 教育部 | dict.mini.moe.edu.tw | 創用CC 姓名標示—禁止改作 3.0 臺灣 |
| `link-moe-pedia` | 教育百科 | 教育部 | pedia.cloud.edu.tw | 各筆資料授權不同，標示在詞條下方 |
| `link-moe-polyphone-table` | 國語一字多音審訂表 | 教育部 | language.moe.gov.tw | 檔案沒有另外標示授權 |
| `link-moe-punctuation` | 重訂標點符號手冊（修訂版） | 教育部 | language.moe.gov.tw | 創用CC 姓名標示—非商業性—禁止改作 2.5 台灣 |
| `link-moe-radicals` | 部首手冊 | 教育部 | language.moe.gov.tw | 版權所有，未開放轉載 |
| `link-moe-revised` | 重編國語辭典修訂本 | 教育部 | dict.revised.moe.edu.tw | 創用CC 姓名標示—禁止改作 3.0 臺灣 |
| `link-moe-strokes` | 國字標準字體筆順學習網 | 教育部 | stroke-order.learningweb.moe.edu.tw | 創用CC 姓名標示—非商業性—禁止改作 3.0 臺灣（筆順動畫、全筆順提示） |
| `link-moe-sutian` | 臺灣台語常用詞辭典 | 教育部 | sutian.moe.edu.tw | 創用CC 姓名標示—禁止改作 3.0 臺灣 |
| `link-moe-variants` | 異體字字典 | 教育部 | dict.variants.moe.edu.tw | 網站沒有標示開放授權 |
| `link-moj-laws` | 全國法規資料庫 | 法務部 | law.moj.gov.tw | 政府資料開放授權條款—第1版 |
| `link-naer-terms` | 樂詞網 | 國家教育研究院 | terms.naer.edu.tw | 政府網站資料開放宣告 |
| `link-naer-word-variants` | 異形詞辨析手冊 | 國家教育研究院 | teric.naer.edu.tw | 著作權屬國家教育研究院，未開放轉載 |
| `link-ncl-taiwan-ebook` | 臺灣華文電子書庫 | 國家圖書館 | taiwanebook.ncl.edu.tw | 僅供網路瀏覽，禁止轉載 |
| `link-ncl-taiwan-memory` | 臺灣記憶 | 國家圖書館 | tm.ncl.edu.tw | 依國家圖書館數位資源授權規範，使用圖像要申請 |
| `link-nmns-reading` | 博學多文 | 國立自然科學博物館 | epub.nmns.edu.tw | 依各篇文末標示；示範文章為創用CC 姓名標示—非商業性—禁止改作 4.0 國際 |
| `link-nmth-terms` | 臺灣史常見疑義用詞釋義表 | 國立臺灣歷史博物館 | collections.nmth.gov.tw | 網站著作權所有，附件未另外標示授權 |
| `link-nmtl-virtual` | 臺灣文學虛擬博物館．作家平台 | 國立臺灣文學館 | tlvm.nmtl.gov.tw | 作品由權利人授權網站使用 |
| `link-owid-charts` | 用數據看世界（Our World in Data） | Our World in Data 研究團隊 | ourworldindata.org | 創用CC 姓名標示 4.0（自製圖表與文章） |
| `link-scitech-vista` | 科技大觀園 | 國家科學及技術委員會 | scitechvista.nat.gov.tw | 網站著作權所有，合理使用須註明出處 |
| `link-tipo-copyright` | 著作權主題網 | 經濟部智慧財產局 | www.tipo.gov.tw | 政府資料開放授權條款—第1版 |
| `link-wikisource` | 維基文庫（中文） | 維基文庫志願者社群 | zh.wikisource.org | 古籍原文屬公有領域；頁面整理採創用CC 姓名標示—相同方式分享 |
| `link-wikisource-jingdian` | 經典常談（維基文庫） | 維基文庫志願者社群 | zh.wikisource.org | 作品原文屬公有領域；頁面整理採創用CC 姓名標示—相同方式分享 |
| `link-wikisource-laihe` | 賴和作品集（維基文庫） | 維基文庫志願者社群 | zh.wikisource.org | 作品原文屬公有領域；頁面整理採創用CC 姓名標示—相同方式分享 |
| `link-wikisource-xuzhimo` | 徐志摩作品集（維基文庫） | 維基文庫志願者社群 | zh.wikisource.org | 作品原文屬公有領域；頁面整理採創用CC 姓名標示—相同方式分享 |
