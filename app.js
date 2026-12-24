(() => {
"use strict";
const T = window.TRIP;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// 一段一段寫（.bit）：放不下就整段換行，數字不會被拆成兩半
const chunks = (...a) => a.filter(Boolean).map(x => `<span class="bit">${x}</span>`).join("");
/* =========================================================
   存在手機裡的東西
   ========================================================= */
const SYNC_KEYS = ["personal", "lists", "checks", "rate", "budget", "group"]; // 跟著帳號走的，登入後存到 Google 試算表
const OWN_KEYS = [...SYNC_KEYS, "pending", "tix", "sosNote"];                 // 自己寫的、放的：沒有存進去要說一聲
const store = {
  raw(k) { try { return localStorage.getItem("kt_" + k); } catch { return null; } },
  get(k, d) { try { const v = this.raw(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  // 存進去了回傳 true
  set(k, v) {
    const s = JSON.stringify(v); let ok = true;
    try { localStorage.setItem("kt_" + k, s); if (k in this.was) this.was[k] = s; }
    catch (e) { ok = false; if (OWN_KEYS.includes(k)) setTimeout(() => toast(e.name === "SecurityError" ? "這個瀏覽器不讓網站存東西，關掉就不見了" : "手機空間滿了，剛才的沒有存進去")); }
    if (!store._applying && SYNC_KEYS.includes(k) && window.__acctDirty) window.__acctDirty();
    return ok;
  },
  // 帳、清單、票券這些，讀進來以後就一直拿在手上用。這種用 load 讀，寫在 hold 裡面
  // was 記著每一樣最後的樣子。跟手機裡的不一樣，就是網站還開著另一份，那邊又存過了（catchUp）
  was: {},
  load(k, d) { this.was[k] = this.raw(k); return this.get(k, d); },
  newer() { return Object.keys(this.was).filter(k => { const v = this.raw(k); return v != null && v !== this.was[k]; }); }
};
// 打開時讀一次；另一份又存過的話，每一個都再讀一次
const HELD = [], hold = f => { HELD.push(f); f(); };

let toastTimer;
// act：[按鈕上的字, 按了要做的事]，例如刪掉以後可以復原
function toast(msg, act) {
  const t = $("#toast"); t.textContent = msg; t.classList.toggle("act", !!act);
  if (act) { const b = document.createElement("button"); b.type = "button"; b.textContent = act[0]; b.onclick = () => { t.classList.remove("show"); act[1](); }; t.append(b); }
  t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), act ? 8000 : Math.max(2200, String(msg).length * 80));
}
const mapUrl = q => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
// 刪除用的叉叉。其他地方都用字，不用圖示
const X = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 4l16 16M20 4 4 20"/></svg>`;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// 使用者是不是正在這一塊裡面打字
const typingIn = el => { const a = document.activeElement; return !!(el && a && a.matches("input:not([type=checkbox]),textarea,select") && el.contains(a)); };
// 內容有變才重畫；使用者正在裡面打字就先不動
function put(el, html) {
  if (!el || el._html === html || typingIn(el)) return false;
  el._html = html; el.innerHTML = html; return true;
}
// 「7 分」「約 2 小時」這種不要拆成兩行
const nb = s => esc(s).replace(/(\d) (?=[^\sA-Za-z\d])/g, "$1\u00a0").replace(/約 (?=\d)/g, "約\u00a0");
// 地名不要被切成兩半：只在箭頭、標點後面和括號前面換行（樣式是 .kw，一段真的太長還是會照常換行）
// 外文名字（Spa World）不拆開，太長的才在字和字之間換行；跟中文之間可以換行。只有一個字的（T1、JR）跟著旁邊的中文走，後面的時間（17:15）不算名字
// \u2060 是看不見的連接符號，讓「＋」「・」留在上一行的結尾，不要跑到下一行開頭
const NAME = /( ?)(\p{Script=Latin}[\p{Script=Latin}\d'’.-]*(?: (?!\d+:)[\p{Script=Latin}\d][\p{Script=Latin}\d'’.-]*)+)( ?)/gu;
const brk = s => `<span class="kw">${nb(s).replace(NAME, (_, a, n, z) => `${a && "\u0001"}${n.length < 16 ? n.replace(/ /g, "\u00a0") : n}${z && "\u0001"}`).replace(/ →/g, "\u00a0→").replace(/([^\x00-\x7f]) (?=[A-Za-z\d])|([A-Za-z\d]) (?=[^\x00-\x7f])/g, "$1$2\u00a0").replace(/(\S)([・＋])/g, "$1\u2060$2").replace(/([・→＋，、；：）」])(\s?)(?=[^・→＋，、；：）」\s])|(?=[（「])/g, "$1$2<wbr>").replace(/\u0001/g, " ")}</span>`;

/* =========================================================
   日期：旅行年份、台灣／日本時間、現在是旅行的哪個階段
   ========================================================= */
const YEAR = +T.departAt.slice(0, 4);
const jstNow = () => new Date(Date.now() + 9 * 36e5); // 用 getUTC* 讀出日本時間
const twDay = ms => Math.floor((ms + 8 * 36e5) / 864e5); // 台灣日曆上的第幾天
const isoOf = d => `${YEAR}-${d.date.split("/").map(n => n.padStart(2, "0")).join("-")}`;
// 國字的數字：21 → 二十一
const CN = "零一二三四五六七八九";
const cn = n => n < 10 ? CN[n] : n < 20 ? "十" + (n % 10 ? CN[n % 10] : "") : n < 100 ? CN[n / 10 | 0] + "十" + (n % 10 ? CN[n % 10] : "") : String(n);
const groupInfo = () => T.groups.find(g => g.id === group) || null; // 選「全部」時是 null
const firstDay = () => (groupInfo() || { arrive: 0 }).arrive;
// 自己搭的那班：有登記用登記的，沒有就用組別的班次
const myFlight = () => T.flights.find(f => f.id === flightOf()[M.me]) || T.flights.find(f => f.g === group && !f.ret) || T.flights[0];
// before：自己還沒起飛　idx：今天是第幾天（日本日期，不在旅程中是 -1）　after：回程已經降落
function tripState() {
  const jp = jstNow(), now = Date.now(), f = myFlight(), ret = T.flights.find(x => x.ret);
  const idx = jp.getUTCFullYear() === YEAR ? T.days.findIndex(d => d.date === `${jp.getUTCMonth() + 1}/${jp.getUTCDate()}`) : -1;
  const dep = Date.parse(f.legs[0].dep), before = now < dep;
  const after = !before && (idx < 0 || (ret && now > Date.parse(ret.legs[ret.legs.length - 1].arr)));
  // 清晨的班機要前一天晚上就出門
  const early = new Date(dep + 8 * 36e5).getUTCHours() < 5;
  return { idx, before, after, flight: f, days: twDay(dep) - twDay(now), early, first: firstDay() };
}
// 倒數／第幾天：封面和主頁共用
function stage(st) {
  if (st.before) return st.days > 1 ? [`還有<b>${cn(st.days)}</b>天`, "出發"] : [`<b>${st.days < 1 ? "今天" : st.early ? "今晚" : "明天"}</b>`, "出發"];
  return st.after ? ["旅程", "結束"] : [`第<b>${cn(st.idx + 1)}</b>天`];
}

/* =========================================================
   畫：每天一張浮世繪，畫的就是當天要去的地方（data.js 的 PRINTS）
   ========================================================= */
const PRINTS = T.PRINTS || {};
const printSrc = (k, full) => `images/prints/${k}${full ? "-f" : ""}.webp`;
const shortTitle = p => p.title.split("　").pop();
// 同一張圖疊兩層：k 是墨線，c 是顏色，載好以後從上往下染開（styles.css 的 suri）
// 每張一天只演一次，記在 inked（存在手機裡）；之後翻到就直接是完成的樣子，省電
const inkedOn = jstNow().toISOString().slice(0, 10);
const inked = new Set((x => x && x.on === inkedOn ? x.k : [])(store.get("inked", null)));
function plate(k) {
  const p = PRINTS[k]; if (!p) return "";
  const old = inked.has(k), img = c => `<img class="${c}" src="${printSrc(k)}" alt="" decoding="${old ? "sync" : "async"}">`;
  return `<figure class="plate${p.tall ? " tall" : ""}${old ? " lit done" : ""}"><button type="button" data-print="${esc(k)}" aria-label="${esc(p.by)}《${esc(shortTitle(p))}》，看整張畫和說明">${img("k")}${img("c")}</button><figcaption>${esc(p.by)}〈${esc(shortTitle(p))}〉</figcaption></figure>`;
}
// 載好才開始上色；動畫跑完就把墨線那層拿掉，捲動比較省力
document.addEventListener("load", e => {
  const i = e.target; if (i.tagName !== "IMG") return;
  i.classList.remove("gone"); if (i.matches(".plate .c")) i.closest(".plate").classList.add("lit");
}, true);
// 沒網路又沒存過的圖：收起來，看到的就是底下的紙，不會有破圖的符號。網路回來再載一次。有寫 alt 或自己會處理的（封面、整張畫、票券）不管
document.addEventListener("error", e => {
  const i = e.target; if (i.tagName !== "IMG" || i.alt || i.onerror) return;
  i.classList.add("gone"); const f = i.closest(".plate"); if (f) f.classList.remove("lit", "done");
}, true);
addEventListener("online", () => $$("img.gone").forEach(i => { i.src = i.src; }));
document.addEventListener("animationend", e => {
  if (e.animationName === "write") e.target.style.animation = "none";
  const f = e.animationName === "suri" && e.target.closest(".plate"); if (!f) return;
  f.classList.add("done"); inked.add($("[data-print]", f).dataset.print); store.set("inked", { on: inkedOn, k: [...inked] });
});
/* ---------- 頁面的顏色跟著畫走：天色給日期列，紙色給整頁，天空的圖給 .sky ---------- */
const TONES = T.TONES || {};
// 天色夠亮就用墨字，不夠亮用白字（相對亮度）
const isLight = h => [1, 3, 5].reduce((a, i, n) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return a + [.2126, .7152, .0722][n] * (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); }, 0) > .2;
const printOf = tab => tab === "days" ? (T.DAY_PRINTS || {})[T.days[curDay].date] : tab === "home" ? $("#hHero").dataset.d : (T.PAGE_PRINTS || {})[tab];
function setTone() {
  const pg = $(".app.on .page.on"), k = pg && printOf(pg.id), t = TONES[k]; if (!t) return;
  const root = document.documentElement.style;
  root.setProperty("--p-sky", t[0]); root.setProperty("--p-paper", t[1]); root.setProperty("--p-on", isLight(t[0]) ? "#0f151c" : "#fff");
  pg.style.setProperty("--img", `url("images/sky/${k}.webp")`);
  $('meta[name="theme-color"]').content = isDark() ? "#0a1420" : t[0];
}
/* ---------- 底色：紙色、夜色，或跟著手機的深色模式（index.html 開頭那一行也會看 kt_look，才不會先閃一下亮的） ---------- */
const LOOKS = { day: "紙色", night: "夜色", auto: "跟著手機" }, dim = matchMedia("(prefers-color-scheme: dark)");
const isDark = () => { const l = store.get("look", "day"); return l === "night" || (l === "auto" && dim.matches); };
function setLook() {
  document.documentElement.classList.toggle("dark", isDark()); setTone();
  put($("#look"), `<span>底色</span>${Object.entries(LOOKS).map(([k, t]) => { const on = k === store.get("look", "day"); return `<button data-look="${k}" class="${on ? "on" : ""}" aria-pressed="${on}">${t}</button>`; }).join("")}`);
}
if (dim.addEventListener) dim.addEventListener("change", setLook);
// 天空要跟畫一樣高才接得起來：量畫的高度；電腦版的畫停在日期列下面，也量日期列
const sizes = "ResizeObserver" in window ? new ResizeObserver(es => es.forEach(({ target: e }) => {
  if (!e.offsetHeight) return;
  if (e.id === "rail") document.documentElement.style.setProperty("--rail", e.offsetHeight + "px");
  else e.closest(".page").style.setProperty("--ph", e.offsetHeight + "px");
})) : { observe() {} };
const measure = root => { const b = $(".plate button", root); if (b) sizes.observe(b); };

// 直書標題：在「→ ＋ ・」的地方分欄，一欄比一欄低一點
function tate(s) {
  const ps = String(s ?? "").split(/\s*[・→＋+，、]\s*/).filter(Boolean), long = Math.max(1, ...ps.map(x => x.length));
  const size = ps.length > 3 || long > 9 ? "s" : ps.length > 2 || long > 6 ? "m" : ps.length < 2 && long < 5 ? "xl" : "l";
  return `<span class="tate ${size}" aria-hidden="true">${ps.map((x, i) => `<span style="--i:${i}">${esc(x).replace(/\d+/g, n => n.length < 3 ? `<i class="tcy">${n}</i>` : n)}</span>`).join("")}</span>`;
}

/* =========================================================
   封面
   ========================================================= */
function initHero() {
  const st = tripState(), t = $("#tTitle");
  t.setAttribute("aria-label", T.cover.title + T.cover.sub); t.innerHTML = tate(T.cover.title);
  $("#count").innerHTML = `${stage(st).join("")}<small>${esc(T.cover.sub)}</small>`;
  $("#tabbar .brand").textContent = T.cover.title;
}

/* =========================================================
   Flights
   ========================================================= */
const AP = T.airports;
// 用機場當地時間顯示
const localT = (iso, code) => { const d = new Date(iso); const u = new Date(d.getTime() + AP[code].tz * 36e5); return String(u.getUTCHours()).padStart(2, "0") + ":" + String(u.getUTCMinutes()).padStart(2, "0"); };
const durTxt = ms => { const m = Math.round(ms / 6e4); return `${Math.floor(m / 60)} 小時${m % 60 ? ` ${m % 60} 分` : ""}`; };
const apName = (c, t) => AP[c].name + (t ? " " + t : "");
const dowOf = date => (T.days.find(d => d.date === date) || {}).dow || "";
const legNos = (f, sep = "\u00a0→\u00a0") => f.legs.map(l => esc(l.no || l.airline)).join(sep);

// 一班飛機：印成時刻表的樣子
function flightCard(f, i) {
  const L = f.legs, a = L[0], z = L[L.length - 1];
  const via = L.slice(0, -1).map(l => AP[l.to].name).join("、");
  return `<article class="bp" data-f="${i}">
    <p class="bp-h"><b>${esc(f.date)} 週${esc(dowOf(f.date))}</b><span>${legNos(f)}</span></p>
    <div class="bp-r">
      <div><time>${localT(a.dep, a.from)}</time><span>${esc(apName(a.from, a.fromT))}</span></div>
      <div class="bp-mid"><span class="ln"></span><span>${durTxt(new Date(z.arr) - new Date(a.dep))}</span>${via ? `<span>經${esc(via)}</span>` : ""}</div>
      <div class="r"><time>${localT(z.arr, z.to)}</time><span>${esc(apName(z.to, z.toT))}</span></div>
    </div>
    ${f.note ? `<p class="bp-nt">${esc(f.note)}</p>` : ""}
    <div class="bp-s"><span>${paxCount(f)}</span><button class="btn txt bp-go">看飛行過程</button></div>
  </article>`;
}
let fTab = 0;
// 誰搭哪一班（存在 Google 試算表）
const flightOf = () => M.cache.flights || {};
// 這班有誰（回程＝所有人）
function paxNames(f) {
  const fm = flightOf(), members = M.cache.members || [];
  return { names: f.ret ? members : members.filter(n => fm[n] === f.id), want: f.pax };
}
// 票卡上只寫人數，名單在點開的飛行過程裡
function paxCount(f) {
  const { names, want } = paxNames(f);
  return !names.length ? `預計 <b>${want}</b> 人` : names.length > want ? `乘客 <b>${names.length}</b> 人` : `乘客 <b>${names.length}</b> / ${want}`; // 登記的比預計的多，就不寫「2 / 1」
}
function paxBlock(f) {
  const { names, want } = paxNames(f);
  if (!names.length) return `<div class="paxs">預計 ${want} 人，${Acct.logged() ? "還沒有人登記" : "登入後看得到名單"}</div>`;
  return `<div class="paxs"><span class="pl">乘客 ${names.length}${names.length > want ? " 人" : " / " + want}</span>${names.map(n => `<span class="pn${n === M.me ? " me" : ""}">${esc(n)}</span>`).join("")}</div>`;
}
// 登記搭哪班：登記好就收成一行，要改再點開；沒登入時只顯示一行提示
let pickOpen = false;
function renderPick() {
  const el = $("#fpick");
  if (typingIn(el)) return;
  if (!Acct.logged()) {
    el.innerHTML = pickOpen ? joinForm("登入後，就能登記你搭哪一班。") : `<button class="fmini" data-pickopen><span>登入後可以登記你搭哪一班</span><em>登入</em></button>`;
    return;
  }
  const mine = flightOf()[M.me], mf = T.flights.find(f => f.id === mine);
  if (mf && !pickOpen) {
    el.innerHTML = `<button class="fmini" data-pickopen><span>${esc(M.me)} 搭 <b>${esc(mf.date)} ${legNos(mf)}</b></span><em>更改</em></button>`;
    return;
  }
  el.innerHTML = `<div class="fpick">
    <h3>你搭哪一班？${mf ? `<button class="x" data-pickclose aria-label="收起">${X}</button>` : ""}</h3>
    <div class="chips">${T.flights.filter(f => !f.ret).map(f => `<button class="chip${mine === f.id ? " on" : ""}" data-pick="${f.id}">${esc(f.date)} ${legNos(f, "→")}</button>`).join("")}</div>
    <p class="hint">${mine ? "點別班可以更改。" : `點一下，就登記在「${esc(M.me)}」名下。`}回程大家都一樣，不用選。</p></div>`;
}
async function pickFlight(id) {
  const old = flightOf()[M.me];
  M.cache.flights = { ...flightOf(), [M.me]: id }; pickOpen = false; renderFlights();
  try {
    const r = await api.post({ action: "setFlight", name: M.me, flight: id, pin: Acct.pin });
    if (!r.ok) throw new Error(r.error === "unknown action" ? "要先更新 Apps Script 程式" : r.error || "登記失敗");
    store.set("cache", M.cache);
    // 順便把行程頁切到這班對應的組別
    const f = T.flights.find(x => x.id === id);
    if (f && f.g && f.g !== group) setGroup(f.g);
    toast("已登記 " + (f ? f.date + " " + f.legs.map(l => l.no || l.airline).join("→") : ""));
  } catch (e) { M.cache.flights = { ...flightOf(), [M.me]: old }; renderFlights(); toast(e.message || "連不上網路"); }
}
function initFlights() {
  const out = T.flights.map((f, i) => [f, i]).filter(([f]) => !f.ret);
  const render = window.renderFlights = () => {
    renderPick();
    $("#retList").innerHTML = T.flights.map((f, i) => f.ret ? flightCard(f, i) : "").join("");
    $("#ftabs").innerHTML = T.flightDates.map((d, k) => { const n = out.filter(([f]) => f.date === d).reduce((a, [f]) => a + f.pax, 0); return `<button class="${k === fTab ? "on" : ""}" data-t="${k}" aria-pressed="${k === fTab}">${esc(d)}<small>${n ? n + " 人" : "—"}</small></button>`; }).join("");
    const list = out.filter(([f]) => f.date === T.flightDates[fTab]);
    $("#flightList").innerHTML = list.length ? list.map(([f, i]) => flightCard(f, i)).join("") : `<div class="none-day">這天沒有人搭機</div>`;
  };
  // 預設選自己那組的日期
  const mine = out.find(([f]) => f.g === store.get("group", "kyoto"));
  fTab = mine ? T.flightDates.indexOf(mine[0].date) : Math.max(0, T.flightDates.findIndex(d => out.some(([f]) => f.date === d)));
  render();
  $("#ftabs").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { fTab = +b.dataset.t; render(); } });
  $("#flights").addEventListener("click", e => {
    const p = e.target.closest("[data-pick]"); if (p) return pickFlight(p.dataset.pick);
    if (e.target.closest("[data-pickopen]")) { pickOpen = true; renderPick(); const n = $("#fpick input"); n && n.focus(); return; }
    if (e.target.closest("[data-pickclose]")) { pickOpen = false; renderPick(); return; }
    const c = e.target.closest(".bp"); if (c) openFlight(T.flights[+c.dataset.f]);
  });
}

