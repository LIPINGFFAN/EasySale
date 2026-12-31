/* =========================================================
 * 开单啦 · Service Worker
 * ---------------------------------------------------------
 * 目标：安装一次后，用户断网也能完整使用（含 Excel 导入导出）
 *
 * ★ 每次发布新版本，只需要改下面 CACHE_NAME 的版本号
 *   例：v1 → v2 → v3，或换成日期 v20251021
 * ========================================================= */

const CACHE_NAME = 'kaidan-tool-v1';

/* ---------------------------------------------------------
 * 预缓存清单：用户「离线必开」的资源
 * - 路径都是站点绝对路径，别写相对路径
 * - 如果某个文件 404，不会导致整体失败（下面有容错）
 * - Font Awesome 字体路径请用 DevTools 的 Network 面板核对一次
 * --------------------------------------------------------- */
const CORE_ASSETS = [
  // ---------- 页面 ----------
  '/',
  '/index.html',
  '/orderlist.html',
  '/market.html',
  '/product.html',
  '/my.html',
  '/report.html',
  '/user.html',

  // ---------- 样式 ----------
  '/css/bootstrap.min.css',
  '/css/all.min.css',
  '/css/skin.css',

  // ---------- 脚本 ----------
  '/js/bootstrap.bundle.min.js',
  '/js/list-controller.js',
  '/lib/jquery/dist/jquery.min.js',
  '/js/xlsx.full.min.js',          // 离线 Excel 导入导出依赖
  '/js/pwa.js',                    // SW 注册脚本自身
  '/js/echarts.min.js', 
  '/JsBarcode.all.min.js', 

  // ---------- Font Awesome 字体 ----------
  // 不缓存的话，离线时图标会全部变成方块
  '/webfonts/fa-solid-900.woff2',
  '/webfonts/fa-regular-400.woff2',
  '/webfonts/fa-brands-400.woff2',

  // ---------- 图标 & manifest ----------
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon-180.png',
  '/manifest.json'
];


/* =========================================================
 * 安装：逐个预缓存，单个失败不影响整体；同时上报进度
 * ========================================================= */
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const total = CORE_ASSETS.length;
      let done = 0;
      let failed = 0;

      for (const url of CORE_ASSETS) {
        try {
          // cache.add 内部是 fetch + put，每次只处理一个，方便容错
          await cache.add(url);
        } catch (err) {
          failed++;
          console.warn('[SW] 预缓存跳过（文件不存在或网络错误）：', url, err);
        }
        done++;

        // 通知所有已打开的页面当前进度
        const clients = await self.clients.matchAll();
        clients.forEach((c) => {
          c.postMessage({
            type: 'CACHE_PROGRESS',
            done,
            total,
            failed,
            current: url
          });
        });
      }

      // 完成后广播
      const clients = await self.clients.matchAll();
      clients.forEach((c) => {
        c.postMessage({ type: 'CACHE_DONE', total, failed });
      });

      if (failed > 0) {
        console.warn('[SW] 预缓存完成，但有 ' + failed + ' 个资源失败，请检查上面的日志');
      }
    })()
  );

  // 新 SW 立刻进入 waiting → activate，不必等旧标签页全部关闭
  self.skipWaiting();
});


/* =========================================================
 * 激活：清理旧版本缓存
 * ========================================================= */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME)
          .map((k) => {
            console.log('[SW] 删除旧缓存：', k);
            return caches.delete(k);
          })
      );
    })()
  );

  // 立即接管所有页面
  self.clients.claim();
});


/* =========================================================
 * 请求拦截
 * 策略：
 *   1. 只处理 GET 请求
 *   2. 只处理 http/https（跳过 chrome-extension、data: 等）
 *   3. 缓存优先（ignoreSearch，解决 Razor ?v=xxx 问题）
 *   4. 缓存没有 → 走网络 → 成功后写入运行时缓存
 *   5. 网络失败 + 是导航请求 → 回退到缓存的 index.html
 * ========================================================= */
self.addEventListener('fetch', (event) => {
  const req = event.request;

  // 只处理 GET
  if (req.method !== 'GET') return;

  // 只处理 http/https
  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  event.respondWith(handleFetch(req));
});

async function handleFetch(req) {
  try {
    // ---- 1. 查缓存（忽略 ?v=xxx 查询串） ----
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) {
      return cached;
    }

    // ---- 2. 缓存没有，走网络 ----
    const response = await fetch(req);

    // 只缓存同源 + 状态 200 的响应
    if (
      response &&
      response.status === 200 &&
      response.type === 'same-origin'
    ) {
      const copy = response.clone();
      caches.open(CACHE_NAME).then((cache) => {
        cache.put(req, copy).catch((err) => {
          console.warn('[SW] 运行时缓存写入失败：', req.url, err);
        });
      });
    }

    return response;

  } catch (err) {
    // ---- 3. 网络失败（离线或服务不可用） ----
    console.warn('[SW] fetch 失败：', req.url, err);

    // 导航请求 → 回退到首页（避免用户看到浏览器的离线错误页）
    if (req.mode === 'navigate') {
      const fallback = await caches.match('/index.html', { ignoreSearch: true });
      if (fallback) return fallback;

      // 连 index.html 都没缓存 → 返回一个极简的离线提示页
      return new Response(
        '<!DOCTYPE html><html><head><meta charset="UTF-8">' +
        '<meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>离线中</title></head>' +
        '<body style="font-family:sans-serif;text-align:center;padding:60px 20px;color:#555;">' +
        '<h2>当前离线</h2>' +
        '<p>页面资源尚未缓存完成，请联网后再试一次。</p>' +
        '</body></html>',
        {
          status: 503,
          headers: { 'Content-Type': 'text/html; charset=UTF-8' }
        }
      );
    }

    // 非导航请求（图片、字体等）失败 → 返回 404 占位，避免抛未捕获异常
    return new Response('', { status: 404, statusText: 'Not Found (offline)' });
  }
}


/* =========================================================
 * 可选：接收页面消息（当前没用到，保留扩展位）
 * 页面端可以这样调用：
 *   navigator.serviceWorker.controller.postMessage({ type: 'PING' })
 * ========================================================= */
self.addEventListener('message', (event) => {
  const data = event.data || {};

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }

  if (data.type === 'PING') {
    event.source && event.source.postMessage({ type: 'PONG' });
  }
});