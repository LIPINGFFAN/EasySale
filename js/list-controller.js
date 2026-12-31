/* ============================================================
* 通用滚动分页组件 ScrollPager
* 只负责分页逻辑：页码、加载状态、触底检测、请求、错误处理。
* 渲染由外部传入的 render 回调完成。
* ============================================================ */
function createScrollPager(options) {
    var opts = options || {};
    var container = typeof opts.container === 'string'
        ? document.getElementById(opts.container)
        : opts.container;

    if (!container) {
        console.warn('[ScrollPager] 找不到容器:', opts.container);
        return null;
    }

    var pageSize = opts.pageSize || 10;
    var sentinelId = opts.sentinelId || ((container.id || 'scroll-pager') + '-sentinel');
    var rootMargin = opts.rootMargin || '0px 0px 120px 0px';
    var url = opts.url;

    var state = {
        pageIndex: 1,
        loading: false,
        hasMore: true,
        observer: null,
        sentinel: null,
        scrollHandler: null,
        destroyed: false
    };

    function buildParams() {
        var params = {};
        if (typeof opts.buildParams === 'function') {
            var extra = opts.buildParams();
            if (extra && typeof extra === 'object') {
                for (var k in extra) {
                    if (Object.prototype.hasOwnProperty.call(extra, k)) {
                        params[k] = extra[k];
                    }
                }
            }
        }
        params.pageIndex = state.pageIndex;
        params.pageSize = pageSize;
        return params;
    }

    function extractTotal(res) {
        if (typeof opts.getTotal === 'function') {
            return opts.getTotal(res);
        }
        if (res && typeof res.total === 'number') return res.total;
        return null;
    }

    function ensureSentinel() {
        var el = document.getElementById(sentinelId);
        if (!el) {
            el = document.createElement('div');
            el.id = sentinelId;
            el.style.height = '1px';
            el.style.width = '100%';
        }
        container.appendChild(el);
        state.sentinel = el;
        setupObserver();
    }

    function removeSentinel() {
        if (state.sentinel && state.sentinel.parentNode) {
            state.sentinel.parentNode.removeChild(state.sentinel);
        }
        state.sentinel = null;
        teardownObserver();
    }

    function teardownObserver() {
        if (state.observer) {
            state.observer.disconnect();
            state.observer = null;
        }
        if (state.scrollHandler) {
            window.removeEventListener('scroll', state.scrollHandler, true);
            window.removeEventListener('resize', state.scrollHandler);
            state.scrollHandler = null;
        }
    }

    function setupObserver() {
        if (!state.sentinel) return;
        teardownObserver();

        if (typeof IntersectionObserver !== 'undefined') {
            state.observer = new IntersectionObserver(function (entries) {
                for (var i = 0; i < entries.length; i++) {
                    if (entries[i].isIntersecting) {
                        loadMore();
                    }
                }
            }, { root: null, rootMargin: rootMargin, threshold: 0 });
            state.observer.observe(state.sentinel);
        } else {
            state.scrollHandler = function () { checkSentinelInView(); };
            window.addEventListener('scroll', state.scrollHandler, true);
            window.addEventListener('resize', state.scrollHandler);
        }
    }

    function checkSentinelInView() {
        if (state.loading || !state.hasMore || state.destroyed) return;
        if (!state.sentinel || state.sentinel.getClientRects().length === 0) return;
        var rect = state.sentinel.getBoundingClientRect();
        var vh = window.innerHeight || document.documentElement.clientHeight;
        if (rect.top <= vh + 120) {
            loadMore();
        }
    }

    function fetchPage(isLoadMore) {
        if (state.loading || state.destroyed) return;
        if (isLoadMore && !state.hasMore) return;

        state.loading = true;

        if (!isLoadMore && opts.loadingHTML) {
            container.innerHTML = opts.loadingHTML;
        }

        $.get(url, buildParams(), function (res) {
            state.loading = false;
            if (state.destroyed) return;

            if (res && res.resCode == 1) {
                var rows = res.rows || [];
                var total = extractTotal(res);

                if (total !== null && typeof total === 'number') {
                    state.hasMore = state.pageIndex * pageSize < total;
                } else {
                    state.hasMore = rows.length >= pageSize;
                }

                if (rows.length === 0) state.hasMore = false;

                if (typeof opts.render === 'function') {
                    opts.render(rows, isLoadMore);
                }

                if (state.hasMore) {
                    ensureSentinel();
                    setTimeout(checkSentinelInView, 0);
                } else {
                    removeSentinel();
                }
            } else {
                if (isLoadMore) state.pageIndex--;
                if (typeof opts.onError === 'function') {
                    opts.onError(res);
                }
            }
        }, 'json').fail(function () {
            state.loading = false;
            if (state.destroyed) return;
            if (isLoadMore) state.pageIndex--;
            if (typeof opts.onError === 'function') {
                opts.onError(null);
            }
        });
    }

    function loadMore() {
        if (state.loading || !state.hasMore || state.destroyed) return;
        state.pageIndex++;
        fetchPage(true);
    }

    function reset() {
        state.pageIndex = 1;
        state.hasMore = true;
        state.loading = false;
        removeSentinel();
        fetchPage(false);
    }

    function destroy() {
        state.destroyed = true;
        removeSentinel();
    }

    return {
        reset: reset,
        reload: reset,
        loadMore: loadMore,
        destroy: destroy,
        getState: function () {
            return {
                pageIndex: state.pageIndex,
                pageSize: pageSize,
                hasMore: state.hasMore,
                loading: state.loading
            };
        }
    };
}