/* ---- 航線地圖 ---- */
// 地圖範圍要跟 coast.js 的海岸線一樣
const MAPB = { lon0: 116.5, lon1: 138.5, lat0: 22, lat1: 38 }, MW = 440, MH = 370;
const P = (lat, lon) => [((lon - MAPB.lon0) / (MAPB.lon1 - MAPB.lon0) * MW).toFixed(1), ((MAPB.lat1 - lat) / (MAPB.lat1 - MAPB.lat0) * MH).toFixed(1)];
function arcPath(a, b) {
  const [x1, y1] = P(a.lat, a.lon).map(Number), [x2, y2] = P(b.lat, b.lon).map(Number);
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
  let nx = -dy / len, ny = dx / len; if (ny > 0) { nx = -nx; ny = -ny; }
  const k = 0.18 * len, cx = mx + nx * k, cy = my + ny * k;
  return `M${x1},${y1} Q${cx.toFixed(1)},${cy.toFixed(1)} ${x2},${y2}`;
}
let flightRAF = 0;
function openFlight(f) {
  const L = f.legs, codes = [...new Set(L.flatMap(l => [l.from, l.to]))];
  const svg = `<svg viewBox="0 0 ${MW} ${MH}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs><linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="s1"/><stop offset=".2" class="s2"/><stop offset=".55" class="s3"/><stop offset="1" class="s4"/></linearGradient></defs>
    <rect width="${MW}" height="${MH}" fill="url(#sea)"/>
    <path d="${window.COAST || ""}" class="cl"/>
    <g class="ap">${L.map((l, k) => `<path id="leg${k}" d="${arcPath(AP[l.from], AP[l.to])}"/>`).join("")}</g>
    <path id="trail"/>
    ${codes.map(c => { const [x, y] = P(AP[c].lat, AP[c].lon); return `<g><circle cx="${x}" cy="${y}" r="3.5"/><text x="${x}" y="${+y + 23}">${AP[c].name}</text></g>`; }).join("")}
    <g id="plane"><path d="M12 0 L-7 -8 L-3 0 L-7 8 Z"/></g>
  </svg>`;
  let legsHtml = "";
  L.forEach((l, k) => {
    legsHtml += `<div class="leg">
      <div class="pt"><b>${localT(l.dep, l.from)}</b><span>${esc(apName(l.from, l.fromT))} 起飛</span></div>
      <div class="air">${esc(l.airline)} ${esc(l.no)}，飛 ${durTxt(new Date(l.arr) - new Date(l.dep))}
        ${l.no ? `　<a href="https://www.flightradar24.com/data/flights/${l.no.toLowerCase()}" target="_blank" rel="noopener">即時位置</a>` : ""}</div>
      <div class="pt"><b>${localT(l.arr, l.to)}</b><span>${esc(apName(l.to, l.toT))} 降落</span></div></div>`;
    if (k < L.length - 1) legsHtml += `<div class="lay">在${AP[l.to].name}轉機 ${durTxt(new Date(L[k + 1].dep) - new Date(l.arr))}${f.note ? "，" + esc(f.note.replace(/^.*?：/, "").replace(/（.*?）/g, "")) : ""}</div>`;
  });
  const tzs = [...new Set(codes.map(c => AP[c].tz))];
  openSheet(`${sheetHead(esc(f.who), `${esc(f.date)} 週${esc(dowOf(f.date))}　${legNos(f)}`)}
    ${paxBlock(f)}
    <div class="map">${svg}</div>
    <div class="fst"><span id="fst"></span><button class="btn txt" id="fagain" hidden>再看一次</button></div><div class="fbar"><i id="fbar"></i></div>
    ${legsHtml}
    ${f.note && L.length === 1 ? `<p class="bp-nt">${esc(f.note)}</p>` : ""}
    ${tzs.length > 1 ? `<p class="tzn">時間都是當地時間：台灣 UTC+8，韓國、日本 UTC+9（比台灣快 1 小時）</p>` : ""}`);
  animateFlight(f);
}
function openDriver(x) {
  openSheet(`<div class="driver">
    <div class="lead" lang="ja">こちらまでお願いします。</div><div class="zh">（請載我到這裡）</div>
    <div class="nm" lang="ja">${esc(x.name).replace(/（.*）/, "<small>$&</small>")}</div>
    ${x.zip ? `<div class="zip">${esc(x.zip)}</div>` : ""}<div class="ad" lang="ja">${esc(x.addr)}</div>
    ${x.note ? `<div class="nt" lang="ja">${esc(x.note)}</div>` : ""}
    ${x.tel ? `<a class="tel" href="tel:${esc(x.tel)}">電話 ${esc(x.tel)}</a>` : ""}
    <div class="row2"><a class="btn" href="${mapUrl(x.map || x.addr)}" target="_blank" rel="noopener">開地圖</a><button class="btn xx-t">關閉</button></div>
  </div>`, true);
  keepAwake(true);
}
// 下方彈出的視窗：航班、司機、會話卡、緊急求助、須知共用
let lastFocus = null;
function openSheet(html, white) {
  const sh = $("#sheet"), m = $("#modal");
  if (!m.classList.contains("open")) lastFocus = document.activeElement;
  sh.classList.toggle("white", !!white); sh.innerHTML = html; sh.scrollTop = 0;
  m.classList.add("open"); document.body.style.overflow = "hidden"; $("#app").inert = true;
  sh.focus({ preventScroll: true });
}
function closeSheet() {
  if (!$("#modal").classList.contains("open")) return;
  keepAwake(false);
  $("#modal").classList.remove("open"); document.body.style.overflow = ""; $("#app").inert = false;
  cancelAnimationFrame(flightRAF); clearTimeout(flightRAF);
  if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true });
  lastFocus = null;
}
const sheetHead = (title, sub) => `<div class="hd"><div><h3>${title}</h3>${sub ? `<p>${sub}</p>` : ""}</div><button class="btn txt xx">關閉</button></div>`;
function animateFlight(f) {
  const L = f.legs, paths = L.map((_, k) => $("#leg" + k)), lens = paths.map(p => p.getTotalLength());
  const plane = $("#plane"), trail = $("#trail"), st = $("#fst"), bar = $("#fbar");
  const t0 = +new Date(L[0].dep), t1 = +new Date(L[L.length - 1].arr);
  // 依時間算出飛機在哪一段、飛了多少
  const where = now => {
    for (let k = 0; k < L.length; k++) {
      const d = +new Date(L[k].dep), a = +new Date(L[k].arr);
      if (now < d) return { k, p: 0, ground: true };
      if (now <= a) return { k, p: (now - d) / (a - d) };
    }
    return { k: L.length - 1, p: 1 };
  };
  // 每一段先取 40 個點，動畫時直接查，不用每一格都重新量路線
  const N = 40, pts = paths.map((p, k) => Array.from({ length: N + 1 }, (_, i) => p.getPointAtLength(lens[k] * i / N)));
  const line = ps => ps.map((q, i) => `${i ? "L" : "M"}${q.x.toFixed(1)},${q.y.toFixed(1)}`).join("");
  const place = (k, p) => {
    const a = pts[k], i = Math.min(N - 1, Math.floor(p * N)), u = a[i], v = a[i + 1], r = p * N - i, q = { x: u.x + (v.x - u.x) * r, y: u.y + (v.y - u.y) * r };
    plane.setAttribute("transform", `translate(${q.x.toFixed(1)},${q.y.toFixed(1)}) rotate(${(Math.atan2(v.y - u.y, v.x - u.x) * 180 / Math.PI).toFixed(1)})`);
    trail.setAttribute("d", pts.slice(0, k).map(line).join("") + line([...a.slice(0, i + 1), q])); // 飛過的部分
  };
  const nowMs = Date.now();
  if (nowMs >= t0 && nowMs <= t1) {
    // 飛行中：顯示真實位置
    const tick = () => {
      const n = Date.now(), w = where(n);
      place(w.k, w.p);
      bar.style.width = ((n - t0) / (t1 - t0) * 100).toFixed(1) + "%";
      st.innerHTML = w.ground ? `<span class="dot warn"></span>在${AP[L[w.k].from].name}轉機中，下一班 ${localT(L[w.k].dep, L[w.k].from)} 起飛` : `<span class="dot ok"></span>${L[w.k].no || L[w.k].airline} 飛行中，還有 <b>${durTxt(+new Date(L[w.k].arr) - n)}</b>`;
      flightRAF = setTimeout(tick, 30000);
    };
    tick(); return;
  }
  const done = nowMs > t1;
  const days = twDay(t0) - twDay(nowMs);
  st.innerHTML = done ? `<span class="dot ok"></span>已抵達` : `<span class="dot warn"></span>${days > 0 ? `還有 <b>${days}</b> 天起飛` : "今天起飛"}，這是模擬`;
  bar.style.width = done ? "100%" : "0";
  if (done) { place(L.length - 1, 1); return; }
  // 模擬：照各段飛行時間的比例飛一趟（約 5 秒），轉機時停一下。飛完就停在終點，不一直重播，省電
  const durs = L.map(l => +new Date(l.arr) - +new Date(l.dep)), sum = durs.reduce((a, b) => a + b, 0), total = 5000, pause = 600, last = L.length - 1;
  const again = $("#fagain");
  const fly = () => {
    again.hidden = true;
    const start = performance.now(), step = now => {
      let t = Math.max(0, now - start), k = 0;
      for (; k <= last; k++) {
        const d = durs[k] / sum * total;
        if (t <= d) { place(k, t / d); break; }
        t -= d;
        if (k < last && t <= pause) { place(k, 1); break; }
        if (k < last) t -= pause;
      }
      if (k > last) { place(last, 1); again.hidden = false; return; }
      flightRAF = requestAnimationFrame(step);
    };
    flightRAF = requestAnimationFrame(step);
  };
  again.onclick = fly;
  if (reduce) { place(last, 1); return; }
  fly();
}

/* =========================================================
   Days
   ========================================================= */
let curDay = 0;
const GIDS = T.groups.map(g => g.id);
let group; // 看哪一組的行程，"all" 是全部
hold(() => { group = store.load("group", "kyoto"); if (group !== "all" && !GIDS.includes(group)) group = "kyoto"; });
const itemGroups = (it, d) => it.g || d.g || GIDS;
const visibleItems = d => group === "all" ? d.items : d.items.filter(it => itemGroups(it, d).includes(group));
// 照時間排（試算表裡的列不一定照順序）：「上午」「晚上」排在差不多的位置，沒寫時間的放最前面
const rank = t => { const m = String(t).match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 100 + +m[2] : ({ "早上": 800, "上午": 900, "中午": 1200, "下午": 1400, "傍晚": 1700, "晚上": 2000 }[t] ?? -1); };
const dayItems = d => visibleItems(d).map((it, k) => [it, k]).sort((x, y) => rank(x[0].t) - rank(y[0].t) || x[1] - y[1]).map(x => x[0]);
// 這天對自己這組來說的標題、住宿、人數
const dayInfo = d => ({ title: d.title || "", stay: d.stay, people: d.people, wx: d.wx, ...((group !== "all" && d.alt && d.alt[group]) || {}) });

function renderGroupSel() {
  const g = groupInfo(), opt = (id, name) => `<button data-g="${id}" class="${group === id ? "on" : ""}" aria-pressed="${group === id}">${esc(name)}</button>`;
  $("#gsel").innerHTML = `<div class="opts" role="group" aria-label="看誰的行程">${T.groups.map(x => opt(x.id, x.name)).join("")}${opt("all", "全部")}</div><p>${esc(g ? g.desc : "所有組一起看")}</p>`;
}
function renderRail() {
  const st = tripState();
  $("#rail").innerHTML = T.days.map((d, i) => `<button class="dt${i === curDay ? " on" : ""}${i < st.first ? " off" : ""}${i === st.idx ? " now" : ""}" data-i="${i}" aria-pressed="${i === curDay}" aria-label="${esc(d.date)} 週${esc(d.dow)}${i === st.idx ? "，今天" : ""}"><b>${esc(d.date.split("/")[1])}</b><small>${esc(d.dow)}</small><em>${brk(dayInfo(d).title)}</em></button>`).join("");
}
function centerRail(smooth) {
  const rail = $("#rail"), b = $(".dt.on", rail); if (!b) return;
  rail.scrollTo({ left: b.offsetLeft - (rail.clientWidth - b.offsetWidth) / 2, behavior: smooth && !reduce ? "smooth" : "auto" });
}
function setGroup(g) {
  group = g; store.set("group", g); renderGroupSel();
  // 切到該組第一天（如果目前這天他們還沒到）
  if (curDay < firstDay()) curDay = firstDay();
  renderRail(); renderDay(T.days[curDay]); updateBanners(); renderHome();
}
function initDays() {
  $("#dayHead").innerHTML = `<div id="dayScene"></div><div id="dayTitle"></div>`; sizes.observe($("#rail"));
  $("#rail").addEventListener("click", e => { const b = e.target.closest(".dt"); if (b) selectDay(+b.dataset.i, true); });
  $("#gsel").addEventListener("click", e => { const b = e.target.closest("button"); if (b && b.dataset.g !== group) setGroup(b.dataset.g); });
  $("#dayView").addEventListener("click", e => {
    // 點價錢：在下面展開這筆錢怎麼算的
    const pc = e.target.closest("button.pchip");
    if (pc) { const box = $(".pbrk", pc.closest(".it")); box.hidden = !box.hidden; pc.setAttribute("aria-expanded", !box.hidden); return; }
    if (e.target.closest("[data-past]")) { showPast = !showPast; renderDay(T.days[curDay], true); return; }
    const b = e.target.closest("[data-jump]"); if (b) selectDay(+b.dataset.jump, true);
  });
  $("#itinSrc").addEventListener("click", e => { if (e.target.closest("[data-reload]")) loadItin(true); });
  // 在行程上左右滑動換天：往左滑＝下一天，往右滑＝上一天
  let sx = 0, sy = 0, st = 0;
  [$("#dayHead"), $("#dayView")].forEach(dv => {
    dv.addEventListener("touchstart", e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; st = Date.now(); }, { passive: true });
    dv.addEventListener("touchend", e => {
      const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (Date.now() - st > 700 || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
      const n = curDay + (dx < 0 ? 1 : -1);
      if (n >= 0 && n < T.days.length) selectDay(n, true);
    }, { passive: true });
  });
  // 行程日期跟著今天走（日本時間）；出發前停在自己的第一天，結束後停在最後一天
  const s = tripState();
  curDay = s.after ? T.days.length - 1 : Math.max(s.idx, s.first);
  renderGroupSel(); renderRail(); renderDay(T.days[curDay]);
}
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
let switching = false;
function selectDay(i, anim) {
  if (anim && (i === curDay || switching)) return;
  curDay = i;
  $$(".dt").forEach((b, j) => { b.classList.toggle("on", j === i); b.setAttribute("aria-pressed", j === i); });
  centerRail(anim);
  const go = () => { renderDay(T.days[i]); updateBanners(); };
  if (!anim) return go();
  if (reduce) { go(); scrollTo(0, 0); return; }
  // 換天：舊的行程淡出，新的再淡入（安靜一點，配合墨色風格）
  switching = true;
  const pg = $("#days"); pg.classList.add("leave");
  setTimeout(() => { go(); scrollTo(0, 0); pg.classList.remove("leave"); switching = false; }, 110);
}
// 導航：從目前位置搭大眾運輸過去
const navUrl = q => "https://www.google.com/maps/dir/?api=1&travelmode=transit&destination=" + encodeURIComponent(q);
// 最晚幾點要到（一天的第幾分鐘）：先看「16:00 前」「20:30 截止」「最晚 12:55」，再看「9:00–17:00」的後面那個；只寫開門時間的回傳 null
function closeMin(s) {
  s = String(s || "");
  let m = s.match(/(\d{1,2}):(\d{2})\s*(?:前|截止)/) || s.match(/(?:最晚|最後)\D{0,6}(\d{1,2}):(\d{2})/);
  if (m) return +m[1] * 60 + +m[2];
  m = s.match(/\d{1,2}:\d{2}\s*[–—~～-]\s*(翌\s*)?(\d{1,2}):(\d{2})/);
  return m ? +m[2] * 60 + +m[3] + (m[1] ? 1440 : 0) : null;
}
// 這天看哪個城市的天氣：data.js 有指定就用指定的，沒有就看住哪裡
const cityOf = d => { const i = dayInfo(d); return i.wx || (/京都|kyoto/i.test(i.stay || "") ? "kyoto" : "osaka"); };
// 這天的預報（16 天內才有）
function dayForecast(d) {
  const w = store.get("wx", null), x = w && w[cityOf(d)], k = x && x.daily ? x.daily.time.indexOf(isoOf(d)) : -1;
  if (k < 0) return null;
  return { text: wx(x.daily.weather_code[k]), lo: Math.round(x.daily.temperature_2m_min[k]), hi: Math.round(x.daily.temperature_2m_max[k]), rain: x.daily.precipitation_probability_max[k] };
}
// 日出日落：用日期和位置算出來的，不用上網，誤差一分鐘左右
function sun(d) {
  const c = CITIES.find(x => x.k === cityOf(d)), sin = x => Math.sin(x * Math.PI / 180), cos = x => Math.cos(x * Math.PI / 180), D = 180 / Math.PI;
  const n = Math.round(Date.parse(isoOf(d) + "T12:00:00Z") / 864e5 - 10957.5) - c.lon / 360, m = 357.5291 + .98560028 * n;
  const l = m + 1.9148 * sin(m) + .02 * sin(2 * m) + 282.9372, dec = Math.asin(sin(l) * sin(23.4397)) * D;
  const noon = n + .0053 * sin(m) - .0069 * sin(2 * l), w = Math.acos((sin(-.833) - sin(c.lat) * sin(dec)) / (cos(c.lat) * cos(dec))) * D / 360;
  return [noon - w, noon + w].map(x => hhmm(new Date((x + 10957.5) * 864e5 + 9 * 36e5 + 3e4)));
}
const sunText = d => { const [a, b] = sun(d); return `日出 ${a}，日落 ${b}`; };
/* ---------- 價格：價格簿（prices.js）跟著行程文字走，每天自動比較單買和一日券 ---------- */
const PB = window.PRICES || { rules: [], passes: [] };
const yen = n => "¥" + Math.round(n).toLocaleString("en-US");
// 給這一項找價格：先查價格簿，沒有的話景點／吃的可以用備註裡的 ¥（交通的備註常常是票券建議，不拿來用）
function priceOf(it) {
  const tx = String(it.text || "");
  const r = PB.rules.find(r => r.has.every(h => tx.includes(h)) && (!r.mode || r.mode === it.mode));
  if (r) return { parts: r.parts, rule: true };
  if (it.type === "spot" || it.type === "food") {
    const m = String(it.note || "").match(/(約\s*)?¥\s?([\d,]+)/);
    if (m && !/日券|周遊/.test(it.note)) return { parts: [{ op: "in", yen: +m[2].replace(/,/g, ""), est: !!m[1] || /約/.test(it.note) }] };
    return null;
  }
  return null;
}
const needsPrice = it => it.type === "move" && !["飛機", "步行"].includes(it.mode);
// 備註裡「買哪張票」的建議交給下方自動計算，避免行程改了以後建議過期
const cleanNote = n => String(n || "").split("；").filter(s => !/一日券|1日券|ICOCA & HARUKA/.test(s)).join("；");
// 行程右邊的價錢；有明細的可以點開
function priceTag(p) {
  if (!p || !p.parts.length) return { tag: "", more: "" };
  const sum = p.parts.reduce((a, x) => a + x.yen, 0), est = p.parts.some(x => x.est), txt = `${est ? "約 " : ""}${yen(sum)}`;
  if (!p.parts.some(x => x.label)) return { tag: `<span class="pchip">${txt}</span>`, more: "" };
  return {
    tag: `<button class="pchip" aria-expanded="false" aria-label="${txt}，看怎麼算的">${txt}</button>`,
    more: `<div class="pbrk" hidden>${p.parts.map(x => `<div><span>${esc(x.label || "")}</span><b>${x.est ? "約 " : ""}${yen(x.yen)}</b></div>`).join("")}</div>`
  };
}
// 一天的交通＋門票：單買 vs 最多兩張一日券的所有組合
function dayCost(d, items) {
  const we = /[六日]/.test(d.dow || ""), parts = [], missing = [];
  items.forEach(it => {
    const p = priceOf(it);
    if (p) parts.push(...p.parts); else if (needsPrice(it)) missing.push(it.text);
  });
  const trans = parts.filter(x => x.op !== "in"), tix = parts.filter(x => x.op === "in");
  const single = parts.reduce((a, x) => a + x.yen, 0);
  const key = x => x.op === "in" ? "in:" + (x.id || "") : x.op;
  const P = PB.passes.map(p => ({ ...p, price: we && p.yenWE ? p.yenWE : p.yen }));
  const combos = [];
  P.forEach((a, i) => { combos.push([a]); P.slice(i + 1).forEach(b => combos.push([a, b])); });
  const opts = combos.map(cb => {
    const cov = new Set(cb.flatMap(p => p.covers));
    const used = cb.every(p => parts.some(x => p.covers.includes(key(x))));
    const rest = parts.filter(x => !cov.has(key(x))).reduce((a, x) => a + x.yen, 0);
    // 顯示用：只看交通（＋這張券剛好包含的門票），沒包含的門票兩邊一樣，不列進來
    const base = parts.filter(x => x.op !== "in" || cov.has(key(x))).reduce((a, x) => a + x.yen, 0);
    const restT = parts.filter(x => x.op !== "in" && !cov.has(key(x))).reduce((a, x) => a + x.yen, 0);
    const pay = cb.reduce((a, p) => a + p.price, 0);
    return { cb, used, rest: restT, base, pay, total: pay + rest, show: pay + restT };
  }).filter(o => o.used).sort((a, b) => a.total - b.total);
  return { trans: trans.reduce((a, x) => a + x.yen, 0), tix: tix.reduce((a, x) => a + x.yen, 0), single, best: opts[0], alt: opts[1], missing, est: parts.some(x => x.est) };
}
function costCard(d, items) {
  if (!PB.rules.length) return "";
  // 看「全部」而各組行程不同時，加在一起不是任何一個人的花費
  if (group === "all" && items.some(it => itemGroups(it, d).length < GIDS.length)) return `<section class="cost"><h3 class="sec">交通和門票</h3><p class="hint">這天每組走的不一樣，選一組就會算出每個人的花費。</p></section>`;
  const c = dayCost(d, items);
  if (!c.single && !c.missing.length) return "";
  const nm = cb => cb.map(p => esc(p.name)).join(" ＋ ");
  let adv;
  if (c.best && c.best.total < c.single) {
    const b = c.best, buy = b.cb.map(p => esc(p.buy || "")).filter(Boolean).join("；");
    adv = `<div class="pc-best"><b>買 ${nm(b.cb)}</b><p>${b.cb.map(p => yen(p.price)).join("＋")}${b.rest ? ` ＋ 其他交通單買 ${yen(b.rest)}` : ""} ＝ ${yen(b.show)}（全部單買 ${yen(b.base)}），<em>省 ${yen(c.single - b.total)}</em></p>${buy ? `<p>${buy}</p>` : ""}</div>` +
      (c.alt ? `<p class="hint">次好：${nm(c.alt.cb)}，${c.alt.total === c.single ? "跟單買一樣" : c.alt.total < c.single ? `省 ${yen(c.single - c.alt.total)}` : `比單買多 ${yen(c.alt.total - c.single)}`}</p>` : "");
  } else {
    const b = c.best, d0 = b ? b.total - c.single : 0;
    adv = `<div class="pc-best plain"><b>單買最划算</b><p>${b ? `${nm(b.cb)} ${yen(b.pay)}，${d0 ? `比單買多 ${yen(d0)}` : "跟單買一樣，買不買都行"}` : "這天沒有適用的一日券"}</p></div>`;
  }
  const miss = c.missing.length ? `<p class="pc-miss">還有 ${c.missing.length} 項沒有價格：${c.missing.map(esc).join("、")}</p>` : "";
  return `<section class="cost"><h3 class="sec">交通和門票<small>一個人${c.est ? "，含估計" : ""}</small></h3>
    <dl class="cost-n"><div><dt>交通</dt><dd>${yen(c.trans)}</dd></div><div><dt>門票</dt><dd>${yen(c.tix)}</dd></div><div><dt>合計</dt><dd>${yen(c.single)}</dd></div></dl>
    ${adv}${miss}<p class="src">票價查於 ${esc(PB.checked || "")}，行程改了會自動重算</p></section>`;
}
// 一項行程
function itemHtml(it, k, d, ctx) {
  const st = !ctx.live ? "" : it === ctx.cur ? "now" : it === ctx.nxt ? "next" : toMin(it.t) != null && toMin(it.t) < ctx.nm ? "past" : "";
  const tags = [];
  if (st === "now") tags.push(`<span class="live">現在</span>`);
  if (st === "next") tags.push(`<span class="next">下一個</span>`);
  if (/會合|集合/.test(it.text)) tags.push(`<span class="meet">集合</span>`);
  if (it.tbd) tags.push(`<span>還沒確定</span>`);
  if (it.people) tags.push(`<span>${esc(it.people)}</span>`);
  // 看「全部」時，標出這項是哪幾組的
  const only = group === "all" && itemGroups(it, d).length < GIDS.length ? `<p class="gs">${itemGroups(it, d).map(id => esc(gName(id))).join("、")}</p>` : "";
  const time = `<time>${it.t === "—" ? "" : esc(it.t)}</time>`;
  // 關門倒數
  let left = "";
  if (ctx.live && it.close && st !== "past") {
    const cm = closeMin(it.close), r = cm == null ? null : cm - ctx.nm;
    if (r != null && r <= 0) left = `<span class="cdn over">已經過了</span>`;
    else if (r != null && r <= 120) left = `<span class="cdn${r <= 45 ? " warn" : ""}">還有 ${fmtDur(r)}</span>`;
  }
  const { tag, more } = priceTag(priceOf(it)), name = brk(it.text);
  // 有價格標籤了，備註裡只寫「¥500」這種就不用再重複一次
  const nt = it.type === "move" ? cleanNote(it.note) : tag ? String(it.note || "").split(/[；，]/).filter(x => !/^\s*(約\s*)?¥[\d,]+\s*$/.test(x)).join("，") : it.note;
  // 旅行當天按下去直接導航；出發前只是看地圖
  const url = it.map ? (ctx.live ? navUrl(it.map) : mapUrl(it.map)) : "";
  const foot = it.close ? `<div class="mf"><span>${nb(it.close)}</span>${left}</div>` : "";
  const mode = it.mode ? `<i>${esc(it.mode)}</i>` : "";
  return `<li class="it t-${it.type}${st ? " lv-" + st : ""}${tags.length ? " hk" : ""}" data-k="${k}">
    ${time}<div class="bd">${tag}${tags.length ? `<p class="k">${tags.join("")}</p>` : ""}${url ? `<a class="n" href="${url}" target="_blank" rel="noopener" title="${ctx.live ? "開路線" : "看地圖"}">${mode}${name}</a>` : `<p class="n">${mode}${name}</p>`}${only}${nt ? `<p class="sub">${nb(nt)}</p>` : ""}${foot}${more}</div></li>`;
}
let showPast = false; // 走過的行程要不要攤開
function renderDay(d, quiet = false) {
  const di = T.days.indexOf(d), inf = dayInfo(d), g = groupInfo(), away = !!g && di < g.arrive, items = dayItems(d);
  // 畫和標題只在換天、換標題時重畫（每分鐘更新時不要閃）
  const sc = $("#dayScene"), title = away ? "還在台灣" : inf.title, f = dayForecast(d);
  // 畫等真的翻到行程頁才放（show 會再來一次），停在封面或別頁的時候不用先下載
  const seen = $("#days").classList.contains("on"), pic = seen ? d.date : "";
  if (sc.dataset.d !== pic) { sc.dataset.d = pic; sc.innerHTML = seen ? plate((T.DAY_PRINTS || {})[d.date]) : ""; measure(sc); setTone(); }
  const h = $("#dayTitle");
  if (h.dataset.t !== d.date + title) { h.dataset.t = d.date + title; h.className = inked.has((T.DAY_PRINTS || {})[d.date]) ? "still" : ""; h.innerHTML = `<h2 class="lead-t" aria-label="${esc(title)}">${tate(title)}</h2><p class="dh-s"></p><div class="dh-t"></div>`; showPast = false; }
  put($(".dh-s", h), `<span><b>${esc(d.date)} 週${esc(d.dow)}</b></span>${away ? "" : `${/^[—-]?$/.test(inf.stay || "") ? "" : `<span>住 ${esc(inf.stay)}</span>`}${inf.people ? `<span>${esc(inf.people)}</span>` : ""}${f ? `<span>${f.text} ${deg(f.lo)}～${deg(f.hi)}°${f.rain != null ? `，雨 ${f.rain}%` : ""}</span>` : ""}<span>${sunText(d)}</span>`}`);
  const tix = Tix.of(d.date).length;
  put($(".dh-t", h), `${!away && mapScenes(d).length ? `<button class="btn txt" data-map="${di}">路線圖</button>` : ""}<button class="btn txt" data-tixday="${esc(d.date)}">票券${tix ? ` ${tix}` : ""}</button><button class="btn txt" data-share="${esc(d.date)}">分享這天</button>`);
  // 今天：標出「現在」、已經過去的項目，關門時間倒數
  const jn = jstNow(), nm = jn.getUTCHours() * 60 + jn.getUTCMinutes(), live = !away && di === tripState().idx;
  const timed = live ? items.filter(it => toMin(it.t) != null) : [];
  const ctx = { live, nm, cur: [...timed].reverse().find(it => toMin(it.t) <= nm), nxt: timed.find(it => toMin(it.t) > nm) };
  const step = (i, cls, label) => T.days[i] ? `<button class="${cls}" data-jump="${i}">${label}<b>${brk(dayInfo(T.days[i]).title)}</b></button>` : "";
  // 走過的先收起來，打開就看到現在這一站
  const past = live ? items.filter(it => it !== ctx.cur && toMin(it.t) != null && toMin(it.t) < nm).length : 0, fold = past > 2 && !showPast;
  const v = $("#dayView"), open = quiet ? $$(".it [aria-expanded=true]", v).map(b => b.closest(".it").dataset.k) : [];
  v.classList.toggle("quiet", quiet);
  v.innerHTML = (away
    ? `<div class="away"><p>${esc(T.days[g.arrive].date)} 才出發</p>${esc(g.name)}這天還沒到日本<br><button class="btn sm" data-jump="${g.arrive}">看 ${esc(T.days[g.arrive].date)} 的行程</button></div>`
    : `<div class="dcols">${past > 2 ? `<button class="btn txt past-b" data-past aria-expanded="${!fold}">${fold ? `前面走過的 ${past} 個` : "把走過的收起來"}</button>` : ""}<ol class="tl${fold ? " fold" : ""}">${items.map((it, k) => itemHtml(it, k, d, ctx)).join("")}</ol>${costCard(d, items)}</div>`) +
    `<div class="dnav">${step(di - 1, "prev", `前一天 ${T.days[di - 1] ? esc(T.days[di - 1].date) : ""}`)}${step(di + 1, "next", `後一天 ${T.days[di + 1] ? esc(T.days[di + 1].date) : ""}`)}</div>`;
  open.forEach(k => { const b = $(`.it[data-k="${k}"] .pchip`, v); if (b) b.click(); });
}

