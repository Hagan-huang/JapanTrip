(() => {
"use strict";
const T = window.TRIP;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem("kt_" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("kt_" + k, JSON.stringify(v)); } catch {} if (!store._applying && SYNC_KEYS.includes(k) && window.__acctDirty) window.__acctDirty(); }
};
// 跟著帳號走的資料（登入後存到 Google 試算表）
const SYNC_KEYS = ["personal", "lists", "checks", "rate", "budget", "group"];
let toastTimer;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), Math.max(2200, String(msg).length * 80));
}
const mapUrl = q => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// 使用者是不是正在這一塊裡面打字
const typingIn = el => { const a = document.activeElement; return !!(el && a && a.matches("input,textarea,select") && el.contains(a)); };
// 內容有變才重畫；使用者正在裡面打字就先不動
function put(el, html) {
  if (!el || el._html === html || typingIn(el)) return false;
  el._html = html; el.innerHTML = html; return true;
}
// 標題只在「・→＋，」後面換行，不要把地名切成兩半（一段超過 max 個字才照常換行）
const wide = s => [...s].reduce((a, c) => a + (c.charCodeAt(0) < 256 ? .55 : 1), 0);
const brk = (s, max) => (String(s ?? "").match(/[^・→＋，、]+[・→＋，、]?|[・→＋，、]/g) || []).map(x => { const w = x.trim(), sp = /\s$/.test(x) ? " " : "", pre = /^\s/.test(x) ? " " : ""; return pre + (wide(w) <= max ? `<span class="nw">${esc(w)}</span>` : esc(w)) + sp; }).join("<wbr>");

const ART = window.ART || { head: () => "", day: () => "" };

/* =========================================================
   日期：旅行年份、台灣／日本時間、現在是旅行的哪個階段
   ========================================================= */
const YEAR = +T.departAt.slice(0, 4);
const jstNow = () => new Date(Date.now() + 9 * 36e5); // 用 getUTC* 讀出日本時間
const twDay = ms => Math.floor((ms + 8 * 36e5) / 864e5); // 台灣日曆上的第幾天
const isoOf = d => `${YEAR}-${d.date.split("/").map(n => n.padStart(2, "0")).join("-")}`;
const CN = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二", "十三", "十四", "十五"];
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
function stageHtml(st) {
  if (st.before) return st.days > 1 ? { cls: "", html: `<b data-count="${st.days}">${st.days}</b><span>天後出發</span>` } : { cls: "word", html: `<span>${st.days < 1 ? "今天出發" : st.early ? "今晚出發" : "明天出發"}</span>` };
  if (st.after) return { cls: "word", html: "<span>旅程結束</span>" };
  return { cls: "day", html: `<span>第</span><b>${st.idx + 1}</b><span>天</span>` };
}

/* =========================================================
   畫：手機用近景、寬螢幕用橫幅；載入失敗改用金色線稿
   ========================================================= */
function scene(date, { snow = 0, line = "", cls = "" } = {}) {
  const im = (T.DAY_IMAGES || {})[date];
  if (!im) return line ? `<div class="scene ${cls}">${line}</div>` : "";
  const flakes = Array.from({ length: snow }, () => `<i style="left:${(Math.random() * 100).toFixed(1)}%;--d:${(9 + Math.random() * 9).toFixed(2)}s;--w:${(Math.random() * -18).toFixed(2)}s;--s:${(.4 + Math.random() * .6).toFixed(2)}"></i>`).join("");
  return `<div class="scene has ${cls}" data-d="${esc(date)}"><picture>${im.wide ? `<source media="(min-width:1000px)" srcset="${esc(im.wide)}">` : ""}<img src="${esc(im.src)}" alt="" decoding="async" style="object-position:${esc(im.pos || "50% 50%")}" onerror="this.closest('.scene').classList.replace('has','fail')"></picture>${line}${flakes ? `<div class="wxfx snow" aria-hidden="true">${flakes}</div>` : ""}</div>`;
}
const seal = t => `<span class="seal" lang="ja" aria-hidden="true">${esc(t)}</span>`;

/* =========================================================
   封面
   ========================================================= */
function initHero() {
  const st = tripState();
  $("#tTitle").innerHTML = `<b>${esc(T.cover.title)}</b><span>${esc(T.cover.sub)}<i class="seal sq" lang="ja" aria-hidden="true">旅</i></span>`;
  $("#count").innerHTML = `${stageHtml(st).html}<small>${esc(T.range)}</small>`;
  $("#tabbar .brand").textContent = T.cover.title;
  // 飄雪
  const cv = $("#rain"), cx = cv.getContext("2d");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let W, H, flakes = [];
  const resize = () => {
    const r = devicePixelRatio || 1; W = cv.clientWidth; H = cv.clientHeight;
    cv.width = W * r; cv.height = H * r; cx.setTransform(r, 0, 0, r, 0, 0);
    flakes = Array.from({ length: Math.min(180, Math.round(W / 4)) }, () => ({ x: Math.random() * W, y: Math.random() * H, r: .8 + Math.random() * 2.2, v: .35 + Math.random() * .9, s: Math.random() * 6.28, a: .35 + Math.random() * .55 }));
  };
  resize(); addEventListener("resize", resize);
  // 看不到封面時整個停下來（不在背景空轉，省電）
  let visible = true, running = false;
  const start = () => { if (visible && !running && !document.hidden) { running = true; requestAnimationFrame(loop); } };
  new IntersectionObserver(e => { visible = e[0].isIntersecting; start(); }).observe(cv);
  document.addEventListener("visibilitychange", start);
  window.__stopRain = () => { visible = false; };
  function loop() {
    if (!visible || document.hidden) { running = false; return; }
    cx.clearRect(0, 0, W, H);
    // 一月的京都會下雪：雪花慢慢飄、左右擺動
    for (const f of flakes) {
      f.s += .02; f.y += f.v; f.x += Math.sin(f.s) * .4 - .15;
      cx.fillStyle = `rgba(255,255,255,${f.a})`; cx.beginPath(); cx.arc(f.x, f.y, f.r, 0, 6.283); cx.fill();
      if (f.y > H + 4) { f.y = -4; f.x = Math.random() * W; }
    }
    requestAnimationFrame(loop);
  }
  start();
}

/* =========================================================
   Flights
   ========================================================= */
