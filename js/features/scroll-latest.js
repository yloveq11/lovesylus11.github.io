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

    function init() {
        ensure();
        if (!container) { setTimeout(init, 700); return; }
        container.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll);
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