/* =========================================================
   Prep
   ========================================================= */
// 待辦／待買清單：可以新增、刪除，存在這支手機，登入後跟著帳號走
// seen：data.js 的 LIST_ADDS 補過哪些。跟清單存在一起，換裝置也不會漏補或重複補
const addKey = a => a.once || a.id;
const LKEYS = { todo: "待辦", shopping: "待買", bag: "行李" };
const newLists = () => ({ todo: T.todo.map(x => ({ ...x })), shopping: T.shopping.map(x => ({ ...x })), bag: T.bag.map(x => ({ ...x })), seen: (T.LIST_ADDS || []).map(addKey) });
const LISTS = {}; let CHECKS;
hold(() => {
  Object.assign(LISTS, store.load("lists", null) || newLists()); CHECKS = store.load("checks", {});
  if (!LISTS.bag) LISTS.bag = newLists().bag; // 以前存的清單還沒有行李這一張
});
const allItems = () => Object.keys(LKEYS).flatMap(k => LISTS[k]);
// 把新版補上的項目加進清單（每筆只補一次）；有補到東西回傳 true。沒有紀錄的舊清單，當作 old 的那幾筆已經有了
function addNewItems(before) {
  if (!LISTS.seen) LISTS.seen = before || (T.LIST_ADDS || []).filter(a => a.old).map(addKey);
  let changed = false;
  (T.LIST_ADDS || []).forEach(a => {
    if (LISTS.seen.includes(addKey(a))) return;
    LISTS.seen.push(addKey(a)); changed = true;
    const src = (T[a.list] || []).find(x => x.id === a.id), dst = LISTS[a.list];
    if (!src || !dst) return;
    const have = dst.find(x => x.id === a.id);
    if (a.edit) { if (have) have.text = src.text; }
    else if (!have) dst[a.top ? "unshift" : "push"]({ ...src });
  });
  return changed;
}
// 這裡不標記「有新改動」：登入的人等雲端的清單下載後再補（Acct.apply），才不會用這台的舊清單蓋掉雲端
if (addNewItems(store.get("listAdds", null))) store.set("lists", LISTS);
function initPrep() {
  const save = () => store.set("lists", LISTS);
  // 每張清單的架子只做一次，之後只重寫項目：「新增一項」打到一半的字才會留著
  $$("#prep .ck").forEach(el => { const k = el.dataset.k; el.innerHTML = `<h3 class="sec"></h3><div class="rows"></div><form class="addrow" data-add="${k}"><input class="in" maxlength="60" placeholder="新增一項" aria-label="新增到${LKEYS[k]}清單"><button class="btn sm" type="submit">加入</button></form>`; });
  const rows = el => {
    const key = el.dataset.k, list = LISTS[key];
    put($(".sec", el), `${LKEYS[key]}清單<small>${list.filter(x => CHECKS[x.id]).length} / ${list.length}</small>`);
    put($(".rows", el), list.map(x => `<div class="ckrow"><label><input type="checkbox" data-id="${esc(x.id)}" ${CHECKS[x.id] ? "checked" : ""}><span>${esc(x.text).replace(/[a-z\d-]+(\.[a-z\d-]+)+/gi, m => m.length < 25 ? `<span class="url">${m}</span>` : m)}</span></label><button class="x" data-del="${key}:${esc(x.id)}" aria-label="刪除「${esc(x.text)}」">${X}</button></div>`).join("") || `<div class="empty">清單是空的</div>`);
  };
  // 手機上一次看一張，電腦三張排在一起
  let tab = Object.keys(LKEYS).find(k => LISTS[k].some(x => !CHECKS[x.id])) || "todo";
  const tabs = () => {
    $("#ltabs").innerHTML = Object.entries(LKEYS).map(([k, t]) => `<button data-l="${k}" class="${k === tab ? "on" : ""}" aria-pressed="${k === tab}">${t}<small>${LISTS[k].filter(x => CHECKS[x.id]).length}/${LISTS[k].length}</small></button>`).join("");
    $$("#prep .ck").forEach(el => el.classList.toggle("on", el.dataset.k === tab));
  };
  $("#ltabs").addEventListener("click", e => { const b = e.target.closest("[data-l]"); if (b) { tab = b.dataset.l; tabs(); $(`#ltabs [data-l="${tab}"]`).focus({ preventScroll: true }); } });
  const render = window.__renderPrep = () => { $$("#prep .ck").forEach(rows); tabs(); if (window.__ready) updateBanners(); };
  render();
  $("#prep").addEventListener("change", e => {
    const id = e.target.dataset.id; if (!id) return;
    CHECKS[id] = e.target.checked; store.set("checks", CHECKS); render();
    const again = $(`[data-id="${CSS.escape(id)}"]`); again && again.focus({ preventScroll: true });
    // 這張清單剛好全部打勾
    const key = Object.keys(LKEYS).find(k => LISTS[k].some(x => x.id === id));
    if (key && CHECKS[id] && LISTS[key].every(x => CHECKS[x.id])) toast({ todo: "待辦都完成了", shopping: "要買的都買齊了", bag: "行李都裝好了" }[key]);
  });
  $("#prep").addEventListener("submit", e => {
    const f = e.target.closest("[data-add]"); if (!f) return;
    e.preventDefault();
    const inp = $("input", f), text = inp.value.trim(); if (!text) return;
    LISTS[f.dataset.add].push({ id: "u" + uid(), text }); inp.value = ""; save(); render(); inp.focus();
  });
  // 給司機看的地點：住宿＋其他（機場）
  const dests = [...T.stays.filter(s => s.ja).map(s => ({ key: "s" + T.stays.indexOf(s), label: s.name, ...s.ja, map: s.map })), ...(T.taxi || []).map((t, i) => ({ key: "t" + i, map: t.name, ...t }))];
  $("#prep").addEventListener("click", e => {
    if (e.target.closest("[data-save]")) { Save.run(); return; }
    const t = e.target.closest("[data-taxi]");
    if (t) { const x = dests.find(d => d.key === t.dataset.taxi); if (x) openDriver(x); return; }
    const b = e.target.closest("[data-del]"); if (!b) return;
    const [key, id] = b.dataset.del.split(":"), at = LISTS[key].findIndex(x => x.id === id), item = LISTS[key][at], was = CHECKS[id];
    if (!item) return;
    LISTS[key] = LISTS[key].filter(x => x.id !== id); delete CHECKS[id];
    store.set("checks", CHECKS); save(); render();
    toast(`刪掉了「${item.text.length > 14 ? item.text.slice(0, 13) + "…" : item.text}」`, ["復原", () => {
      if (LISTS[key].some(x => x.id === id)) return;
      LISTS[key] = [...LISTS[key].slice(0, at), item, ...LISTS[key].slice(at)];
      if (was) { CHECKS[id] = was; store.set("checks", CHECKS); }
      save(); render();
    }]);
  });
  $("#taxiBox").innerHTML = `<h3 class="sec">給司機看</h3><p class="hint">搭計程車時點一下，手機拿給司機看日文地址。</p>
    <div class="taxis">${dests.map(x => `<button data-taxi="${x.key}">${esc(x.label)}</button>`).join("")}</div>`;
  $("#stayList").innerHTML = `<h3 class="sec">住宿</h3><div class="stays">${T.stays.map((s, i) => `
    <article class="stay">
      <p class="stay-d">${esc(s.date)}</p><h4>${esc(s.name)}</h4>
      <ul><li>${esc(s.addr)}</li><li>${esc(s.station)}</li><li>${esc(s.time)}</li>${s.extra ? `<li class="neg">${esc(s.extra)}</li>` : ""}</ul>
      <div class="row2"><a class="btn sm" href="${mapUrl(s.map)}" target="_blank" rel="noopener">開地圖</a>${s.ja ? `<button class="btn sm" data-taxi="s${i}">給司機看</button>` : ""}</div>
    </article>`).join("")}</div>`;
  // 加到主畫面提示（手機才顯示；已經是 App 模式就不用）
  const standalone = navigator.standalone || matchMedia("(display-mode: standalone)").matches, phone = matchMedia("(pointer: coarse)").matches;
  if (phone && !standalone && !store.get("hideInstall", false)) {
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent);
    $("#installHint").innerHTML = `<div class="inst"><img src="images/apple-touch-icon.png" alt="">
      <div><b>加到主畫面，像 App 一樣用</b><p>${ios ? "Safari 下方點「分享」→「加入主畫面」。" : "瀏覽器選單 →「加到主畫面」或「安裝應用程式」。"}沒網路時也打得開行程。</p></div>
      <button class="x" id="hideInst" aria-label="關閉">${X}</button></div>`;
    $("#hideInst").onclick = () => { store.set("hideInstall", true); $("#installHint").innerHTML = ""; };
  }
}

/* =========================================================
   Money
   ========================================================= */
const CATS = ["餐飲", "交通", "門票", "購物", "住宿", "其他"];
const RATE0 = .21; // 還沒設定匯率以前先用這個
const M = { tab: "add", form: { kind: "p", cur: "JPY", cat: "餐飲", split: [], mode: "eq" }, online: null };
hold(() => Object.assign(M, {
  me: store.load("me", ""),
  key: store.load("key", ""),
  rate: store.load("rate", RATE0),         // 1 JPY = ? TWD
  budget: store.load("budget", 0),         // TWD
  personal: store.load("personal", []),
  cache: store.load("cache", { members: [], records: [] }),
  pending: store.load("pending", [])
}));
const remote = !!T.SHEET_URL;

// ---- 後端：Google 試算表；沒設定網址時用本機測試模式 ----
// Google 程式有時要好幾秒才回應；超過 20 秒就當作失敗
const fetchT = (url, opt = {}, ms = 20000) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); return fetch(url, { ...opt, signal: c.signal }).finally(() => clearTimeout(t)); };
const api = remote ? {
  // 一律用 POST，密碼不會出現在網址裡
  list() { return this.post({ action: "list" }); },
  async post(body) {
    const r = await fetchT(T.SHEET_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ name: M.me, pin: Acct.pin, ...body, key: M.key }) });
    return r.json();
  }
} : {
  db() { return store.get("demo", { members: [], records: [] }); },
  save(d) { store.set("demo", d); },
  async list() { return { ok: true, flights: {}, ...this.db() }; },
  async post(b) {
    const d = this.db();
    if (b.action === "setFlight") { d.flights = d.flights || {}; d.flights[b.name] = b.flight; this.save(d); return { ok: true }; }
    d.pins = d.pins || {}; d.user = d.user || {};
    if (b.action === "join") {
      if (!b.pin) return { ok: false, error: "請設定個人密碼" };
      const ex = d.members.includes(b.name);
      if (ex && d.pins[b.name] && d.pins[b.name] !== b.pin) return { ok: false, error: "個人密碼錯誤（這個暱稱已經有人用了）" };
      if (!ex) d.members.push(b.name); d.pins[b.name] = b.pin; this.save(d);
      return { ok: true, exists: ex, data: d.user[b.name] || null };
    }
    if (b.action === "getMe") return d.pins[b.name] === b.pin ? { ok: true, data: d.user[b.name] || null } : { ok: false, error: "個人密碼錯誤" };
    if (b.action === "saveMe") { if (d.pins[b.name] !== b.pin) return { ok: false, error: "個人密碼錯誤" }; d.user[b.name] = b.data; this.save(d); return { ok: true }; }
    if (b.action === "add") { if (!d.records.some(r => r.id === b.rec.id)) d.records.push(b.rec); this.save(d); return { ok: true }; }
    if (b.action === "delete") { d.records = d.records.filter(r => !(r.id === b.id && r.createdBy === b.by)); this.save(d); return { ok: true }; }
    if (b.action === "rename") {
      if (d.members.includes(b.to)) return { ok: false, error: "這個名字已經有人用了" };
      d.members = d.members.map(m => m === b.from ? b.to : m);
      d.records.forEach(r => { if (r.payer === b.from) r.payer = b.to; if (r.createdBy === b.from) r.createdBy = b.to; if (b.from in r.split) { r.split[b.to] = r.split[b.from]; delete r.split[b.from]; } });
      this.save(d); return { ok: true };
    }
    return { ok: false, error: "unknown" };
  }
};