const AP = T.airports;
// 用機場當地時間顯示
const localT = (iso, code) => { const d = new Date(iso); const u = new Date(d.getTime() + AP[code].tz * 36e5); return String(u.getUTCHours()).padStart(2, "0") + ":" + String(u.getUTCMinutes()).padStart(2, "0"); };
const durTxt = ms => { const m = Math.round(ms / 6e4); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`; };
const apName = (c, t) => AP[c].name + (t ? " " + t : "");
const dowOf = date => (T.days.find(d => d.date === date) || {}).dow || "";
const legNos = (f, sep = " → ") => f.legs.map(l => esc(l.no || l.airline)).join(sep);
const lineSvg = () => `<span class="ln">${li("plane")}</span>`;

// 黑金登機證
function flightCard(f, i) {
  const L = f.legs, a = L[0], z = L[L.length - 1];
  const via = L.slice(0, -1).map(l => AP[l.to].name).join("、");
  return `<article class="bp" data-f="${i}">
    <div class="bp-m">
      <div class="bp-h"><b>${f.ret ? "復路" : "往路"}</b><span>${esc(f.date)} 週${esc(dowOf(f.date))}${f.ret ? "・全員" : ""}</span><i>No.${String(i + 1).padStart(4, "0")}</i></div>
      <div class="bp-r">
        <div class="bp-ap"><time>${localT(a.dep, a.from)}</time><span>${esc(apName(a.from, a.fromT))}</span><i>${esc(a.from)}</i></div>
        <div class="bp-mid">${lineSvg()}<span>${durTxt(new Date(z.arr) - new Date(a.dep))}</span>${via ? `<span>經${esc(via)}</span>` : ""}</div>
        <div class="bp-ap end"><time>${localT(z.arr, z.to)}</time><span>${esc(apName(z.to, z.toT))}</span><i>${esc(z.to)}</i></div>
      </div>
      <p class="bp-no">${legNos(f, "<em>→</em>")}</p>
      ${f.note ? `<p class="bp-nt">${esc(f.note)}</p>` : ""}
    </div>
    <div class="bp-s"><span>${paxCount(f)}</span><button class="bp-go">飛行過程 ›</button></div>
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
  return names.length ? `乘客 <b>${names.length}</b> / ${want}` : `預計 <b>${want}</b> 人`;
}
function paxBlock(f) {
  const { names, want } = paxNames(f);
  if (!names.length) return `<div class="paxs">預計 ${want} 人，${Acct.logged() ? "還沒有人登記" : "登入後看得到名單"}</div>`;
  return `<div class="paxs"><span class="pl">乘客 ${names.length} / ${want}</span>${names.map(n => `<span class="pn${n === M.me ? " me" : ""}">${esc(n)}</span>`).join("")}</div>`;
}
// 登記搭哪班：登記好就收成一行，要改再點開；沒登入時只顯示一行提示
let pickOpen = false;
function renderPick() {
  const el = $("#fpick");
  if (typingIn(el)) return;
  if (!Acct.logged()) {
    el.innerHTML = pickOpen ? joinForm("登入後，就能登記你搭哪一班。") : `<button class="fmini" data-pickopen>${li("user")}<span>登入後可以登記你搭哪一班</span><em>登入 ›</em></button>`;
    return;
  }
  const mine = flightOf()[M.me], mf = T.flights.find(f => f.id === mine);
  if (mf && !pickOpen) {
    el.innerHTML = `<button class="fmini" data-pickopen>${li("plane")}<span>${esc(M.me)} 搭 <b>${esc(mf.date)} ${legNos(mf)}</b></span><em>更改 ›</em></button>`;
    return;
  }
  el.innerHTML = `<div class="fpick">
    <h3>${esc(M.me)}，你搭哪一班？${mf ? `<button class="x" data-pickclose aria-label="收起">${li("x")}</button>` : ""}</h3>
    <div class="chips">${T.flights.filter(f => !f.ret).map(f => `<button class="chip${mine === f.id ? " on" : ""}" data-pick="${f.id}">${esc(f.date)} ${legNos(f, "→")}</button>`).join("")}</div>
    <p class="hint">${mine ? "點別班可以更改。" : "點一下就登記。"}回程大家都一樣，不用選。</p></div>`;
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
const MAPB = { lon0: 116, lon1: 138, lat0: 21, lat1: 39 }, MW = 440, MH = 360;
const P = (lat, lon) => [((lon - MAPB.lon0) / (MAPB.lon1 - MAPB.lon0) * MW).toFixed(1), ((MAPB.lat1 - lat) / (MAPB.lat1 - MAPB.lat0) * MH).toFixed(1)];
const poly = pts => pts.map(([la, lo]) => P(la, lo).join(",")).join(" ");
const LAND = [
  // 中國沿海
  [[21, 116], [23, 116.5], [24.4, 118.1], [25.5, 119.5], [26.7, 119.8], [28, 121], [29.5, 121.9], [30.8, 121.9], [31.7, 121.2], [32.5, 120.8], [34.3, 119.5], [35.3, 119.4], [36, 120.3], [36.9, 122.4], [37.4, 122.6], [37.6, 121], [37.3, 119.5], [37.8, 118.9], [38.5, 117.6], [39, 117.5], [39, 116], [21, 116]],
  // 台灣
  [[25.3, 121.5], [25, 122], [24, 121.6], [23, 121.4], [22, 120.9], [21.9, 120.7], [22.6, 120.3], [23.5, 120.1], [24.5, 120.6], [25.1, 121]],
  // 朝鮮半島
  [[39, 124.6], [38.3, 124.8], [37.7, 126.1], [37, 126.6], [36.5, 126.3], [35.9, 126.6], [35, 126.3], [34.4, 126.5], [34.5, 127.4], [34.8, 128.4], [35.1, 129.1], [35.5, 129.4], [36.5, 129.4], [37.5, 129.1], [38.6, 128.3], [39, 127.9]],
  // 九州
  [[33.9, 130.9], [33.6, 130.3], [33.2, 129.6], [32.6, 129.8], [31.4, 130.2], [31, 130.7], [31.4, 131.4], [32.4, 131.7], [33.3, 131.7], [33.9, 131]],
  // 四國
  [[34.3, 133], [34.4, 134.6], [33.9, 134.7], [33.2, 134.2], [33, 133], [32.8, 132.6], [33.4, 132.4], [34, 132.7]],
  // 本州
  [[34, 131], [34.4, 131.4], [35.2, 132.6], [35.5, 133.3], [35.6, 134.5], [35.7, 135.3], [35.5, 135.9], [35.8, 136], [36.3, 136.3], [37, 136.8], [37.5, 137.3], [37.2, 138], [37.6, 138.6], [37.9, 139], [35, 139], [34.6, 138], [34.6, 137], [34.3, 136.8], [33.5, 136], [33.4, 135.7], [34.2, 135.1], [34.7, 135.2], [34.7, 134], [34.4, 133.3], [34.3, 132.3]]
];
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
  let grid = "";
  for (let lo = 118; lo <= 138; lo += 4) { const [x] = P(30, lo); grid += `<line x1="${x}" y1="0" x2="${x}" y2="${MH}"/>`; }
  for (let la = 22; la <= 38; la += 4) { const [, y] = P(la, 120); grid += `<line x1="0" y1="${y}" x2="${MW}" y2="${y}"/>`; }
  const svg = `<svg viewBox="0 0 ${MW} ${MH}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs><filter id="mg" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <radialGradient id="rad" cx="55%" cy="45%" r="70%"><stop offset="0" stop-color="#1c1b19"/><stop offset="1" stop-color="#101113"/></radialGradient></defs>
    <rect width="${MW}" height="${MH}" fill="url(#rad)"/>
    <g stroke="rgba(200,165,94,.07)" stroke-width=".6">${grid}</g>
    <g fill="rgba(236,232,225,.045)" stroke="rgba(236,232,225,.32)" stroke-width=".8" stroke-linejoin="round">${LAND.map(p => `<polygon points="${poly(p)}"/>`).join("")}</g>
    <g fill="none" stroke="rgba(200,165,94,.45)" stroke-width="1.2" stroke-dasharray="2 5" stroke-linecap="round">${L.map((l, k) => `<path id="leg${k}" d="${arcPath(AP[l.from], AP[l.to])}"/>`).join("")}</g>
    <path id="trail" fill="none" stroke="#c8a55e" stroke-width="1.8" stroke-linecap="round" filter="url(#mg)"/>
    ${codes.map(c => { const [x, y] = P(AP[c].lat, AP[c].lon); return `<g><circle cx="${x}" cy="${y}" r="7" fill="none" stroke="rgba(200,165,94,.35)"/><circle cx="${x}" cy="${y}" r="3" fill="#c8a55e"/><text x="${x}" y="${+y + 21}" fill="#efeae1" font-size="14" text-anchor="middle" font-family="Shippori Mincho,serif">${AP[c].name}</text><text x="${x}" y="${+y - 12}" fill="#dcc08a" font-size="11" letter-spacing="2" text-anchor="middle">${c}</text></g>`; }).join("")}
    <g id="plane" filter="url(#mg)"><path d="M11 0 L-6 -8 L-2.5 0 L-6 8 Z" fill="#efeae1" stroke="#c8a55e" stroke-width="1"/></g>
  </svg>`;
  let legsHtml = "";
  L.forEach((l, k) => {
    legsHtml += `<div class="leg">
      <div class="pt"><b>${localT(l.dep, l.from)}</b><span>${esc(apName(l.from, l.fromT))} 起飛</span></div>
      <div class="air">${li("plane")} ${esc(l.airline)} ${esc(l.no)}・飛行 ${durTxt(new Date(l.arr) - new Date(l.dep))}
        ${l.no ? `・<a href="https://www.flightradar24.com/data/flights/${l.no.toLowerCase()}" target="_blank" rel="noopener">即時追蹤 ↗</a>` : ""}</div>
      <div class="pt"><b>${localT(l.arr, l.to)}</b><span>${esc(apName(l.to, l.toT))} 降落</span></div></div>`;
    if (k < L.length - 1) legsHtml += `<div class="lay">${li("hourglass")} 在${AP[l.to].name}轉機 ${durTxt(new Date(L[k + 1].dep) - new Date(l.arr))}${f.note ? "・" + esc(f.note.replace(/^.*?：/, "").replace(/（.*?）/g, "")) : ""}</div>`;
  });
  const tzs = [...new Set(codes.map(c => AP[c].tz))];
  openSheet(`${sheetHead(esc(f.who), `${esc(f.date)}（${esc(dowOf(f.date))}）・${legNos(f)}`)}
    ${paxBlock(f)}
    <div class="map">${svg}</div>
    <div class="fst" id="fst"></div><div class="fbar"><i id="fbar"></i></div>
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
    ${x.tel ? `<a class="tel" href="tel:${esc(x.tel)}">${li("phone")} ${esc(x.tel)}</a>` : ""}
    <div class="row2"><a class="btn" href="${mapUrl(x.map || x.addr)}" target="_blank" rel="noopener">開啟地圖 ↗</a><button class="btn xx-t">關閉</button></div>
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
const sheetHead = (title, sub) => `<div class="hd"><div><h3>${title}</h3>${sub ? `<p>${sub}</p>` : ""}</div><button class="xx" aria-label="關閉">${li("x")}</button></div>`;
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
  const place = (k, p) => {
    const path = paths[k], len = lens[k], pt = path.getPointAtLength(p * len), pt2 = path.getPointAtLength(Math.min(len, p * len + 1)), pt0 = path.getPointAtLength(Math.max(0, p * len - 1));
    const ang = Math.atan2(pt2.y - pt0.y, pt2.x - pt0.x) * 180 / Math.PI;
    plane.setAttribute("transform", `translate(${pt.x},${pt.y}) rotate(${ang})`);
    const prev = paths.slice(0, k).map(x => x.getAttribute("d")).join(" ");
    // 已飛過的部分畫成黃線
    const seg = []; for (let s = 0; s <= 30; s++) { const q = path.getPointAtLength(p * len * s / 30); seg.push(`${s ? "L" : "M"}${q.x.toFixed(1)},${q.y.toFixed(1)}`); }
    trail.setAttribute("d", prev + " " + seg.join(""));
  };
  const nowMs = Date.now();
  if (nowMs >= t0 && nowMs <= t1) {
    // 飛行中：顯示真實位置
    const tick = () => {
      const n = Date.now(), w = where(n);
      place(w.k, w.p);
      bar.style.width = ((n - t0) / (t1 - t0) * 100).toFixed(1) + "%";
      st.innerHTML = w.ground ? `<span class="dot warn"></span>在${AP[L[w.k].from].name}轉機中・下一班 ${localT(L[w.k].dep, L[w.k].from)} 起飛` : `<span class="dot ok"></span>飛行中・${L[w.k].no || L[w.k].airline}・剩 <b>${durTxt(+new Date(L[w.k].arr) - n)}</b>`;
      flightRAF = setTimeout(() => requestAnimationFrame(tick), 5000);
    };
    tick(); return;
  }
  const done = nowMs > t1;
  const days = twDay(t0) - twDay(nowMs);
  st.innerHTML = done ? `<span class="dot ok"></span>已抵達` : `<span class="dot warn"></span>${days > 0 ? `還有 <b>${days}</b> 天起飛` : "今天起飛"}・地圖上是飛行過程模擬`;
  bar.style.width = done ? "100%" : "0";
  if (done) { place(L.length - 1, 1); return; }
  // 模擬：依各段飛行時間比例跑一輪（約 6 秒），轉機時停一下
  const durs = L.map(l => +new Date(l.arr) - +new Date(l.dep)), sum = durs.reduce((a, b) => a + b, 0);
  const total = 6000, pause = 700;
  const start = performance.now();
  const loop = now => {
    let t = (now - start) % (total + pause * (L.length - 1) + 1200);
    let acc = 0;
    for (let k = 0; k < L.length; k++) {
      const d = durs[k] / sum * total;
      if (t <= acc + d) { place(k, (t - acc) / d); break; }
      acc += d;
      if (k < L.length - 1) { if (t <= acc + pause) { place(k, 1); break; } acc += pause; }
      else place(k, 1);
    }
    flightRAF = requestAnimationFrame(loop);
  };
  flightRAF = requestAnimationFrame(loop);
}

/* =========================================================
   Days
   ========================================================= */
// 細線圖示（取代 emoji）
const LI = {
"plane": "<path d=\"M16 10h4a2 2 0 0 1 0 4h-4l-4 7h-3l2-7h-4l-2 2H2l2-4-2-4h3l2 2h4L9 3h3z\"/>",
"clock": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3 3\"/>",
"phone": "<path d=\"M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2\"/>",
"users": "<circle cx=\"9\" cy=\"7\" r=\"4\"/><path d=\"M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 3.1a4 4 0 0 1 0 7.8M21 21v-2a4 4 0 0 0-3-3.9\"/>",
"pin": "<path d=\"M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z\"/><circle cx=\"12\" cy=\"9.5\" r=\"2.5\"/>",
"train": "<rect x=\"5\" y=\"3\" width=\"14\" height=\"14\" rx=\"3\"/><path d=\"M5 11h14M9 21l1.5-4M15 21l-1.5-4M9 14h.01M15 14h.01\"/>",
"alert": "<path d=\"M12 9v4M12 17h.01M10.3 3.9 2.4 17.5a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z\"/>",
"car": "<path d=\"M5 17H4a1 1 0 0 1-1-1v-4l2-5h14l2 5v4a1 1 0 0 1-1 1h-1M3 12h18M9.5 17h5\"/><circle cx=\"7.5\" cy=\"17\" r=\"2\"/><circle cx=\"16.5\" cy=\"17\" r=\"2\"/>",
"bowl": "<path d=\"M4 11h16a8 8 0 0 1-16 0zM9 4l1 4M14 3l-1 5\"/>",
"ticket": "<path d=\"M15 5v2M15 11v2M15 17v2M5 5h14a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4V7a2 2 0 0 1 2-2\"/>",
"bag": "<path d=\"M6 8h12l1 13H5zM9 8V6a3 3 0 0 1 6 0v2\"/>",
"bed": "<path d=\"M3 18V7M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5\"/><circle cx=\"7\" cy=\"11\" r=\"1.5\"/>",
"dots": "<g fill=\"currentColor\" stroke=\"none\"><circle cx=\"5\" cy=\"12\" r=\"1.5\"/><circle cx=\"12\" cy=\"12\" r=\"1.5\"/><circle cx=\"19\" cy=\"12\" r=\"1.5\"/></g>",
"user": "<circle cx=\"12\" cy=\"8\" r=\"4\"/><path d=\"M5 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1\"/>",
"link": "<path d=\"M9 15l6-6M11 6l.5-.5a4 4 0 0 1 5.7 5.7l-.7.8M13 18l-.5.5a4 4 0 0 1-5.7-5.7l.7-.8\"/>",
"cal": "<rect x=\"4\" y=\"5\" width=\"16\" height=\"16\" rx=\"2\"/><path d=\"M16 3v4M8 3v4M4 11h16\"/>",
"flag": "<path d=\"M5 21V4h11l-2 4 2 4H5\"/>",
"moon": "<path d=\"M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z\"/>",
"luggage": "<rect x=\"6\" y=\"6\" width=\"12\" height=\"14\" rx=\"2\"/><path d=\"M9 6V4h6v2M10 10v6M14 10v6M8 20v1M16 20v1\"/>",
"check": "<path d=\"M5 12l5 5L20 7\"/>",
"checklist": "<rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"2\"/><path d=\"M8 12l3 3 5-6\"/>",
"wallet": "<path d=\"M17 8V5a1 1 0 0 0-1-1H6a2 2 0 0 0 0 4h12a1 1 0 0 1 1 1v3m0 4v3a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V6M20 12v4h-4a2 2 0 0 1 0-4h4\"/>",
"yen": "<path d=\"M7 4l5 7 5-7M12 11v9M8 13h8M8 16.5h8\"/>",
"mobile": "<rect x=\"7\" y=\"3\" width=\"10\" height=\"18\" rx=\"2\"/><path d=\"M11 18h2\"/>",
"x": "<path d=\"M6 6l12 12M18 6 6 18\"/>",
"hourglass": "<path d=\"M7 3h10M7 21h10M8 3v3a4 4 0 0 0 8 0V3M8 21v-3a4 4 0 0 1 8 0v3\"/>",
"eye": "<path d=\"M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
"home": "<path d=\"M5 12H3l9-9 9 9h-2M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7M10 21v-5h4v5\"/>",
"map": "<path d=\"M3 7l6-3 6 3 6-3v13l-6 3-6-3-6 3zM9 4v13M15 7v13\"/>",
"sun": "<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4\"/>",
"partly": "<path d=\"M8 3v1M3.5 5.5l.7.7M2 10h1M12.5 5.5l-.7.7M5.3 11a3 3 0 0 1 5.5-2.3\"/><path d=\"M8 20h9a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.5 1.5A2.8 2.8 0 0 0 8 20z\"/>",
"cloud": "<path d=\"M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z\"/>",
"fog": "<path d=\"M7 14h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 14z\"/><path d=\"M5 18h14M7 21h10\"/>",
"drizzle": "<path d=\"M7 14h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 14z\"/><path d=\"M9 17v1M12 18v1M15 17v1\"/>",
"rain": "<path d=\"M7 14h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 14z\"/><path d=\"M9 17l-1 3M13 17l-1 3M17 17l-1 3\"/>",
"snow": "<path d=\"M7 14h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 14z\"/><path d=\"M8 18h.01M12 19h.01M16 18h.01M10 21h.01M14 21h.01\"/>",
"storm": "<path d=\"M7 14h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 14z\"/><path d=\"M12.5 15l-2 3h3l-2 3\"/>",
"temp": "<path d=\"M10 13.5V5a2 2 0 0 1 4 0v8.5a4 4 0 1 1-4 0zM12 9v6\"/>",
"umbrella": "<path d=\"M3 12a9 9 0 0 1 18 0zM12 12v6a2 2 0 0 0 4 0\"/>",
"share": "<path d=\"M12 3v12\"/><path d=\"M8 7l4-4 4 4\"/><path d=\"M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7\"/>",
"chat": "<path d=\"M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z\"/><path d=\"M8.5 12h.01M12 12h.01M15.5 12h.01\"/>",
"sos": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M5.6 5.6l3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6\"/>",
"info": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 11v6M12 7.5v.5\"/>",
"nav": "<path d=\"M3 11l18-8-8 18-2-8z\"/>",
"wifioff": "<path d=\"M2 8.5a15 15 0 0 1 6-3.6M22 8.5a15 15 0 0 0-9-3.9\"/><path d=\"M5 12a10 10 0 0 1 4-2.3M19 12a10 10 0 0 0-2.5-1.8\"/><path d=\"M8.5 15.5a5 5 0 0 1 7 0\"/><path d=\"M12 19h.01\"/><path d=\"M3 3l18 18\"/>",
"bus": "<rect x=\"4\" y=\"4\" width=\"16\" height=\"14\" rx=\"2\"/><path d=\"M4 11h16M8 18v2M16 18v2M7.5 14.5h.01M16.5 14.5h.01\"/>",
"walk": "<circle cx=\"13\" cy=\"4.5\" r=\"1.6\"/><path d=\"M12 9l-1.5 6 3.5 2.5V21M10.5 15 8 21M12 9l-3 1.5L8 14M12 9l3.5 3.5 2.5.5\"/>",
"boat": "<path d=\"M3 14h18l-3 4.5H6zM12 14V4l6 7h-6M3 21.5q2.2-1.4 4.5 0t4.5 0 4.5 0 4.5 0\"/>",
"cable": "<path d=\"M3 6l18-3M12 4.5V9M6 14h12M12 9v10\"/><rect x=\"6\" y=\"9\" width=\"12\" height=\"10\" rx=\"2\"/>",
};
const li = (n, c = "") => `<svg class="li ${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LI[n] || ""}</svg>`;
const MODE_I = { "公車": "bus", "步行": "walk", "計程車": "car", "飛機": "plane", "船": "boat", "纜車": "cable" }; // 其他都用電車
let curDay = 0;
const GIDS = T.groups.map(g => g.id);
let group = store.get("group", "kyoto");
if (group !== "all" && !GIDS.includes(group)) group = "kyoto";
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
  $("#rail").innerHTML = T.days.map((d, i) => `<button class="dt${i === curDay ? " on" : ""}${i < st.first ? " off" : ""}${i === st.idx ? " now" : ""}" data-i="${i}" aria-pressed="${i === curDay}" aria-label="${esc(d.date)} 週${esc(d.dow)}"><b>${esc(d.date.split("/")[1])}</b><small>${esc(d.dow)}</small><em>${esc(dayInfo(d).title)}</em></button>`).join("");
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
  $("#dayHead").innerHTML = `<div id="dayScene"></div><div class="dh" id="dayTitle"></div>`;
  $("#rail").addEventListener("click", e => { const b = e.target.closest(".dt"); if (b) selectDay(+b.dataset.i, true); });
  $("#gsel").addEventListener("click", e => { const b = e.target.closest("button"); if (b && b.dataset.g !== group) setGroup(b.dataset.g); });
  $("#dayView").addEventListener("click", e => {
    // 點價錢：在下面展開這筆錢怎麼算的
    const pc = e.target.closest("button.pchip");
    if (pc) { const box = $(".pbrk", pc.closest(".it")); box.hidden = !box.hidden; pc.setAttribute("aria-expanded", !box.hidden); return; }
    const b = e.target.closest("[data-jump]"); if (b) selectDay(+b.dataset.jump, true);
  });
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
  setTimeout(() => { go(); scrollTo(0, 0); pg.classList.remove("leave"); switching = false; }, 180);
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
  const [icon, text] = wx(x.daily.weather_code[k]);
  return { icon, text, lo: Math.round(x.daily.temperature_2m_min[k]), hi: Math.round(x.daily.temperature_2m_max[k]), rain: x.daily.precipitation_probability_max[k] };
}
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
  if (group === "all" && items.some(it => itemGroups(it, d).length < GIDS.length)) return `<section class="cost"><h3 class="sec">今日交通・門票</h3><p class="hint">這天每組走的不一樣，選一組就會算出每個人的花費。</p></section>`;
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
  const miss = c.missing.length ? `<p class="pc-miss">${li("alert")} 還有 ${c.missing.length} 項沒有價格：${c.missing.map(esc).join("、")}</p>` : "";
  return `<section class="cost"><h3 class="sec">今日交通・門票<small>每人${c.est ? "・含估計" : ""}</small></h3>
    <dl class="cost-n"><div><dt>交通</dt><dd>${yen(c.trans)}</dd></div><div><dt>門票</dt><dd>${yen(c.tix)}</dd></div><div><dt>合計</dt><dd>${yen(c.single)}</dd></div></dl>
    ${adv}${miss}<p class="src">票價查於 ${esc(PB.checked || "")}・行程改了會自動重算</p></section>`;
}
// 一項行程
function itemHtml(it, k, d, ctx) {
  const st = !ctx.live ? "" : it === ctx.cur ? "now" : it === ctx.nxt ? "next" : toMin(it.t) != null && toMin(it.t) < ctx.nm ? "past" : "";
  const tags = [];
  if (st === "now") tags.push(`<span class="tag live">進行中</span>`);
  if (st === "next") tags.push(`<span class="tag next">下一個</span>`);
  if (it.mode) tags.push(`<span class="tag">${esc(it.mode)}</span>`);
  if (/會合|集合/.test(it.text)) tags.push(`<span class="tag meet">集合</span>`);
  if (it.tbd) tags.push(`<span class="tag tbd">待定</span>`);
  if (it.people) tags.push(`<span class="tag">${esc(it.people)}</span>`);
  // 看「全部」時，標出這項是哪幾組的
  const only = group === "all" && itemGroups(it, d).length < GIDS.length ? `<p class="gs">${itemGroups(it, d).map(id => esc(gName(id))).join("、")}</p>` : "";
  const time = it.t === "—" && tags.length ? "" : `<time>${esc(it.t)}</time>`;
  // 關門倒數
  let left = "";
  if (ctx.live && it.close && st !== "past") {
    const cm = closeMin(it.close), r = cm == null ? null : cm - ctx.nm;
    if (r != null && r <= 0) left = `<span class="cdn over">已過</span>`;
    else if (r != null && r <= 120) left = `<span class="cdn${r <= 45 ? " warn" : ""}">還有 ${fmtDur(r)}</span>`;
  }
  const { tag, more } = priceTag(priceOf(it)), name = brk(it.text, it.type === "spot" || it.type === "food" ? 15 : 19);
  // 有價格標籤了，備註裡只寫「¥500」這種就不用再重複一次
  const nt = it.type === "move" ? cleanNote(it.note) : tag ? String(it.note || "").split(/[；，]/).filter(x => !/^\s*(約\s*)?¥[\d,]+\s*$/.test(x)).join("，") : it.note;
  const node = it.type === "move" ? `<span class="nd">${li(MODE_I[it.mode] || "train")}</span>` : it.type === "food" ? `<span class="nd">${li("bowl")}</span>` : `<span class="nd ${it.type === "note" ? "dash" : "spot"}"></span>`;
  // 旅行當天按下去直接導航；出發前只是看地圖
  const url = it.map ? (ctx.live ? navUrl(it.map) : mapUrl(it.map)) : "";
  const foot = it.close || url ? `<div class="mf">${it.close ? `<span class="close">${esc(it.close)}${left ? " " + left : ""}</span>` : ""}${url ? `<span class="go" aria-hidden="true">${ctx.live ? "路線" : "地圖"} ↗</span>` : ""}</div>` : "";
  return `<li class="it t-${it.type}${st ? " lv-" + st : ""}" data-k="${k}" style="animation-delay:${80 + Math.min(k, 9) * 40}ms">
    ${node}<div class="tm">${time}${tags.join("")}</div>${tag}
    <div class="bd">${url ? `<a class="n" href="${url}" target="_blank" rel="noopener">${name}</a>` : `<p class="n">${name}</p>`}${only}${nt ? `<p class="sub">${esc(nt)}</p>` : ""}${foot}${more}</div></li>`;
}
function renderDay(d, quiet = false) {
  const di = T.days.indexOf(d), inf = dayInfo(d), g = groupInfo(), away = !!g && di < g.arrive, items = dayItems(d);
  // 畫只在換天時重畫（每分鐘更新、切換組別時不要閃）
  const sc = $("#dayScene");
  if (sc.dataset.d !== d.date) { sc.dataset.d = d.date; sc.innerHTML = scene(d.date, { snow: 9, line: ART.day(d.icon) }); }
  const f = dayForecast(d);
  $("#dayTitle").innerHTML = `<div><p class="dh-k">${esc(d.date)} 週${esc(d.dow)}</p><h2>${away ? "還在台灣" : brk(inf.title, 9)}</h2></div>${seal("其" + (CN[di] || di + 1))}
    <div class="dh-s">${away ? "" : `${/^[—-]?$/.test(inf.stay || "") ? "" : `<span>${li("bed")} ${esc(inf.stay)}</span>`}${inf.people ? `<span>${li("users")} ${esc(inf.people)}</span>` : ""}${f ? `<span>${f.icon} ${f.text} ${f.lo}–${f.hi}°${f.rain != null ? `・雨 ${f.rain}%` : ""}</span>` : ""}`}<button class="share" data-share="${esc(d.date)}">${li("share")} 分享</button></div>`;
  // 今天：標出「進行中」、已經過去的項目，關門時間倒數
  const jn = jstNow(), nm = jn.getUTCHours() * 60 + jn.getUTCMinutes(), live = !away && di === tripState().idx;
  const timed = live ? items.filter(it => toMin(it.t) != null) : [];
  const ctx = { live, nm, cur: [...timed].reverse().find(it => toMin(it.t) <= nm), nxt: timed.find(it => toMin(it.t) > nm) };
  const step = (i, cls, label) => T.days[i] ? `<button class="${cls}" data-jump="${i}">${label}<b>${brk(dayInfo(T.days[i]).title, 9)}</b></button>` : "";
  const v = $("#dayView"), open = quiet ? $$("[aria-expanded=true]", v).map(b => b.closest(".it").dataset.k) : [];
  v.classList.toggle("quiet", quiet);
  v.innerHTML = (away
    ? `<div class="away"><p>${esc(T.days[g.arrive].date)} 才出發</p>${esc(g.name)}這天還沒到日本<br><button class="btn sm" data-jump="${g.arrive}">看 ${esc(T.days[g.arrive].date)} 的行程</button></div>`
    : `<div class="dcols"><ol class="tl">${items.map((it, k) => itemHtml(it, k, d, ctx)).join("")}</ol>${costCard(d, items)}</div>`) +
    `<div class="dnav">${step(di - 1, "prev", `‹ 前一天　${T.days[di - 1] ? esc(T.days[di - 1].date) : ""}`)}${step(di + 1, "next", `後一天　${T.days[di + 1] ? esc(T.days[di + 1].date) : ""} ›`)}</div>`;
  open.forEach(k => { const b = $(`.it[data-k="${k}"] .pchip`, v); if (b) b.click(); });
}

