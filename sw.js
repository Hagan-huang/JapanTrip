// 離線快取：沒網路時也能打開行程、航班、住宿
// 版本號用 node tools/site.mjs release 一次換掉，不用手動改
const VER = "kt-v2026122306";
const IMG = "kt-images-3", FONT = "kt-fonts"; // 畫和字型不跟著版本清掉，換版本時不用重新下載
// 一定要先存的檔案：打開網頁就會用到的
const CORE = [
  "./index.html", "./styles.css?v=2026122306", "./data.js?v=2026122306", "./itin.js?v=2026122306", "./coast.js?v=2026122306",
  "./prices.js?v=2026122306", "./app.js?v=2026122306", "./manifest.webmanifest"
];
const PICS = [
  "./images/prints/yodo.webp", "./images/icon-192.png", "./images/apple-touch-icon.png", "./images/paper.webp", "./images/snow.webp", "./images/water.webp",
  "./images/sky/gion.webp", "./images/sky/nanzenji.webp", "./images/sky/yase.webp", "./images/sky/hira.webp", "./images/sky/arashiyama.webp",
  "./images/sky/kiyomizu.webp", "./images/sky/kasuga.webp", "./images/sky/dotonbori.webp", "./images/sky/tsuyu.webp", "./images/sky/izumi.webp",
  "./images/sky/hakkenya.webp", "./images/sky/junkei.webp", "./images/sky/dojima.webp", "./images/sky/yodo.webp"
];

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    // cache: "reload" 跳過瀏覽器自己的快取，確定拿到新檔案
    await (await caches.open(VER)).addAll(CORE.map(u => new Request(u, { cache: "reload" })));
    const c = await caches.open(IMG);
    await Promise.all(PICS.map(async u => { if (!await c.match(u)) await c.add(u); }));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => ![VER, IMG, FONT].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  const font = /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  // 只管自己的檔案和字型。試算表、天氣、匯率一律直接走網路，才不會把舊資料當成新的
  if (req.method !== "GET" || (url.origin !== location.origin && !font)) return;
  if (req.mode === "navigate") { e.respondWith(page(req)); return; }
  e.respondWith(asset(req, font ? FONT : url.pathname.includes("/images/") ? IMG : VER, e));
});

// 打開網頁：先拿最新版；沒網路、伺服器出錯，或訊號差到 3.5 秒還沒回應，就用存好的那版
// no-cache：每次都跟伺服器確認。GitHub Pages 會讓瀏覽器把首頁留 10 分鐘，不確認的話剛更新完會又看到舊版
async function page(req) {
  const old = await (await caches.open(VER)).match("./index.html"), net = fetch(req, { cache: "no-cache" });
  if (!old) return net;
  net.catch(() => {});
  try { const r = await Promise.race([net, new Promise(ok => setTimeout(ok, 3500))]); return r && r.ok ? r : old; } catch { return old; }
}
// 其他檔案：先用存好的；圖片和字型在背景更新，下次就是新的
async function asset(req, name, e) {
  const c = await caches.open(name), hit = await c.match(req);
  const net = () => fetch(req).then(r => { if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r; });
  if (!hit) return net();
  if (name !== VER) e.waitUntil(net().catch(() => {}));
  return hit;
}
