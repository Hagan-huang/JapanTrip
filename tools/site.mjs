// 網站維護小工具（電腦要先裝 Node.js；在專案資料夾裡執行）
//   node tools/site.mjs sync      從試算表抓最新行程，更新 itin.js（第一次打開、沒網路時用的快照），補上標題字型少的字
//   node tools/site.mjs check     上線前檢查：檔案、版本號、行程格式、沒有價格的項目、流量
//   node tools/site.mjs release   換新版本號，大家的手機才會拿到新檔案（上線前最後一步）
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");
const write = (f, s) => writeFileSync(join(ROOT, f), s);
// data.js、prices.js、itin.js 都是「window.某某 = {...}」，借一個假的 window 讀出來
const load = f => { const w = {}; new Function("window", read(f))(w); return w; };
const now = new Date(), pad = n => String(n).padStart(2, "0");
const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const T = load("data.js").TRIP;

async function fetchItin() {
  const r = await fetch(`${T.SHEET_URL}?action=itin`, { signal: AbortSignal.timeout(30000) });
  const d = await r.json();
  if (!d.ok || !d.items?.length) throw new Error("試算表沒有回傳行程");
  return { days: d.days, items: d.items };
}

// 標題字型只下載 index.html 裡 text= 列出來的字（英文、數字、標點全部都有）。網站用標題字型寫、卻沒列進去的有哪些：程式和網頁裡的標題，還有資料裡的行程、組別、住宿、航班、機場、計程車、畫名、票券、路線圖上的地名
const TEXT = /(Cactus\+Classical\+Serif&amp;text=)([^&"]*)/;
function lackChars(itin) {
  const h = read("index.html"), have = [...h.matchAll(/&amp;text=([^&"]*)/g)].map(m => decodeURIComponent(m[1])).join(""), G = load("geo.js").GEO, of = (list, k) => Object.values(list).map(x => x[k]);
  const heads = [...(h + read("app.js")).matchAll(/<(h[1-4])\b[^>]*>(.*?)<\/\1>|sheetHead\((".*?")/g)].map(m => (m[2] || m[3] || "").replace(/<small>.*?<\/small>|<[^>]*>/g, "").replace(/\$\{[^"`]*?\}/g, ""));
  const used = [heads, T.title, Object.values(T.cover), of(itin.days, "title"), of(itin.items, "text"), of(T.groups, "name"), of(T.stays, "name"), of(T.flights, "who"), of(T.airports, "name"), of(T.taxi, "label"), of(T.PRINTS, "title").map(x => x.split("　").pop()), of(load("prices.js").PRICES.passes, "name"), [G.places, G.hills, G.rivers].map(L => of(L, 0))].flat(9).join("");
  return [...new Set(used)].filter(c => c > "\x7f" && /[\p{L}\p{N}\p{P}\p{Sc}]/u.test(c) && !have.includes(c)).sort().join("");
}

async function sync() {
  const d = await fetchItin();
  const rows = a => a.map(x => "    " + JSON.stringify(x)).join(",\n");
  write("itin.js", `// 自動產生，不要手動改。${today} 從 Google 試算表抓的行程快照：
// 第一次打開網站、還沒連上試算表（或沒網路）時先用這份。更新：node tools/site.mjs sync
window.ITIN_SNAPSHOT = {
  ok: true,
  days: [
${rows(d.days)}
  ],
  items: [
${rows(d.items)}
  ]
};
`);
  console.log(`itin.js 已更新：${d.days.length} 天、${d.items.length} 個行程`);
  const lack = lackChars(d);
  if (lack) { write("index.html", read("index.html").replace(TEXT, (_, a, b) => a + encodeURIComponent([...decodeURIComponent(b) + lack].sort().join("")))); console.log(`標題字型補上 ${lack.length} 個字：${lack}`); }
}

async function check() {
  const bad = [], note = [];
  // 1 版本號：index.html 和 sw.js 裡的每一個都要一樣
  const vers = new Set([...(read("index.html") + read("sw.js")).matchAll(/(?:\?v=|APP_VER="v|kt-v)(\d{10})/g)].map(m => m[1]));
  if (vers.size !== 1) bad.push(`版本號不一致：${[...vers].join("、")}（執行 release 會全部換成同一個）`);
  // 2 檔案都在
  const refs = [...read("index.html").matchAll(/(?:src|href|srcset)="([^":]+?)(?:\?v=\d+)?"/g), ...read("sw.js").matchAll(/"\.\/([^"?]+)(?:\?v=\d+)?"/g)].map(m => m[1]).filter(f => !/^#|\$\{/.test(f));
  const imgs = Object.keys(T.PRINTS || {}).flatMap(k => [`images/prints/${k}.webp`, `images/prints/${k}-f.webp`]);
  for (const f of new Set([...refs, ...imgs])) if (!existsSync(join(ROOT, f))) bad.push(`找不到檔案：${f}`);
  for (const [k, p] of Object.entries({ ...T.DAY_PRINTS, ...T.PAGE_PRINTS })) if (!T.PRINTS[p]) bad.push(`${k} 用到的畫「${p}」不在 PRINTS`);
  for (const d of T.days) if (!T.DAY_PRINTS[d.date]) note.push(`${d.date} 沒有畫`);
  // 每張用到的畫都要有天色、紙色和往旁邊延伸的天空
  const color = c => /^#[\da-f]{6}$/.test(c || "");
  for (const p of new Set(Object.values({ ...T.DAY_PRINTS, ...T.PAGE_PRINTS }))) {
    if (!color(T.TONES?.[p]?.[0]) || !color(T.TONES?.[p]?.[1])) bad.push(`TONES 沒有「${p}」的顏色`);
    if (!existsSync(join(ROOT, `images/sky/${p}.webp`))) bad.push(`沒有天空圖 images/sky/${p}.webp（執行 python tools/sky.py ${p}）`);
  }
  // 3 航班：時間順序、每組第一天要跟航班同一天
  for (const f of T.flights) {
    f.legs.forEach((l, i) => { if (new Date(l.arr) <= new Date(l.dep) || (i && new Date(l.dep) <= new Date(f.legs[i - 1].arr))) bad.push(`航班 ${l.no} 的時間順序不對`); });
  }
  for (const g of T.groups) if (!T.flights.some(f => f.g === g.id && f.date === T.days[g.arrive]?.date)) bad.push(`「${g.name}」的 arrive 跟航班日期對不起來`);
  // 4 行程：先看試算表最新的，抓不到就看快照
  const snap = load("itin.js").ITIN_SNAPSHOT; let itin = snap;
  try {
    itin = await fetchItin();
    if (JSON.stringify([itin.days, itin.items]) !== JSON.stringify([snap.days, snap.items])) note.push("試算表比 itin.js 新，執行 sync 更新快照");
  } catch (e) { note.push(`連不上試算表，改檢查快照（${e.message}）`); }
  const dates = new Set(T.days.map(d => d.date)), names = T.groups.map(g => g.name.replace(/\s/g, "")), seen = new Set();
  const rules = load("prices.js").PRICES, onMap = load("geo.js").GEO.places.flatMap(p => p[3].split("|"));
  for (const r of itin.items) {
    const at = `${r.date} ${r.t} ${r.text}`;
    if (!dates.has(String(r.date).trim())) bad.push(`日期不在旅程裡：${at}`);
    if (!["交通", "景點", "吃", "提醒"].includes(String(r.type).trim())) bad.push(`類型「${r.type}」認不得：${at}`);
    if (!/^(\d{1,2}:\d{2}|早上|上午|中午|下午|傍晚|晚上|—)$/.test(String(r.t).trim())) bad.push(`時間格式認不得：${at}`);
    for (const g of String(r.g || "").split(/[、,，;；]+/).filter(Boolean)) if (!names.includes(g.replace(/\s/g, ""))) bad.push(`組別「${g}」認不得：${at}`);
    const key = [r.date, r.t, r.text, r.g].join("|"); if (seen.has(key)) note.push(`重複的行程：${at}`); seen.add(key);
    if (r.type === "交通" && !["飛機", "步行"].includes(r.mode) && !rules.rules.some(p => p.has.every(h => r.text.includes(h)) && (!p.mode || p.mode === r.mode))) note.push(`沒有價格：${at}`);
    if (["景點", "吃"].includes(r.type) && r.map && !/入住/.test(r.text) && !onMap.some(w => r.text.includes(w))) note.push(`路線圖上沒有：${at}（要標就在 geo.js 的 places 補一行）`);
  }
  const lack = lackChars(itin); if (lack) note.push(`標題字型少了「${lack}」（執行 sync 會補上；不補的話，網站打開時會自己多下載一次）`);
  for (const d of dates) if (!itin.items.some(r => r.date === d)) bad.push(`${d} 沒有任何行程`);
  // 5 太久沒更新的資料
  const age = Math.floor((now - new Date(rules.checked)) / 864e5); if (age > 45) note.push(`票價是 ${age} 天前查的（${rules.checked}）`);

  // 6 流量：在國外用的是漫遊網路，檔案不要越改越大。文字檔照壓縮後算，標題字型一個字大約 0.18 KB。
  // index.html 離線程式會再抓一次，行程會從試算表再讀一次，所以各算兩次。封面直的、橫的畫面各用一張，兩種都要算
  const kb = f => { const b = readFileSync(join(ROOT, f)); return (/\.(webp|png)$/.test(f) ? b : gzipSync(b)).length / 1024; };
  const base = [...[...read("sw.js").matchAll(/"\.\/([^"?]+)(?:\?v=\d+)?"/g)].map(m => m[1]), "index.html", "itin.js", "sw.js", "images/icon-48.png", "images/icon-192.png"].reduce((a, f) => a + kb(f), decodeURIComponent(read("index.html").match(TEXT)[2]).length * .18);
  const [tall, wide] = ["yodo", "yodo-f"].map(k => Math.round(base + kb(`images/prints/${k}.webp`)));
  if (Math.max(tall, wide) > 500) note.push(`第一次打開要下載 ${Math.max(tall, wide)} KB（${tall > wide ? "直" : "橫"}的畫面），超過 500 KB 了`);
  for (const k of Object.keys(T.PRINTS)) if (kb(`images/prints/${k}.webp`) > 130) note.push(`images/prints/${k}.webp 超過 130 KB，壓小一點`);
  console.log(`流量  第一次打開大約 ${tall} KB（橫的畫面 ${wide} KB），之後每次打開只檢查有沒有新版`);

  note.forEach(x => console.log("提醒  " + x)); bad.forEach(x => console.log("錯誤  " + x));
  console.log(bad.length ? `\n有 ${bad.length} 個錯誤要先修` : `\n檢查完成，沒有錯誤${note.length ? `（${note.length} 個提醒）` : ""}`);
  if (bad.length) process.exitCode = 1;
}

function release() {
  const old = read("index.html").match(/APP_VER="v(\d{10})"/)[1], day = today.replace(/-/g, "");
  const next = day + pad(old.startsWith(day) ? +old.slice(8) + 1 : 1);
  for (const f of ["index.html", "sw.js"]) write(f, read(f).replace(/(\?v=|APP_VER="v|kt-v)\d{10}/g, `$1${next}`));
  write("data.js", read("data.js").replace(/(\n  updated: ")[\d-]+"/, `$1${today}"`));
  console.log(`版本號 ${old} → ${next}`);
}

const run = { sync, check, release }[process.argv[2]];
if (run) await run(); else console.log("用法：node tools/site.mjs sync｜check｜release");