/* =========================================================
   Prep
   ========================================================= */
// 待辦／待買清單：可以新增、刪除，存在這支手機，登入後跟著帳號走
// seen：data.js 的 LIST_ADDS 補過哪些。跟清單存在一起，換裝置也不會漏補或重複補
const addKey = a => a.once || a.id;
const newLists = () => ({ todo: T.todo.map(x => ({ ...x })), shopping: T.shopping.map(x => ({ ...x })), seen: (T.LIST_ADDS || []).map(addKey) });
const LISTS = store.get("lists", null) || newLists();
// 把新版補上的項目加進清單（每筆只補一次）；有補到東西回傳 true。沒有紀錄的舊清單，當作 old 的那幾筆已經有了
function addNewItems(before) {
  if (!LISTS.seen) LISTS.seen = before || (T.LIST_ADDS || []).filter(a => a.old).map(addKey);
  let changed = false;
  (T.LIST_ADDS || []).forEach(a => {
    if (LISTS.seen.includes(addKey(a))) return;
    LISTS.seen.push(addKey(a)); changed = true;
    const src = (T[a.list === "todo" ? "todo" : "shopping"] || []).find(x => x.id === a.id), dst = LISTS[a.list];
    if (!src || !dst) return;
    const have = dst.find(x => x.id === a.id);
    if (a.edit) { if (have) have.text = src.text; }
    else if (!have) dst[a.top ? "unshift" : "push"]({ ...src });
  });
  return changed;
}
// 這裡不標記「有新改動」：登入的人等雲端的清單下載後再補（Acct.apply），才不會用這台的舊清單蓋掉雲端
if (addNewItems(store.get("listAdds", null))) store.set("lists", LISTS);
let CHECKS = store.get("checks", {});
function initPrep() {
  const save = () => store.set("lists", LISTS);
  const box = (el, key, title) => {
    const list = LISTS[key], done = list.filter(x => CHECKS[x.id]).length;
    el.innerHTML = `<h3 class="sec">${title}<small>${done} / ${list.length}</small></h3>` +
      (list.length ? list.map(x => `<div class="ckrow"><label><input type="checkbox" data-id="${esc(x.id)}" ${CHECKS[x.id] ? "checked" : ""}><span>${esc(x.text)}</span></label>${CHECKS[x.id] ? `<i class="hanko${x.id === window.__justChecked ? " pop" : ""}" lang="ja" aria-hidden="true">済</i>` : ""}<button class="x" data-del="${key}:${esc(x.id)}" aria-label="刪除「${esc(x.text)}」">${li("x")}</button></div>`).join("") : `<div class="empty">清單是空的</div>`) +
      `<form class="addrow" data-add="${key}"><input class="in" maxlength="60" placeholder="新增一項" aria-label="新增到${title}"><button class="btn sm" type="submit">加入</button></form>`;
  };
  const render = window.__renderPrep = () => { box($("#todoBox"), "todo", "待辦清單"); box($("#shopBox"), "shopping", "待買清單"); if (window.__ready) updateBanners(); };
  render();
  $("#prep").addEventListener("change", e => {
    const id = e.target.dataset.id; if (!id) return;
    CHECKS[id] = e.target.checked; window.__justChecked = e.target.checked ? id : null; store.set("checks", CHECKS); render(); window.__justChecked = null;
    const again = $(`[data-id="${CSS.escape(id)}"]`); again && again.focus({ preventScroll: true });
    // 這張清單剛好全部打勾：蓋章
    const key = LISTS.todo.some(x => x.id === id) ? "todo" : "shopping";
    if (CHECKS[id] && LISTS[key].length && LISTS[key].every(x => CHECKS[x.id])) stampDone($(key === "todo" ? "#todoBox" : "#shopBox"));
  });
  $("#prep").addEventListener("submit", e => {
    const f = e.target.closest("[data-add]"); if (!f) return;
    e.preventDefault();
    const text = f.querySelector("input").value.trim(); if (!text) return;
    LISTS[f.dataset.add].push({ id: "u" + uid(), text }); save(); render();
    const inp = $(`[data-add="${f.dataset.add}"] input`); inp && inp.focus();
  });
  // 給司機看的地點：住宿＋其他（機場）
  const dests = [...T.stays.filter(s => s.ja).map(s => ({ key: "s" + T.stays.indexOf(s), label: s.name, ...s.ja, map: s.map })), ...(T.taxi || []).map((t, i) => ({ key: "t" + i, map: t.name, ...t }))];
  $("#prep").addEventListener("click", e => {
    const t = e.target.closest("[data-taxi]");
    if (t) { const x = dests.find(d => d.key === t.dataset.taxi); if (x) openDriver(x); return; }
    const b = e.target.closest("[data-del]"); if (!b) return;
    const [key, id] = b.dataset.del.split(":"), item = LISTS[key].find(x => x.id === id);
    if (!item || !confirm(`刪除「${item.text}」？`)) return;
    LISTS[key] = LISTS[key].filter(x => x.id !== id); delete CHECKS[id];
    store.set("checks", CHECKS); save(); render();
  });
  $("#taxiBox").innerHTML = `<h3 class="sec">給司機看</h3><p class="hint">搭計程車時點一下，把手機拿給司機看日文地址</p>
    <div class="taxis">${dests.map(x => `<button data-taxi="${x.key}">${esc(x.label)}${li("car")}</button>`).join("")}</div>`;
  $("#stayList").innerHTML = `<h3 class="sec">住宿</h3><div class="stays">${T.stays.map((s, i) => `
    <article class="stay">
      <p class="stay-d">${esc(s.date)}</p><h4>${esc(s.name)}</h4>
      <ul><li>${li("pin")}${esc(s.addr)}</li><li>${li("train")}${esc(s.station)}</li><li>${li("clock")}${esc(s.time)}</li>${s.extra ? `<li>${li("alert")}${esc(s.extra)}</li>` : ""}</ul>
      <div class="row2"><a class="btn sm" href="${mapUrl(s.map)}" target="_blank" rel="noopener">開啟地圖 ↗</a>${s.ja ? `<button class="btn sm" data-taxi="s${i}">給司機看</button>` : ""}</div>
    </article>`).join("")}</div>`;
  // 加到主畫面提示（手機才顯示；已經是 App 模式就不用）
  const standalone = navigator.standalone || matchMedia("(display-mode: standalone)").matches, phone = matchMedia("(pointer: coarse)").matches;
  if (phone && !standalone && !store.get("hideInstall", false)) {
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent);
    $("#installHint").innerHTML = `<div class="inst"><img src="images/apple-touch-icon.png" alt="">
      <div><b>加到主畫面，像 App 一樣用</b><p>${ios ? "Safari 下方點「分享」→「加入主畫面」。" : "瀏覽器選單 →「加到主畫面」或「安裝應用程式」。"}沒網路時也打得開行程。</p></div>
      <button class="x" id="hideInst" aria-label="關閉">${li("x")}</button></div>`;
    $("#hideInst").onclick = () => { store.set("hideInstall", true); $("#installHint").innerHTML = ""; };
  }
}