/* ---- 帳號同步：個人帳、清單、設定 ---- */
// 每樣東西都記著最後什麼時候改的，兩邊不一樣就用比較晚的那個。所以手機和電腦各改各的，兩邊的都會留下
const Acct = {
  pin: "", timer: 0, run: null,
  at: {},                  // 什麼時候改的："x:編號" 是刪掉或放回來，"c:編號" 是打勾，還有 rate、budget、group
  was: null,               // 上一次的樣子，跟它比就知道這次改了什麼
  logged() { return !!(M.me && this.pin && (!remote || M.key)); },
  snapshot() { return JSON.parse(JSON.stringify({ personal: M.personal, lists: LISTS, checks: CHECKS, rate: M.rate, budget: M.budget, group, at: this.at })); },
  // 有改動：記下改了哪些，等手停下來再傳
  dirty() {
    const now = Date.now(), a = this.was, b = this.snapshot(), ids = d => new Set([...d.personal, ...Object.keys(LKEYS).flatMap(k => d.lists[k])].map(x => x.id)), A = ids(a), B = ids(b);
    for (const id of A) if (!B.has(id)) this.at["x:" + id] = now;
    for (const id of B) if (!A.has(id) && this.at["x:" + id]) this.at["x:" + id] = now;
    for (const id in { ...a.checks, ...b.checks }) if (!a.checks[id] !== !b.checks[id]) this.at["c:" + id] = now;
    for (const k of ["rate", "budget", "group"]) if (a[k] !== b[k]) this.at[k] = now;
    this.was = b; store.set("at", this.at); store.set("dirty", true);
    clearTimeout(this.timer); if (this.logged()) this.timer = setTimeout(() => this.sync(), 1200);
  },
  // a：這支手機　b：雲端
  merge(a, b) {
    const ta = a.at, tb = b.at || {}, at = { ...tb }, late = k => (ta[k] || 0) > (tb[k] || 0), L = b.lists || {}, C = b.checks || {};
    for (const k in ta) if (late(k)) at[k] = ta[k];
    // 只有一邊有的留著，除非另一邊後來刪掉了。stock：data.js 寫好的項目，雲端沒有就是以前刪掉的，不要從這支手機帶回去
    const stock = new Set(Object.keys(LKEYS).flatMap(k => T[k]).map(x => x.id));
    const join = (x, y) => [...y.filter(i => x.some(j => j.id === i.id) || !late("x:" + i.id)), ...x.filter(i => { const k = "x:" + i.id; return !y.some(j => j.id === i.id) && !((tb[k] || 0) > (ta[k] || 0)) && (ta[k] || !stock.has(i.id)); })];
    const lists = {}; for (const k in LKEYS) lists[k] = Array.isArray(L[k]) ? join(a.lists[k], L[k]) : a.lists[k];
    // 雲端補過哪些新項目。沒補過的留給 addNewItems 補；這支手機補了又刪掉的，算補過
    const adds = T.LIST_ADDS || [], seen = Array.isArray(L.seen) ? L.seen : b.lists ? adds.filter(x => x.old).map(addKey) : a.lists.seen;
    lists.seen = [...seen, ...adds.filter(x => !seen.includes(addKey(x)) && a.lists.seen.includes(addKey(x)) && at["x:" + x.id]).map(addKey)];
    const checks = {}; for (const id in { ...C, ...a.checks }) if ((late("c:" + id) ? a.checks : C)[id]) checks[id] = true;
    const last = k => late(k) || b[k] == null ? a[k] : b[k];
    return { personal: join(a.personal, b.personal || []), lists, checks, rate: last("rate"), budget: last("budget"), group: last("group"), at };
  },
  // 雲端那份，以前的網站也在用。它存的時候整份蓋掉、不記時間，不過 checks 裡它看不懂的東西會原封不動帶著。
  // 所以時間和「這次存了哪些」都放在 checks["~"]：下次拿來比，就知道它改了什麼，算是它存檔那時候改的
  pack({ at, lists: { bag, ...lists }, checks, ...d }) {
    const ids = l => l.map(x => x.id), { personal, ...set } = d, t = Date.now();
    return { ...d, lists, checks: { ...checks, "~": { t, at, bag, had: { personal: ids(personal), todo: ids(lists.todo), shopping: ids(lists.shopping) }, on: Object.keys(checks).filter(id => checks[id]), ...set } }, savedAt: t };
  },
  unpack({ savedAt: t, ...d }) {
    const { "~": was, ...checks } = d.checks || {}; d.checks = checks; if (!was) return d; // 還沒有記號：從來沒被這個網站存過
    const at = d.at = { ...was.at }, L = { ...d.lists }; d.ours = was.t === t; // ours：最後是這個網站存的
    // 少掉的是它刪的。多出來的是它加的，除非早就刪掉了：它打開時會把自己手機裡的帳又加回去
    const left = (k, l) => { if (!Array.isArray(l)) return was[k]; const had = was.had[k] || []; for (const id of had) if (!l.some(x => x.id === id)) at["x:" + id] = t; return l.filter(x => had.includes(x.id) || !was.at["x:" + x.id]); };
    d.personal = left("personal", d.personal || []); for (const k in LKEYS) L[k] = left(k, L[k]); d.lists = L; // 它沒有行李那張，存的時候會不見
    for (const id of new Set([...was.on, ...Object.keys(checks)])) if (was.on.includes(id) !== !!checks[id]) at["c:" + id] = t;
    for (const k of ["rate", "budget", "group"]) if (d[k] !== was[k]) at[k] = t;
    return d;
  },
  // 寫成固定的順序，才比得出來兩份一不一樣
  text(d) { const by = o => Object.entries(o || {}).filter(x => x[1]).sort((x, y) => x[0] < y[0] ? -1 : 1), L = d.lists || {}; return JSON.stringify([d.personal, Object.keys(LKEYS).map(k => L[k]), [...(L.seen || [])].sort(), by(d.checks), d.rate, d.budget, d.group, by(d.at)]); },
  apply(d) {
    const old = this.text(this.snapshot());
    store._applying = true;
    M.personal = d.personal; for (const k in LKEYS) LISTS[k] = d.lists[k]; LISTS.seen = d.lists.seen; addNewItems(); CHECKS = d.checks; this.at = d.at;
    if (d.rate > 0) M.rate = d.rate; if (d.budget >= 0) M.budget = d.budget; if (d.group === "all" || GIDS.includes(d.group)) group = d.group;
    for (const [k, v] of Object.entries({ personal: M.personal, lists: LISTS, checks: CHECKS, rate: M.rate, budget: M.budget, group, at: this.at })) store.set(k, v);
    store._applying = false; this.was = this.snapshot();
    if (window.__ready && this.text(this.was) !== old) redrawAll();
  },
  // 跟雲端對一次：先看雲端現在的樣子，合併好，有不一樣才存回去。都存好了回傳 true。一次只跑一個，後面的排隊
  async sync(cloud) {
    if (this.run) { await this.run; return cloud === undefined && !store.get("dirty", false) || this.sync(cloud); }
    clearTimeout(this.timer); this.run = this.once(cloud); const ok = await this.run; this.run = null; return ok;
  },
  // cloud：雲端的資料，已經拿到的話就不用再問一次；新帳號是 null
  async once(cloud) {
    if (!this.logged()) return false;
    const who = { name: M.me, pin: this.pin };
    try {
      if (cloud === undefined) {
        const r = await api.post({ action: "getMe", ...who }); if (M.me !== who.name) return false;
        if (!r.ok) { if (/個人密碼/.test(r.error)) { this.pin = ""; store.set("pin", ""); renderMoney(); toast("請重新登入"); } return false; }
        cloud = r.data;
      }
      const now = cloud && this.unpack(cloud); if (now) this.apply(this.merge(this.snapshot(), now));
      const next = this.snapshot(), same = this.text(next);
      // 以前的網站存過的，就算內容一樣也要重存一次：換上新的記號，下次才比得準
      if (!(now && now.ours && same === this.text(now)) && !(await api.post({ action: "saveMe", ...who, data: this.pack(next) })).ok) return false;
      if (M.me !== who.name) return false;
      const clean = this.text(this.snapshot()) === same; store.set("dirty", !clean); return clean; // 傳的時候又改了東西：dirty 已經排好下一次
    } catch { return false; }
  },
  clearLocal() {
    clearTimeout(this.timer); store._applying = true;
    M.personal = []; Object.assign(LISTS, newLists()); CHECKS = {}; M.rate = RATE0; M.budget = 0; this.at = {}; this.was = this.snapshot();
    for (const k of ["personal", "lists", "checks", "rate", "budget", "at", "dirty"]) localStorage.removeItem("kt_" + k);
    store._applying = false;
  }
};
hold(() => { Acct.pin = store.load("pin", ""); Acct.at = store.load("at", {}); });
window.__acctDirty = () => Acct.dirty();
// 帳、清單、行程可能都換了（從雲端下來的、另一份存的）：每一頁都重寫
function redrawAll() {
  window.__renderPrep(); curDay = Math.max(curDay, firstDay()); renderGroupSel(); renderRail(); renderDay(T.days[curDay], true); refreshMoney(); renderHome();
}
// 上一版不記時間。換過來的時候還有沒傳上去的，就當作剛剛才改的，才不會被雲端舊的蓋掉
if (store.get("at", null) === null && store.get("dirty", false) && Acct.logged()) {
  const t = Date.now(), gone = k => T[k].filter(x => !LISTS[k].some(y => y.id === x.id)).map(x => "x:" + x.id);
  for (const k of ["rate", "budget", "group", ...Object.keys(CHECKS).map(id => "c:" + id), ...Object.keys(LKEYS).flatMap(gone)]) Acct.at[k] = t;
  store.set("at", Acct.at);
}
Acct.was = Acct.snapshot();


const fmtJ = n => (Math.round(n) < 0 ? "−" : "") + "¥" + Math.abs(Math.round(n)).toLocaleString();
const fmtT = n => (Math.round(n) < 0 ? "−" : "") + "NT$" + Math.abs(Math.round(n)).toLocaleString();
const toJ = (a, c) => c === "JPY" ? a : a / M.rate;
const toT = (a, c) => c === "TWD" ? a : a * M.rate;
const fmtOrig = (a, c) => c === "JPY" ? fmtJ(a) : "NT$" + (+a).toLocaleString(undefined, { maximumFractionDigits: 2 });
// 今天幾號。旅行中照日本的日期：手機沒有自己換時區，半夜記的帳也不會算成前一天
const today = () => { const st = tripState(); if (st.idx >= 0 && !st.before && !st.after) return jstNow().toISOString().slice(0, 10); const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const shortDate = s => { const [, m, d] = s.split("-"); return `${+m}/${+d}`; };

function splitEqual(amount, names, cur) {
  const unit = cur === "JPY" ? 1 : 0.01, total = Math.round(amount / unit), n = names.length;
  const base = Math.floor(total / n), rem = total - base * n, out = {};
  names.forEach((nm, i) => out[nm] = +((base + (i < rem ? 1 : 0)) * unit).toFixed(2));
  return out;
}

// 目前看得到的分帳資料（伺服器快取＋還沒上傳的）
function sharedView() {
  const del = new Set(M.pending.filter(p => p.action === "delete").map(p => p.id));
  const recs = M.cache.records.filter(r => !del.has(r.id)).map(r => ({ ...r }));
  M.pending.filter(p => p.action === "add").forEach(p => { if (!recs.some(r => r.id === p.rec.id)) recs.push({ ...p.rec, _pending: true }); });
  const members = [...M.cache.members];
  if (M.me && !members.includes(M.me)) members.push(M.me);
  return { members, records: recs };
}

// 一次只跑一個，後面的排隊。同時跑兩個的話，還沒上傳成功的分帳會被另一個從待上傳裡拿掉
let syncing = null, syncAt = 0;
const sameJob = (x, y) => x.action === y.action && (x.id || x.rec.id) === (y.id || y.rec.id); // 待上傳的同一件事
function sync(quiet) {
  if (syncing) return syncing.then(() => sync(quiet));
  return (syncing = syncOnce(quiet).finally(() => { syncing = null; }));
}
async function syncOnce(quiet) {
  if (remote && !M.key) return;
  try {
    // 先上傳離線時記的
    while (M.pending.length) {
      const p = M.pending[0];
      const r = await api.post(p);
      if (!r.ok && r.error === "密碼錯誤") throw new Error("密碼錯誤");
      // 個人密碼驗證失敗：先留在手機，不要丟掉這筆
      if (!r.ok && /重新登入|個人密碼|太多次/.test(r.error || "")) throw new Error("relogin");
      M.pending = M.pending.filter(x => !sameJob(x, p)); store.set("pending", M.pending);
    }
    const data = await api.list();
    if (!data.ok) throw new Error(data.error || "讀取失敗");
    M.cache = { members: data.members || [], records: data.records || [], flights: data.flights || {} };
    if (window.renderFlights) renderFlights();
    store.set("cache", M.cache);
    M.online = true; syncAt = Date.now();
    if (!quiet) toast("已同步");
  } catch (e) {
    M.online = false;
    if (e.message === "密碼錯誤") { M.key = ""; store.set("key", ""); toast("團體密碼錯誤，請重新輸入"); }
    else if (e.message === "relogin") toast("個人密碼驗證失敗，分帳先存在手機；請到記帳頁重新登入");
    else if (!quiet) toast("離線中，連上網路後會自動上傳");
  }
  refreshMoney();
}
// 背景同步完更新記帳頁：正在打字就先不動，打到一半的內容要留著
function refreshMoney() {
  if (typingIn($("#mView"))) { renderWho(); updateBanners(); return; }
  readForm(); renderMoney();
}

function renderWho() {
  const w = $("#who");
  if (!Acct.logged()) { w.innerHTML = `<span>還沒登入：個人帳先存在這支手機，登入後會跟著帳號走</span>`; return; }
  w.innerHTML = `<span><b>${esc(M.me)}</b>，資料跟著帳號同步</span>${!remote ? '<i class="pend">單機測試模式</i>' : ""}<button class="btn txt sm" id="rename">改名</button><button class="btn txt sm" id="logout">登出</button>`;
}

// 登入表單：封面、航班、記帳三個地方共用（送出在 initTabs 統一處理）
function joinForm(msg) {
  return `<form class="join">
    <h3>登入</h3>
    <p class="hint">${esc(msg || "")}輸入之前用的暱稱和個人密碼，個人帳、清單和設定都會回來。第一次來就填想用的暱稱，會先問你要不要建立帳號。</p>
    <label class="fld"><span>暱稱（最多 30 字）</span><input class="in jName" maxlength="30" value="${esc(M.me)}" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false"></label>
    <label class="fld"><span>個人密碼（4–30 字，自己記得就好）</span><input class="in jPin" type="password" maxlength="30" autocomplete="current-password"></label>
    ${remote ? `<label class="fld"><span>團體密碼</span><input class="in jKey" type="password" value="${esc(M.key)}" autocomplete="off"></label>` : `<p class="hint">共用帳本還沒設定，現在是單機測試模式。</p>`}
    <p class="join-q" role="alert" hidden></p>
    <button class="btn full pri" type="submit" data-join>登入</button>
  </form>`;
}

function renderMoney() {
  renderWho();
  if (window.renderFlights) renderPick();
  if (window.__ready) updateBanners();
  $$("#mtabs button").forEach(b => { b.classList.toggle("on", b.dataset.m === M.tab); b.setAttribute("aria-pressed", b.dataset.m === M.tab); });
  const v = $("#mView");
  v.classList.toggle("wide", M.tab === "mine" || (M.tab === "group" && Acct.logged()));
  v.innerHTML = M.tab === "add" ? viewAdd() : M.tab === "mine" ? viewMine() : viewGroup();
}

function viewAdd() {
  const f = M.form, sv = sharedView(), needJoin = f.kind === "s" && !Acct.logged(), nt = f.cur === "TWD";
  const chip = (on, data, html) => `<button type="button" class="chip${on ? " on" : ""}" aria-pressed="${!!on}" ${data}>${html}</button>`;
  let shared = "";
  if (f.kind === "s" && !needJoin) {
    if (!f.splitTouched) f.split = [...sv.members];
    if (!f.payer || !sv.members.includes(f.payer)) f.payer = M.me;
    const amt = parseFloat(f.amt) || 0, eq = f.split.length ? splitEqual(amt, f.split, f.cur) : {};
    shared = `
      <label class="fld"><span>誰付的</span><select class="in" id="fPayer">${sv.members.map(m => `<option ${m === f.payer ? "selected" : ""}>${esc(m)}</option>`).join("")}</select></label>
      <div class="fld"><span>分給誰（${f.split.length} 人）</span>
        <div class="chips">${sv.members.map(m => chip(f.split.includes(m), `data-sp="${esc(m)}"`, esc(m))).join("")}</div>
        <div class="row2"><button class="btn txt" data-q="all">全選</button><button class="btn txt" data-q="none">清除</button></div>
        ${sv.members.length < 2 ? `<p class="hint">目前群組只有你一個人，等其他人加入後就能選他們。</p>` : ""}
      </div>
      <div class="fld"><span>分法</span><div class="chips">${chip(f.mode === "eq", `data-md="eq"`, "均分")}${chip(f.mode === "cu", `data-md="cu"`, "自訂金額")}</div>
        ${f.mode === "eq" ? `<p class="hint mt" id="eqHint">${f.split.length && amt ? `每人約 ${fmtOrig(Object.values(eq)[0], f.cur)}` : ""}</p>` :
          `<div class="custom">${f.split.map(m => `<span>${esc(m)}</span><input class="in cu" type="number" inputmode="decimal" data-cu="${esc(m)}" value="${f.custom?.[m] ?? ""}" placeholder="0" aria-label="${esc(m)} 的金額">`).join("")}</div><p class="hint mt" id="cuSum"></p>`}
      </div>`;
  }
  return `<section>
    <div class="tog"><button data-k="p" class="${f.kind === "p" ? "on" : ""}" aria-pressed="${f.kind === "p"}">個人</button><button data-k="s" class="${f.kind === "s" ? "on" : ""}" aria-pressed="${f.kind === "s"}">分帳</button></div>
    ${needJoin ? joinForm("要分帳，先登入。") : `
    <div class="amt${nt ? " nt" : ""}"><label><span>${nt ? "NT$" : "¥"}</span><input class="in" id="fAmt" type="number" inputmode="${nt ? "decimal" : "numeric"}" enterkeyhint="done" placeholder="0" aria-label="金額" value="${esc(f.amt ?? "")}"></label>
      <select class="in" id="fCur" aria-label="幣別"><option value="JPY" ${nt ? "" : "selected"}>日圓</option><option value="TWD" ${nt ? "selected" : ""}>台幣</option></select></div>
    <div class="quick">${(nt ? [100, 300, 500, 1000] : [500, 1000, 3000, 5000]).map(v => `<button class="chip" data-amt="${v}">${v.toLocaleString()}</button>`).join("")}</div>
    <div class="fld"><span>分類</span><div class="cats">${CATS.map(c => chip(f.cat === c, `data-cat="${c}"`, c)).join("")}</div></div>
    <label class="fld"><span>備註</span><input class="in" id="fNote" maxlength="40" placeholder="例如：一蘭拉麵" value="${esc(f.note || "")}"></label>
    <label class="fld"><span>日期</span><input class="in" id="fDate" type="date" value="${f.date || today()}"></label>
    ${shared}
    <button class="btn full pri" id="fSave">記下來</button>`}
  </section>`;
}

function mineList() {
  const sv = sharedView(), list = [];
  M.personal.forEach(r => list.push({ ...r, kind: "p", mine: r.amount }));
  if (M.me) sv.records.forEach(r => { if (r.split && M.me in r.split) list.push({ ...r, kind: "s", mine: r.split[M.me] }); });
  return list.sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || 0) - (a.createdAt || 0));
}

function viewMine() {
  const list = mineList();
  const totJ = list.reduce((s, r) => s + toJ(r.mine, r.currency), 0), totT = totJ * M.rate;
  const pct = M.budget ? Math.min(100, totT / M.budget * 100) : 0;
  const byCat = {}; list.forEach(r => byCat[r.category] = (byCat[r.category] || 0) + toJ(r.mine, r.currency));
  const maxCat = Math.max(1, ...Object.values(byCat));
  const groups = {}; list.forEach(r => (groups[r.date] = groups[r.date] || []).push(r));
  return `
  <section class="m-a">
    <p class="hint">我的總花費（含分帳份額）</p>
    <div class="big">${fmtJ(totJ)}<small>約 ${fmtT(totT)}</small></div>
    ${M.budget ? `<div class="bar"><i style="width:${pct}%"></i></div>
      <p class="hint">預算 ${fmtT(M.budget)}，${totT > M.budget ? `<span class="neg">超支 ${fmtT(totT - M.budget)}</span>` : `剩 ${fmtT(M.budget - totT)}`}</p>` : `<p class="hint">在下面的設定填預算，這裡就會顯示還剩多少。</p>`}
    ${list.length ? `<div class="mt">${CATS.filter(c => byCat[c]).map(c => `<div class="cat"><span>${c}</span><div class="bar"><i style="width:${byCat[c] / maxCat * 100}%"></i></div><span class="v">${fmtJ(byCat[c])}</span></div>`).join("")}</div>` : ""}
  </section>
  <section class="m-b"><h3 class="sec">紀錄<small>${list.length} 筆</small></h3>
    ${list.length ? Object.keys(groups).map(d => {
      const sub = groups[d].reduce((s, r) => s + toJ(r.mine, r.currency), 0);
      return `<div class="dayh"><span>${d ? shortDate(d) : "—"}</span><span>${fmtJ(sub)}</span></div>` + groups[d].map(r => `
        <div class="rec">
          <div class="rt">${esc(r.note || r.category)}${r._pending ? '<i class="pend">待上傳</i>' : ""}
            <small>${r.note ? esc(r.category) + "，" : ""}${r.kind === "s" ? `分帳，${esc(r.payer)} 付 ${fmtOrig(r.amount, r.currency)}` : "個人"}</small></div>
          <div class="ra">${fmtOrig(r.mine, r.currency)}<small>約 ${r.currency === "JPY" ? fmtT(toT(r.mine, "JPY")) : fmtJ(toJ(r.mine, "TWD"))}</small></div>
          ${r.kind === "p" ? `<button class="x" data-delp="${esc(r.id)}" aria-label="刪除「${esc(r.note || r.category)}」">${X}</button>` : ""}
        </div>`).join("");
    }).join("") : `<div class="empty">還沒有紀錄。到「記一筆」輸入金額，這裡就會出現。</div>`}
  </section>
  <section class="m-c"><h3 class="sec">設定</h3>
    <label class="fld"><span>匯率：1 日圓 = ? 台幣</span><input class="in" id="sRate" type="number" step="0.001" inputmode="decimal" value="${M.rate}"></label>
    <label class="fld"><span>我的預算（台幣）</span><input class="in" id="sBudget" type="number" inputmode="numeric" value="${M.budget || ""}" placeholder="例如 30000"></label>
    <div class="row2 mt"><button class="btn sm pri" id="sSave">儲存設定</button><button class="btn sm" id="exJson">備份（JSON）</button><button class="btn sm" id="exCsv">匯出 CSV</button><button class="btn sm" id="imJson">匯入備份</button></div>
    <input type="file" id="imFile" accept="application/json" hidden>
    <p class="hint mt">${Acct.logged() ? "個人帳會跟著帳號同步，換手機登入就會回來。想多留一份，可以按「備份」。" : "還沒登入，個人帳只存在這支手機。換手機或清除瀏覽器資料前，先登入或按「備份」。"}</p>
  </section>`;
}

function balances(sv) {
  const b = {}; sv.members.forEach(m => b[m] = { paid: 0, owe: 0 });
  sv.records.forEach(r => {
    const p = b[r.payer] || (b[r.payer] = { paid: 0, owe: 0 });
    p.paid += toJ(r.amount, r.currency);
    Object.entries(r.split || {}).forEach(([n, a]) => (b[n] || (b[n] = { paid: 0, owe: 0 })).owe += toJ(a, r.currency));
  });
  return b;
}
function settle(b) {
  const cr = [], db = [];
  Object.entries(b).forEach(([n, x]) => { const net = Math.round(x.paid - x.owe); if (net > 0) cr.push([n, net]); else if (net < 0) db.push([n, -net]); });
  cr.sort((a, c) => c[1] - a[1]); db.sort((a, c) => c[1] - a[1]);
  const out = []; let i = 0, j = 0;
  while (i < db.length && j < cr.length) {
    const amt = Math.min(db[i][1], cr[j][1]);
    if (amt > 0) out.push([db[i][0], cr[j][0], amt]);
    db[i][1] -= amt; cr[j][1] -= amt;
    if (db[i][1] <= 0) i++; if (cr[j][1] <= 0) j++;
  }
  return out;
}

