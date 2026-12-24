// 離線：網站存在手機裡，打開時直接用手機裡的，不等網路
// 版本號用 node tools/site.mjs release 一次換掉，不用手動改
const VER = "kt-v2026122401";
const IMG = "kt-images-3", FONT = "kt-fonts-2"; // 畫和字型不跟著版本清掉，換版本時不用重新下載
// 圖片和字型存過一次就不會再問網路。圖片內容改了要換檔名；全部都換過的話，把 IMG 的數字加一
// 一定要先存的檔案：打開網頁就會用到的
const CORE = [
  "./index.html", "./styles.css?v=2026122401", "./data.js?v=2026122401", "./itin.js?v=2026122401", "./coast.js?v=2026122401",
  "./prices.js?v=2026122401", "./geo.js?v=2026122401", "./app.js?v=2026122401", "./manifest.webmanifest"
];
// 封面和登入畫面的圖。其他的畫由 app.js 的 saveAll 在出發前存好
const PICS = ["./images/prints/yodo.webp", "./images/sky/yodo.webp", "./images/paper.webp", "./images/water.webp"];

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    // 網址有版本號的檔案，瀏覽器剛剛才下載過，直接拿來存；沒有版本號的要跳過瀏覽器的暫存，確定是新的
    await (await caches.open(VER)).addAll(CORE.map(u => new Request(u, { cache: u.includes("?v=") ? "default" : "reload" })));
    const c = await caches.open(IMG);
    await Promise.all(PICS.map(async u => { if (!await c.match(u)) await c.add(u).catch(() => {}); }));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("kt-") && ![VER, IMG, FONT].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url), home = new URL("./", location).pathname;
  const font = /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  // 只管自己的檔案和字型。試算表、天氣、匯率一律直接走網路，才不會把舊資料當成新的
  if (req.method !== "GET" || (url.origin !== location.origin && !font)) return;
  if (req.mode === "navigate") { if ([home, home + "index.html"].includes(url.pathname)) e.respondWith(page(req)); return; }
  e.respondWith(asset(e, font ? FONT : url.pathname.includes("/images/") ? IMG : VER));
});

// 打開網頁：用手機裡存好的那版，馬上就開，沒訊號也一樣。
// 新版由瀏覽器在背景檢查這個檔案（sw.js）時抓下來，抓好以後 app.js 會換上去（newVersion）
async function page(req) {
  return await (await caches.open(VER)).match("./index.html") || fetch(req);
}
// 其他檔案：存過就用存的，沒有才下載。ignoreVary：Google 字型的回應會看是誰來要的，不忽略的話存了也對不起來
async function asset(e, name) {
  const c = await caches.open(name), hit = await c.match(e.request, { ignoreVary: true });
  if (hit) return hit;
  const r = await fetch(e.request);
  // waitUntil：還沒存完以前，不要讓手機先把這支程式停掉
  if (r.ok) { const saved = c.put(e.request, r.clone()).catch(() => {}); try { e.waitUntil(saved); } catch {} }
  return r;
}