/* =========================================================
   Money
   ========================================================= */
const CATS = [["餐飲", li("bowl")], ["交通", li("train")], ["門票", li("ticket")], ["購物", li("bag")], ["住宿", li("bed")], ["其他", li("dots")]];
const catIcon = c => (CATS.find(x => x[0] === c) || CATS[5])[1];
const M = {
  me: store.get("me", ""),
  key: store.get("key", ""),
  rate: store.get("rate", 0.21),          // 1 JPY = ? TWD
  budget: store.get("budget", 0),         // TWD
  personal: store.get("personal", []),
  cache: store.get("cache", { members: [], records: [] }),
  pending: store.get("pending", []),
  tab: "add",
  form: { kind: "p", cur: "JPY", cat: "餐飲", split: [], mode: "eq" },
  online: null
};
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

/* ---- 帳號同步 ---- */
const Acct = {
  pin: store.get("pin", ""),
  timer: 0,
  logged() { return !!(M.me && this.pin && (!remote || M.key)); },
  snapshot() { return { personal: M.personal, lists: LISTS, checks: CHECKS, rate: M.rate, budget: M.budget, group, savedAt: Date.now() }; },
  // 合併雲端和手機上的資料：個人帳兩邊聯集；其他設定 preferRemote 時以雲端為準
  merge(remote, preferRemote) {
    const local = this.snapshot(), out = { ...local };
    const ids = new Set((remote.personal || []).map(r => r.id));
    out.personal = [...(remote.personal || []), ...local.personal.filter(r => !ids.has(r.id))];
    if (preferRemote) ["lists", "checks", "rate", "budget", "group"].forEach(k => { if (remote[k] != null) out[k] = remote[k]; });
    return out;
  },
  apply(d) {
    if (!d) return;
    store._applying = true;
    if (Array.isArray(d.personal)) { M.personal = d.personal; store.set("personal", M.personal); }
    let added = false;
    if (d.lists && Array.isArray(d.lists.todo)) { LISTS.todo = d.lists.todo; LISTS.shopping = d.lists.shopping || []; LISTS.seen = d.lists.seen; added = addNewItems(); store.set("lists", LISTS); }
    if (d.checks) { CHECKS = d.checks; store.set("checks", CHECKS); }
    if (d.rate > 0) { M.rate = d.rate; store.set("rate", M.rate); }
    if (typeof d.budget === "number") { M.budget = d.budget; store.set("budget", M.budget); }
    if (d.group && (d.group === "all" || GIDS.includes(d.group))) { group = d.group; store.set("group", group); }
    store._applying = false;
    if (added) this.dirty();
    if (window.__renderPrep && !typingIn($("#prep"))) window.__renderPrep();
    if (window.__ready) { if (curDay < firstDay()) curDay = firstDay(); renderGroupSel(); renderRail(); renderDay(T.days[curDay], true); refreshMoney(); renderHome(); }
  },
  dirty() { store.set("dirty", true); clearTimeout(this.timer); this.timer = setTimeout(() => this.push(), 1200); },
  async push() {
    if (!this.logged()) return;
    try { const r = await api.post({ action: "saveMe", name: M.me, pin: this.pin, data: this.snapshot() }); if (r.ok) store.set("dirty", false); } catch {}
  },
  async pull() {
    if (!this.logged()) return;
    try {
      const r = await api.post({ action: "getMe", name: M.me, pin: this.pin });
      if (!r.ok) { if ((r.error || "").includes("個人密碼")) { this.pin = ""; store.set("pin", ""); renderMoney(); toast("請重新登入"); } return; }
      if (!r.data) { this.push(); return; }
      if (store.get("dirty", false)) { this.apply(this.merge(r.data, false)); this.push(); }
      else this.apply(this.merge(r.data, true));
    } catch {}
  },
  clearLocal() {
    store._applying = true;
    M.personal = []; store.set("personal", []);
    Object.assign(LISTS, newLists()); store.set("lists", null);
    CHECKS = {}; store.set("checks", {}); store.set("budget", 0); store.set("dirty", false);
    store._applying = false;
  }
};
window.__acctDirty = () => Acct.dirty();