/* ============================================================
    * 通用列表控制器 ListController
    * 在 ScrollPager 基础上封装“清空 / 追加 / 空状态 / 事件绑定”，
    * 后续任何列表页只需提供 itemHTML 与事件绑定即可。
    *
    * 使用示例：
    *   var list = createListController({
    *       container: 'products-list',
    *       url: '/Product/GetProducts',
    *       pageSize: 10,
    *       sentinelId: 'products-list-sentinel',
    *       itemClass: 'product-item',
    *       loadingHTML: '<div>加载中...</div>',
    *       emptyHTML: '<div>暂无数据</div>',
    *       buildParams: function () { return { key: keyword }; },
    *       getTotal: function (res) { return res.total; },
    *       buildItemHTML: function (item) { return '<h6>' + item.name + '</h6>'; },
    *       bindItemEvents: function (el, item) {
    *           el.querySelector('.btn').addEventListener('click', function () { ... });
    *       },
    *       onError: function () { showAlert('搜索失败', 'warning'); }
    *   });
    *
    *   list.reset();   // 重置并加载第一页
    *   list.loadMore();// 手动加载下一页
    * ============================================================ */
function createListController(options) {
    var opts = options || {};
    var containerEl = typeof opts.container === 'string'
        ? document.getElementById(opts.container)
        : opts.container;

    if (!containerEl) {
        console.warn('[ListController] 找不到容器:', opts.container);
        return null;
    }

    var sentinelId = opts.sentinelId || ((containerEl.id || 'scroll-pager') + '-sentinel');
    var itemClass = opts.itemClass || '';
    var emptyHTML = opts.emptyHTML || '<div class="text-center py-5"><p class="text-muted">暂无数据</p></div>';

    function renderList(rows, isLoadMore) {
        // 首屏加载 / 重置：清空容器
        if (!isLoadMore) {
            containerEl.innerHTML = '';
            if (!rows || rows.length === 0) {
                containerEl.innerHTML = emptyHTML;
                return;
            }
        } else {
            // 滚动追加：没有新数据则直接返回
            if (!rows || rows.length === 0) return;
        }

        var sentinel = document.getElementById(sentinelId);
        var frag = document.createDocumentFragment();

        rows.forEach(function (item) {
            var el = document.createElement('div');
            if (itemClass) el.className = itemClass;
            if (typeof opts.buildItemHTML === 'function') {
                el.innerHTML = opts.buildItemHTML(item);
            }
            if (typeof opts.bindItemEvents === 'function') {
                opts.bindItemEvents(el, item);
            }
            frag.appendChild(el);
        });

        // 有哨兵时插入到哨兵之前，保证哨兵始终在最底部
        if (sentinel && sentinel.parentNode === containerEl) {
            containerEl.insertBefore(frag, sentinel);
        } else {
            containerEl.appendChild(frag);
        }
    }

    return createScrollPager({
        container: containerEl,
        url: opts.url,
        pageSize: opts.pageSize || 10,
        sentinelId: sentinelId,
        rootMargin: opts.rootMargin,
        loadingHTML: opts.loadingHTML,
        buildParams: opts.buildParams,
        getTotal: opts.getTotal,
        onError: opts.onError,
        render: renderList
    });
}