function viewGroup() {
  if (!Acct.logged()) return joinForm("登入後才看得到團體分帳。");
  const sv = sharedView(), b = balances(sv), st = settle(b);
  const pend = M.pending.length;
  const status = !remote ? `<i class="dot warn"></i>單機測試模式（共用帳本還沒設定）`
    : M.online === false ? `<i class="dot warn"></i>離線中${pend ? `，${pend} 筆待上傳` : ""}`
    : `<i class="dot ok"></i>已連線${pend ? `，${pend} 筆待上傳` : ""}`;
  const recs = [...sv.records].sort((a, c) => (c.date || "").localeCompare(a.date || "") || (c.createdAt || 0) - (a.createdAt || 0));
  // 每個人的帳。金額超過八個字，手機上一列放不下，名字自己佔一列
  const each = Object.entries(b).map(([n, x]) => { const net = x.paid - x.owe; return [n, fmtJ(x.paid), fmtJ(x.owe), (net > .5 ? "+" : "") + fmtJ(net), net > .5 ? "pos" : net < -.5 ? "neg" : ""]; }), two = each.some(x => x.slice(1, 4).some(s => s.length > 8)) ? " two" : "";
  return `
  <section class="m-a">
    <div class="status"><span>${status}</span><button class="btn sm" id="gSync">重新整理</button></div>
    <h3 class="sec mt">結算建議</h3>
    ${st.length ? st.map(([f, t, a]) => `<div class="settle"><p><span>${esc(f)}</span><i>→</i><span>${esc(t)}</span></p><b>${fmtJ(a)}<small>約&nbsp;${fmtT(a * M.rate)}</small></b></div>`).join("") : `<div class="empty">目前大家都不欠錢</div>`}
    <p class="hint mt">轉帳次數最少的算法，台幣照你設定的匯率。</p>
  </section>
  <section class="m-b"><h3 class="sec">所有分帳紀錄<small>${recs.length} 筆</small></h3>
    ${recs.length ? recs.map(r => `<div class="rec">
      <div class="rt">${esc(r.note || r.category)}${r._pending ? '<i class="pend">待上傳</i>' : ""}
        <small>${chunks(`${r.date ? shortDate(r.date) + " " : ""}${esc(r.payer)} 付，`, `分 ${Object.keys(r.split || {}).length} 人，`, `${esc(r.createdBy)} 記`)}</small></div>
      <div class="ra">${fmtOrig(r.amount, r.currency)}</div>
      ${r.createdBy === M.me ? `<button class="x" data-dels="${esc(r.id)}" aria-label="刪除「${esc(r.note || r.category)}」">${X}</button>` : ""}</div>`).join("") : `<div class="empty">還沒有分帳紀錄</div>`}
  </section>
  <section class="m-c"><h3 class="sec">每個人的帳<small>${sv.members.length} 人</small></h3>
    <div class="bal h${two}"><span>成員</span><span>先墊</span><span>應分攤</span><span>差額</span></div>
    ${each.map(([n, paid, owe, net, cls]) => `<div class="bal${two}"><span>${esc(n)}${n === M.me ? "（我）" : ""}</span><span>${paid}</span><span>${owe}</span><span class="${cls}">${net}</span></div>`).join("")}
    <p class="hint mt">差額是正的，別人要還你；負的，你要還別人。</p>
  </section>`;
}

function readForm() {
  const f = M.form;
  if ($("#fAmt")) f.amt = $("#fAmt").value;
  if ($("#fCur")) f.cur = $("#fCur").value;
  if ($("#fDate")) f.date = $("#fDate").value;
  if ($("#fNote")) f.note = $("#fNote").value;
  if ($("#fPayer")) f.payer = $("#fPayer").value;
  $$(".cu").forEach(i => { f.custom = f.custom || {}; f.custom[i.dataset.cu] = i.value; });
}

async function saveRecord() {
  readForm();
  const f = M.form, amount = parseFloat(f.amt);
  if (!(amount > 0)) return toast("請輸入金額");
  const base = { id: uid(), date: f.date || today(), amount, currency: f.cur, category: f.cat, note: (f.note || "").trim(), createdAt: Date.now() };
  if (f.kind === "p") {
    M.personal.push(base); if (!store.set("personal", M.personal) && !Acct.logged()) { M.personal.pop(); return; } // 沒有存進去：寫好的留在表單裡
    toast("已記到個人帳");
  } else {
    if (!f.split.length) return toast("至少要分給一個人");
    let split;
    if (f.mode === "eq") split = splitEqual(amount, f.split, f.cur);
    else {
      split = {}; let sum = 0;
      f.split.forEach(m => { const v = parseFloat(f.custom?.[m]) || 0; split[m] = v; sum += v; });
      if (Math.abs(sum - amount) > (f.cur === "JPY" ? 0.5 : 0.01)) return toast(`自訂金額加總 ${fmtOrig(sum, f.cur)}，跟總額不一樣`);
    }
    const rec = { ...base, payer: f.payer || M.me, split, createdBy: M.me };
    M.pending.push({ action: "add", rec }); store.set("pending", M.pending);
    toast("已記到分帳");
    sync(true);
  }
  M.form = { kind: f.kind, cur: f.cur, cat: f.cat, split: f.split, splitTouched: f.splitTouched, mode: "eq", payer: f.payer, date: f.date };
  renderMoney();
}

// 比對暱稱時不管大小寫、全形半形：手機會自動把第一個字母變大寫，電腦不會
const nameKey = s => String(s).normalize("NFKC").trim().toLowerCase();
// 名單裡沒有這個暱稱時先問一次，免得打錯字變成新帳號（改了暱稱就重來）
function askNew(root, name) {
  if (name) root.dataset.fresh = name; else delete root.dataset.fresh;
  const q = $(".join-q", root); q.hidden = !name;
  q.textContent = name ? `名單裡沒有「${name}」。以前登入過的話，先檢查暱稱有沒有打錯；第一次來的話，按下面的按鈕建立帳號。` : "";
  $("[data-join]", root).textContent = name ? "建立新帳號" : "登入";
}
async function doJoin(root) {
  let name = ($(".jName", root).value || "").trim(); const pin = ($(".jPin", root).value || "").trim();
  if (!name) return toast("請輸入暱稱");
  if (pin.length < 4) return toast("個人密碼至少 4 個字");
  if (remote) { M.key = ($(".jKey", root).value || "").trim(); if (!M.key) return toast("請輸入團體密碼"); store.set("key", M.key); }
  const btn = $("[data-join]", root);
  if (btn) { if (btn.classList.contains("busy")) return; btn.classList.add("busy"); btn.textContent = "登入中"; }
  const done = () => { if (btn && btn.isConnected) { btn.classList.remove("busy"); btn.textContent = root.dataset.fresh ? "建立新帳號" : "登入"; } };
  try {
    let r = null;
    if (root.dataset.fresh !== name) {
      const l = await api.list(), all = l.members || [], hit = all.find(n => n === name) || all.find(n => nameKey(n) === nameKey(name));
      if (!l.ok) r = l; else if (hit) name = hit; else { askNew(root, name); return done(); }
    }
    if (!r) r = await api.post({ action: "join", name, pin });
    done();
    if (!r.ok) { if (r.error === "密碼錯誤") { M.key = ""; store.set("key", ""); toast("團體密碼錯誤"); return; } return toast(r.error || "登入失敗"); }
    if (document.activeElement) document.activeElement.blur(); // 收起鍵盤，下面的畫面才會更新
    // 換了帳號：先清掉這支手機上別人的個人資料。有還沒傳上去的，先問是不是同一個人（例如在別台改了名字）
    if (M.me && M.me !== name && !(store.get("dirty", false) && confirm(`這支手機上有「${M.me}」還沒傳上去的帳或清單。你就是「${M.me}」的話按「確定」，會放進「${name}」這個帳號；不是的話按「取消」，會清掉。`))) Acct.clearLocal();
    M.me = name; store.set("me", name); Acct.pin = pin; store.set("pin", pin); M.form.splitTouched = false; store.set("guest", false);
    if (remote && !("data" in r)) toast("登入了，但 Apps Script 還是舊版，個人資料還不會同步，請照步驟更新");
    else { Acct.sync(r.data || null); toast(r.data ? `歡迎回來，${name}` : r.exists ? `登入成功，${name}` : `帳號建立好了，${name}`); }
    window.__afterLogin && window.__afterLogin();
    await sync(true);
    loadItin();
    if (window.__ready) renderHome();
  } catch (e) { done(); toast(e && e.name === "AbortError" ? "Google 回應太久，請再按一次" : "連不上共用帳本，請確認網路或 Apps Script 有沒有部署好"); }
}

// 還沒傳上去的先傳。都傳好了回傳 true
const unsent = () => M.pending.length > 0 || store.get("dirty", false);
async function flush() { if (unsent()) { await sync(true); await Acct.sync(); } return !unsent(); }
async function doRename() {
  const to = (prompt("新的暱稱（最多 30 字）", M.me) || "").trim().slice(0, 30);
  if (!to || to === M.me) return;
  if (!await flush()) return toast("改名需要網路"); // 用舊名字記的分帳要先傳上去，才會一起改
  try {
    const r = await api.post({ action: "rename", from: M.me, to, pin: Acct.pin });
    if (!r.ok) return toast(r.error || "改名失敗");
    M.me = to; store.set("me", to); M.form.splitTouched = false; M.form.payer = ""; toast("已改名"); sync(true);
  } catch { toast("改名需要網路"); }
}
async function doLogout() {
  if (!confirm("登出後，這支手機上的個人帳和清單會清掉（雲端的資料還在，重新登入就會回來）。確定登出？")) return;
  if (!await flush()) return toast("現在連不上，還有資料沒傳上去。先不登出，等有網路再試一次");
  Acct.clearLocal(); M.me = Acct.pin = ""; store.set("me", ""); store.set("pin", ""); location.reload();
}

function download(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function initMoney() {
  $("#mtabs").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; readForm(); M.tab = b.dataset.m; renderMoney(); });
  $("#who").addEventListener("click", e => {
    if (e.target.id === "rename") doRename();
    if (e.target.id === "logout") doLogout();
  });
  const v = $("#mView");
  v.addEventListener("click", e => {
    const t = e.target.closest("button"); if (!t) return;
    const f = M.form;
    if (t.dataset.k) { readForm(); f.kind = t.dataset.k; renderMoney(); }
    else if (t.dataset.cat) { readForm(); f.cat = t.dataset.cat; renderMoney(); }
    else if (t.dataset.sp) { readForm(); const n = t.dataset.sp; f.split = f.split.includes(n) ? f.split.filter(x => x !== n) : [...f.split, n]; f.splitTouched = true; renderMoney(); }
    else if (t.dataset.q) { readForm(); f.split = t.dataset.q === "all" ? [...sharedView().members] : []; f.splitTouched = t.dataset.q !== "all"; renderMoney(); }
    else if (t.dataset.md) { readForm(); f.mode = t.dataset.md; renderMoney(); }
    else if (t.dataset.amt) { readForm(); f.amt = t.dataset.amt; renderMoney(); }
    else if (t.id === "fSave") saveRecord();
    else if (t.id === "gSync") { sync(false); Acct.sync(); }
    else if (t.dataset.delp) { const at = M.personal.findIndex(r => r.id === t.dataset.delp), gone = M.personal[at]; if (!gone) return;
      const keep = list => { M.personal = list; store.set("personal", M.personal); renderMoney(); };
      keep(M.personal.filter(r => r !== gone));
      toast(`刪掉了這筆 ${fmtOrig(gone.amount, gone.currency)}`, ["復原", () => { if (!M.personal.some(r => r.id === gone.id)) keep([...M.personal.slice(0, at), gone, ...M.personal.slice(at)]); }]);
    }
    else if (t.dataset.dels) { if (confirm("刪除這筆分帳？所有人都會看不到。")) { const id = t.dataset.dels; if (M.pending.some(p => p.action === "add" && p.rec.id === id)) M.pending = M.pending.filter(p => !(p.action === "add" && p.rec.id === id)); else M.pending.push({ action: "delete", id, by: M.me }); store.set("pending", M.pending); renderMoney(); sync(true); } }
    else if (t.id === "sSave") {
      const r = parseFloat($("#sRate").value), bgt = parseFloat($("#sBudget").value) || 0;
      if (r > 0) { M.rate = r; store.set("rate", r); }
      M.budget = bgt; store.set("budget", bgt); toast("設定已儲存"); renderMoney();
    }
    else if (t.id === "exJson") download(`japan-trip-ledger-${today()}.json`, JSON.stringify({ app: "kansai2027", personal: M.personal, rate: M.rate, budget: M.budget, me: M.me }, null, 2), "application/json");
    else if (t.id === "exCsv") {
      const rows = [["日期", "類型", "分類", "備註", "我的金額", "幣別", "約台幣"]];
      mineList().forEach(r => rows.push([r.date, r.kind === "s" ? "分帳" : "個人", r.category, r.note || "", r.mine, r.currency, Math.round(toT(r.mine, r.currency))]));
      download(`japan-trip-ledger-${today()}.csv`, "﻿" + rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n"), "text/csv");
    }
    else if (t.id === "imJson") $("#imFile").click();
  });
  v.addEventListener("change", async e => {
    if (e.target.id === "imFile" && e.target.files[0]) {
      try {
        const d = JSON.parse(await e.target.files[0].text());
        const ids = new Set(M.personal.map(r => r.id)); let n = 0;
        (d.personal || []).forEach(r => { if (!ids.has(r.id)) { M.personal.push(r); n++; } });
        store.set("personal", M.personal); toast(`匯入 ${n} 筆`); renderMoney();
      } catch { toast("檔案格式不對"); }
    }
    if (e.target.id === "fCur" || e.target.id === "fPayer") { readForm(); renderMoney(); }
  });
  v.addEventListener("input", e => {
    if (e.target.id === "fAmt" && M.form.kind === "s" && M.form.mode === "eq") {
      const f = M.form, amt = parseFloat(e.target.value) || 0;
      const names = f.split, eq = $("#eqHint");
      if (eq) eq.textContent = names.length && amt ? `每人約 ${fmtOrig(Object.values(splitEqual(amt, names, f.cur))[0], f.cur)}` : "";
    }
    if (e.target.classList.contains("cu")) {
      const f = M.form; let sum = 0; $$(".cu", v).forEach(i => sum += parseFloat(i.value) || 0);
      const amt = parseFloat($("#fAmt").value) || 0, el = $("#cuSum");
      if (el) el.textContent = `加總 ${fmtOrig(sum, f.cur)} ／ 總額 ${fmtOrig(amt, f.cur)}${Math.abs(sum - amt) > (f.cur === "JPY" ? .5 : .01) ? "（還差 " + fmtOrig(amt - sum, f.cur) + "）" : " ✓"}`;
    }
  });
  // 網路恢復：手機裡有還沒上傳的才馬上傳；其他的夠舊才重讀（搭地鐵時網路斷斷續續，不要每次都重來）
  addEventListener("online", () => {
    if (M.pending.length) sync(true);
    if (store.get("dirty", false)) Acct.sync();
    refresh();
  });
  renderMoney();
  if (M.me) sync(true);
  Acct.sync();
}
// 行程、分帳超過十分鐘沒讀才重讀；天氣、匯率也看夠不夠舊
function refresh() {
  if (itinOld()) loadItin();
  if (Acct.logged() && Date.now() - syncAt > 10 * 6e4) { sync(true); Acct.sync(); }
  if ($("#app").classList.contains("on")) freshen();
}

/* =========================================================
   行程從 Google 試算表讀取（「每日」「行程」兩個分頁）
   ========================================================= */