const fmtJ = n => "¥" + Math.round(n).toLocaleString();
const fmtT = n => "NT$" + Math.round(n).toLocaleString();
const toJ = (a, c) => c === "JPY" ? a : a / M.rate;
const toT = (a, c) => c === "TWD" ? a : a * M.rate;
const fmtOrig = (a, c) => c === "JPY" ? fmtJ(a) : "NT$" + (+a).toLocaleString(undefined, { maximumFractionDigits: 2 });
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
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
let syncing = null;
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
      M.pending = M.pending.filter(x => x !== p); store.set("pending", M.pending);
    }
    const data = await api.list();
    if (!data.ok) throw new Error(data.error || "讀取失敗");
    M.cache = { members: data.members || [], records: data.records || [], flights: data.flights || {} };
    if (window.renderFlights) renderFlights();
    store.set("cache", M.cache);
    M.online = true;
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
  w.innerHTML = `<span><b>${esc(M.me)}</b>・資料跟著帳號同步</span>${!remote ? '<i class="pend">單機測試模式</i>' : ""}<button class="btn txt sm" id="rename">改名</button><button class="btn txt sm" id="logout">登出</button>`;
}

// 登入表單：封面、航班、記帳三個地方共用（送出在 initTabs 統一處理）
function joinForm(msg) {
  return `<form class="join">
    <h3>登入或建立帳號</h3>
    <p class="hint">${esc(msg || "")}第一次輸入就是建立帳號；換手機時輸入同樣的暱稱和個人密碼，個人帳、清單和設定都會回來。</p>
    <label class="fld"><span>暱稱（最多 30 字）</span><input class="in jName" maxlength="30" value="${esc(M.me)}" autocomplete="username"></label>
    <label class="fld"><span>個人密碼（4–30 字，自己記得就好）</span><input class="in jPin" type="password" maxlength="30" autocomplete="current-password"></label>
    ${remote ? `<label class="fld"><span>團體密碼</span><input class="in jKey" type="password" value="${esc(M.key)}" autocomplete="off"></label>` : `<p class="hint">共用帳本還沒設定，現在是單機測試模式。</p>`}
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
    <div class="fld"><span>分類</span><div class="cats">${CATS.map(([c, i]) => chip(f.cat === c, `data-cat="${c}"`, `${i}${c}`)).join("")}</div></div>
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
      <p class="hint">預算 ${fmtT(M.budget)}・${totT > M.budget ? `<span class="neg">超支 ${fmtT(totT - M.budget)}</span>` : `剩 ${fmtT(M.budget - totT)}`}</p>` : `<p class="hint">在下面的設定填預算，這裡就會顯示還剩多少。</p>`}
    ${list.length ? `<div class="mt">${CATS.filter(([c]) => byCat[c]).map(([c, i]) => `<div class="cat"><span>${i}${c}</span><div class="bar"><i style="width:${byCat[c] / maxCat * 100}%"></i></div><span class="v">${fmtJ(byCat[c])}</span></div>`).join("")}</div>` : ""}
  </section>
  <section class="m-b"><h3 class="sec">紀錄<small>${list.length} 筆</small></h3>
    ${list.length ? Object.keys(groups).map(d => {
      const sub = groups[d].reduce((s, r) => s + toJ(r.mine, r.currency), 0);
      return `<div class="dayh"><span>${d ? shortDate(d) : "—"}</span><span>${fmtJ(sub)}</span></div>` + groups[d].map(r => `
        <div class="rec"><div class="ci">${catIcon(r.category)}</div>
          <div class="rt">${esc(r.note || r.category)}${r._pending ? '<i class="pend">待上傳</i>' : ""}
            <small>${r.kind === "s" ? `分帳・${esc(r.payer)} 付 ${fmtOrig(r.amount, r.currency)}` : "個人"}</small></div>
          <div class="ra">${fmtOrig(r.mine, r.currency)}<small>約 ${r.currency === "JPY" ? fmtT(toT(r.mine, "JPY")) : fmtJ(toJ(r.mine, "TWD"))}</small></div>
          ${r.kind === "p" ? `<button class="x" data-delp="${esc(r.id)}" aria-label="刪除「${esc(r.note || r.category)}」">${li("x")}</button>` : ""}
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
  return `
  <section class="m-a">
    <div class="status"><span>${status}</span><button class="btn sm" id="gSync">重新整理</button></div>
    <h3 class="sec mt">結算建議</h3>
    ${st.length ? st.map(([f, t, a]) => `<div class="settle"><span>${esc(f)}</span><i>→</i><span>${esc(t)}</span><b>${fmtJ(a)}<small>約 ${fmtT(a * M.rate)}</small></b></div>`).join("") : `<div class="empty">目前大家都不欠錢</div>`}
    <p class="hint mt">用最少的轉帳次數算出來的，台幣照你設定的匯率換算。</p>
  </section>
  <section class="m-b"><h3 class="sec">所有分帳紀錄<small>${recs.length} 筆</small></h3>
    ${recs.length ? recs.map(r => `<div class="rec"><div class="ci">${catIcon(r.category)}</div>
      <div class="rt">${esc(r.note || r.category)}${r._pending ? '<i class="pend">待上傳</i>' : ""}
        <small>${r.date ? shortDate(r.date) + "・" : ""}${esc(r.payer)} 付・分 ${Object.keys(r.split || {}).length} 人・${esc(r.createdBy)} 記</small></div>
      <div class="ra">${fmtOrig(r.amount, r.currency)}</div>
      ${r.createdBy === M.me ? `<button class="x" data-dels="${esc(r.id)}" aria-label="刪除「${esc(r.note || r.category)}」">${li("x")}</button>` : ""}</div>`).join("") : `<div class="empty">還沒有分帳紀錄</div>`}
  </section>
  <section class="m-c"><h3 class="sec">每個人的帳<small>${sv.members.length} 人</small></h3>
    <div class="bal h"><span>成員</span><span>先墊</span><span>應分攤</span><span>差額</span></div>
    ${Object.entries(b).map(([n, x]) => { const net = x.paid - x.owe; return `<div class="bal"><span>${esc(n)}${n === M.me ? "（我）" : ""}</span><span>${fmtJ(x.paid)}</span><span>${fmtJ(x.owe)}</span><span class="${net > 0.5 ? "pos" : net < -0.5 ? "neg" : ""}">${net > 0.5 ? "+" : ""}${fmtJ(net)}</span></div>`; }).join("")}
    <p class="hint mt">差額是正的，代表別人要還你；負的，代表你要還別人。</p>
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
    M.personal.push(base); store.set("personal", M.personal);
    toast("已記到個人帳"); coinDrop();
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
    toast("已記到分帳"); coinDrop();
    sync(true);
  }
  M.form = { kind: f.kind, cur: f.cur, cat: f.cat, split: f.split, splitTouched: f.splitTouched, mode: "eq", payer: f.payer, date: f.date };
  renderMoney();
}

async function doJoin(root) {
  const name = ($(".jName", root).value || "").trim(), pin = ($(".jPin", root).value || "").trim();
  if (!name) return toast("請輸入暱稱");
  if (pin.length < 4) return toast("個人密碼至少 4 個字");
  if (remote) { M.key = ($(".jKey", root).value || "").trim(); if (!M.key) return toast("請輸入團體密碼"); store.set("key", M.key); }
  const btn = $("[data-join]", root);
  if (btn) { if (btn.classList.contains("busy")) return; btn.classList.add("busy"); btn.textContent = "登入中"; }
  const done = () => { if (btn && btn.isConnected) { btn.classList.remove("busy"); btn.textContent = "登入"; } };
  try {
    const r = await api.post({ action: "join", name, pin });
    done();
    if (!r.ok) { if (r.error === "密碼錯誤") { M.key = ""; store.set("key", ""); toast("團體密碼錯誤"); return; } return toast(r.error || "登入失敗"); }
    if (document.activeElement) document.activeElement.blur(); // 收起鍵盤，下面的畫面才會更新
    // 換了帳號：先清掉這支手機上別人的個人資料
    if (M.me && M.me !== name && Acct.pin) Acct.clearLocal();
    M.me = name; store.set("me", name); Acct.pin = pin; store.set("pin", pin); M.form.splitTouched = false; store.set("guest", false);
    if (remote && !("data" in r)) toast("登入了，但 Apps Script 還是舊版，個人資料還不會同步，請照步驟更新");
    else if (r.data) { Acct.apply(Acct.merge(r.data, true)); Acct.push(); toast(`歡迎回來，${name}`); }
    else { Acct.push(); toast(r.exists ? `登入成功，${name}` : `帳號建立好了，${name}`); }
    window.__afterLogin && window.__afterLogin();
    await sync(true);
    loadItin();
    if (window.__ready) renderHome();
  } catch (e) { done(); toast(e && e.name === "AbortError" ? "Google 回應太久，請再按一次" : "連不上共用帳本，請確認網路或 Apps Script 有沒有部署好"); }
}

async function doRename() {
  const to = (prompt("新的暱稱（最多 30 字）", M.me) || "").trim().slice(0, 30);
  if (!to || to === M.me) return;
  try {
    const r = await api.post({ action: "rename", from: M.me, to, pin: Acct.pin });
    if (!r.ok) return toast(r.error || "改名失敗");
    M.me = to; store.set("me", to); M.form.splitTouched = false; toast("已改名"); sync(true);
  } catch { toast("改名需要網路"); }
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
    if (e.target.id === "logout" && confirm("登出後，這支手機上的個人帳和清單會清掉（雲端的資料還在，重新登入就會回來）。確定登出？")) { Acct.push().finally(() => { Acct.clearLocal(); store.set("me", ""); store.set("pin", ""); location.reload(); }); }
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
    else if (t.id === "gSync") sync(false);
    else if (t.dataset.delp) { if (confirm("刪除這筆個人紀錄？")) { M.personal = M.personal.filter(r => r.id !== t.dataset.delp); store.set("personal", M.personal); renderMoney(); } }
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
  addEventListener("online", () => sync(true));
  renderMoney();
  if (M.me) sync(true);
  Acct.pull();
  addEventListener("online", () => { if (store.get("dirty", false)) Acct.push(); });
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
if (!applyItin(store.get("itin", null))) applyItin(window.ITIN_SNAPSHOT);
let itinAt = 0;
async function loadItin() {
  if (!T.SHEET_URL) return;
  itinAt = Date.now();
  try {
    const r = await (await fetchT(`${T.SHEET_URL}?action=itin`)).json();
    if (!r.ok) return;
    if (!r.items || !r.items.length) { seedItin(); return; }
    if (await applyPatches()) return; // 有新的行程修改寫進試算表，會重新讀一次
    const changed = JSON.stringify(r) !== JSON.stringify(store.get("itin", null));
    store.set("itin", r);
    if (changed && applyItin(r)) { renderRail(); renderDay(T.days[curDay], true); renderHome(); }
  } catch {}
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
const WX = { 0: [li("sun"), "晴"], 1: [li("partly"), "晴時多雲"], 2: [li("partly"), "多雲"], 3: [li("cloud"), "陰"], 45: [li("fog"), "霧"], 48: [li("fog"), "霧"], 51: [li("drizzle"), "毛毛雨"], 53: [li("drizzle"), "毛毛雨"], 55: [li("drizzle"), "毛毛雨"], 56: [li("rain"), "凍雨"], 57: [li("rain"), "凍雨"], 61: [li("rain"), "小雨"], 63: [li("rain"), "雨"], 65: [li("rain"), "大雨"], 66: [li("rain"), "凍雨"], 67: [li("rain"), "凍雨"], 71: [li("snow"), "小雪"], 73: [li("snow"), "雪"], 75: [li("snow"), "大雪"], 77: [li("snow"), "雪"], 80: [li("drizzle"), "陣雨"], 81: [li("rain"), "陣雨"], 82: [li("storm"), "大陣雨"], 85: [li("snow"), "陣雪"], 86: [li("snow"), "大陣雪"], 95: [li("storm"), "雷雨"], 96: [li("storm"), "雷雨"], 99: [li("storm"), "雷雨"] };
const wx = c => WX[c] || [li("temp"), "—"];
// now：主頁顯示現在天氣的城市；其他只用來查當天的預報
const CITIES = [{ k: "kyoto", name: "京都", lat: 35.0116, lon: 135.7681, now: true }, { k: "osaka", name: "大阪", lat: 34.6937, lon: 135.5023, now: true }, { k: "nara", name: "奈良", lat: 34.6851, lon: 135.8048 }];
const toMin = t => /^\d{1,2}:\d{2}$/.test(t) ? +t.split(":")[0] * 60 + +t.split(":")[1] : null;
const fmtDur = m => m >= 1440 ? `${Math.floor(m / 1440)} 天 ${Math.floor(m % 1440 / 60)} 時` : m >= 60 ? `${Math.floor(m / 60)} 小時 ${m % 60} 分` : `${m} 分`;
const hhmm = d => `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
let homeTimer = 0;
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
// 最上面的畫：出發前是自己的第一天，旅行中是今天，結束後是最後一天
function homeHero(st, day) {
  const s = stageHtml(st), inf = dayInfo(day), i = T.days.indexOf(day);
  const cap = st.before ? `<p>第一天・${esc(day.date)} 週${esc(day.dow)}・${esc(inf.title)}</p>` : st.after ? `<p>辛苦了。記得到記帳頁看結算建議。</p>` : `<h2>${brk(inf.title, 12)}</h2><p>${esc(day.date)} 週${esc(day.dow)}${/^[—-]?$/.test(inf.stay || "") ? "" : `・今晚住 ${esc(inf.stay)}`}</p>`;
  return { key: day.date, art: scene(day.date, { line: ART.day(day.icon) }), text: `<div class="hero-t"><div class="hero-n ${s.cls}">${s.html}</div>${seal("其" + (CN[i] || i + 1))}</div><div class="hero-c">${cap}</div>` };
}
// 下一站：出發前（和飛行中）是自己的航班，旅行中是下一個行程
function homeNext(st) {
  const f = st.flight, L = f.legs, a = L[0], z = L[L.length - 1], now = Date.now(), dep = Date.parse(a.dep), arr = Date.parse(z.arr);
  if (now < arr && (st.before || now >= dep)) {
    const eve = new Date(dep + 8 * 36e5 - 864e5), mins = Math.round((dep - now) / 6e4);
    return `<button class="nx" data-flight="${T.flights.indexOf(f)}"><span class="nx-k"><b>${esc(f.date)} 週${esc(dowOf(f.date))}・${legNos(f)}</b><span>${now >= dep ? `飛行中，還有 ${fmtDur(Math.round((arr - now) / 6e4))}` : mins < 1440 ? `${fmtDur(mins)}後起飛` : "飛行過程 ›"}</span></span>
      <span class="nx-fl"><span><time>${localT(a.dep, a.from)}</time><span>${esc(apName(a.from, a.fromT))}</span></span>${lineSvg()}<span class="r"><time>${localT(z.arr, z.to)}</time><span>${esc(apName(z.to, z.toT))}</span></span></span>
      ${st.before && st.early ? `<span class="nx-w">凌晨的班機，${eve.getUTCMonth() + 1}/${eve.getUTCDate()} 晚上就要到機場</span>` : ""}</button>`;
  }
  if (st.after) return "";
  const d = T.days[st.idx], jn = jstNow(), nm = jn.getUTCHours() * 60 + jn.getUTCMinutes();
  const timed = dayItems(d).filter(it => toMin(it.t) != null), nxt = timed.find(it => toMin(it.t) >= nm);
  if (!nxt) return `<div class="nx"><h3>今天的行程都走完了，好好休息</h3></div>`;
  return `<div class="nx"><p class="nx-k"><b>下一站・${esc(nxt.t)}</b><span>還有 ${fmtDur(toMin(nxt.t) - nm)}</span></p><h3>${brk(nxt.text, 14)}</h3>${nxt.note ? `<p class="hint">${esc(nxt.type === "move" ? cleanNote(nxt.note) : nxt.note)}</p>` : ""}
    ${nxt.map ? `<div class="row2"><a class="btn pri" target="_blank" rel="noopener" href="${navUrl(nxt.map)}">${li("nav")} 導航過去</a></div>` : ""}</div>`;
}
function homeDay(st, day) {
  if (st.after) return "";
  const items = dayItems(day), live = !st.before && T.days.indexOf(day) === st.idx, jn = jstNow(), nm = jn.getUTCHours() * 60 + jn.getUTCMinutes();
  // 旅行中只列現在和後面的，過去的不佔位置；出發前列第一天的前五個
  const cur = live ? [...items].reverse().find(it => toMin(it.t) != null && toMin(it.t) <= nm) : null, show = live ? items.slice(Math.max(0, items.indexOf(cur))) : items.slice(0, 5);
  return `<h3 class="sec">${live ? "今天" : "第一天"}<small>${live && cur ? `接下來 ${show.length - 1} 個` : `${items.length} 個行程`}</small></h3><ol class="mini">${show.map(it => {
    const cls = it === cur ? "now" : "";
    return `<li class="${cls}"><time>${esc(it.t)}</time><span>${brk(it.text, 16)}</span></li>`;
  }).join("")}</ol><a class="btn txt lead" href="#" data-go="days">看完整行程 ›</a>`;
}
function homeWeather() {
  const w = store.get("wx", null), jp = `<small>日本現在 ${hhmm(jstNow())}</small>`;
  if (!w || !w.kyoto) return `<h3 class="sec">天氣${jp}</h3><p class="hint">${homeFail.wx ? "目前連不上天氣服務，等一下再看" : ENSO + "讀取中…"}</p>`;
  const city = c => {
    const d = w[c.k]; if (!d || !d.current) return "";
    const [ic, tx] = wx(d.current.weather_code), t0 = Math.max(0, d.daily.time.indexOf(new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10)));
    return `<div><h4>${c.name}</h4><div class="wx-n"><b>${Math.round(d.current.temperature_2m)}°</b>${ic}<span>${tx}<br>${Math.round(d.daily.temperature_2m_min[t0])}–${Math.round(d.daily.temperature_2m_max[t0])}°</span></div></div>`;
  };
  // 旅行日期進入預報範圍（16 天內）後，顯示那幾天的預報
  const trip = T.days.map(d => [d, dayForecast(d)]).filter(x => x[1]);
  return `<h3 class="sec">天氣${jp}</h3><div class="wx2">${CITIES.filter(c => c.now).map(city).join("")}</div>
    ${trip.length ? `<div class="wxt"><p class="hint">旅行期間的預報</p><div class="wxd">${trip.map(([d, f]) => `<div>${esc(d.date)}${f.icon}<i>${f.lo}–${f.hi}°</i><span class="wet">${f.rain ?? "–"}%</span></div>`).join("")}</div></div>` : ""}
    <p class="src">Open-Meteo・${new Date(w.at).toLocaleString("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })} 更新${trip.length ? "" : "・出發前 16 天會出現旅行那幾天的預報"}</p>`;
}
function homeRate() {
  const fx = store.get("fx", null);
  if (!fx) return `<h3 class="sec">匯率</h3><p class="hint">${homeFail.fx ? "目前連不上匯率服務，記帳先用自訂匯率" : ENSO + "讀取中…"}</p>`;
  const j = store.get("convJ", 10000), same = Math.abs(M.rate - fx.twd) < 0.0005;
  return `<h3 class="sec">匯率<small>1 日圓 = ${fx.twd.toFixed(4)} 台幣</small></h3>
    <div class="conv"><label><span>¥</span><input class="in" id="convIn" type="number" inputmode="decimal" aria-label="日圓金額" value="${j || ""}"></label><span aria-hidden="true">＝</span><output id="convOut">${fmtT((j || 0) * fx.twd)}</output></div>
    <div class="fx-f"><p class="src">市場匯率，跟銀行換匯價會差一點<br>${new Date(fx.at).toLocaleDateString("zh-TW")} 更新</p>${same ? `<span class="hint">記帳已套用</span>` : `<button class="btn txt" id="useRate">套用到記帳</button>`}</div>`;
}
function homeProgress(st) {
  const all = [...LISTS.todo, ...LISTS.shopping], done = all.filter(x => CHECKS[x.id]).length;
  const mf = T.flights.find(f => f.id === flightOf()[M.me]);
  const list = mineList(), sum = xs => xs.reduce((a, r) => a + toJ(r.mine, r.currency), 0), tot = sum(list);
  const td = jstNow().toISOString().slice(0, 10);
  const row = (icon, label, value, go) => `<div class="kv"><span>${li(icon)}${label}</span>${go ? `<a href="#" data-go="${go}">${value} ›</a>` : `<b>${value}</b>`}</div>`;
  return `<h3 class="sec">準備和花費</h3>
    ${row("checklist", "待辦和待買", `完成 ${done} / ${all.length}`, "prep")}
    ${Acct.logged() ? row("plane", "我的航班", mf ? `${esc(mf.date)} ${esc(mf.legs[0].no || "")}` : "還沒登記", "flights") : ""}
    ${st.before ? "" : row("yen", "今天花了", fmtJ(sum(list.filter(r => r.date === td))))}
    ${row("wallet", "到目前花了", `${fmtJ(tot)}`, "money")}
    ${M.budget ? `<div class="bar"><i style="width:${Math.min(100, tot * M.rate / M.budget * 100)}%"></i></div><p class="hint">預算剩 ${fmtT(Math.max(0, M.budget - tot * M.rate))}</p>` : ""}`;
}
// 訪客模式：提醒一下，隨時可以登入
const homeGuest = () => Acct.logged() ? "" : `<div class="guest"><span>你現在是訪客。登記航班、看同行名單和分帳要登入。</span><button class="btn sm" data-login>登入</button></div>`;
function renderHome() {
  const st = tripState(), day = T.days[st.before ? st.first : st.after ? T.days.length - 1 : st.idx];
  const h = homeHero(st, day), hero = $("#hHero");
  if (hero.dataset.d !== h.key) { hero.dataset.d = h.key; hero.innerHTML = `<div class="hero">${h.art}<div id="heroText"></div></div>`; weatherFx(); }
  put($("#heroText"), h.text);
  put($("#hNext"), homeNext(st)); put($("#hGuest"), homeGuest()); put($("#hDay"), homeDay(st, day));
  put($("#hTools"), homeTools()); put($("#hWx"), homeWeather()); put($("#hFx"), homeRate()); put($("#hProg"), homeProgress(st));
  if ($("#app").classList.contains("on")) {
    // 太舊才重抓；失敗的話隔 10 分鐘再試
    const w = store.get("wx", null), fx = store.get("fx", null), now = Date.now();
    const due = (k, old) => old && now - (homeTry[k] || 0) > 10 * 6e4 && (homeTry[k] = now);
    if (due("wx", !w || !w.nara || now - w.at > 30 * 6e4)) fetchWeather().then(() => { homeFail.wx = false; renderHome(); weatherFx(); if (!switching) renderDay(T.days[curDay], true); }).catch(() => { homeFail.wx = true; renderHome(); });
    if (due("fx", !fx || now - (fx.got || fx.at) > 6 * 36e5)) fetchRate().then(() => { homeFail.fx = false; renderHome(); }).catch(() => { homeFail.fx = true; renderHome(); });
  }
  clearTimeout(homeTimer);
  homeTimer = setTimeout(() => { if ($("#home").classList.contains("on")) renderHome(); }, 60000);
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
    <div class="row2"><button class="btn" data-tool="phrases">‹ 回列表</button><button class="btn xx-t">關閉</button></div></div>`, true);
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
    `<div class="sos">${SOS.map(([n, t, d], i) => `<a class="sosr${i < 2 ? " big" : ""}" href="tel:${n.replace(/[^\d+]/g, "")}"><span class="t">${esc(t)}</span><b>${esc(n)}</b><small>${esc(d)}</small>${li("phone")}</a>`).join("")}</div>
    <div class="shs">今晚住宿</div>
    <div class="box"><b>${esc(s.name)}</b><div class="hint">${esc(s.addr)}</div>${s.ja && s.ja.tel ? `<a class="btn sm mt" href="tel:${esc(s.ja.tel.replace(/[^\d+]/g, ""))}">${li("phone")} ${esc(s.ja.tel)}</a>` : `<div class="hint">（住宿電話還沒填）</div>`}</div>
    <div class="shs">我的緊急聯絡（只存在這支手機）</div>
    <textarea class="in" id="sosNote" rows="3" maxlength="300" placeholder="例如：旅平險理賠 0800-…、信用卡掛失 …、家人電話">${esc(my)}</textarea>
    <div class="hint">地震、海嘯時：手機裝「Safety tips」App（日本觀光局官方）會有中文警報；聽從車站、飯店人員指示。</div>`);
}
const TIPS = [
  ["退稅新制", "2026/11/1 起：店裡先付含稅價，出境時在機場「安檢前」的海關櫃台出示商品才退稅。單店同日滿 ¥5,000（未稅）才能退；退稅品先別吃、別拆、別託運。1/21 要多留 30 分鐘。"],
  ["現金", "寺社門票、小店、錢湯常常只收現金；每人身上隨時帶 ¥10,000 左右。7-11、全家的 ATM 可以用台灣金融卡領日圓（先開通跨國提款）。"],
  ["ICOCA", "iPhone 可以把 ICOCA 加進 Apple 錢包，用 Apple Pay 儲值；進出站碰一下就好，不用打開 App。"],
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
  const url = `${location.origin}${location.pathname}#d=${date}`;
  const text = `${T.title}｜${d.date} 週${d.dow}・${d.title}`;
  try {
    if (navigator.share) { await navigator.share({ title: text, text, url }); return; }
    await navigator.clipboard.writeText(`${text}\n${url}`); toast("連結已複製，貼到群組就好");
  } catch (e) { if (e && e.name !== "AbortError") toast("沒辦法分享，請手動複製網址"); }
}
function homeTools() {
  const s = stayTonight();
  return `<h3 class="sec">工具</h3><div class="tgrid">
    <a class="tool" href="${navUrl((s.ja && s.ja.addr) || s.map)}" target="_blank" rel="noopener">${li("home")}<b>回住宿</b><small>${esc(s.name.replace(/（.*?）/, ""))}</small></a>
    <button class="tool" data-tool="driver">${li("car")}<b>給司機看</b><small>住宿的日文地址</small></button>
    <button class="tool" data-tool="phrases">${li("chat")}<b>日文會話</b><small>點了拿給店員看</small></button>
    <button class="tool" data-tool="sos">${li("sos")}<b>緊急求助</b><small>110、119、辦事處</small></button>
    <button class="tool" data-tool="tips">${li("info")}<b>旅遊須知</b><small>退稅、現金、搭車</small></button>
    <button class="tool" data-tool="share">${li("share")}<b>分享行程</b><small>傳到群組</small></button>
  </div>`;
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
      else if (k === "share") { const { idx } = tripState(); shareDay(T.days[idx >= 0 ? idx : curDay].date); }
      return;
    }
    const p = e.target.closest("[data-ph]"); if (p) { const [g, i] = p.dataset.ph.split(":").map(Number); showPhrase(g, i); return; }
    const sd = e.target.closest("[data-share]"); if (sd) shareDay(sd.dataset.share);
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeSheet(); });
  document.addEventListener("input", e => { if (e.target.id === "sosNote") store.set("sosNote", e.target.value); });
  // 沒網路時在上方提示（行程、住宿、會話卡都照樣能看）
  const bar = document.createElement("div"); bar.className = "offline"; bar.innerHTML = `${li("wifioff")} 沒有網路，行程和住宿照樣能看`;
  document.body.appendChild(bar);
  const upd = () => bar.classList.toggle("on", !navigator.onLine);
  addEventListener("online", upd); addEventListener("offline", upd); upd();
  // 旅行當天：每分鐘更新「進行中」和關門倒數（不重播進場動畫）
  setInterval(() => {
    if (document.hidden || !$("#days").classList.contains("on") || switching) return;
    if (tripState().idx === curDay) renderDay(T.days[curDay], true);
  }, 60000);
  // 從背景切回來：手機上的 App 可能開著好幾天，要換到今天、重抓行程和分帳
  let seen = tripState().idx;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { keepAwake(false); return; }
    if (!window.__ready) return;
    const { idx } = tripState();
    if (idx !== seen) { seen = idx; if (idx >= 0) selectDay(Math.max(idx, firstDay()), false); }
    renderRail(); renderHome();
    if (Date.now() - itinAt > 10 * 6e4) { loadItin(); if (Acct.logged()) sync(true); }
  });
}

