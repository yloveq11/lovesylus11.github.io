/* v128 · 聊天回到当前消息
 * 往上翻聊天记录时，右下角浮出一个玻璃胶囊，点一下回到底部。
 */
(function () {
    'use strict';

    var btn = null;
    var area = null;
    var container = null;
    var lastShown = false;
    var ticking = false;

    var SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5.4v13.2"/><path d="m5.6 12.4 6.4 6.2 6.4-6.2"/></svg>';

    function ensure() {
        if (!container) container = document.getElementById('chat-container');
        if (!area) area = document.querySelector('.main-chat-area');
        if (!btn && area) {
            btn = document.createElement('button');
            btn.id = 'lqBackLatest';
            btn.type = 'button';
            btn.setAttribute('aria-label', '回到当前消息');
            btn.innerHTML = SVG + '<span>回到当前消息</span>';
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                try {
                    if (container && container.scrollTo) {
                        container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
                    } else if (container) {
                        container.scrollTop = container.scrollHeight;
                    }
                } catch (err) {
                    try { if (container) container.scrollTop = container.scrollHeight; } catch (e2) {}
                }
                hide();
            });
            area.appendChild(btn);
        }
    }

    function hide() {
        if (btn && lastShown) {
            lastShown = false;
            btn.classList.remove('on');
        }
    }

    function update() {
        ticking = false;
        ensure();
        if (!container || !btn) return;
        var dist = container.scrollHeight - container.scrollTop - container.clientHeight;
        var show = dist > 240;
        if (show !== lastShown) {
            lastShown = show;
            btn.classList.toggle('on', show);
        }
    }

    function onScroll() {
        if (ticking) return;
        ticking = true;
        try { requestAnimationFrame(update); } catch (e) { update(); }
    }

    /* v131：翻到最上面还接着往下拽时，把手势按住，别让浏览器触发下拉刷新
       （原来翻记录翻快了，一拽就整页重新进，消息也白翻了） */
    var pullY = 0, pulling = false;
    function bindPullGuard() {
        if (!container || container.__lqPullGuard) return;
        container.__lqPullGuard = true;
        container.addEventListener('touchstart', function (e) {
            if (e.touches && e.touches.length === 1) {
                pullY = e.touches[0].clientY;
                pulling = container.scrollTop <= 0;
            }
        }, { passive: true });
        container.addEventListener('touchmove', function (e) {
            if (!pulling || !e.touches || e.touches.length !== 1) return;
            var dy = e.touches[0].clientY - pullY;
            if (dy > 6 && container.scrollTop <= 0 && e.cancelable) {
                e.preventDefault();
            }
        }, { passive: false });
        container.addEventListener('touchend', function () { pulling = false; }, { passive: true });
        container.addEventListener('touchcancel', function () { pulling = false; }, { passive: true });
    }

    function init() {
        ensure();
        if (!container) { setTimeout(init, 700); return; }
        container.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll);
        bindPullGuard();
        /* 重绘消息后高度会变，补一次检查 */
        try {
            var mo = new MutationObserver(function () { onScroll(); });
            mo.observe(container, { childList: true });
        } catch (e) {}
        update();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