const TYPE_ZH = { move: "交通", spot: "景點", food: "吃", note: "提醒" };
const TYPE_EN = Object.fromEntries(Object.entries(TYPE_ZH).map(([k, v]) => [v, k]));
const DEFAULT_DAYS = JSON.parse(JSON.stringify(T.days)); // 每天固定的設定（圖示、組別…），行程內容由試算表填進來
const gName = id => (T.groups.find(g => g.id === id) || {}).name || id;
const gId = n => { n = String(n).replace(/\s/g, ""); const g = T.groups.find(x => x.name.replace(/\s/g, "") === n || x.id === n); return g ? g.id : null; };
// 試算表是空的時候，把手上這份行程寫回去（第一次使用才會發生）
function itinToRows() {
  const s = store.get("itin", null) || window.ITIN_SNAPSHOT;
  return { days: s.days.map(d => [d.date, d.dow, d.title, d.stay, d.people]), items: s.items.map(r => [r.date, r.t, r.type, r.mode, r.text, r.note, r.close, r.map, r.tbd === true, r.g, r.people]) };
}
// 試算表的資料 → 網頁的行程
function applyItin(data) {
  if (!data || !data.items || !data.items.length) return false;
  const byDate = {};
  data.items.forEach(r => {
    const date = String(r.date || "").trim(); if (!date) return;
    const it = { t: String(r.t || "").trim() || "—", type: TYPE_EN[String(r.type).trim()] || "spot", text: String(r.text || "").trim() };
    if (!it.text) return;
    if (r.mode) it.mode = String(r.mode).trim();
    if (r.note) it.note = String(r.note).trim();
    if (r.close) it.close = String(r.close).trim();
    if (r.map) it.map = String(r.map).trim();
    if (r.tbd === true || /^(TRUE|是|✓|v|y)$/i.test(String(r.tbd).trim())) it.tbd = true;
    // 組別名稱本身有空格（「1/15 大阪組」），所以只用頓號、逗號分隔
    const gs = String(r.g || "").split(/[、,，;；]+/).map(gId).filter(Boolean);
    if (gs.length) it.g = gs;
    if (r.people) it.people = String(r.people).trim();
    (byDate[date] = byDate[date] || []).push(it);
  });
  const dayInfo = {}; (data.days || []).forEach(d => dayInfo[String(d.date).trim()] = d);
  T.days = DEFAULT_DAYS.map(d0 => {
    const d = JSON.parse(JSON.stringify(d0)), info = dayInfo[d.date];
    if (info) { if (info.title) d.title = String(info.title); if (info.stay) d.stay = String(info.stay); if (info.people) d.people = String(info.people); }
    d.items = byDate[d.date] || [];
    return d;
  });
  return true;
}
// 開網頁時：先用這支手機上次存下來的行程；第一次打開（或沒網路）用 itin.js 的快照；再去試算表抓最新的
T.days.forEach(d => { d.items = d.items || []; });
// itinAt：上次讀到試算表的時間。十分鐘內讀過就先不再讀，省流量；急的話行程頁最下面可以自己按
let itinAt, itinBusy = false;
hold(() => { if (!applyItin(store.load("itin", null))) applyItin(window.ITIN_SNAPSHOT); itinAt = store.load("itinAt", 0); });
const itinOld = () => Date.now() - itinAt > 10 * 6e4;
async function loadItin(ask) {
  if (!T.SHEET_URL || itinBusy) return;
  itinBusy = true; itinLine();
  let msg = "現在連不上試算表，先看手機裡存的";
  try {
    const r = await (await fetchT(`${T.SHEET_URL}?action=itin`)).json();
    if (r.ok && (!r.items || !r.items.length)) { msg = "試算表裡還沒有行程"; seedItin(); }
    else if (r.ok && await applyPatches()) msg = ""; // 有新的行程修改寫進試算表：那邊會提示，也會重新讀一次
    else if (r.ok) {
      const changed = JSON.stringify(r) !== JSON.stringify(store.get("itin", null));
      store.set("itin", r); store.set("itinAt", itinAt = Date.now());
      msg = changed ? "行程換成最新的了" : "行程沒有變，已經是最新的";
      if (changed && applyItin(r)) { renderRail(); renderDay(T.days[curDay], true); renderHome(); moreFont(); }
    }
  } catch {}
  itinBusy = false; itinLine();
  if (ask && msg) toast(msg);
}
// 「12/23 14:05」：手機上的時間
const stamp = ms => new Date(ms).toLocaleString("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
function itinLine() {
  put($("#itinSrc"), `<span>${itinAt ? `行程是 ${stamp(itinAt)} 從試算表讀的` : "行程還沒從試算表更新過"}</span><button class="btn txt" data-reload${itinBusy ? " disabled" : ""}>${itinBusy ? "讀取中" : "再讀一次"}</button>`);
}
// 把 data.js 裡的行程修改寫進試算表（每個 id 只寫一次；回傳 true 代表有寫入）
async function applyPatches() {
  if (!Acct.logged()) return false;
  const done = store.get("patchesDone", []);
  let wrote = false;
  for (const p of T.ITIN_PATCHES || []) {
    if (done.includes(p.id)) continue;
    try {
      const r = await api.post({ action: "patchItin", id: p.id, dates: p.dates, rows: p.rows });
      if (!r.ok) { if (r.error === "unknown action") toast("行程有更新，但 Apps Script 還是舊版，請更新"); break; }
      done.push(p.id); store.set("patchesDone", done);
      if (!r.skipped) wrote = true;
    } catch { break; }
  }
  if (wrote) { toast("行程已更新到試算表"); setTimeout(loadItin, 1200); }
  return wrote;
}
// 試算表還沒有行程：由登入的人把網頁上的行程寫進去（只會寫一次）
async function seedItin() {
  if (!Acct.logged()) return;
  try {
    const r = await api.post({ action: "seedItin", ...itinToRows() });
    if (r.ok && !r.skipped) { toast("已把行程寫進試算表，之後可以直接在試算表修改"); setTimeout(loadItin, 1500); }
  } catch {}
}

/* =========================================================
   主頁：倒數或第幾天、下一站、今天的行程、工具、天氣、匯率、進度
   ========================================================= */
const WX = { 0: "晴", 1: "晴時多雲", 2: "多雲", 3: "陰", 45: "霧", 48: "霧", 51: "毛毛雨", 53: "毛毛雨", 55: "毛毛雨", 56: "凍雨", 57: "凍雨", 61: "小雨", 63: "雨", 65: "大雨", 66: "凍雨", 67: "凍雨", 71: "小雪", 73: "雪", 75: "大雪", 77: "雪", 80: "陣雨", 81: "陣雨", 82: "大陣雨", 85: "陣雪", 86: "大陣雪", 95: "雷雨", 96: "雷雨", 99: "雷雨" };
const wx = c => WX[c] || "—";
const deg = n => String(Math.round(n)).replace("-", "−");
// now：主頁顯示現在天氣的城市；其他只用來查當天的預報
const CITIES = [{ k: "kyoto", name: "京都", lat: 35.0116, lon: 135.7681, now: true }, { k: "osaka", name: "大阪", lat: 34.6937, lon: 135.5023, now: true }, { k: "nara", name: "奈良", lat: 34.6851, lon: 135.8048 }];
const toMin = t => /^\d{1,2}:\d{2}$/.test(t) ? +t.split(":")[0] * 60 + +t.split(":")[1] : null;
const fmtDur = m => m >= 1440 ? `${Math.floor(m / 1440)} 天 ${Math.floor(m % 1440 / 60)} 時` : m >= 60 ? `${Math.floor(m / 60)} 小時 ${m % 60} 分` : `${m} 分`;
const hhmm = d => `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
const homeFail = {}, homeTry = {};

async function fetchWeather() {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${CITIES.map(c => c.lat).join(",")}&longitude=${CITIES.map(c => c.lon).join(",")}&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FTokyo&forecast_days=16`;
  const res = await fetchT(url, {}, 12000); if (!res.ok) throw new Error("wx");
  const r = await res.json(), arr = Array.isArray(r) ? r : [r];
  if (!arr[0] || !arr[0].daily) throw new Error("wx");
  const out = {}; CITIES.forEach((c, i) => out[c.k] = arr[i]);
  out.at = Date.now(); store.set("wx", out); return out;
}
async function fetchRate() {
  const r = await (await fetchT("https://open.er-api.com/v6/latest/JPY", {}, 12000)).json();
  if (r.result !== "success" || !r.rates || !r.rates.TWD) throw new Error("rate");
  const out = { twd: r.rates.TWD, at: r.time_last_update_unix * 1000, got: Date.now() }; store.set("fx", out); return out;
}
// 最上面的畫：出發前是八坂神社的雪，旅行中是今天要去的地方
function homeHero(st, day) {
  const key = st.before ? (T.PAGE_PRINTS || {}).home : (T.DAY_PRINTS || {})[day.date], inf = dayInfo(day);
  const cap = st.before ? `<p>第一天 ${esc(day.date)} 週${esc(day.dow)}，${esc(inf.title)}</p>` : st.after ? `<p>辛苦了。記得到記帳頁看結算建議。</p>` : `<h3>${brk(inf.title)}</h3><p>${esc(day.date)} 週${esc(day.dow)}${/^[—-]?$/.test(inf.stay || "") ? "" : `，今晚住 ${esc(inf.stay)}`}</p>`;
  return { key, stage: stage(st).map((x, i) => `<span style="--i:${i}">${x}</span>`).join(""), cap };
}
// 下一站：出發前（和飛行中）是自己的航班，旅行中是下一個行程
function homeNext(st) {
  const f = st.flight, L = f.legs, a = L[0], z = L[L.length - 1], now = Date.now(), dep = Date.parse(a.dep), arr = Date.parse(z.arr);
  if (now < arr && (st.before || now >= dep)) {
    const eve = new Date(dep + 8 * 36e5 - 864e5), mins = Math.round((dep - now) / 6e4);
    return `<button class="nx" data-flight="${T.flights.indexOf(f)}"><span class="nx-k"><b>${esc(f.date)} 週${esc(dowOf(f.date))}　${legNos(f)}</b><span>${now >= dep ? `飛行中，還有 ${fmtDur(Math.round((arr - now) / 6e4))}` : mins < 1440 ? `${fmtDur(mins)}後起飛` : "看飛行過程"}</span></span>
      <span class="nx-fl"><span><time>${localT(a.dep, a.from)}</time><span>${esc(apName(a.from, a.fromT))}</span></span><span class="ln"></span><span class="r"><time>${localT(z.arr, z.to)}</time><span>${esc(apName(z.to, z.toT))}</span></span></span>
      ${st.before && st.early ? `<span class="nx-w">凌晨的班機，${eve.getUTCMonth() + 1}/${eve.getUTCDate()} 晚上就要到機場</span>` : ""}</button>`;
  }
  if (st.after) return "";
  const d = T.days[st.idx], jn = jstNow(), nm = jn.getUTCHours() * 60 + jn.getUTCMinutes();
  const timed = dayItems(d).filter(it => toMin(it.t) != null), nxt = timed.find(it => toMin(it.t) >= nm);
  if (!nxt) return `<div class="nx"><h3>今天的行程都走完了，好好休息</h3></div>`;
  return `<div class="nx"><p class="nx-k"><b>下一站　${esc(nxt.t)}</b><span>還有 ${fmtDur(toMin(nxt.t) - nm)}</span></p><h3>${brk(nxt.text)}</h3>${nxt.note ? `<p class="hint">${esc(nxt.type === "move" ? cleanNote(nxt.note) : nxt.note)}</p>` : ""}
    ${nxt.map ? `<div class="row2"><a class="btn pri" target="_blank" rel="noopener" href="${navUrl(nxt.map)}">導航過去</a></div>` : ""}</div>`;
}
function homeDay(st, day) {
  if (st.after) return "";
  const items = dayItems(day), live = !st.before && T.days.indexOf(day) === st.idx, jn = jstNow(), nm = jn.getUTCHours() * 60 + jn.getUTCMinutes();
  // 旅行中只列現在和後面的，過去的不佔位置；出發前列第一天的前五個
  const cur = live ? [...items].reverse().find(it => toMin(it.t) != null && toMin(it.t) <= nm) : null, show = live ? items.slice(Math.max(0, items.indexOf(cur))) : items.slice(0, 5);
  return `<h3 class="sec">${live ? "今天" : "第一天"}<small>${live && cur ? `接下來 ${show.length - 1} 個` : `${items.length} 個行程`}</small></h3><ol class="mini">${show.map(it => {
    const cls = it === cur ? "now" : "";
    return `<li class="${cls}"><time>${esc(it.t)}</time><span>${brk(it.text)}</span></li>`;
  }).join("")}</ol><a class="btn txt lead-a" href="#" data-go="days">看完整行程</a>`;
}
function homeWeather() {
  const w = store.get("wx", null), jp = `<small>日本現在 ${hhmm(jstNow())}</small>`;
  if (!w || !w.kyoto) return `<h3 class="sec">天氣${jp}</h3><p class="hint">${homeFail.wx ? "目前連不上天氣服務，等一下再看" : "讀取中"}</p>`;
  const city = c => {
    const d = w[c.k]; if (!d || !d.current) return "";
    const tx = wx(d.current.weather_code), t0 = Math.max(0, d.daily.time.indexOf(new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10)));
    return `<div><h4>${c.name}</h4><div class="wx-n"><b>${deg(d.current.temperature_2m)}°</b><span>${tx}<br>${deg(d.daily.temperature_2m_min[t0])}～${deg(d.daily.temperature_2m_max[t0])}°</span></div></div>`;
  };
  // 旅行日期進入預報範圍（16 天內）後，顯示那幾天的預報
  const trip = T.days.map(d => [d, dayForecast(d)]).filter(x => x[1]);
  return `<h3 class="sec">天氣${jp}</h3><div class="wx2">${CITIES.filter(c => c.now).map(city).join("")}</div>
    ${trip.length ? `<div class="wxt"><p class="hint">旅行期間的預報</p><div class="wxd">${trip.map(([d, f]) => `<div>${esc(d.date)}<b>${/雪/.test(f.text) ? "雪" : /雨/.test(f.text) ? "雨" : /霧/.test(f.text) ? "霧" : /晴/.test(f.text) ? "晴" : "雲"}</b><i>${deg(f.lo)}～${deg(f.hi)}°</i>雨 ${f.rain ?? "–"}%</div>`).join("")}</div></div>` : ""}
    <p class="src">Open-Meteo・${new Date(w.at).toLocaleString("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })} 更新${trip.length || !tripState().before ? "" : "，出發前 16 天會出現旅行那幾天的預報"}</p>`;
}
function homeRate() {
  const fx = store.get("fx", null);
  if (!fx) return `<h3 class="sec">匯率</h3><p class="hint">${homeFail.fx ? "目前連不上匯率服務，記帳先用自訂匯率" : "讀取中"}</p>`;
  const j = store.get("convJ", 10000), same = Math.abs(M.rate - fx.twd) < 0.0005;
  return `<h3 class="sec">匯率<small>1 日圓 = ${fx.twd.toFixed(4)} 台幣</small></h3>
    <div class="conv"><label><span>¥</span><input class="in" id="convIn" type="number" inputmode="decimal" aria-label="日圓金額" value="${j || ""}"></label><span aria-hidden="true">＝</span><output id="convOut">${fmtT((j || 0) * fx.twd)}</output></div>
    <div class="fx-f"><p class="src">市場匯率，跟銀行換匯價會差一點<br>${new Date(fx.at).toLocaleDateString("zh-TW")} 更新</p>${same ? `<span class="hint">記帳已套用</span>` : `<button class="btn txt" id="useRate">套用到記帳</button>`}</div>`;
}
function homeProgress(st) {
  const all = allItems(), done = all.filter(x => CHECKS[x.id]).length;
  const mf = T.flights.find(f => f.id === flightOf()[M.me]);
  const list = mineList(), sum = xs => xs.reduce((a, r) => a + toJ(r.mine, r.currency), 0), tot = sum(list);
  const td = jstNow().toISOString().slice(0, 10);
  const row = (label, value, go) => `<div class="kv"><span>${label}</span>${go ? `<a href="#" data-go="${go}">${value}</a>` : `<b>${value}</b>`}</div>`;
  return `<h3 class="sec">準備和花費</h3>
    ${row("待辦、待買、行李", `完成 ${done} / ${all.length}`, "prep")}
    ${Acct.logged() ? row("我的航班", mf ? `${esc(mf.date)} ${esc(mf.legs[0].no || "")}` : "還沒登記", "flights") : ""}
    ${st.before ? "" : row("今天花了", fmtJ(sum(list.filter(r => r.date === td))))}
    ${row("到目前花了", `${fmtJ(tot)}`, "money")}
    ${M.budget ? `<div class="bar"><i style="width:${Math.min(100, tot * M.rate / M.budget * 100)}%"></i></div><p class="hint">預算剩 ${fmtT(Math.max(0, M.budget - tot * M.rate))}</p>` : ""}`;
}
// 訪客模式：提醒一下，隨時可以登入
const homeGuest = () => Acct.logged() ? "" : `<div class="guest"><span>你現在是訪客。登記航班、看同行名單和分帳要登入。</span><button class="btn sm" data-login>登入</button></div>`;
// entering：剛按下「進入」
function renderHome(entering = false) {
  const st = tripState(), day = T.days[st.before ? st.first : st.after ? T.days.length - 1 : st.idx];
  // 畫等要進去了才放，停在封面的時候不用先下載。放過就一直留著
  const h = homeHero(st, day), hero = $("#hHero"), pic = entering || hero.dataset.d || $("#home").classList.contains("on") ? String(h.key) : "";
  if (hero.dataset.d !== pic) { hero.dataset.d = pic; hero.innerHTML = `<div class="lead">${plate(pic)}<h2 class="lead-t stage"></h2><div class="lead-c"></div></div>`; measure(hero); setTone(); $("#home").classList.toggle("snow", !!(PRINTS[pic] || {}).snow); }
  if ($(".stage", hero)._html !== h.stage) { $(".stage", hero)._html = h.stage; $(".stage", hero).innerHTML = `<span class="tate l">${h.stage}</span>`; }
  put($(".lead-c", hero), h.cap);
  put($("#hNext"), homeNext(st)); put($("#hGuest"), homeGuest()); put($("#hDay"), homeDay(st, day));
  put($("#hTools"), homeTools()); put($("#hWx"), homeWeather()); put($("#hFx"), homeRate()); put($("#hProg"), homeProgress(st));
}
// 天氣超過一小時、匯率超過 20 小時（那邊一天只更新一次）才重抓；失敗的話隔 10 分鐘再試
function freshen() {
  const w = store.get("wx", null), fx = store.get("fx", null), now = Date.now(), home = () => { if ($("#home").classList.contains("on")) renderHome(); };
  const due = (k, old) => old && now - (homeTry[k] || 0) > 10 * 6e4 && (homeTry[k] = now);
  if (due("wx", !w || !w.nara || now - w.at > 60 * 6e4)) fetchWeather().then(() => { homeFail.wx = false; home(); if (!switching) renderDay(T.days[curDay], true); }).catch(() => { homeFail.wx = true; home(); });
  if (due("fx", !fx || now - (fx.got || fx.at) > 20 * 36e5)) fetchRate().then(() => { homeFail.fx = false; home(); }).catch(() => { homeFail.fx = true; home(); });
}
// 「現在」「還有幾分」每分鐘更新一次。整個網站只有這一個計時器，手機鎖住或切到別的 App 就停，省電
let minuteTimer = 0;
function everyMinute() {
  clearTimeout(minuteTimer);
  if (document.hidden) return;
  minuteTimer = setTimeout(() => {
    if ($("#app").classList.contains("on") && !$("#modal").classList.contains("open")) {
      if ($("#home").classList.contains("on")) { renderHome(); freshen(); }
      else if ($("#days").classList.contains("on") && !switching && tripState().idx === curDay) renderDay(T.days[curDay], true);
    }
    everyMinute();
  }, 60050 - Date.now() % 60000);
}
function initHome() {
  $("#home").addEventListener("click", e => {
    const g = e.target.closest("[data-go]"); if (g) { e.preventDefault(); $(`#tabbar [data-tab="${g.dataset.go}"]`).click(); return; }
    const f = e.target.closest("[data-flight]"); if (f) { openFlight(T.flights[+f.dataset.flight]); return; }
    if (e.target.closest("[data-login]")) { M.tab = "group"; renderMoney(); $(`#tabbar [data-tab="money"]`).click(); setTimeout(() => { const n = $("#mView .jName"); n && n.focus(); }, 300); return; }
    if (e.target.closest("#useRate")) { const fx = store.get("fx", null); if (fx) { M.rate = +fx.twd.toFixed(4); store.set("rate", M.rate); toast("記帳匯率已更新"); renderHome(); } }
  });
  $("#home").addEventListener("input", e => {
    if (e.target.id !== "convIn") return;
    const fx = store.get("fx", null), j = parseFloat(e.target.value) || 0; store.set("convJ", j);
    if (fx) $("#convOut").textContent = fmtT(j * fx.twd);
  });
}

/* =========================================================
   工具箱：回住宿、給司機看、日文會話卡、緊急求助、旅遊須知
   全部不用網路（除了導航本身）
   ========================================================= */
// 今晚住哪：照日本時間（凌晨 5 點前算前一晚）和組別挑
function stayTonight() {
  const t = new Date(jstNow().getTime() - 5 * 36e5), date = `${t.getUTCMonth() + 1}/${t.getUTCDate()}`;
  const g = group === "all" ? "kyoto" : group;
  const mine = T.stays.filter(s => !s.g || s.g.includes(g));
  const hit = mine.find(s => (s.nights || []).includes(date));
  if (hit) return hit;
  // 出發前：第一間；旅程最後一天（退房日）或結束後：最後一間
  return tripState().before ? (mine[0] || T.stays[0]) : (mine[mine.length - 1] || T.stays[T.stays.length - 1]);
}
const stayDriver = s => ({ ...(s.ja || { name: s.name, addr: s.addr }), map: s.map });
// 螢幕恆亮：給司機、店員看的時候不要自己變暗
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && "wakeLock" in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request("screen"); wakeLock.addEventListener("release", () => wakeLock = null); }
    else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
}

// ---- 日文會話卡：點一句會放大，拿給店員看 ----
const PHRASES = [
  ["吃飯", [
    ["8 位，沒有訂位", "8人です。予約はしていません。"],
    ["我們有訂位", "予約しています。名前は＿＿です。"],
    ["可以分開結帳嗎？", "お会計は別々にできますか？"],
    ["可以刷卡嗎？", "カードは使えますか？"],
    ["我要這個（指菜單）", "これをください。"],
    ["推薦什麼？", "おすすめは何ですか？"],
    ["我對＿＿過敏", "＿＿アレルギーがあります。抜いてもらえますか？"],
    ["可以外帶嗎？", "持ち帰りできますか？"]
  ]],
  ["購物", [
    ["可以辦退稅嗎？我有護照", "免税の手続きはできますか？パスポートがあります。"],
    ["不用袋子", "袋はいりません。"],
    ["有別的顏色／尺寸嗎？", "ほかの色（サイズ）はありますか？"],
    ["可以試穿嗎？", "試着してもいいですか？"]
  ]],
  ["交通、住宿", [
    ["＿＿站在哪裡？", "＿＿駅はどこですか？"],
    ["這班車有到＿＿嗎？", "この電車は＿＿に行きますか？"],
    ["可以寄放行李嗎？", "荷物を預かってもらえますか？"],
    ["廁所在哪裡？", "トイレはどこですか？"],
    ["請幫我叫計程車（2 台）", "タクシーを2台呼んでもらえますか？"]
  ]],
  ["緊急", [
    ["請幫幫我", "助けてください。"],
    ["我身體不舒服", "気分が悪いです。"],
    ["請帶我去醫院", "病院に連れて行ってください。"],
    ["我的護照（錢包）不見了", "パスポート（財布）をなくしました。"],
    ["請叫救護車", "救急車を呼んでください。"]
  ]]
];
function openPhrases() {
  openSheet(sheetHead("日文會話卡", "點一句會放大，直接拿給店員看；＿＿ 的地方用手指給他看") +
    PHRASES.map(([g, list], gi) => `<div class="shs">${esc(g)}</div>` + list.map(([zh, ja], i) =>
      `<button class="phr" data-ph="${gi}:${i}"><span class="ja" lang="ja">${esc(ja)}</span><span class="zh">${esc(zh)}</span></button>`).join("")).join(""));
}
function showPhrase(gi, i) {
  const [zh, ja] = PHRASES[gi][1][i];
  openSheet(`<div class="phbig"><div class="ja" lang="ja">${esc(ja)}</div><div class="zh">${esc(zh)}</div>
    <div class="row2"><button class="btn" data-tool="phrases">回列表</button><button class="btn xx-t">關閉</button></div></div>`, true);
  keepAwake(true);
}

// ---- 緊急求助（號碼查自外交部領務局、日本觀光局，2026-11）----
const SOS = [
  ["110", "警察", "遇到偷竊、搶劫、事故"],
  ["119", "救護車・消防", "受傷、急病、火災"],
  ["050-3816-2787", "日本觀光局旅客熱線", "24 小時，有中文；生病、意外、災害都可以問"],
  ["090-8794-4568", "駐大阪辦事處 急難救助", "護照遺失、被捕、重大意外才打（電話會錄音）"],
  ["06-6227-8623", "駐大阪辦事處 辦公室", "上班時間；一般領務問題"],
  ["+886-800-085-095", "外交部 旅外急難救助專線", "從日本撥回台灣（要付國際電話費）"]
];
function openSos() {
  const s = stayTonight(), my = store.get("sosNote", "");
  openSheet(sheetHead("緊急求助", "點號碼直接撥打；沒網路也看得到") +
    `<div class="sos">${SOS.map(([n, t, d], i) => `<a class="sosr${i < 2 ? " big" : ""}" href="tel:${n.replace(/[^\d+]/g, "")}"><span class="t">${esc(t)}</span><b>${esc(n)}</b><small>${esc(d)}</small></a>`).join("")}</div>
    <div class="shs">今晚住宿</div>
    <div class="box"><b>${esc(s.name)}</b><div class="hint">${esc(s.addr)}</div>${s.ja && s.ja.tel ? `<a class="btn sm mt" href="tel:${esc(s.ja.tel.replace(/[^\d+]/g, ""))}">電話 ${esc(s.ja.tel)}</a>` : `<div class="hint">（住宿電話還沒填）</div>`}</div>
    <div class="shs">我的緊急聯絡（只存在這支手機）</div>
    <textarea class="in" id="sosNote" rows="3" maxlength="300" placeholder="例如：旅平險理賠 0800-…、信用卡掛失 …、家人電話">${esc(my)}</textarea>
    <div class="hint">地震、海嘯時：手機裝「Safety tips」App（日本觀光局官方）會有中文警報；聽從車站、飯店人員指示。</div>`);
}
const TIPS = [
  ["退稅新制", "2026/11/1 起：店裡先付含稅價，出境時在機場「安檢前」的海關櫃台出示商品才退稅。單店同日滿 ¥5,000（未稅）才能退；退稅品先別吃、別拆、別託運。1/21 要多留 30 分鐘。"],
  ["現金", "寺社門票、小店、錢湯常常只收現金；每人身上隨時帶 ¥10,000 左右。7-11、全家的 ATM 可以用台灣金融卡領日圓（先開通跨國提款）。"],
  ["ICOCA", "iPhone 可以把 ICOCA 加進 Apple 錢包，用 Apple Pay 儲值；進出站碰一下就好，不用打開 App。"],
  ["手機電量", "1/17 的京阪一日券是手機票，沒電就不能進出站，也不能換到別支手機。冬天電池掉得快，每人帶一顆行動電源（要放隨身行李，不能託運）。網站最下面可以換成「夜色」，晚上不刺眼，也比較省電。"],
  ["搭車", "車廂裡不講電話、背包放前面。手扶梯：大阪習慣站右邊、京都多半站左邊，看前面的人站哪邊就對了。"],
  ["垃圾", "路上幾乎沒有垃圾桶，自己帶一個塑膠袋；便利商店門口有分類垃圾桶。"],
  ["末班車", "末班電車大多在 23:30–0:30 之間，週末、深夜注意時間。8 人搭計程車要分 2 台（一台最多 4 人）。"],
  ["寺社", "很多寺社、庭園 16:00–17:00 就停止入場；一月 17:10 左右天黑，戶外行程排白天。"],
  ["小費", "日本不用給小費；餐廳結帳多半在門口櫃台，不是在桌上。"]
];
function openTips() {
  openSheet(sheetHead("旅遊須知", "出發前看一次，在當地忘了再打開") +
    TIPS.map(([t, d]) => `<div class="tip"><b>${esc(t)}</b><p>${esc(d)}</p></div>`).join(""));
}
// ---- 分享某一天：傳到 LINE 群組，對方點開就是那天 ----
async function shareDay(date) {
  const d = T.days.find(x => x.date === date); if (!d) return;
  // 最後那個參數是給 LINE 看的：點了直接用手機的瀏覽器打開。LINE 自己的瀏覽器不能離線，登入和票券也留不住
  const url = `${location.origin}${location.pathname}?openExternalBrowser=1#d=${date}`;
  const text = `${T.title}｜${d.date} 週${d.dow}・${d.title}`;
  try {
    if (navigator.share) { await navigator.share({ title: text, text, url }); return; }
    await navigator.clipboard.writeText(`${text}\n${url}`); toast("連結已複製，貼到群組就好");
  } catch (e) { if (e && e.name !== "AbortError") toast("沒辦法分享，請手動複製網址"); }
}
// ---- 看整張畫：畫的是哪裡、誰畫的 ----
function openPrint(k) {
  const p = PRINTS[k]; if (!p) return;
  openSheet(`${sheetHead(esc(shortTitle(p)), `${esc(p.by)}，${esc(p.year)}`)}<img class="pfull" src="${printSrc(k, true)}" alt="${esc(p.by)}《${esc(shortTitle(p))}》整張">
    <p class="pnote">${esc(p.note)}</p><p class="src">《${esc(p.title)}》，<a href="https://dl.ndl.go.jp/pid/${esc(p.id)}" target="_blank" rel="noopener">日本國立國會圖書館</a>收藏，公有領域。</p>`);
  // 沒網路又沒看過整張：先放頁面上那張裁切。那張也沒有的話就說一聲
  const im = $("#sheet .pfull"); let half = false;
  im.onerror = () => { if (half) im.outerHTML = `<p class="empty">這張畫還沒存進手機，有網路的時候才看得到。</p>`; else { half = true; im.src = printSrc(k); } };
}
function homeTools() {
  const s = stayTonight();
  return `<h3 class="sec">工具</h3><div class="tgrid">
    <a class="tool" href="${navUrl((s.ja && s.ja.addr) || s.map)}" target="_blank" rel="noopener"><b>回住宿</b><small>${esc(s.name.replace(/（.*?）/, ""))}</small></a>
    <button class="tool" data-tool="driver"><b>給司機看</b><small>住宿的日文地址</small></button>
    <button class="tool" data-tool="tix"><b>票券</b><small>${Tix.list.length ? `存了 ${Tix.list.length} 張` : "訂位截圖、QR 碼"}</small></button>
    <button class="tool" data-tool="map"><b>路線圖</b><small>${tripState().idx >= 0 ? "今天" : "每天"}要去的地方</small></button>
    <button class="tool" data-tool="phrases"><b>日文會話</b><small>點一句拿給店員看</small></button>
    <button class="tool red" data-tool="sos"><b>緊急求助</b><small>110、119、辦事處</small></button>
    <button class="tool" data-tool="tips"><b>旅遊須知</b><small>退稅、現金、搭車</small></button>
    <button class="tool" data-tool="share"><b>分享行程</b><small>傳到群組</small></button>
  </div>`;
}

