/* ============================================================
   v127 · 字卡库收藏（对方偷藏你说过的话）
   - 你说的话有小概率被 TA 悄悄记下来
   - 聊天里出现一行很轻的提示
   - 偷来的句子会参与 TA 之后的回复
   - 在「字卡库 → 收藏」里可以编辑 / 删除
   ============================================================ */
(function () {
    'use strict';

    function S() {
        try { return (typeof settings !== 'undefined' && settings) ? settings : null; }
        catch (e) { return null; }
    }

    function arr() {
        var s = S();
        if (!s) return [];
        if (!Array.isArray(s.stealLines)) s.stealLines = [];
        return s.stealLines;
    }

    function save() {
        try { if (typeof throttledSaveData === 'function') throttledSaveData(); } catch (e) {}
    }

    function esc(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function norm(t) {
        return String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
    }

    function eligible(t) {
        if (!t || t.length < 4 || t.length > 80) return false;
        if (/^(https?:\/\/|www\.)/i.test(t)) return false;
        if (/^\/[a-z]/i.test(t)) return false;
        if (/^\[[^\]]+\]$/.test(t)) return false;
        if (!/[\u4e00-\u9fa5A-Za-z0-9]/.test(t)) return false;
        return true;
    }

    function exists(t) {
        var list = arr();
        for (var i = 0; i < list.length; i++) {
            if (norm(list[i] && list[i].text) === t) return true;
        }
        try {
            if (typeof customReplies !== 'undefined' && Array.isArray(customReplies)) {
                for (var j = 0; j < customReplies.length; j++) {
                    if (norm(customReplies[j]) === t) return true;
                }
            }
        } catch (e) {}
        return false;
    }

    function coolMs() {
        var s = S();
        var min = s ? Number(s.stealLinesCooldownMin) : 20;
        if (!isFinite(min) || min < 0) min = 20;
        return min * 60000;
    }

    function lastAt() {
        var s = S();
        return (s && s.stealLinesMeta && Number(s.stealLinesMeta.lastAt)) || 0;
    }

    window.lqStolenList = function () {
        return arr();
    };

    window.lqStolenPool = function () {
        var out = [];
        arr().forEach(function (it) {
            if (!it) return;
            var t = norm(it.text);
            if (t) out.push(it);
        });
        return out;
    };

    function showHint(text, partnerName) {
        var shortText = text.length > 30 ? (text.slice(0, 30) + '…') : text;
        var html = '<span class="lq-steal-hint">'
            + '<span class="lq-steal-ic"><i class="fas fa-bookmark"></i></span>'
            + '<span class="lq-steal-tx"><b>' + esc(partnerName) + '</b> 悄悄收藏了你说的一句「<em>' + esc(shortText) + '</em>」'
            + '<i class="lq-steal-sub">已放进字卡库 · 收藏</i></span>'
            + '</span>';
        try {
            if (typeof addMessage === 'function') {
                addMessage({
                    id: Date.now() + Math.random(),
                    sender: 'system',
                    text: html,
                    timestamp: new Date(),
                    status: 'received',
                    type: 'system',
                    favorited: false,
                    note: null,
                    _lqNoSteal: true
                });
            }
        } catch (e) {}
    }

    function commitSteal(text, sourceId) {
        var s = S();
        if (!s) return null;
        if (exists(text)) return null;
        var list = arr();
        var entry = {
            id: 'st_' + Date.now() + '_' + Math.floor(Math.random() * 9999),
            text: text,
            at: Date.now(),
            sourceId: sourceId == null ? null : sourceId,
            usedCount: 0,
            lastUsedAt: 0
        };
        list.push(entry);
        if (list.length > 200) list.splice(0, list.length - 200);
        if (!s.stealLinesMeta) s.stealLinesMeta = { lastAt: 0 };
        s.stealLinesMeta.lastAt = Date.now();
        save();
        showHint(text, s.partnerName || '对方');
        return entry;
    }

    /* 用户发出文字消息后调用：先掷概率，再延迟一小会儿，像 TA 刚看完 */
    window.lqMaybeStealLine = function (msg) {
        try {
            if (!msg || msg.sender !== 'user' || msg.type !== 'normal' || msg.image) return;
            var s = S();
            if (!s || s.stealLinesEnabled === false) return;
            var text = norm(msg.text);
            if (!eligible(text)) return;
            var chance = Number(s.stealLinesChance);
            if (!isFinite(chance)) chance = 20;
            chance = Math.max(0, Math.min(100, chance));
            if (Math.random() * 100 >= chance) return;
            if (Date.now() - lastAt() < coolMs()) return;
            if (exists(text)) return;

            var sourceId = msg.id;
            var wait = 900 + Math.random() * 2200;
            setTimeout(function () {
                try {
                    var s2 = S();
                    if (!s2 || s2.stealLinesEnabled === false) return;
                    if (Date.now() - lastAt() < coolMs()) return;
                    if (exists(text)) return;
                    commitSteal(text, sourceId);
                } catch (e) {}
            }, wait);
        } catch (e) {}
    };

    /* 从设置页 / 其他入口直接打开「字卡库 → 收藏」 */
    window.lqOpenStolenLibrary = function () {
        try {
            window.__lqCardsState = {
                major: 'reply',
                sub: 'stolen',
                group: null,
                outerScroll: 0,
                listScroll: 0,
                annScroll: 0
            };
            if (window.lqOpenPage) window.lqOpenPage('cards');
        } catch (e) {}
    };

    /* 测试 / 手动触发：把一句话直接收进字卡收藏 */
    window.lqForceSteal = function (text, sourceId) {
        var t = norm(text);
        if (!t) return null;
        var s = S();
        if (!s) return null;
        if (!s.stealLinesMeta) s.stealLinesMeta = { lastAt: 0 };
        return commitSteal(t, sourceId);
    };
})();
