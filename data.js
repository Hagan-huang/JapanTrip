// =============================================
//  網站的固定資料：航班、住宿、清單、圖片
//  每天的行程不在這裡，在 Google 試算表的「每日」「行程」兩個分頁
// =============================================

window.TRIP = {
  title: "京都・大阪 9 天 8 夜",
  cover: { title: "京都・大阪", sub: "九天八夜" },   // 封面的直書標題
  range: "2027.1.13 – 1.21",
  departAt: "2027-01-13T01:55:00+08:00",
  updated: "2026-12-22",

  // 共用帳本：Google Apps Script 部署後的網址（設定步驟見 README）
  SHEET_URL: "https://script.google.com/macros/s/AKfycbwOpjTe9wPVYV4QP1Sl7c1Rf0TN4n66Gn96t36PQorv4yIU3pHELckhgYSiupUTiuOdvA/exec",

  // 每天的水墨畫。src 是手機用的近景（4:3），wide 是電腦用的橫幅（可以不填，會用 src）
  // pos 是要對準的位置（主體偏左右時才填）；某天沒有圖，就自動顯示 art.js 的金色線稿
  // 封面不在這裡：直接換掉 images/cover.jpg（手機）和 images/cover-w.webp（電腦）
  DAY_IMAGES: {
    "1/13": { src: "images/days/0113.webp", wide: "images/days/0113-w.webp" },
    "1/14": { src: "images/days/0114.webp", wide: "images/days/0114-w.webp" },
    "1/15": { src: "images/days/0115.webp", wide: "images/days/0115-w.webp" },
    "1/16": { src: "images/days/0116.webp", wide: "images/days/0116-w.webp" },
    "1/17": { src: "images/days/0117.webp", wide: "images/days/0117-w.webp" },
    "1/18": { src: "images/days/0118.webp", wide: "images/days/0118-w.webp" },
    "1/19": { src: "images/days/0119.webp", wide: "images/days/0119-w.webp" },
    "1/20": { src: "images/days/0120.webp", wide: "images/days/0120-w.webp" },
    "1/21": { src: "images/days/0121.webp", wide: "images/days/0121-w.webp" }
  },
  // 航班、準備、記帳的頁首用哪一天的畫
  PAGE_IMAGES: { flights: "1/21", prep: "1/14", money: "1/19" },

  // 行程修改：網站會自動把這些列寫進試算表（每個 id 只寫一次，會整天取代）
  ITIN_PATCHES: [],

  // 組別：行程頁可以切換「看誰的行程」，每組只看到自己的安排
  groups: [
    { id: "kyoto", name: "京都組", desc: "我們 3 人＋1/14 會合 1 人", arrive: 0 },
    { id: "osk15", name: "1/15 大阪組", desc: "IT212・2 人", arrive: 2 },
    { id: "osk16", name: "1/16 大阪組", desc: "IT210・2 人", arrive: 3 }
  ],

  // 機場：lat/lon 用來畫航線地圖；tz 是時區（台灣 +8，韓國、日本 +9）
  airports: {
    TPE: { name: "桃園", lat: 25.08, lon: 121.23, tz: 8 },
    KHH: { name: "高雄", lat: 22.58, lon: 120.35, tz: 8 },
    TAE: { name: "大邱", lat: 35.90, lon: 128.66, tz: 9 },
    KIX: { name: "關西", lat: 34.43, lon: 135.24, tz: 9 }
  },

  // 去程依出發日期分頁；回程只有一筆
  flightDates: ["1/13", "1/14", "1/15", "1/16"],
  flights: [
    { id: "f13", pax: 3, date: "1/13", g: "kyoto", who: "我們 3 人",
      note: "大邱要入境：領行李、重新託運（轉機 2h40m）",
      legs: [
        { no: "TW664", airline: "德威航空", from: "TPE", fromT: "T1", to: "TAE", dep: "2027-01-13T01:55+08:00", arr: "2027-01-13T05:20+09:00" },
        { no: "TW509", airline: "德威航空", from: "TAE", to: "KIX", toT: "T1", dep: "2027-01-13T08:00+09:00", arr: "2027-01-13T09:30+09:00" }
      ] },
    { id: "f14", pax: 1, date: "1/14", g: "kyoto", who: "京都會合 1 人", note: "約 21:30 到京都站",
      legs: [ { no: "CI176", airline: "中華航空", from: "KHH", to: "KIX", toT: "T1", dep: "2027-01-14T15:25+08:00", arr: "2027-01-14T19:10+09:00" } ] },
    { id: "f15", pax: 2, date: "1/15", g: "osk15", who: "大阪會合 2 人", note: "",
      legs: [ { no: "IT212", airline: "台灣虎航", from: "TPE", fromT: "T1", to: "KIX", toT: "T1", dep: "2027-01-15T14:40+08:00", arr: "2027-01-15T17:55+09:00" } ] },
    { id: "f16", pax: 2, date: "1/16", g: "osk16", who: "大阪會合 2 人", note: "",
      legs: [ { no: "IT210", airline: "台灣虎航", from: "TPE", fromT: "T1", to: "KIX", toT: "T1", dep: "2027-01-16T07:00+08:00", arr: "2027-01-16T10:25+09:00" } ] },
    { id: "ret", ret: true, pax: 8, date: "1/21", who: "回程・全員", note: "捷星廉航：最晚 12:55 到機場",
      legs: [ { no: "GK055", airline: "捷星日本", from: "KIX", fromT: "T1", to: "TPE", toT: "T1", dep: "2027-01-21T14:55+09:00", arr: "2027-01-21T17:15+08:00" } ] }
  ],

  // 每天固定的設定。標題、住宿、行程內容都在試算表，這裡平常不用動
  // g：這天預設是哪一組的（沒填＝全部）；wx：看哪個城市的天氣（kyoto、osaka、nara）
  // icon：畫載入失敗時用的線稿；alt：某一組這天的標題、住宿、人數不一樣時填
  days: [
    { date: "1/13", dow: "三", wx: "kyoto", icon: "plane", g: ["kyoto"] },
    { date: "1/14", dow: "四", wx: "kyoto", icon: "torii", g: ["kyoto"] },
    { date: "1/15", dow: "五", wx: "kyoto", icon: "torii2", g: ["kyoto"],
      alt: { osk15: { title: "抵達關西 → 京都", stay: "京都麗嘉皇家酒店", people: "2 人" } } },
    { date: "1/16", dow: "六", wx: "kyoto", icon: "boat",
      alt: { osk15: { title: "保津川遊船 → 搬去大阪", people: "6 人 → 全員" }, osk16: { title: "抵達大阪 → 全員會合", people: "2 人 → 全員", wx: "osaka" } } },
    { date: "1/17", dow: "日", wx: "kyoto", icon: "fox" },
    { date: "1/18", dow: "一", wx: "nara", icon: "deer" },
    { date: "1/19", dow: "二", wx: "osaka", icon: "ninja" },
    { date: "1/20", dow: "三", wx: "osaka", icon: "fall" },
    { date: "1/21", dow: "四", wx: "osaka", icon: "plane2" }
  ],

  todo: [
    { id: "keta", text: "韓國 K-ETA 不用辦：台灣人免申請已延長到 2027/12/31（外交部公告）" },
    { id: "earrival", text: "1/10 起填韓國電子入境卡（我們 3 人；免費，只認 e-arrivalcard.go.kr。官網維修到 1/6，出發前還不能用就填紙本）" },
    { id: "transfer", text: "確認大邱轉機：兩段分開買，延誤有沒有保障" },
    { id: "vjw", text: "填 Visit Japan Web（入境日本）" },
    { id: "haruka", text: "搭 HARUKA 的人：出發前先買優惠單程票 ¥2,700（日本境內不賣，一本護照一張；JR 西日本官網、KKday、Klook）" },
    { id: "shugakuin", text: "申請 1/14 15:00 修學院離宮：代表人本人線上申請，台灣時間 1/11 22:59 截止；3 人當天都要帶護照" },
    { id: "hozu", text: "預約 1/16 10:00 保津川遊船 6 人（前一天 23:59 前可免費取消；今年冬天是開放式的船，要穿暖）" },
    { id: "ninja", text: "預約 1/19 忍者體驗" },
    { id: "dinner", text: "訂 1/16 晚上 8 人晚餐" },
    { id: "firsttrain", text: "查 1/17 週日首班車時刻" },
    { id: "student", text: "帶學生證（EN HOTEL 入住要出示）" },
    { id: "checkin", text: "GK055 網路報到" },
    { id: "taxrefund", text: "日本 11/1 起退稅新制：買東西先付含稅價，1/21 在機場安檢前給海關看商品才退稅；退稅品先別拆、別託運，當天提早到機場" },
    { id: "safetyapp", text: "手機裝 Safety tips（日本觀光局官方 App，地震、海嘯警報有中文推播）" },
    { id: "sos", text: "在主頁「工具 → 緊急求助」填好旅平險、信用卡掛失電話" }
  ],
  // 已經在用網站的人，清單存在自己手機；這裡列的項目會補進去一次（刪掉後不會再出現）
  // edit：已經有的同一項改成新的文字（同一項要再改一次，就換一個新的 once）；top：有期限的，補在最上面
  // old：2026-11 就發過的，大家都有了
  LIST_ADDS: [
    { id: "taxrefund", list: "todo", old: true }, { id: "safetyapp", list: "todo", old: true }, { id: "sos", list: "todo", old: true },
    { id: "keihan", list: "shopping", edit: true, once: "keihan-2026-11", old: true },
    // 2026-12：對照預約清單更新
    { id: "shugakuin", list: "todo", top: true }, { id: "haruka", list: "todo", top: true },
    { id: "keta", list: "todo", edit: true, once: "keta-2026-12" }, { id: "earrival", list: "todo", edit: true, once: "earrival-2026-12" },
    { id: "hozu", list: "todo", edit: true, once: "hozu-2026-12" }, { id: "sos", list: "todo", edit: true, once: "sos-2026-12" },
    { id: "icoca", list: "shopping", edit: true, once: "icoca-2026-12" }, { id: "shoes", list: "shopping", edit: true, once: "shoes-2026-12" }
  ],

  shopping: [
    { id: "icoca", text: "ICOCA（關西機場 JR 售票機，或加進 Apple 錢包）" },
    { id: "keihan", text: "京阪 大阪・京都1日乗車券 ¥1,650（1/17 用，スルッとQRtto 先買，一次最多 4 張）" },
    { id: "yen", text: "日圓現金（屋台、錢湯常只收現金）" },
    { id: "esim", text: "日本網卡或 eSIM" },
    { id: "shoes", text: "防滑的鞋（鞍馬、貴船可能積雪）" }
  ],

  // 給司機看的目的地（住宿以外）
  taxi: [
    { label: "關西機場 第 1 航廈", name: "関西国際空港 第1ターミナル", zip: "〒549-0001", addr: "大阪府泉南郡田尻町泉州空港中1", note: "国際線の出発ロビー（4階）までお願いします" }
  ],

  stays: [
    // nights：住哪幾晚（主頁「回住宿」會照今天日期挑）；g：只給某組住，沒填＝所有組
    { name: "EN HOTEL Kyoto", date: "1/13 – 1/16", nights: ["1/13", "1/14", "1/15"], g: ["kyoto"], addr: "京都市下京區西洞院通四条下ル妙伝寺町 698", station: "烏丸線「四條」、阪急「烏丸」走路約 6 分", time: "15:00 入住／10:00 退房，可寄放行李", extra: "入住要出示學生證", map: "EN HOTEL Kyoto",
      ja: { name: "EN HOTEL Kyoto（エン ホテル 京都）", zip: "〒600-8472", addr: "京都府京都市下京区西洞院通四条南入ル妙伝寺町698", note: "四条西洞院のバス停の近くです", tel: "" } },
    { name: "京都麗嘉皇家酒店（1/15 大阪組）", date: "1/15 – 1/16", nights: ["1/15"], g: ["osk15"], addr: "京都市下京區東堀川通塩小路下ル松明町 1", station: "JR 京都站中央口走路約 7 分；八条口有免費接駁車（約每 20 分一班，京都站發 9:10–19:10）", time: "14:00 入住／11:00 退房", extra: "", map: "リーガロイヤルホテル京都",
      ja: { name: "リーガロイヤルホテル京都", zip: "〒600-8237", addr: "京都府京都市下京区東堀川通塩小路下ル松明町1番地", note: "京都駅から歩いて7分ほどです", tel: "075-341-1121" } },
    { name: "大阪 九条南", date: "1/16 – 1/21", nights: ["1/16", "1/17", "1/18", "1/19", "1/20"], addr: "大阪市西區九条南 1-5-2", station: "阪神「ドーム前」「九條」走路 3–4 分；長堀鶴見綠地線「ドーム前千代崎」約 5 分", time: "入住時間待確認", extra: "", map: "大阪市西区九条南1-5-2",
      ja: { name: "宿泊先（民泊）", zip: "〒550-0025", addr: "大阪府大阪市西区九条南1丁目5-2", note: "京セラドーム大阪の北側です", tel: "" } }
  ]
};