/* =========================================================
   路線圖：把當天的地點畫成一張古地圖。河、山在 geo.js，全部在手機上畫，不用下載地圖
   ========================================================= */
const GEO = window.GEO || { at: [0, 0, 1, 1], places: [], stays: {}, hills: [], rivers: [], sea: "" };
const geoXY = (lat, lon) => [(lon - GEO.at[1]) * GEO.at[2], (GEO.at[0] - lat) * GEO.at[3]]; // 十公尺一格，y 往南
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) / 100; // 公里
// 這一項行程裡提到的地點，照文字裡出現的順序。交通和提醒不標
const placesIn = it => it.type === "move" || it.type === "note" ? [] : GEO.places.map(p => [Math.min(...p[3].split("|").map(w => (it.text.indexOf(w) + 1) || 999)), p]).filter(x => x[0] < 999).sort((a, b) => a[0] - b[0]).map(x => x[1]);
const stayOn = date => { const g = group === "all" ? "kyoto" : group; return T.stays.find(s => (s.nights || []).includes(date) && (!s.g || s.g.includes(g))); };
// 一天分成幾張圖：相隔 9 公里以內的算同一區。只有一個地點的區不另外畫，寫在別張圖的邊上
function mapScenes(d) {
  const items = dayItems(d), i = T.days.indexOf(d), stops = [], nodes = [];
  items.forEach(it => placesIn(it).forEach(([name, lat, lon]) => {
    if (stops.some(s => s.name === name)) return;
    const [x, y] = geoXY(lat, lon); stops.push({ name, x, y, it, q: `${lat},${lon}`, n: stops.length + 1 });
  }));
  if (!stops.length) return [];
  const beds = [...new Set([i && stayOn(T.days[i - 1].date), stayOn(d.date)].filter(Boolean))].filter(s => GEO.stays[s.name]).map(s => { const [x, y] = geoXY(...GEO.stays[s.name]); return { name: "住宿", bed: true, x, y, q: s.map }; });
  [...stops, ...beds].forEach(p => { const near = nodes.filter(c => c.some(q => far(p, q) < 9)); const c = [p, ...near.flat()]; near.forEach(n => nodes.splice(nodes.indexOf(n), 1)); nodes.push(c); });
  const big = nodes.filter(c => c.filter(p => !p.bed).length > 1 || (c.length > 1 && far(c[0], c[1]) > 1)).sort((a, b) => Math.min(...a.map(p => p.n || 99)) - Math.min(...b.map(p => p.n || 99)));
  const lone = nodes.filter(c => !big.includes(c)).flat();
  return big.map((pts, k) => ({ pts, stops, edge: k ? [] : lone }));
}
// 兩個框重疊多少（框：[x, y, 寬, 高]；m 是要多留的空隙）
const over = (a, b, m = 0) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]) + m) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]) + m);
const least = (xs, f) => xs.map(x => [f(x), x]).sort((p, q) => p[0] - q[0])[0];
const cjk = s => /^[\u2e80-\u9fff\uff00-\uffef]+$/.test(s);
// 直書：一個字一個位置，每種瀏覽器都一樣。英文橫著寫
const vText = (c, s, x, y, step) => cjk(s) ? `<text class="${c}" x="${[...s].map(() => x.toFixed(1)).join(" ")}" y="${[...s].map((_, i) => (y + i * step).toFixed(1)).join(" ")}">${esc(s)}</text>` : `<text class="${c}" x="${x.toFixed(1)}" y="${y.toFixed(1)}">${esc(s)}</text>`;
function drawScene({ pts, stops, edge }, live, cur, line) {
  const W = 346, R = 9.5, PX = 50, PY = 44, xs = pts.map(p => p.x), ys = pts.map(p => p.y), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  // 比例：放得下全部的地點；地點不擠的話就縮小一點，看得到附近的河和山
  const tight = Math.min(...pts.flatMap((a, i) => pts.slice(i + 1).map(b => far(a, b)))) * 100;
  const k = Math.min((W - 2 * PX) / w, 360 / h, Math.max(.62, 34 / tight), 1.4), H = Math.round(Math.max(250, h * k + 2 * PY)), ox = W / 2 - (x0 + w / 2) * k, oy = H / 2 - (y0 + h / 2) * k;
  const at = (x, y) => [x * k + ox, y * k + oy], inside = (x, y, m) => x > m && x < W - m && y > m && y < H - m;
  pts.forEach(p => { [p.px, p.py] = at(p.x, p.y); });
  // 太近的稍微推開，號碼才不會疊在一起
  for (let r = 0; r < 5; r++) pts.forEach((a, i) => pts.slice(i + 1).forEach(b => { const dx = b.px - a.px, dy = b.py - a.py, l = Math.hypot(dx, dy) || 1, m = (22 - l) / 2 / l; if (m > 0) { a.px -= dx * m; a.py -= dy * m; b.px += dx * m; b.py += dy * m; } }));
  // 很遠的地點：照方向寫在圖的邊上，畫箭頭
  edge.forEach(p => { const [x, y] = at(p.x, p.y), dx = x - W / 2, dy = y - H / 2, t = Math.min((W / 2 - 22) / Math.abs(dx), (H / 2 - 22) / Math.abs(dy)); p.px = W / 2 + dx * t; p.py = H / 2 + dy * t; p.km = `${Math.round(Math.min(...pts.map(q => far(p, q))))} 公里`; p.ang = Math.atan2(dy, dx) * 180 / Math.PI; });
  // 名牌：試點的四周，挑跟別的名牌、點、圖的邊界最不打架的位置，大家輪流調整三次
  const all = [...pts, ...edge], dots = all.map(p => [p.px - R, p.py - R, 2 * R, 2 * R]), names = all.filter(p => !p.bed || p.km);
  names.forEach(p => { p.w = cjk(p.name) ? 21 : p.name.length * 7.6 + 12; p.h = cjk(p.name) ? p.name.length * 15.4 + 8 : 22; if (p.km) { p.w = Math.max(p.w, 34); p.h += 13; } });
  const sides = p => { const g = R + 3; return [[g, -10], [-g - p.w, -10], [g, 10 - p.h], [-g - p.w, 10 - p.h], [g, -p.h / 2], [-g - p.w, -p.h / 2], [-p.w / 2, g], [-p.w / 2, -g - p.h]].map(([a, b]) => [p.px + a, p.py + b, p.w, p.h]); };
  const clash = (b, p) => names.reduce((a, q) => a + (q !== p && q.box ? 4 * over(b, q.box, 3) : 0), 0) + dots.reduce((a, q, i) => a + (all[i] === p ? 0 : 3 * over(b, q, 2)), 0) + 40 * (Math.max(0, 8 - b[0]) + Math.max(0, b[0] + b[2] - W + 8) + Math.max(0, 8 - b[1]) + Math.max(0, b[1] + b[3] - H + 8));
  for (let r = 0; r < 3; r++) names.forEach(p => { p.box = least(sides(p), b => clash(b, p))[1]; });
  const busy = [...dots, ...names.map(p => p.box)], free = (w, h, at) => { const b = at.map(([x, y]) => [x, y, w, h]).find(b => !busy.some(q => over(b, q, 2))); if (b) busy.push(b); return b; };
  // 比例尺和北：挑空的角落放
  const bar = [.2, .5, 1, 2, 5, 10].find(v => v * 100 * k > 38) || 10, bl = bar * 100 * k, scale = free(bl + 56, 16, [[13, H - 25], [W - bl - 69, H - 25], [40, 11]]), north = free(12, 28, [[14, 12], [W - 26, 12], [W - 26, H - 40], [14, H - 62]]);
  // 山：跟點、名牌重疊就不畫
  let hills = "";
  GEO.hills.forEach(([n, lat, lon, z]) => {
    const [x, y] = at(...geoXY(lat, lon)), m = .72 + z * .2, b = [x - 21 * m, y - 13 * m, 42 * m, 17 * m], tb = [x - n.length * 5.5, y + 5 * m, n.length * 11, 13]; if (!inside(x, y, 18) || busy.some(q => over(b, q) > 24)) return;
    const named = inside(x, y + 5 * m, 14) && !busy.some(q => over(tb, q)); busy.push(b); if (named) busy.push(tb);
    hills += `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${m.toFixed(2)})"><path class="hl" d="M-21 4C-15 2-13-5-9-6-6-6-5-3-3-2 0-9 3-13 6-13 10-12 13-1 21 4Z"/><path class="hs" d="M6-12.5C5-8 7-5 6-1M9-9.5C9-6 11-3 11 0M-9-5.5C-10-3-8-1-9 1"/></g>${named ? `<text class="ht" x="${x.toFixed(1)}" y="${(y + 5 * m + 10).toFixed(1)}">${esc(n)}</text>` : ""}`;
  });
  // 河：先畫粗的墨線，再疊細一點的水色，看起來就是兩條岸
  const wide = { 1: [3.2, 1.8], 2: [6.4, 4.8], 3: [11, 9] }, water = j => GEO.rivers.map(([, z, p]) => `<path d="${p}" stroke-width="${wide[z][j]}"/>`).join("");
  // 走的順序：上一站連到下一站
  const on = stops.filter(p => all.includes(p)), way = line && on.length > 1 ? `<path class="way" d="${on.map((p, i) => `${i ? "L" : "M"}${p.px.toFixed(1)} ${p.py.toFixed(1)}`).join("")}"/>` : "";
  const trod = way ? on.slice(1).flatMap((p, i) => { const o = on[i], l = Math.ceil(Math.hypot(p.px - o.px, p.py - o.py) / 6); return Array.from({ length: l }, (_, t) => [o.px + (p.px - o.px) * t / l, o.py + (p.py - o.py) * t / l]); }) : [];
  // 河名：沿著河找空的地方寫，不要壓到河、虛線、點和名牌
  const flow = GEO.rivers.map(([n, z, p]) => {
    const q = p.match(/-?\d+/g).map(Number), out = []; let x = q[0], y = q[1], a = at(x, y);
    for (let i = 2; i < q.length; i += 2) { const b = at(x += q[i], y += q[i + 1]), l = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6); for (let t = 1; t <= l; t++) { const c = [a[0] + (b[0] - a[0]) * t / l, a[1] + (b[1] - a[1]) * t / l]; if (inside(...c, 0)) out.push(c); } a = b; }
    return { n, z, out, d: Math.min(999, ...out.map(([x, y]) => Math.min(...pts.map(p => Math.hypot(p.px - x, p.py - y))))) - 20 * z };
  }), wet = [...flow.flatMap(f => f.out), ...trod], named = new Set(), tags = [], most = Math.round(W * H / 29000);
  let rivers = "";
  // 離要去的地方近的先寫，圖小就少寫幾條
  flow.sort((a, b) => a.d - b.d).forEach(({ n, z, out }) => {
    if (named.has(n) || named.size >= most || out.length < 5) return;
    const hh = n.length * 12, g = 4 + z * 1.6, spots = out.filter((_, i) => i % 2).flatMap(([x, y]) => [0, 6, 12].flatMap(e => [[x + g + e, y - hh / 2, 12, hh], [x - g - e - 12, y - hh / 2, 12, hh]]).concat([[x - 6, y + g, 12, hh], [x - 6, y - g - hh, 12, hh]])).filter(b => b[0] > 9 && b[0] < W - 21 && b[1] > 9 && b[1] + hh < H - 9); if (!spots.length) return;
    const others = flow.filter(f => f.n !== n).flatMap(f => f.out), gap = (ps, b) => ps.reduce((m, [x, y]) => Math.min(m, Math.hypot(x - b[0] - 6, y - b[1] - hh / 2)), 999);
    const [c, b] = least(spots, b => busy.reduce((m, q) => m + over(b, q, 3), 0) + (gap(others, b) < gap(out, b) + 5 ? 30 : 0) + tags.reduce((m, q) => m + over(b, q, 16) * .02, 0) + 25 * wet.filter(([x, y]) => x > b[0] - 2 && x < b[0] + 14 && y > b[1] - 2 && y < b[1] + hh + 2).length + Math.hypot(b[0] - W / 2, b[1] - H / 2) * .02); if (c > 20) return;
    named.add(n); busy.push(b); tags.push(b); rivers += vText("rt", n, b[0] + 6, b[1] + 10, 12);
  });
  const linkOf = p => { const q = p.it && p.it.map || p.q; return live ? navUrl(q) : mapUrl(q); };
  const hit = p => `<a href="${linkOf(p)}" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true"><circle cx="${p.px.toFixed(1)}" cy="${p.py.toFixed(1)}" r="21"/></a>`; // 點很小，手指按在旁邊也算。墊在最下面，不會搶走隔壁的
  const mark = p => {
    const x = p.px.toFixed(1), y = p.py.toFixed(1), num = t => `<text class="dn" x="${x}" y="${(p.py + 4.2).toFixed(1)}">${t}</text>`, b = p.box, h = b && b[3] - (p.km ? 13 : 0);
    const dot = p.km ? `<path class="arr" transform="translate(${x},${y}) rotate(${p.ang.toFixed(0)})" d="M10 0-5-7-1 0-5 7Z"/>` : p.bed ? `<rect class="bed" x="${(p.px - 9).toFixed(1)}" y="${(p.py - 9).toFixed(1)}" width="18" height="18" rx="2"/>${num("宿")}` : `<circle class="dot" cx="${x}" cy="${y}" r="${R}"/>${num(p.n)}`;
    const mid = b && b[0] + b[2] / 2, tw = b && (cjk(p.name) ? 21 : b[2]);
    const tag = b ? `<rect class="tag" x="${(mid - tw / 2).toFixed(1)}" y="${b[1].toFixed(1)}" width="${tw}" height="${h.toFixed(1)}"/>${vText("tt", p.name, mid, b[1] + 16, 15.4)}${p.km ? `<text class="km" x="${mid.toFixed(1)}" y="${(b[1] + h + 11).toFixed(1)}">${p.km}</text>` : ""}` : "";
    return `<a href="${linkOf(p)}" target="_blank" rel="noopener"${cur && p.it === cur ? ` class="now"` : ""} aria-label="${p.n ? `第 ${p.n} 站，` : ""}${esc(p.name)}${p.km ? `，離這裡 ${p.km}` : ""}">${dot}${tag}</a>`;
  };
  return `<svg class="gmap" viewBox="0 0 ${W} ${H}" role="group" aria-label="路線圖"><svg x="5" y="5" width="${W - 10}" height="${H - 10}" viewBox="5 5 ${W - 10} ${H - 10}"><g transform="matrix(${k.toFixed(4)} 0 0 ${k.toFixed(4)} ${ox.toFixed(1)} ${oy.toFixed(1)})"><path class="sea" d="${GEO.sea}"/><g class="ra">${water(0)}</g><g class="rb">${water(1)}</g></g>${hills}${rivers}${way}</svg>
    <rect class="fr" x=".5" y=".5" width="${W - 1}" height="${H - 1}"/><rect class="fr2" x="4.5" y="4.5" width="${W - 9}" height="${H - 9}"/>${north ? `<g class="nn" transform="translate(${north[0] + 6},${north[1]})"><path d="M0 0-4 9 0 7 4 9Z"/><text y="21">北</text></g>` : ""}
    ${scale ? `<g class="sc" transform="translate(${scale[0].toFixed(1)},${scale[1]})"><path d="M0 8h${bl.toFixed(1)}M0 4.5v7M${bl.toFixed(1)} 4.5v7"/><text x="${(bl + 6).toFixed(1)}" y="12">${bar < 1 ? `${bar * 1000} 公尺` : `${bar} 公里`}</text></g>` : ""}
    <g class="hits">${all.map(hit).join("")}</g>${[...edge, ...pts.filter(p => p.bed), ...pts.filter(p => !p.bed)].map(mark).join("")}</svg>`;
}
function openMap(i) {
  const d = T.days[i], inf = dayInfo(d), items = dayItems(d), sc = mapScenes(d), st = tripState(), live = st.idx === i && !st.before;
  const jn = jstNow(), nm = jn.getUTCHours() * 60 + jn.getUTCMinutes(), cur = live ? [...items].reverse().find(it => toMin(it.t) != null && toMin(it.t) <= nm) : null;
  // 看「全部」而各組走的不一樣：只標地點，不連線
  const mixed = group === "all" && items.some(it => itemGroups(it, d).length < GIDS.length);
  const step = (j, t) => T.days[j] ? `<button class="btn txt" data-map="${j}">${t} ${esc(T.days[j].date)}</button>` : "<span></span>";
  openSheet(`${sheetHead(brk(inf.title), `${esc(d.date)} 週${esc(d.dow)}　${sunText(d)}`)}
    ${sc.length ? sc.map(x => drawScene(x, live, cur, !mixed)).join("") : `<p class="empty">這天沒有要標在圖上的地方</p>`}
    <div class="mnav">${step(i - 1, "前一天")}${step(i + 1, "後一天")}</div>
    <p class="hint">${mixed ? "這天每組走的不一樣，選一組就會連出順序。" : "虛線是走的順序，不是實際的路。"}點地名會開 Google 地圖。</p>
    <p class="src">河和海岸線：© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors</p>`);
}

/* =========================================================
   票券：訂位截圖、QR 碼、編號。圖存在這支手機裡（IndexedDB），不會上傳，沒有網路也打得開
   ========================================================= */
