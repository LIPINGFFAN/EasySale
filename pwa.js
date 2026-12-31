// /js/pwa.js
(function () {
  if (!('serviceWorker' in navigator)) return;

  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/sw.js').catch(function (err) {
      console.warn('[PWA] SW 注册失败：', err);
    });
  });

  // 接收 SW 的进度消息
  navigator.serviceWorker && navigator.serviceWorker.addEventListener('message', function (e) {
    var data = e.data || {};
    if (data.type === 'CACHE_PROGRESS') {
      // 只在首次安装时提示（用户能看到就说明正在预缓存）
      var pct = Math.round((data.done / data.total) * 100);
      showCacheToast('正在准备离线资源 ' + pct + '% …');
    }
    if (data.type === 'CACHE_DONE') {
      showCacheToast('离线资源已就绪，之后断网也能用', 2200);
    }
  });

  // 一个极简的轻提示（用你已有的 showAlert 也行）
  function showCacheToast(text, hideAfter) {
    var id = 'pwa-cache-toast';
    var el = document.getElementById(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      el.style.cssText =
        'position:fixed;bottom:88px;left:50%;transform:translateX(-50%);' +
        'background:rgba(35,28,55,.88);color:#fff;padding:9px 16px;' +
        'border-radius:20px;font-size:12.5px;font-weight:600;' +
        'z-index:10000;pointer-events:none;transition:opacity .3s;';
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.style.opacity = '1';

    clearTimeout(el._t);
    el._t = setTimeout(function () {
      el.style.opacity = '0';
    }, hideAfter || 4000);
  }
})();