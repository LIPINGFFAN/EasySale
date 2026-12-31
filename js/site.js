const CACHE_NAME = 'kaidan-tool-v1';
const CORE_ASSETS = [
  '/',
  '/index.html',
  // 如果你的页面还引用了 CSS/JS/字体等，把它们的路径也加进来
  // '/css/skin.css',
  // '/js/app.js',
  // '/icons/icon-192.png',
];

// 安装：把核心文件写入缓存
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

// 激活：清理旧版本缓存
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// 拦截请求：缓存优先，缓存没有再去网络拿
self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then((cached) => {
      return cached || fetch(event.request);
    })
  );
});