const Tix = {
  list: [], // [{ id, name, date, memo, img }]
  of(date) { return this.list.filter(t => t.date === date); },
  // 存進手機。空間滿了就維持原來的樣子，回傳 false
  save(list) {
    const ok = store.set("tix", list); if (ok) this.list = list;
    if ($("#home").classList.contains("on")) renderHome(); renderDay(T.days[curDay], true); return ok;
  },
  db: null,
  async tx(mode, fn, again) {
    try {
      this.db = this.db || await new Promise((ok, no) => { const r = indexedDB.open("kt-tix", 1); r.onupgradeneeded = () => r.result.createObjectStore("img"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
      return await new Promise((ok, no) => { const t = this.db.transaction("img", mode), q = fn(t.objectStore("img")); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); });
    } catch (e) { this.db = null; if (again) throw e; return this.tx(mode, fn, true); } // iPhone 放在背景久了會把連線切斷，重連一次就好
  },
  drop(id) { return this.tx("readwrite", s => s.delete(id)).catch(() => {}); },
  // 照片縮到長邊 1800，QR 碼還是掃得到，不佔空間
  async shrink(file) {
    const url = URL.createObjectURL(file), im = new Image(); im.src = url;
    try {
      await im.decode();
      const k = Math.min(1, 1800 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      const b = await new Promise(r => c.toBlob(r, "image/jpeg", .88)); return b.arrayBuffer();
    } finally { URL.revokeObjectURL(url); }
  },
  async add(f) {
    const v = n => f.elements[n].value.trim(), file = f.elements.file.files[0], t = { id: uid(), name: v("name"), date: v("date"), memo: v("memo"), img: !!file };
    if (!t.name) { toast("先寫這是什麼票"); f.elements.name.focus(); return; }
    const b = $("button[type=submit]", f); b.classList.add("busy");
    try {
      if (file) { const buf = await this.shrink(file); await this.tx("readwrite", s => s.put(buf, t.id)); }
      if (!this.save([...this.list, t])) { this.drop(t.id); b.classList.remove("busy"); return; }
      toast("存好了");
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // 請瀏覽器不要自己清掉
      openTix(t.date);
    } catch { b.classList.remove("busy"); toast("這張圖存不進去，換一張截圖試試"); }
  },
  async remove(id) {
    const at = this.list.findIndex(t => t.id === id), t = this.list[at]; if (!t) return;
    this.save(this.list.filter(x => x !== t)); openTix(t.date);
    // 可以復原的時間過了，才把圖真的刪掉
    const kill = setTimeout(() => { if (t.img) this.drop(id); }, 9000);
    toast(`刪掉了「${t.name}」`, ["復原", () => { clearTimeout(kill); this.save([...this.list.slice(0, at), t, ...this.list.slice(at)]); openTix(t.date); }]);
  }
};
hold(() => { Tix.list = store.load("tix", []); });
// iPhone 的 Safari 和主畫面打開的網站是分開存的，兩邊互相看不到
const inSafari = /iP(hone|ad|od)/.test(navigator.userAgent) && !navigator.standalone;
const tixWhen = t => { const d = T.days.find(x => x.date === t.date); return d ? `${d.date} 週${d.dow}` : "不分日期"; };
// 列表：date 那天的排最前面，其他照日期，不分日期的在最後
function tixRows(date) {
  const rank = t => { const i = T.days.findIndex(d => d.date === t.date); return date && t.date === date ? -1 : i < 0 ? 99 : i; }, L = [...Tix.list].sort((a, b) => rank(a) - rank(b));
  return L.map(t => `<button class="phr" data-tix="${esc(t.id)}"><span class="tn">${esc(t.name)}</span><span class="zh">${tixWhen(t)}${t.memo ? `，${esc(t.memo)}` : ""}</span></button>`).join("") || `<p class="empty">還沒有存。訂位確認信、QR 碼先截圖存進來，到現場就不用翻信箱。</p>`;
}
function openTix(date = "") {
  keepAwake(false);
  openSheet(`${sheetHead("票券", "只存在這支手機，沒有網路也打得開")}
    <div id="tixRows" data-date="${esc(date)}">${tixRows(date)}</div>
    <form id="tixForm" class="box mt"><h3 class="shs">存一張</h3>
      ${inSafari ? `<p class="hint">iPhone 請先把網站加到主畫面，從主畫面打開再存。在 Safari 裡存的，主畫面那邊看不到。</p>` : ""}
      <label class="fld"><span>這是什麼</span><input class="in" name="name" maxlength="40" placeholder="例如：保津川遊船 6 人" autocomplete="off"></label>
      <label class="fld"><span>哪一天用</span><select class="in" name="date"><option value="">不分日期</option>${T.days.map(d => `<option value="${esc(d.date)}"${d.date === date ? " selected" : ""}>${esc(d.date)} 週${esc(d.dow)}</option>`).join("")}</select></label>
      <label class="fld"><span>編號或備註</span><input class="in" name="memo" maxlength="120" placeholder="例如：預約編號、幾點集合" autocomplete="off"></label>
      <div class="row2"><label class="btn"><span id="tixName2">選照片或截圖</span><input id="tixFile" name="file" type="file" accept="image/*" class="vh"></label><button class="btn pri" type="submit">存起來</button></div>
      <p class="hint mt">PDF 要先截圖。畫面會動、要登入才看得到的電子票不能用截圖進場，那種還是要開原本的 App。</p>
    </form>`);
}
let tixUrl = "";
async function showTix(id) {
  const t = Tix.list.find(x => x.id === id); if (!t) return;
  openSheet(`<div class="tixv"><h3>${esc(t.name)}</h3><p class="zh">${tixWhen(t)}</p>${t.memo ? `<p class="memo">${esc(t.memo)}</p>` : ""}${t.img ? `<img alt="${esc(t.name)}的截圖">` : ""}
    <div class="row2"><button class="btn" data-tool="tix">回列表</button><button class="btn txt" data-tixdel="${esc(id)}">刪除</button><button class="btn xx-t">關閉</button></div></div>`, true);
  keepAwake(true);
  if (!t.img) return;
  try { const b = await Tix.tx("readonly", s => s.get(id)); URL.revokeObjectURL(tixUrl); const im = $(".tixv img"); if (b && im) im.src = tixUrl = URL.createObjectURL(new Blob([b], { type: "image/jpeg" })); else if (im) im.replaceWith("圖不見了，可能是瀏覽器清掉了，要重新存一次"); }
  catch { toast("圖讀不出來"); }
}
function initTools() {
  document.addEventListener("click", e => {
    if (e.target.id === "modal" || e.target.closest(".xx,.xx-t")) { closeSheet(); return; }
    const t = e.target.closest("[data-tool]");
    if (t) {
      const k = t.dataset.tool;
      if (k === "driver") openDriver(stayDriver(stayTonight()));
      else if (k === "phrases") { keepAwake(false); openPhrases(); }
      else if (k === "sos") openSos();
      else if (k === "tips") openTips();
      else if (k === "tix") openTix();
      else if (k === "map") { const st = tripState(); openMap(st.before ? st.first : st.idx < 0 ? T.days.length - 1 : st.idx); }
      else if (k === "share") { const { idx } = tripState(); shareDay(T.days[idx >= 0 ? idx : curDay].date); }
      return;
    }
    const pr = e.target.closest("[data-print]"); if (pr) { openPrint(pr.dataset.print); return; }
    const mp = e.target.closest("[data-map]"); if (mp) { openMap(+mp.dataset.map); return; }
    const td = e.target.closest("[data-tixday]"); if (td) { openTix(td.dataset.tixday); return; }
    const tk = e.target.closest("[data-tix]"); if (tk) { showTix(tk.dataset.tix); return; }
    const tx = e.target.closest("[data-tixdel]"); if (tx) { Tix.remove(tx.dataset.tixdel); return; }
    const p = e.target.closest("[data-ph]"); if (p) { const [g, i] = p.dataset.ph.split(":").map(Number); showPhrase(g, i); return; }
    const sd = e.target.closest("[data-share]"); if (sd) shareDay(sd.dataset.share);
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeSheet(); });
  document.addEventListener("input", e => { if (e.target.id === "sosNote") store.set("sosNote", e.target.value); });
  document.addEventListener("submit", e => { if (e.target.id === "tixForm") { e.preventDefault(); Tix.add(e.target); } });
  document.addEventListener("change", e => { if (e.target.id === "tixFile") $("#tixName2").textContent = e.target.files[0] ? "選好了，換一張" : "選照片或截圖"; });
  // 沒網路時在上方提示（行程、住宿、會話卡都照樣能看）
  const bar = document.createElement("div"); bar.className = "offline"; bar.textContent = "沒有網路，行程和住宿照樣能看";
  document.body.appendChild(bar);
  const upd = () => bar.classList.toggle("on", !navigator.onLine);
  addEventListener("online", upd); addEventListener("offline", upd); upd();
  // 從背景切回來：手機上的 App 可能開著好幾天，要換到今天、重抓行程和分帳
  let seen = tripState().idx;
  document.addEventListener("visibilitychange", () => {
    everyMinute();
    if (document.hidden) { keepAwake(false); return; }
    catchUp(); // 放在背景時手機會讓它睡著，也收不到通知
    if (!window.__ready || !$("#app").classList.contains("on")) return;
    const { idx } = tripState();
    if (idx !== seen) { seen = idx; if (idx >= 0) selectDay(Math.max(idx, firstDay()), false); }
    renderRail(); if ($("#home").classList.contains("on")) renderHome(); else if ($("#days").classList.contains("on") && !switching) renderDay(T.days[curDay], true);
    refresh();
  });
  everyMinute();
}

/* =========================================================
   航班、準備、記帳的頁首：第一次打開才放上畫
   ========================================================= */
function drawHead(tab) {
  const b = $(`.ph[data-b="${tab}"]`); if (b && !$(".plate", b)) { b.insertAdjacentHTML("beforeend", plate((T.PAGE_PRINTS || {})[tab])); measure(b); }
}

/* =========================================================
   帶出國：先把畫和字型存進手機，到了當地打開就不用再下載
   文字、行程、會話卡本來就跟著網站一起存好了（sw.js 的 CORE），這裡存的是圖
   ========================================================= */
const Save = {
  busy: false, fail: false,
  ok: "caches" in window && "serviceWorker" in navigator,
  prints: [...new Set([...Object.values(T.PAGE_PRINTS || {}), ...Object.values(T.DAY_PRINTS || {})])],
  // 字型的 CSS 裡面寫的才是真正的字型檔
  fontFiles: css => [...css.matchAll(/url\((https:[^)]+)\)/g)].map(m => m[1]),
  // 還沒存進手機的檔案
  async missing(ks) {
    const all = [...$$("link[data-font]").map(l => l.href), "images/snow.webp", ...ks.flatMap(k => [printSrc(k), `images/sky/${k}.webp`])], out = [];
    const kept = u => caches.match(u, { ignoreVary: true });
    for (const f of all) {
      const r = await kept(f); let has = !!r;
      if (has && /googleapis/.test(f)) for (const u of this.fontFiles(await r.text())) if (!await kept(u)) has = false;
      if (!has) out.push(f);
    }
    return out;
  },
  // 等離線程式接手，之後抓的檔案才會存進手機
  ready: () => navigator.serviceWorker.controller ? null : Promise.race([new Promise(r => navigator.serviceWorker.addEventListener("controllerchange", r, { once: true })), new Promise((_, no) => setTimeout(no, 15000))]),
  // 封面現在看的那張（直的或橫的）。瀏覽器剛下載過，不會再用一次流量；另一個方向的，轉過去看到才下載
  async cover() {
    if (!this.ok) return;
    try { await this.ready(); const f = $("#cover .c").src; if (!await caches.match(f)) await (await fetch(f)).blob(); } catch {}
  },
  // 一次抓完，網路只忙一下子。抓下來的檔案由 sw.js 存起來
  async run(ks = this.prints) {
    if (!this.ok || this.busy) return;
    this.busy = true; this.fail = false; this.show();
    try {
      await this.ready();
      const got = await Promise.allSettled((await this.missing(ks)).map(async f => {
        const r = await fetch(f); if (!r.ok) throw 0;
        if (/googleapis/.test(f)) for (const u of this.fontFiles(await r.text())) await (await fetch(u)).blob();
        else await r.blob();
      }));
      this.fail = got.some(x => x.status === "rejected");
    } catch { this.fail = true; }
    this.busy = false; this.show();
  },
  // 進網站以後在背景自動存：出發前全部存好；旅行中只存今天和明天的，其他的翻到那天才下載。手機開了省數據就不自動存
  auto() {
    const c = navigator.connection || {}, st = tripState();
    if (!this.ok || st.after || c.saveData || /2g/.test(c.effectiveType || "")) return;
    const ks = st.before ? this.prints : [st.idx, st.idx + 1].map(i => T.days[i] && T.DAY_PRINTS[T.days[i].date]).filter(Boolean);
    setTimeout(() => ("requestIdleCallback" in window ? requestIdleCallback(() => this.run(ks)) : this.run(ks)), 4000);
  },
  async show() {
    const el = $("#saveBox"); if (!el || !$("#prep").classList.contains("on")) return;
    const n = this.ok ? (await this.missing(this.prints)).length : 0;
    const say = !this.ok ? "這個瀏覽器不能存，沒有網路時會打不開。換成 Safari 或 Chrome，再加到主畫面就可以。"
      : this.busy ? "正在把畫存進手機，大約 1.5 MB，十幾秒就好。"
      : n ? `${this.fail ? "剛才網路不穩，還" : "還"}有 ${n} 個圖檔沒存。有 Wi-Fi 的時候存好，到日本就不用再下載。` : "都存好了。行程、住宿地址、會話卡、緊急電話、路線圖和每天的畫，沒有網路也打得開。";
    put(el, `<h3 class="sec">帶出國</h3><p>${say}</p>${this.ok && n && !this.busy ? `<div class="row2"><button class="btn" data-save>現在存好</button></div>` : ""}
      <p class="hint">${inSafari ? "iPhone 要從主畫面打開網站再按，在 Safari 裡存的，主畫面那邊用不到。<br>" : ""}要有網路的只有：天氣、匯率、同步記帳，還有在 Google 地圖上查路線。</p>`);
  }
};

/* =========================================================
   標題字型：index.html 只載網站用得到的字。行程改了、多出新的字，就在這裡補那幾個字
   ========================================================= */
let moreChars = "";
async function moreFont() {
  const base = $$("link[data-font]").map(l => decodeURIComponent((l.href.match(/[?&]text=([^&]*)/) || [])[1] || "")).join("");
  if (!base || !window.FontFace) return;
  const tx = [...T.days.flatMap(d => [d.title, ...d.items.map(it => it.text)]), ...T.groups.map(g => g.name), ...T.stays.map(x => x.name)].join("");
  const miss = [...new Set(tx)].filter(c => c > "\x7f" && /\S/.test(c) && !base.includes(c)).sort().join("");
  if (!miss || miss === moreChars) return;
  moreChars = miss;
  try {
    const css = await (await fetchT(`https://fonts.googleapis.com/css2?family=Cactus+Classical+Serif&display=swap&text=${encodeURIComponent(miss)}`, {}, 12000)).text(), m = css.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/);
    if (m) document.fonts.add(await new FontFace("Cactus More", `url(${m[1]})`).load());
  } catch { moreChars = ""; }
}

/* =========================================================
   頁首的狀態文字
   ========================================================= */
function updateBanners() {
  const set = (k, html) => put($(`[data-bs="${k}"]`), html);
  const out = T.flights.filter(f => !f.ret).length;
  set("flights", chunks(`去程 <b>${out}</b> 班，`, `回程 <b>${T.flights.length - out}</b> 班`));
  const all = allItems(), done = all.filter(x => CHECKS[x.id]).length;
  set("prep", chunks(`完成 <b>${done}</b> / ${all.length}`));
  const tot = mineList().reduce((a, r) => a + toJ(r.mine, r.currency), 0);
  set("money", chunks(M.me && esc(M.me) + "，", `花了 <b>${fmtJ(tot)}</b>`));
}

/* =========================================================
   封面和分頁
   ========================================================= */
const TITLE = document.title;
const hashDay = () => { try { const m = decodeURIComponent(location.hash).match(/^#d=(\d{1,2}\/\d{1,2})$/); return m ? T.days.findIndex(d => d.date === m[1]) : -1; } catch { return -1; } };
function initTabs() {
  const show = tab => {
    if (!$(`.page#${CSS.escape(tab)}`)) tab = "home";
    $$(".page").forEach(p => p.classList.toggle("on", p.id === tab));
    $$("#tabbar button").forEach(b => { const on = b.dataset.tab === tab; b.classList.toggle("on", on); on ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"); });
    document.title = tab === "home" ? TITLE : `${$(`#tabbar [data-tab="${tab}"]`).textContent}｜${TITLE}`;
    scrollTo(0, 0);
    if (tab === "home") renderHome();
    if (tab === "days") { if (!$("#dayScene").dataset.d) renderDay(T.days[curDay], true); centerRail(false); itinLine(); }
    if (tab === "prep") Save.show();
    drawHead(tab); setTone();
  };
  $("#tabbar").addEventListener("click", e => { const b = e.target.closest("button"); if (b) show(b.dataset.tab); });

  // 封面是獨立的一頁，按「進入」才進去。要不要放封面，由 index.html 開頭那一行看 kt_skip 決定
  const cover = $("#cover"), app = $("#app"), gate = $("#gate");
  // 分享的連結（…/#d=1/17）：進去後直接打開那一天
  let jump = hashDay();
  const hint = () => { const d = T.days[jump]; $("#jumpTo").innerHTML = d ? `<div class="jumpto">分享給你的行程：${esc(d.date)} 週${esc(d.dow)} ${esc(d.title)}</div>` : ""; };
  const eatHash = () => { if (location.hash) history.replaceState(null, "", location.pathname + location.search); };
  eatHash(); hint();
  const open = last => {
    cover.style.display = "none";
    app.classList.add("on");
    if (jump >= 0) { selectDay(jump, false); show("days"); jump = -1; }
    else if (last) { if (T.days[last.day]) selectDay(last.day, false); show(last.tab); scrollTo(0, last.y || 0); }
    else show("home");
    freshen(); Save.auto(); moreFont();
  };
  const goIn = () => { cover.classList.add("gone"); setTimeout(open, 380); };
  // 離開時記下看到哪裡：半小時內回來就接著看，不用再從封面進來。旅行中，封面一天只放一次（日本時間清晨四點換日）
  const j = jstNow(), dawn = Date.UTC(j.getUTCFullYear(), j.getUTCMonth(), j.getUTCDate() + (j.getUTCHours() < 4 ? 0 : 1), 4) - 9 * 36e5;
  const leave = () => {
    const now = Date.now(), st = tripState(), known = store.get("pin", "") || store.get("guest", false);
    if (!app.classList.contains("on") || !known) { store.set("skip", 0); return; }
    store.set("last", { at: now, tab: $(".page.on").id, day: curDay, y: Math.round(scrollY) });
    store.set("skip", !st.before && st.idx >= 0 ? Math.max(dawn, now + 30 * 6e4) : now + 30 * 6e4);
  };
  document.addEventListener("visibilitychange", () => { if (document.hidden) leave(); });
  addEventListener("pagehide", leave);
  store.set("still", dawn); // 今天封面已經染過一次色，再看到就直接是完成的樣子
  // App 已經開著時點到分享連結
  addEventListener("hashchange", () => {
    const i = hashDay(); if (i < 0) return;
    eatHash(); closeSheet();
    if (app.classList.contains("on")) { selectDay(i, false); show("days"); } else { jump = i; hint(); }
  });
  // 沒登入過的人，按「進入」後出現登入畫面；也可以用訪客模式直接進去看
  $("#enter").addEventListener("click", () => {
    if (jump < 0) renderHome(true); // 主頁的畫現在開始下載，登入或封面淡出的時候就載好了
    if (Acct.logged() || store.get("guest", false)) return goIn();
    gate.innerHTML = `<div class="gate-in">${joinForm("同行的人請登入。")}
      <button class="btn txt" data-guest>先用訪客身分看看</button>
      <p class="hint">訪客能看行程、航班、清單和工具，同行名單和分帳要登入</p></div>`;
    gate.classList.add("on");
    setTimeout(() => { const n = $(".jName", gate); n && !n.value && n.focus(); }, 350);
  });
  gate.addEventListener("click", e => { if (e.target.closest("[data-guest]")) { store.set("guest", true); gate.classList.remove("on"); goIn(); } });
  window.__afterLogin = () => { if (gate.classList.contains("on")) { gate.classList.remove("on"); gate.innerHTML = ""; goIn(); } };
  // 登入表單（封面、航班、記帳共用）
  document.addEventListener("submit", e => { const f = e.target.closest(".join"); if (f) { e.preventDefault(); doJoin(f); } });
  document.addEventListener("input", e => { const f = e.target.matches(".jName") && e.target.closest(".join"); if (f && f.dataset.fresh) askNew(f, ""); });
  // 不放封面：直接進去
  if (document.documentElement.classList.contains("nocover")) { const l = store.get("last", null); open(l && Date.now() - l.at < 30 * 6e4 ? l : null); }
}

/* =========================================================
   網站開了兩份：主畫面打開一份、瀏覽器又開著一份，電腦上是兩個分頁。兩份存在同一個地方
   那邊存了東西，這邊馬上重新讀進來。不然手上拿著舊的，下次一存就把那邊剛記的帳蓋掉
   ========================================================= */
function catchUp() {
  const K = store.newer(); if (!K.length) return;
  // 那邊登入、登出、改名：整頁重新打開。M.me 先換掉，正在同步的看到換人了就會停下來
  if (K.includes("me") || K.includes("pin")) { M.me = store.get("me", ""); location.reload(); return; }
  HELD.forEach(f => f()); Acct.was = Acct.snapshot(); if (K.includes("itin")) moreFont();
  redrawAll(); renderFlights(); const t = $("#tixRows"); if (t) put(t, tixRows(t.dataset.date));
}
function initTwin() {
  addEventListener("storage", e => { if (e.key === "kt_look") setLook(); else catchUp(); });
  addEventListener("pageshow", e => { if (e.persisted) catchUp(); }); // 按「上一頁」回來的：中間那段時間收不到通知
}

/* =========================================================
   換新版：打開時用的是手機裡存的那版，新版由 sw.js 在背景抓；抓好了再重新打開一次就換上
   ========================================================= */
function initUpdate() {
  if (!("serviceWorker" in navigator) || !(location.protocol === "https:" || location.hostname === "localhost")) return;
  const sw = navigator.serviceWorker; let old = false, asked = Date.now();
  addEventListener("load", () => sw.register("sw.js", { updateViaCache: "none" }).then(() => Save.cover()).catch(() => {}));
  // 正在打字、開著視窗、記帳打到一半：先不要動
  const busy = () => { readForm(); return !!(typingIn(document.body) || $("#modal").classList.contains("open") || $("#gate").classList.contains("on") || M.form.amt || M.form.note || $$(".addrow input").some(i => i.value)); };
  // 自動換只試一次，免得一直重新打開
  const swap = () => { if (sessionStorage.getItem("kt_swap") !== window.APP_VER) { sessionStorage.setItem("kt_swap", window.APP_VER); location.reload(); } };
  // 手機裡有版本號比這一頁新的，才是真的有新版（第一次打開，或這一頁已經是新的，就不用動）
  const look = async () => {
    if (!(await caches.keys()).some(k => /^kt-v\d+$/.test(k) && k > "kt-" + window.APP_VER)) return;
    old = true;
    if (!$("#app").classList.contains("on") && !busy()) swap();
    else toast("網站有新版了", ["換上", () => location.reload()]);
  };
  sw.addEventListener("controllerchange", look);
  // 手機慢的時候，新版可能在這段程式跑起來以前就換好了，所以打開時也看一次
  sw.getRegistration().then(r => { if (r && r.active && !r.installing && !r.waiting) look(); }).catch(() => {});
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    if (old && !busy()) swap();
    else if (Date.now() - asked > 36e5) { asked = Date.now(); sw.getRegistration().then(r => r && r.update()).catch(() => {}); }
  });
}

initDays(); initHero(); initFlights(); initPrep(); initMoney(); initHome(); initTools(); initTabs(); initTwin(); initUpdate();
window.__ready = true; catchUp(); updateBanners();
if (itinOld()) loadItin();
$("#foot").innerHTML = `<div class="look" id="look"></div>行程以試算表為準，隨時會改${PRINTS.yodo ? `<br>封面是${esc(PRINTS.yodo.by)}的<button class="ft" data-print="yodo">〈${esc(shortTitle(PRINTS.yodo))}〉</button>` : ""}<br>資料更新 ${esc(T.updated)}，${esc(window.APP_VER || "")}`;
$("#foot").addEventListener("click", e => { const b = e.target.closest("[data-look]"); if (b) { store.set("look", b.dataset.look); setLook(); } });
setLook();
})();