/* =========================================================
   動畫小品：頁首的畫、標題逐字浮現、數字滾動、墨暈、
   天氣粒子、清單完成蓋章、記帳金幣
   ========================================================= */
const ENSO = `<svg class="enso" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 1-8.2 5.3" pathLength="1"/></svg>`;
// 切到航班、準備、記帳：第一次放上畫，每次重新畫一次線稿
function drawHead(tab) {
  const b = $(`.ph[data-b="${tab}"]`); if (!b) return;
  if (!$(".scene", b)) b.insertAdjacentHTML("afterbegin", scene((T.PAGE_IMAGES || {})[tab], { cls: "still" }));
  const old = $(".hart", b); if (old) old.remove();
  b.insertAdjacentHTML("beforeend", ART.head(tab));
}
// 數字從 0 滾到目標值
function countUp(root) {
  if (reduce) return;
  $$("[data-count]", root).forEach(el => {
    const n = +el.dataset.count; if (!(n > 0)) return;
    const t0 = performance.now(), dur = 900;
    const step = t => { const k = Math.min(1, (t - t0) / dur); el.textContent = Math.round(n * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}
// 主頁的畫：照今天住的城市的即時天氣下雪、下雨
function weatherFx() {
  const box = $("#hHero .scene"); if (!box) return;
  const old = $(".wxfx", box); if (old) old.remove();
  const w = store.get("wx", null); if (!w || Date.now() - w.at > 6 * 36e5) return;
  const c = w[/京都|kyoto/i.test(stayTonight().name) ? "kyoto" : "osaka"], code = c && c.current ? c.current.weather_code : null; if (code == null) return;
  const snow = [71, 73, 75, 77, 85, 86].includes(code), rain = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;
  if (!snow && !rain) return;
  box.insertAdjacentHTML("beforeend", `<div class="wxfx ${snow ? "snow" : "rain"}" aria-hidden="true">${Array.from({ length: snow ? 22 : 28 }, () =>
    `<i style="left:${(Math.random() * 100).toFixed(1)}%;--d:${(snow ? 8 + Math.random() * 7 : 1 + Math.random() * .7).toFixed(2)}s;--w:${(Math.random() * -14).toFixed(2)}s;--s:${(.5 + Math.random() * .8).toFixed(2)}"></i>`).join("")}</div>`);
}
// 清單全部完成：蓋一個大大的「済」
function stampDone(box) {
  if (!box) return;
  box.insertAdjacentHTML("beforeend", `<div class="bigstamp" aria-hidden="true"><span lang="ja">済</span><small>全部完成</small></div>`);
  box.classList.add("thud"); setTimeout(() => box.classList.remove("thud"), 400);
  setTimeout(() => { const s = box.querySelector(".bigstamp"); if (s) s.classList.add("out"); }, 1600);
  setTimeout(() => { const s = box.querySelector(".bigstamp"); if (s) s.remove(); }, 2200);
}
// 記一筆：小判掉進下方的「記帳」
function coinDrop() {
  const tab = $('#tabbar button[data-tab="money"]'); if (!tab) return;
  const r = tab.getBoundingClientRect(), c = document.createElement("div");
  c.className = "coindrop"; c.setAttribute("aria-hidden", "true");
  c.innerHTML = `<svg viewBox="0 0 40 24"><ellipse cx="20" cy="12" rx="18" ry="10"/><path d="M12 12h16M20 6v12"/></svg><b lang="ja">チャリン</b>`;
  c.style.left = (r.left + r.width / 2 - 20) + "px"; c.style.setProperty("--to", (r.top + 4) + "px");
  document.body.appendChild(c); setTimeout(() => c.remove(), 1300);
}
// 進網站一會兒後，在背景先把每天的畫載好（存進離線快取，地鐵裡也看得到）；只載這個螢幕會用到的那種
function prefetchDays() {
  const wide = matchMedia("(min-width:1000px)").matches;
  const go = () => Object.values(T.DAY_IMAGES || {}).forEach(im => { const i = new Image(); i.decoding = "async"; i.src = (wide && im.wide) || im.src; });
  setTimeout(() => ("requestIdleCallback" in window ? requestIdleCallback(go) : go()), 6000);
}
function initFx() {
  prefetchDays();
  // 標題每個字包起來，逐字浮現
  $$(".ph h2").forEach(h => { h.setAttribute("aria-label", h.textContent); h.innerHTML = [...h.textContent].map((ch, i) => `<span class="ch" aria-hidden="true" style="--i:${i}">${esc(ch)}</span>`).join(""); });
  // 按下去的墨暈
  document.addEventListener("pointerdown", e => {
    const el = e.target.closest(".tool,.btn,button.chip,.phr,.sosr,.tabbar button,.share,.taxis button"); if (!el) return;
    const r = el.getBoundingClientRect(), s = Math.max(r.width, r.height) * 2.2, d = document.createElement("span");
    d.className = "ripple"; d.style.cssText = `width:${s}px;height:${s}px;left:${e.clientX - r.left - s / 2}px;top:${e.clientY - r.top - s / 2}px`;
    el.appendChild(d); setTimeout(() => d.remove(), 650);
  }, { passive: true });
}

/* =========================================================
   頁首的狀態文字
   ========================================================= */
function updateBanners() {
  const set = (k, html) => put($(`[data-bs="${k}"]`), html);
  const out = T.flights.filter(f => !f.ret).length;
  set("flights", `去程 <b>${out}</b> 班・回程 <b>${T.flights.length - out}</b> 班`);
  const all = [...LISTS.todo, ...LISTS.shopping], done = all.filter(x => CHECKS[x.id]).length;
  set("prep", `完成 <b>${done}</b> / ${all.length}`);
  const tot = mineList().reduce((a, r) => a + toJ(r.mine, r.currency), 0);
  set("money", `${M.me ? esc(M.me) + "・" : ""}我的花費 <b>${fmtJ(tot)}</b>`);
}

/* =========================================================
   封面和分頁
   ========================================================= */
const hashDay = () => { try { const m = decodeURIComponent(location.hash).match(/^#d=(\d{1,2}\/\d{1,2})$/); return m ? T.days.findIndex(d => d.date === m[1]) : -1; } catch { return -1; } };
function initTabs() {
  const TABS = { home: "home", flights: "plane", days: "map", prep: "checklist", money: "wallet" };
  $$("#tabbar [data-ic]").forEach(i => { i.innerHTML = li(TABS[i.dataset.ic]); });
  const show = tab => {
    if (!TABS[tab]) tab = "home";
    $$(".page").forEach(p => p.classList.toggle("on", p.id === tab));
    $$("#tabbar button").forEach(b => { const on = b.dataset.tab === tab; b.classList.toggle("on", on); on ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"); });
    store.set("tab", tab);
    scrollTo(0, 0);
    if (tab === "home") { renderHome(); countUp($("#hHero")); }
    if (tab === "days") centerRail(false);
    drawHead(tab);
  };
  $("#tabbar").addEventListener("click", e => { const b = e.target.closest("button"); if (b) show(b.dataset.tab); });

  // 封面是獨立的一頁；每次打開都先看到封面，按「進入」才進去
  const cover = $("#cover"), app = $("#app"), gate = $("#gate");
  // 分享的連結（…/#d=1/17）：進去後直接打開那一天
  let jump = hashDay();
  const hint = () => { const d = T.days[jump]; $("#jumpTo").innerHTML = d ? `<div class="jumpto">分享給你的行程：${esc(d.date)} 週${esc(d.dow)}・${esc(d.title)}</div>` : ""; };
  const eatHash = () => { if (location.hash) history.replaceState(null, "", location.pathname + location.search); };
  eatHash(); hint();
  const goIn = () => {
    cover.classList.add("gone");
    setTimeout(() => {
      cover.style.display = "none"; window.__stopRain && window.__stopRain();
      app.classList.add("on");
      if (jump >= 0) { show("days"); selectDay(jump, false); jump = -1; } else show("home");
    }, 380);
  };
  // App 已經開著時點到分享連結
  addEventListener("hashchange", () => {
    const i = hashDay(); if (i < 0) return;
    eatHash(); closeSheet();
    if (app.classList.contains("on")) { show("days"); selectDay(i, false); } else { jump = i; hint(); }
  });
  // 沒登入過的人，按「進入」後出現登入畫面；也可以用訪客模式直接進去看
  $("#enter").addEventListener("click", () => {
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
}

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
initDays(); initHero(); initFlights(); initPrep(); initMoney(); initHome(); initTools(); initFx(); initTabs();
window.__ready = true; updateBanners();
loadItin();
$("#foot").innerHTML = `行程以試算表為準，隨時會改<br>資料更新 ${esc(T.updated)}・${esc(window.APP_VER || "")}`;
})();
