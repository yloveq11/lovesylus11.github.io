/* ============================================================
   v128 · 微信式长按消息菜单
   - 长按任意消息（文字 / 语音 / 红包转账 / 问卷 / 查岗）呼出浮动操作卡
   - 8 个常用回应 + 「＋」展开大表情面板
   - 操作改成图标网格：回复、复制、收藏、撤回、删除
   - 自己和对方的消息都可操作
   ============================================================ */
(function () {
    'use strict';

    var REACTS = ['❤️', '😂', '😮', '😭', '👍', '✨', '🥰', '🤔'];
    var EMOJI_MORE = [
        '😍', '🥺', '😡', '😅', '🙏', '👏', '🎉', '💕',
        '🔥', '💯', '😘', '🤗', '😴', '😏', '🙂', '😉',
        '🤣', '😊', '😇', '😌', '😋', '😎', '😜', '🤪',
        '🤨', '😐', '😑', '😶', '🙄', '😬', '😯', '😦',
        '😧', '😨', '😰', '😥', '😢', '😪', '😫', '🤤',
        '😵', '🤯', '🤠', '🥳', '😈', '👻', '💩', '🤡',
        '👽', '🤖', '💀', '🙈', '🙉', '🙊', '💋', '👀',
        '🫶', '🤝', '✌️', '👌', '🤌', '👋', '🫠', '🤍',
        '💔', '💖', '💗', '💞', '💘', '💝', '🎈', '🌹',
        '🍀', '⭐', '🌙', '☀️'
    ];
    var ALL_EMOJIS = REACTS.concat(EMOJI_MORE);
    var HOST_SEL = '.message-wrapper[data-id], .lq-voice-row[data-id], .lq-mcard-row[data-id], .lq-survey[data-id], .lq-spot[data-id]';
    var BUBBLE_SEL = '.message, .lq-voice-bubble, .lq-mcard, .lq-survey, .lq-spot';

    var sheetEl = null;
    var backdropEl = null;
    var sheetMsg = null;
    var sheetHost = null;
    var armedTimer = null;

    var pressTimer = null;
    var pressHost = null;
    var pressStart = null;
    var suppressUntil = 0;
    var styleDone = false;
    var sheetAt = 0;

    function $(id) { return document.getElementById(id); }

    function msgList() {
        try { return (typeof messages !== 'undefined' && Array.isArray(messages)) ? messages : []; }
        catch (e) { return []; }
    }

    function findMsg(id) {
        var list = msgList();
        for (var i = 0; i < list.length; i++) {
            if (String(list[i].id) === String(id)) return list[i];
        }
        return null;
    }

    function findHost(target) {
        if (!target || !target.closest) return null;
        return target.closest(HOST_SEL);
    }

    function hostById(id) {
        var root = (typeof DOMElements !== 'undefined' && DOMElements.chatContainer) ? DOMElements.chatContainer : document;
        var nodes = root.querySelectorAll(HOST_SEL);
        for (var i = 0; i < nodes.length; i++) {
            if (String(nodes[i].dataset.id) === String(id)) return nodes[i];
        }
        return null;
    }

    function bubbleOf(host) {
        if (!host) return null;
        if (host.matches && host.matches('.lq-survey')) return host;
        return host.querySelector(BUBBLE_SEL) || host;
    }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function previewOf(msg) {
        if (!msg) return '[消息]';
        if (msg.type === 'lq-voice') return '[语音] ' + Math.max(1, Math.round(Number(msg.voiceDur) || 0)) + '"';
        if (msg.type === 'lq-money') {
            if (msg.moneyKind === 'redpacket') return '[红包] ' + (msg.moneyNote || '恭喜发财，大吉大利');
            return '[转账] ¥' + (msg.moneyAmount || '0.00');
        }
        if (msg.type === 'lq-survey') return '[问卷] ' + (msg.surveyQuestion || '');
        if (msg.type === 'lq-spot') return '[查岗] ' + (msg.spotQuestion || '');
        if (msg.text) return msg.text;
        if (msg.image) return '[图片]';
        return '[消息]';
    }

    function copyable(msg) {
        if (!msg) return false;
        if (msg.type === 'lq-voice' || msg.type === 'lq-money' || msg.type === 'lq-survey' || msg.type === 'lq-spot') return false;
        return !!(msg.text && String(msg.text).trim());
    }

    function reactionsOf(msg) {
        var out = [];
        var raw = (msg && Array.isArray(msg.reactions)) ? msg.reactions : [];
        raw.forEach(function (e) {
            e = String(e || '');
            if (ALL_EMOJIS.indexOf(e) > -1 && out.indexOf(e) < 0) out.push(e);
        });
        return out;
    }

    function save() {
        try { if (typeof throttledSaveData === 'function') throttledSaveData(); } catch (e) {}
    }

    function toast(t, type) {
        try { if (typeof showNotification === 'function') showNotification(t, type || 'success', 1600); } catch (e) {}
    }

    /* ---------- 气泡上的回应小条 ---------- */
    window.lqDecorateMsgReactions = function (msg, bubble) {
        if (!msg || !bubble || !bubble.querySelectorAll) return;
        try {
            var olds = bubble.querySelectorAll('.lq-msg-react-pill');
            for (var i = 0; i < olds.length; i++) {
                if (olds[i].parentNode) olds[i].parentNode.removeChild(olds[i]);
            }
            bubble.classList.remove('has-reactions');
            var host = null;
            try { host = bubble.closest('.message-wrapper, .lq-voice-row, .lq-mcard-row, .lq-survey'); } catch (e) {}
            if (host) host.classList.remove('lq-has-reaction');
            var list = reactionsOf(msg);
            if (!list.length) return;
            var pill = document.createElement('span');
            pill.className = 'lq-msg-react-pill';
            pill.setAttribute('aria-hidden', 'true');
            list.forEach(function (e) {
                var s = document.createElement('span');
                s.className = 'e';
                s.textContent = e;
                pill.appendChild(s);
            });
            bubble.appendChild(pill);
            bubble.classList.add('has-reactions');
            if (host) host.classList.add('lq-has-reaction');
        } catch (e) {}
    };

    /* ---------- 样式 ---------- */
    function ensureStyle() {
        if (styleDone || $('lqMsgSheetStyle')) { styleDone = true; return; }
        styleDone = true;
        var css = ''
            + '#chat-container .message,'
            + '#chat-container .lq-voice-bubble,'
            + '#chat-container .lq-mcard,'
            + '#chat-container .lq-survey{ -webkit-touch-callout:none; }'
            + '#chat-container .message, #chat-container .lq-voice-bubble, #chat-container .lq-mcard{ user-select:none; -webkit-user-select:none; }'
            + '.message.has-reactions, .lq-voice-bubble.has-reactions, .lq-mcard.has-reactions, .lq-survey.has-reactions, .lq-spot.has-reactions{ overflow:visible !important; }'
            + '.lq-mcard.has-reactions, .lq-survey.has-reactions, .lq-spot.has-reactions{ position:relative; }'
            + '.lq-has-reaction{ margin-bottom:26px !important; }'
            + '.lq-msg-react-pill{'
            +   'position:absolute; top:-9px; z-index:4; display:inline-flex; align-items:center; gap:1px;'
            +   'padding:2px 7px; min-height:18px; border-radius:10px; background:var(--primary-bg,#fff);'
            +   'border:1px solid rgba(120,120,128,.16); box-shadow:0 2px 8px rgba(0,0,0,.12),0 0 0 .5px rgba(0,0,0,.03);'
            +   'font-size:12px; line-height:1; white-space:nowrap; pointer-events:none;'
            +   'animation:lqReactPop .28s cubic-bezier(.2,.9,.3,1.3);'
            + '}'
            + '.lq-msg-react-pill .e{ font-size:12px; line-height:1; }'
            + '.message-sent.has-reactions .lq-msg-react-pill,'
            + '.lq-voice-row.is-me .lq-msg-react-pill,'
            + '.lq-mcard-row:not(.is-them) .lq-msg-react-pill{ right:4px; }'
            + '.message-received.has-reactions .lq-msg-react-pill,'
            + '.lq-voice-row.is-them .lq-msg-react-pill,'
            + '.lq-mcard-row.is-them .lq-msg-react-pill,'
            + '.lq-survey.has-reactions .lq-msg-react-pill,'
            + '.lq-spot.has-reactions .lq-msg-react-pill{ left:4px; right:auto; }'
            + '.lq-survey.has-reactions .lq-msg-react-pill,'
            + '.lq-spot.has-reactions .lq-msg-react-pill{ top:auto; bottom:-9px; left:auto; right:10px; }'
            + '@keyframes lqReactPop{ 0%{transform:scale(.6);opacity:0;} 100%{transform:scale(1);opacity:1;} }'
            + 'html[data-theme="dark"] .lq-msg-react-pill{ background:#3a3a3c; border-color:rgba(255,255,255,.14); }'
            + '.lq-ms-backdrop{ position:fixed; inset:0; z-index:1999998; background:transparent; }'
            + '.lq-msg-sheet{'
            +   'position:fixed; z-index:1999999; width:min(282px,calc(100vw - 28px)); box-sizing:border-box;'
            +   'padding:10px 10px 8px; border-radius:18px;'
            +   'background:rgba(255,255,255,.94);'
            +   '-webkit-backdrop-filter:blur(22px) saturate(180%); backdrop-filter:blur(22px) saturate(180%);'
            +   'border:1px solid rgba(255,255,255,.72);'
            +   'box-shadow:0 18px 48px rgba(20,20,30,.22),0 2px 10px rgba(20,20,30,.08);'
            +   'opacity:0; transform:translateY(6px) scale(.94); transform-origin:50% 100%;'
            +   'transition:opacity .16s ease, transform .18s cubic-bezier(.2,.85,.3,1.08);'
            +   'font-family:var(--font-family,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);'
            + '}'
            + '.lq-msg-sheet.from-below{ transform-origin:50% 0; }'
            + '.lq-msg-sheet.on{ opacity:1; transform:translateY(0) scale(1); }'
            + 'html[data-theme="dark"] .lq-msg-sheet{ background:rgba(44,44,46,.94); border-color:rgba(255,255,255,.08); box-shadow:0 18px 48px rgba(0,0,0,.5); }'
            + '.lq-ms-head{ display:flex; align-items:baseline; justify-content:space-between; gap:8px; padding:2px 6px 9px; }'
            + '.lq-ms-head b{ font-size:11.5px; font-weight:600; color:var(--text-secondary,#8a8a8e); letter-spacing:.2px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }'
            + '.lq-ms-head em{ font-style:normal; font-size:10.5px; color:var(--text-secondary,#8a8a8e); opacity:.7; flex:0 0 auto; }'
            + '.lq-ms-reacts{ display:flex; align-items:center; justify-content:space-between; gap:1px; padding:0 1px 8px; }'
            + '.lq-ms-react{'
            +   'width:28px; height:28px; padding:0; border:none; border-radius:50%; background:transparent; cursor:pointer;'
            +   'font-size:17px; line-height:1; display:flex; align-items:center; justify-content:center;'
            +   'transition:transform .15s ease, background .15s ease; -webkit-tap-highlight-color:transparent;'
            + '}'
            + '.lq-ms-react:hover{ background:rgba(120,120,128,.10); transform:translateY(-2px) scale(1.08); }'
            + '.lq-ms-react:active{ transform:scale(.92); }'
            + '.lq-ms-react.on{ background:rgba(var(--accent-color-rgb,46,50,55),.12); box-shadow:inset 0 0 0 1px rgba(var(--accent-color-rgb,46,50,55),.24); }'
            + '.lq-ms-more{'
            +   'width:28px; height:28px; padding:0; border:none; border-radius:50%; cursor:pointer; flex:0 0 auto;'
            +   'background:rgba(120,120,128,.10); color:var(--text-secondary,#8a8a8e);'
            +   'font-size:16px; line-height:1; display:flex; align-items:center; justify-content:center;'
            +   'transition:transform .15s ease, background .15s ease; -webkit-tap-highlight-color:transparent;'
            + '}'
            + '.lq-ms-more.on{ background:rgba(var(--accent-color-rgb,46,50,55),.14); color:var(--text-primary,#1c1c1e); }'
            + '.lq-ms-more:active{ transform:scale(.92); }'
            + '.lq-ms-panel{'
            +   'display:none; grid-template-columns:repeat(8,1fr); gap:1px;'
            +   'margin:0 1px 8px; padding:6px 5px; border-radius:12px;'
            +   'background:rgba(120,120,128,.085);'
            +   'max-height:150px; overflow-y:auto; -webkit-overflow-scrolling:touch; overscroll-behavior:contain;'
            +   'scrollbar-width:none;'
            + '}'
            + '.lq-ms-panel::-webkit-scrollbar{ display:none; }'
            + '.lq-ms-panel.on{ display:grid; }'
            + '.lq-ms-pe{'
            +   'height:30px; padding:0; border:none; border-radius:8px; background:transparent; cursor:pointer;'
            +   'font-size:17px; line-height:1; display:flex; align-items:center; justify-content:center;'
            +   '-webkit-tap-highlight-color:transparent; transition:background .12s ease;'
            + '}'
            + '.lq-ms-pe:hover{ background:rgba(120,120,128,.12); }'
            + '.lq-ms-pe:active{ background:rgba(120,120,128,.2); }'
            + '.lq-ms-pe.on{ background:rgba(var(--accent-color-rgb,46,50,55),.14); box-shadow:inset 0 0 0 1px rgba(var(--accent-color-rgb,46,50,55),.22); }'
            + '.lq-ms-sep{ height:1px; margin:0 4px 6px; background:var(--border-color,rgba(120,120,128,.18)); opacity:.7; }'
            + '.lq-ms-actions{ display:grid; grid-template-columns:repeat(3,1fr); gap:1px; }'
            + '.lq-ms-act{'
            +   'display:flex; flex-direction:column; align-items:center; justify-content:center; gap:5px; width:100%; padding:8px 2px 7px; border:none; border-radius:12px;'
            +   'background:transparent; color:var(--text-primary,#1c1c1e); font:inherit; text-align:center;'
            +   'cursor:pointer; -webkit-tap-highlight-color:transparent; transition:background .13s ease;'
            + '}'
            + '.lq-ms-act .ic{'
            +   'width:30px; height:30px; border-radius:10px; flex:0 0 auto; display:flex; align-items:center; justify-content:center;'
            +   'background:rgba(var(--accent-color-rgb,46,50,55),.08); color:var(--text-primary,#1c1c1e); font-size:12.5px;'
            + '}'
            + '.lq-ms-act .lb{ flex:0 0 auto; max-width:100%; font-size:10.5px; line-height:1.3; color:var(--text-secondary,#6c6c70); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }'
            + '.lq-ms-act:hover{ background:rgba(120,120,128,.09); }'
            + '.lq-ms-act:active{ background:rgba(120,120,128,.14); }'
            + '.lq-ms-act.danger{ color:#d94848; }'
            + '.lq-ms-act.danger .ic{ background:rgba(217,72,72,.10); color:#d94848; }'
            + '.lq-ms-act.armed{ background:rgba(217,72,72,.12); color:#c93b3b; font-weight:600; }'
            + '.lq-ms-act.armed .ic{ background:#d94848; color:#fff; }'
            + '.lq-ms-act.armed .lb{ color:#c93b3b; }'
            + 'html[data-theme="dark"] .lq-ms-act{ color:#f2f2f7; }'
            + 'html[data-theme="dark"] .lq-ms-act .ic{ color:#f2f2f7; background:rgba(255,255,255,.09); }'
            + 'html[data-theme="dark"] .lq-ms-act .lb{ color:#a1a1a6; }'
            + 'html[data-theme="dark"] .lq-ms-act:hover{ background:rgba(255,255,255,.07); }'
            + 'html[data-theme="dark"] .lq-ms-panel{ background:rgba(255,255,255,.08); }'
            + 'html[data-theme="dark"] .lq-ms-more{ background:rgba(255,255,255,.10); }'
            + 'html[data-theme="dark"] .lq-ms-head b, html[data-theme="dark"] .lq-ms-head em{ color:#a1a1a6; }';
        var st = document.createElement('style');
        st.id = 'lqMsgSheetStyle';
        st.textContent = css;
        (document.head || document.documentElement).appendChild(st);
    }

    /* ---------- 关闭 ---------- */
    function closeSheet() {
        if (armedTimer) { clearTimeout(armedTimer); armedTimer = null; }
        var s = sheetEl;
        var b = backdropEl;
        sheetEl = null;
        backdropEl = null;
        sheetMsg = null;
        sheetHost = null;
        if (b && b.parentNode) b.parentNode.removeChild(b);
        if (s) {
            s.classList.remove('on');
            setTimeout(function () {
                if (s.parentNode) s.parentNode.removeChild(s);
            }, 170);
        }
    }

    /* ---------- 打开 ---------- */
    function openSheet(host, x, y) {
        if (!host) return;
        var msg = findMsg(host.dataset.id);
        if (!msg) return;
        if (sheetEl && sheetMsg && String(sheetMsg.id) === String(msg.id)) return;
        closeSheet();
        ensureStyle();

        sheetMsg = msg;
        sheetHost = host;

        var mine = msg.sender === 'user';
        var senderName = mine
            ? ((typeof settings !== 'undefined' && settings.myName) || '我')
            : ((typeof settings !== 'undefined' && settings.partnerName) || '对方');
        var timeTxt = '';
        try {
            var d = new Date(msg.timestamp);
            if (!isNaN(d.getTime())) {
                var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
                timeTxt = p2(d.getHours()) + ':' + p2(d.getMinutes());
            }
        } catch (e) {}

        var current = reactionsOf(msg);
        var reactHtml = REACTS.map(function (e) {
            return '<button type="button" class="lq-ms-react' + (current.indexOf(e) > -1 ? ' on' : '') + '" data-e="' + e + '" aria-label="回应">' + e + '</button>';
        }).join('')
            + '<button type="button" class="lq-ms-more" aria-label="更多表情">＋</button>';
        var panelHtml = EMOJI_MORE.map(function (e) {
            return '<button type="button" class="lq-ms-pe' + (current.indexOf(e) > -1 ? ' on' : '') + '" data-e="' + e + '" aria-label="回应">' + e + '</button>';
        }).join('');

        var acts = [];
        acts.push({ act: 'reply', icon: 'fa-reply', label: '回复' });
        if (copyable(msg)) acts.push({ act: 'copy', icon: 'fa-copy', label: '复制' });
        acts.push({ act: 'fav', icon: 'fa-star', label: msg.favorited ? '取消收藏' : '收藏', star: !msg.favorited });
        acts.push({ act: 'recall', icon: 'fa-undo', label: '撤回' });
        acts.push({ act: 'del', icon: 'fa-trash-alt', label: '删除', danger: true });

        var actHtml = acts.map(function (a) {
            var iconClass = a.star ? ('far ' + a.icon) : ('fas ' + a.icon);
            return '<button type="button" class="lq-ms-act' + (a.danger ? ' danger' : '') + '" data-act="' + a.act + '">'
                + '<span class="ic"><i class="' + iconClass + '"></i></span>'
                + '<span class="lb">' + a.label + '</span>'
                + '</button>';
        }).join('');

        var s = document.createElement('div');
        s.className = 'lq-msg-sheet';
        s.id = 'lqMsgSheet';
        s.setAttribute('role', 'menu');
        s.innerHTML = '<div class="lq-ms-head"><b>' + esc(senderName) + '</b><em>' + esc(timeTxt) + '</em></div>'
            + '<div class="lq-ms-reacts">' + reactHtml + '</div>'
            + '<div class="lq-ms-panel">' + panelHtml + '</div>'
            + '<div class="lq-ms-sep"></div>'
            + '<div class="lq-ms-actions">' + actHtml + '</div>';

        var b = document.createElement('div');
        b.className = 'lq-ms-backdrop';

        document.body.appendChild(b);
        document.body.appendChild(s);
        backdropEl = b;
        sheetEl = s;
        sheetAt = Date.now();

        b.addEventListener('pointerdown', function (e) {
            e.preventDefault();
            closeSheet();
        });
        s.addEventListener('pointerdown', function (e) { e.stopPropagation(); });

        s.addEventListener('click', function (e) {
            var moreBtn = e.target.closest ? e.target.closest('.lq-ms-more') : null;
            if (moreBtn) {
                e.preventDefault();
                var panel = s.querySelector('.lq-ms-panel');
                if (panel) {
                    panel.classList.toggle('on');
                    moreBtn.classList.toggle('on', panel.classList.contains('on'));
                    if (panel.classList.contains('on')) setTimeout(function () { keepInView(s); }, 30);
                }
                return;
            }
            var pe = e.target.closest ? e.target.closest('.lq-ms-pe') : null;
            if (pe && sheetMsg) {
                e.preventDefault();
                toggleReaction(sheetMsg, pe.dataset.e, pe);
                return;
            }
            var reactBtn = e.target.closest ? e.target.closest('.lq-ms-react') : null;
            if (reactBtn && sheetMsg) {
                e.preventDefault();
                toggleReaction(sheetMsg, reactBtn.dataset.e, reactBtn);
                return;
            }
            var btn = e.target.closest ? e.target.closest('.lq-ms-act') : null;
            if (!btn) return;
            e.preventDefault();
            handleAction(btn, sheetMsg);
        });

        /* 先量高度再定位，避免闪一下 */
        s.style.left = '0px';
        s.style.top = '0px';
        s.style.visibility = 'hidden';
        var sw = s.offsetWidth || 282;
        var sh = s.offsetHeight || 300;
        var vw = window.innerWidth || document.documentElement.clientWidth;
        var vh = window.innerHeight || document.documentElement.clientHeight;
        var bubble = bubbleOf(host);
        var r = bubble.getBoundingClientRect();
        var left = x ? (x - sw / 2) : (r.left + r.width / 2 - sw / 2);
        left = Math.max(12, Math.min(vw - sw - 12, left));
        var gap = 10;
        var top = r.top - sh - gap;
        var fromBelow = false;
        if (top < 12) {
            top = r.bottom + gap;
            fromBelow = true;
        }
        if (top + sh > vh - 12) top = Math.max(12, vh - sh - 12);
        s.style.left = Math.round(left) + 'px';
        s.style.top = Math.round(top) + 'px';
        if (fromBelow) s.classList.add('from-below');
        s.style.visibility = '';
        void s.offsetWidth;
        s.classList.add('on');
    }

    /* ---------- 回应 ---------- */
    function keepInView(s) {
        try {
            var r = s.getBoundingClientRect();
            var vh = window.innerHeight || document.documentElement.clientHeight;
            if (r.bottom > vh - 10) s.style.top = Math.max(10, vh - r.height - 10) + 'px';
            var r2 = s.getBoundingClientRect();
            if (r2.top < 10) s.style.top = '10px';
        } catch (e) {}
    }

    function toggleReaction(msg, emoji, btn) {
        if (!msg || ALL_EMOJIS.indexOf(emoji) < 0) return;
        var list = reactionsOf(msg);
        var i = list.indexOf(emoji);
        if (i > -1) list.splice(i, 1); else list.push(emoji);
        msg.reactions = list;
        save();
        if (btn) btn.classList.toggle('on', list.indexOf(emoji) > -1);
        try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) {}
        var host = hostById(msg.id);
        if (host) {
            var bubble = bubbleOf(host);
            if (bubble) window.lqDecorateMsgReactions(msg, bubble);
        }
    }

    /* ---------- 动作 ---------- */
    function handleAction(btn, msg) {
        if (!msg || !btn) return;
        var act = btn.dataset.act;
        if (act === 'reply') {
            try {
                currentReplyTo = { id: msg.id, sender: msg.sender, text: previewOf(msg) };
                if (window.updateReplyPreview) window.updateReplyPreview();
            } catch (e) {
                try {
                    window.currentReplyTo = { id: msg.id, sender: msg.sender, text: previewOf(msg) };
                    if (window.updateReplyPreview) window.updateReplyPreview();
                } catch (e2) {}
            }
            closeSheet();
            try {
                if (DOMElements.messageInput) {
                    DOMElements.messageInput.focus();
                    DOMElements.messageInput.scrollIntoView({ block: 'center', behavior: 'smooth' });
                }
            } catch (e3) {}
            return;
        }

        if (act === 'copy') {
            var txt = msg.text || '';
            copyText(txt, function (ok) {
                toast(ok ? '已复制' : '复制失败，长按文字手动复制', ok ? 'success' : 'warning');
            });
            closeSheet();
            return;
        }

        if (act === 'fav') {
            msg.favorited = !msg.favorited;
            save();
            try { if (typeof playSound === 'function') playSound('favorite'); } catch (e) {}
            toast(msg.favorited ? '已收藏' : '已取消收藏');
            closeSheet();
            try { if (typeof renderMessages === 'function') renderMessages(true); } catch (e) {}
            return;
        }

        if (act === 'recall') {
            if (!arm(btn, '确认撤回')) return;
            doRecall(msg);
            return;
        }

        if (act === 'del') {
            if (!arm(btn, '确认删除')) return;
            doDelete(msg);
        }
    }

    function arm(btn, label) {
        if (btn.dataset.armed === '1') return true;
        btn.dataset.armed = '1';
        var lb = btn.querySelector('.lb');
        if (lb) {
            if (!btn.dataset.originLabel) btn.dataset.originLabel = lb.textContent;
            lb.textContent = label;
        }
        btn.classList.add('armed');
        if (armedTimer) clearTimeout(armedTimer);
        armedTimer = setTimeout(function () {
            armedTimer = null;
            disarm(btn);
        }, 2600);
        return false;
    }

    function disarm(btn) {
        if (!btn) return;
        btn.dataset.armed = '';
        btn.classList.remove('armed');
        var lb = btn.querySelector('.lb');
        if (lb && btn.dataset.originLabel) lb.textContent = btn.dataset.originLabel;
    }

    function doRecall(msg) {
        var partnerName = (typeof settings !== 'undefined' && settings.partnerName) ? settings.partnerName : '对方';
        var text = msg.sender === 'user' ? '你撤回了一条消息' : (partnerName + '撤回了一条消息');
        msg.type = 'system';
        msg.text = text;
        msg.recalled = true;
        msg.reactions = [];
        msg.favorited = false;
        msg.replyTo = null;
        delete msg.image;
        delete msg.voiceData;
        delete msg.voiceDur;
        delete msg.moneyKind;
        delete msg.moneyAmount;
        delete msg.moneyNote;
        delete msg.moneyTaken;
        delete msg.surveyQuestion;
        delete msg.surveyOptions;
        delete msg.surveyAnswer;
        delete msg.surveyPicked;
        delete msg.spotQuestion;
        delete msg.spotAnswers;
        delete msg.spotStatus;
        save();
        closeSheet();
        try { if (typeof renderMessages === 'function') renderMessages(true); } catch (e) {}
    }

    function doDelete(msg) {
        var list = msgList();
        for (var i = 0; i < list.length; i++) {
            if (String(list[i].id) === String(msg.id)) {
                list.splice(i, 1);
                break;
            }
        }
        save();
        closeSheet();
        try { if (typeof renderMessages === 'function') renderMessages(true); } catch (e) {}
        toast('已删除');
    }

    function copyText(text, cb) {
        var done = false;
        function fin(ok) { if (done) return; done = true; if (cb) cb(ok); }
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).then(function () { fin(true); }, function () { fallback(); });
                return;
            }
        } catch (e) {}
        fallback();

        function fallback() {
            try {
                var ta = document.createElement('textarea');
                ta.value = text;
                ta.setAttribute('readonly', '');
                ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
                document.body.appendChild(ta);
                ta.select();
                ta.setSelectionRange(0, ta.value.length);
                var ok = document.execCommand('copy');
                document.body.removeChild(ta);
                fin(!!ok);
            } catch (e) {
                fin(false);
            }
        }
    }

    /* ---------- 长按手势 ---------- */
    function clearPress() {
        if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
        pressHost = null;
        pressStart = null;
    }

    function onPointerDown(e) {
        if (sheetEl) return;
        if (e.isPrimary === false) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        var t = e.target;
        if (!t || !t.closest) return;
        if (t.closest('.lq-survey-opt, .lq-spot-inp, .lq-spot-again, button, a, input, textarea, select')) return;
        if (typeof isBatchFavoriteMode !== 'undefined' && isBatchFavoriteMode) return;
        var host = findHost(t);
        if (!host) return;
        clearPress();
        pressHost = host;
        pressStart = { x: e.clientX, y: e.clientY };
        pressTimer = setTimeout(function () {
            pressTimer = null;
            var h = pressHost;
            if (!h) return;
            pressHost = null;
            suppressUntil = Date.now() + 900;
            try { if (navigator.vibrate) navigator.vibrate(12); } catch (err) {}
            openSheet(h, pressStart ? pressStart.x : 0, pressStart ? pressStart.y : 0);
            pressStart = null;
        }, 440);
    }

    function onPointerMove(e) {
        if (!pressStart || !pressTimer) return;
        var dx = e.clientX - pressStart.x;
        var dy = e.clientY - pressStart.y;
        if (dx * dx + dy * dy > 64) clearPress();
    }

    function onPointerEnd() {
        if (pressTimer) clearPress();
    }

    function onContextMenu(e) {
        var t = e.target;
        if (!t || !t.closest) return;
        if (t.closest('input, textarea, select, .lq-ms-card')) return;
        var host = findHost(t);
        if (!host) return;
        if (typeof isBatchFavoriteMode !== 'undefined' && isBatchFavoriteMode) return;
        e.preventDefault();
        if (sheetEl) return;
        suppressUntil = Date.now() + 900;
        openSheet(host, e.clientX, e.clientY);
    }

    function onSuppressClick(e) {
        if (Date.now() > suppressUntil) return;
        var t = e.target;
        if (!t || !t.closest) return;
        if (!t.closest('#chat-container')) return;
        e.preventDefault();
        e.stopPropagation();
        suppressUntil = 0;
    }

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointermove', onPointerMove, true);
    document.addEventListener('pointerup', onPointerEnd, true);
    document.addEventListener('pointercancel', onPointerEnd, true);
    document.addEventListener('contextmenu', onContextMenu, true);
    document.addEventListener('click', onSuppressClick, true);

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && sheetEl) closeSheet();
    });

    document.addEventListener('scroll', function (e) {
        if (!sheetEl) return;
        /* 刚弹出时可能是上一次惯性/平滑滚动的尾巴，别把它自己关掉 */
        if (Date.now() - sheetAt < 650) return;
        var t = e.target;
        try {
            if (t === document || (t && t.closest && t.closest('#chat-container'))) closeSheet();
        } catch (err) {}
    }, true);

    window.addEventListener('resize', function () {
        if (sheetEl) closeSheet();
    });

    window.lqCloseMsgSheet = closeSheet;

    /* 一加载就把样式打上：隐形悬浮操作条不能挡住长按和点按 */
    try { ensureStyle(); } catch (e) {}
})();
