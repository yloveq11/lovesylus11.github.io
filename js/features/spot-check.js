/* v128 · 查岗
 * - 对方只在自己「回复回合」里按概率查岗，不做定时自动打扰
 * - 聊天里是一张紧凑卡片，可以文字回答，也可以拍照
 * - 对方可能不满意，让你重新解释，直到满意（最多几轮）
 * - 你也可以查对方，主页有查岗 App 看全部历史
 */
(function () {
    'use strict';

    var DEFAULT_QS = [
        '在干嘛呢，怎么不理我',
        '喝水了没',
        '今天有没有想我',
        '现在在忙什么',
        '吃饭了没有'
    ];

    var PARTNER_OK_LINES = [
        '好吧，那先信你。',
        '嗯，知道了。',
        '行，那你先忙。',
        '这还差不多。',
        '好，不打扰你了。'
    ];
    var PARTNER_BAD_LINES = [
        '这个回答有点敷衍，再说细一点。',
        '就这些？我不太信。',
        '不对吧，重新说。',
        '嗯……感觉你没说实话，再解释一下。'
    ];

    var ANSWER_POOL = {
        busy: ['刚在忙别的，手机没在手边。', '在赶一个东西，刚停下来。', '手头有点事，才看到消息。'],
        water: ['刚喝了一杯，你呢？', '喝了，杯子就放在旁边。', '还没，正要去倒。'],
        miss: ['想啊，一直在想你。', '想的，刚刚还翻到你的消息。', '当然想，不然我干嘛秒回。'],
        eat: ['刚吃完，还想着要不要叫你一起。', '吃过了，你呢？', '还没，一会儿去吃。'],
        sleep: ['还没睡，在等你消息。', '准备睡了，被你抓到了。', '刚躺下，还没睡着。'],
        default: ['刚在发呆，顺便想你了。', '在翻我们之前的聊天记录。', '没什么，就是在等你理我。', '刚忙完，正准备找你。']
    };

    var drafts = {};
    var lastTryAt = 0;
    var appFilter = 'all';

    function S() {
        try { return (typeof settings !== 'undefined' && settings) ? settings : null; } catch (e) { return null; }
    }
    function save() {
        try { if (typeof throttledSaveData === 'function') throttledSaveData(); } catch (e) {}
    }
    function rerender() {
        try { if (typeof renderMessages === 'function') renderMessages(); } catch (e) {}
    }
    function msgList() {
        try { return (typeof messages !== 'undefined' && Array.isArray(messages)) ? messages : []; } catch (e) { return []; }
    }
    function findMsg(id) {
        var arr = msgList();
        for (var i = 0; i < arr.length; i++) if (String(arr[i].id) === String(id)) return arr[i];
        return null;
    }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
    function partnerName() {
        var s = S();
        return (s && s.partnerName) ? String(s.partnerName) : 'TA';
    }
    function pad2(n) { return (n < 10 ? '0' : '') + n; }
    function fmtTime(t) {
        var d = new Date(t);
        if (isNaN(d.getTime())) return '';
        return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }
    function fmtDay(t) {
        var d = new Date(t);
        if (isNaN(d.getTime())) return '';
        return (d.getMonth() + 1) + '-' + d.getDate() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }
    function toast(t) {
        try {
            if (typeof window.loveqToast === 'function') { window.loveqToast(t); return; }
            if (typeof window.showNotification === 'function') { window.showNotification(t, 'info', 2200); return; }
        } catch (e) {}
    }
    function questions() {
        var s = S();
        var arr = (s && Array.isArray(s.spotQuestions)) ? s.spotQuestions : DEFAULT_QS;
        var out = [];
        for (var i = 0; i < arr.length; i++) {
            var q = String(arr[i] == null ? '' : arr[i]).trim();
            if (q) out.push(q);
        }
        return out.length ? out : DEFAULT_QS.slice();
    }

    function partnerLine(text) {
        try {
            if (typeof addMessage !== 'function') return;
            addMessage({
                id: Date.now() + Math.random(),
                sender: 'partner',
                text: String(text || ''),
                timestamp: new Date(),
                status: 'sent',
                type: 'normal',
                favorited: false,
                note: null,
                _lqNoSteal: true
            });
        } catch (e) {}
    }

    /* ---------------- 对方查我 ---------------- */

    function pickQuestion() {
        var qs = questions();
        var s = S();
        var last = '';
        try { last = String((s && s.spotMeta && s.spotMeta.lastQuestion) || ''); } catch (e) {}
        var avail = [];
        for (var i = 0; i < qs.length; i++) if (qs[i] !== last) avail.push(qs[i]);
        if (!avail.length) avail = qs;
        var q = pick(avail);
        try {
            if (s) {
                if (!s.spotMeta) s.spotMeta = {};
                s.spotMeta.lastQuestion = q;
            }
        } catch (e) {}
        return q;
    }

    window.lqSpotMaybePartnerAsk = function () {
        var s = S();
        if (!s || !s.spotEnabled) return;
        var now = Date.now();
        if (now - lastTryAt < 45000) return;
        lastTryAt = now;

        var arr = msgList();
        for (var i = arr.length - 1; i >= 0; i--) {
            var m = arr[i];
            if (m && m.type === 'lq-spot' && m.spotDir === 'in' &&
                (m.spotStatus === 'waiting' || m.spotStatus === 'judging' || m.spotStatus === 'retry')) return;
        }

        var gap = Number(s.spotIntervalMin);
        if (!isFinite(gap)) gap = 90;
        var lastAt = 0;
        try { lastAt = Number((s.spotMeta && s.spotMeta.lastPartnerAt) || 0); } catch (e) {}
        if (lastAt && now - lastAt < gap * 60000) return;

        var chance = Number(s.spotChance);
        if (!isFinite(chance)) chance = 22;
        chance = Math.max(0, Math.min(100, chance));
        if (chance <= 0) return;
        if (Math.random() * 100 >= chance) return;

        var q = pickQuestion();
        try {
            if (!s.spotMeta) s.spotMeta = {};
            s.spotMeta.lastPartnerAt = now;
        } catch (e) {}

        var id = 'sp' + now + Math.floor(Math.random() * 900);
        try {
            if (typeof addMessage !== 'function') return;
            addMessage({
                id: id,
                sender: 'partner',
                text: '[查岗] ' + q,
                timestamp: new Date(),
                status: 'sent',
                type: 'lq-spot',
                spotDir: 'in',
                spotQuestion: q,
                spotStatus: 'waiting',
                spotRound: 1,
                spotAnswers: [],
                _lqNoSteal: true
            });
        } catch (e) { return; }
        save();
    };

    /* ---------------- 我查对方 ---------------- */

    function answerFor(q) {
        var t = String(q || '');
        if (/喝水|喝|水/.test(t)) return pick(ANSWER_POOL.water);
        if (/吃|饭|饿/.test(t)) return pick(ANSWER_POOL.eat);
        if (/睡|困|休息/.test(t)) return pick(ANSWER_POOL.sleep);
        if (/想我|想不想|爱/.test(t)) return pick(ANSWER_POOL.miss);
        if (/忙|干嘛|干什么|做什么|在干|现在/.test(t)) return pick(ANSWER_POOL.busy);
        return pick(ANSWER_POOL.default);
    }

    function answerOut(msgId) {
        var msg = findMsg(msgId);
        if (!msg || msg.type !== 'lq-spot' || msg.spotStatus !== 'waiting') return;
        msg.spotAnswers = [{ text: answerFor(msg.spotQuestion), at: Date.now(), verdict: 'ok' }];
        msg.spotStatus = 'answered';
        msg.spotAnsweredAt = Date.now();
        rerender();
        save();
    }

    function sendOut(question) {
        var q = String(question || '').trim();
        if (!q) return;
        var now = Date.now();
        var id = 'sp' + now + Math.floor(Math.random() * 900);
        try {
            if (typeof addMessage !== 'function') return;
            addMessage({
                id: id,
                sender: 'user',
                text: '[查岗] ' + q,
                timestamp: new Date(),
                status: 'sent',
                type: 'lq-spot',
                spotDir: 'out',
                spotQuestion: q,
                spotStatus: 'waiting',
                spotRound: 1,
                spotAnswers: [],
                _lqNoSteal: true,
                favorited: false,
                note: null
            });
        } catch (e) { return; }
        save();
        setTimeout(function () { answerOut(id); }, 2400 + Math.random() * 2600);
    }

    /* ---------------- 答完判定 ---------------- */

    function judge(msgId) {
        var msg = findMsg(msgId);
        if (!msg || msg.spotStatus !== 'judging') return;
        var s = S();
        var round = Math.max(1, Number(msg.spotRound) || 1);
        var base = 30;
        if (s && isFinite(Number(s.spotDissatisfiedChance))) base = Number(s.spotDissatisfiedChance);
        var chance = base * Math.pow(0.55, round - 1);
        if (round >= 5) chance = 0;
        var bad = Math.random() * 100 < chance;
        var ans = (msg.spotAnswers && msg.spotAnswers.length) ? msg.spotAnswers[msg.spotAnswers.length - 1] : null;
        if (bad) {
            if (ans) ans.verdict = 'bad';
            msg.spotStatus = 'retry';
            msg.spotRound = round + 1;
            rerender();
            save();
            setTimeout(function () { partnerLine(pick(PARTNER_BAD_LINES)); }, 520);
        } else {
            if (ans) ans.verdict = 'ok';
            msg.spotStatus = 'satisfied';
            rerender();
            save();
            setTimeout(function () { partnerLine(pick(PARTNER_OK_LINES)); }, 520);
        }
    }

    function addAnswer(msgId, payload) {
        var msg = findMsg(msgId);
        if (!msg || msg.type !== 'lq-spot') return;
        if (msg.spotStatus === 'judging') return;
        if (!Array.isArray(msg.spotAnswers)) msg.spotAnswers = [];
        var rec = {
            text: String(payload.text || '').trim(),
            image: payload.image || '',
            at: Date.now(),
            verdict: 'pending'
        };
        if (!rec.text && !rec.image) return;
        msg.spotAnswers.push(rec);
        msg.spotStatus = 'judging';
        msg.spotAnsweredAt = Date.now();
        rerender();
        save();
        setTimeout(function () { judge(msgId); }, 1200 + Math.random() * 1400);
    }

    function sendTextAnswer(msgId) {
        var txt = String(drafts[msgId] || '').trim();
        try {
            var el = document.querySelector('.lq-spot[data-id="' + String(msgId).replace(/"/g, '') + '"] .lq-spot-text');
            if (el && typeof el.value === 'string' && el.value.trim()) txt = el.value.trim();
        } catch (e) {}
        if (!txt) { toast('先写一句再发'); return; }
        delete drafts[msgId];
        addAnswer(msgId, { text: txt });
    }

    function pickPhoto(msgId) {
        var inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = 'image/*';
        inp.setAttribute('capture', 'environment');
        inp.style.display = 'none';
        document.body.appendChild(inp);
        var done = function () { try { if (inp.parentNode) inp.parentNode.removeChild(inp); } catch (e) {} };
        inp.onchange = function () {
            var f = inp.files && inp.files[0];
            if (!f) { done(); return; }
            var fr = new FileReader();
            fr.onload = function () {
                var im = new Image();
                im.onload = function () {
                    try {
                        var maxW = 640;
                        var sc = Math.min(1, maxW / im.width);
                        var cv = document.createElement('canvas');
                        cv.width = Math.max(1, Math.round(im.width * sc));
                        cv.height = Math.max(1, Math.round(im.height * sc));
                        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
                        addAnswer(msgId, { image: cv.toDataURL('image/jpeg', 0.76) });
                    } catch (e) { toast('这张图处理不了，换一张'); }
                    done();
                };
                im.onerror = function () { toast('图片读不出来'); done(); };
                im.src = fr.result;
            };
            fr.onerror = function () { toast('图片读不出来'); done(); };
            fr.readAsDataURL(f);
        };
        inp.click();
    }

    /* ---------------- 聊天卡片 ---------------- */

    var CAM_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.4 8.6A2.2 2.2 0 0 1 5.6 6.4h1.8l1.3-1.9h6.6l1.3 1.9h1.8a2.2 2.2 0 0 1 2.2 2.2v8a2.2 2.2 0 0 1-2.2 2.2H5.6a2.2 2.2 0 0 1-2.2-2.2z"/><circle cx="12" cy="12.4" r="3.2"/></svg>';

    function answerLine(who, a) {
        var h = '<div class="lq-spot-ans' + (a.verdict === 'bad' ? ' is-bad' : '') + '">'
            + '<span class="lq-spot-who">' + esc(who) + '</span>';
        if (a.image) {
            h += '<span class="lq-spot-shot"><img src="' + a.image + '" alt=""></span>';
        }
        if (a.text) h += '<span class="lq-spot-tx">' + esc(a.text) + '</span>';
        if (a.verdict === 'bad') h += '<span class="lq-spot-vd bad">×</span>';
        else if (a.verdict === 'ok') h += '<span class="lq-spot-vd ok">✓</span>';
        h += '</div>';
        return h;
    }

    window.lqSpotRenderMessage = function (msg) {
        if (!msg || msg.type !== 'lq-spot') return null;
        var pn = partnerName();
        var status = msg.spotStatus || 'waiting';
        var answers = Array.isArray(msg.spotAnswers) ? msg.spotAnswers : [];
        var q = String(msg.spotQuestion || '在干嘛呢');
        var isOut = msg.spotDir === 'out';

        var el = document.createElement('div');
        el.className = 'lq-spot' + (isOut ? ' is-out' : '');
        el.dataset.id = msg.id;

        var h = '<div class="lq-spot-hd">'
            + '<span class="lq-spot-badge">查岗</span>'
            + '<b class="lq-spot-q">' + esc(q) + '</b>'
            + '<span class="lq-spot-t">' + fmtTime(msg.timestamp) + '</span>'
            + '</div>'
            + '<div class="lq-spot-from">' + (isOut ? ('你问 ' + esc(pn)) : (esc(pn) + ' 问你')) + '</div>';

        if (answers.length) {
            h += '<div class="lq-spot-ansbox">';
            for (var i = 0; i < answers.length; i++) {
                h += answerLine(isOut ? pn : '我', answers[i] || {});
            }
            h += '</div>';
        }

        if (isOut) {
            if (status === 'answered') {
                h += '<div class="lq-spot-foot ok"><i>✓</i> ' + esc(pn) + ' 回答了</div>'
                    + '<div class="lq-spot-againbox"><button type="button" class="lq-spot-again">再问一次</button></div>';
            } else {
                h += '<div class="lq-spot-foot wait"><i class="lq-spot-dots">···</i> 等 ' + esc(pn) + ' 回答…</div>';
            }
        } else if (status === 'satisfied') {
            h += '<div class="lq-spot-foot ok"><i>✓</i> ' + esc(pn) + ' 满意了</div>';
        } else if (status === 'judging') {
            h += '<div class="lq-spot-foot wait"><i class="lq-spot-dots">···</i> ' + esc(pn) + ' 正在看你的回答…</div>';
        } else {
            if (status === 'retry') {
                h += '<div class="lq-spot-retry">' + esc(pn) + ' 觉得不够认真，再解释一下</div>';
            }
            h += '<div class="lq-spot-inp">'
                + '<input type="text" class="lq-spot-text" maxlength="200" placeholder="说说你在干嘛…" value="' + esc(drafts[msg.id] || '') + '">'
                + '<button type="button" class="lq-spot-cam" aria-label="拍照回答">' + CAM_SVG + '</button>'
                + '<button type="button" class="lq-spot-send">发送</button>'
                + '</div>';
        }

        el.innerHTML = h;

        var inp = el.querySelector('.lq-spot-text');
        if (inp) {
            inp.addEventListener('input', function () { drafts[msg.id] = inp.value; });
            inp.addEventListener('keydown', function (e) {
                e.stopPropagation();
                if (e.key === 'Enter') { e.preventDefault(); sendTextAnswer(msg.id); }
            });
            inp.addEventListener('focus', function () {
                setTimeout(function () {
                    try { inp.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {}
                }, 280);
            });
        }
        var send = el.querySelector('.lq-spot-send');
        if (send) send.addEventListener('click', function (e) {
            e.stopPropagation();
            sendTextAnswer(msg.id);
        });
        var cam = el.querySelector('.lq-spot-cam');
        if (cam) cam.addEventListener('click', function (e) {
            e.stopPropagation();
            pickPhoto(msg.id);
        });
        var again = el.querySelector('.lq-spot-again');
        if (again) again.addEventListener('click', function (e) {
            e.stopPropagation();
            sendOut(String(msg.spotQuestion || ''));
        });

        return el;
    };

    /* ---------------- 发起查岗 / 问题库 ---------------- */

    function ensureMask(id) {
        var mask = document.getElementById(id);
        if (!mask) {
            mask = document.createElement('div');
            mask.id = id;
            mask.className = 'lq-spot-mask';
            document.body.appendChild(mask);
        }
        return mask;
    }

    window.lqSpotOpenCompose = function () {
        var qs = questions();
        var mask = ensureMask('lqSpotMask');
        var btns = '';
        for (var i = 0; i < qs.length; i++) {
            btns += '<button type="button" class="lq-spot-qbtn" data-q="' + esc(qs[i]) + '">' + esc(qs[i]) + '</button>';
        }
        mask.innerHTML = '<div class="lq-spot-sheet">'
            + '<h4>查一下 ' + esc(partnerName()) + '</h4>'
            + '<p class="lq-spot-hint">挑一句问，或者自己写。TA 会回答你。</p>'
            + '<div class="lq-spot-qs">' + btns + '</div>'
            + '<input type="text" id="lqSpotCustomQ" class="lq-spot-cq" maxlength="60" placeholder="自己写一句想问的…">'
            + '<div class="lq-spot-btns">'
            + '<button type="button" class="lq-spot-cancel">取消</button>'
            + '<button type="button" class="lq-spot-go">问 TA</button>'
            + '</div></div>';
        mask.classList.add('on');

        var close = function () { mask.classList.remove('on'); };
        mask.onclick = function (e) {
            if (e.target === mask) { close(); return; }
            var qb = e.target.closest('.lq-spot-qbtn');
            if (qb) {
                var q = qb.getAttribute('data-q') || '';
                close();
                setTimeout(function () { sendOut(q); }, 140);
                return;
            }
            if (e.target.closest('.lq-spot-cancel')) { close(); return; }
            if (e.target.closest('.lq-spot-go')) {
                var cq = document.getElementById('lqSpotCustomQ');
                var v = cq ? cq.value.trim() : '';
                if (!v) { toast('写一句要问的'); return; }
                close();
                setTimeout(function () { sendOut(v); }, 140);
            }
        };
    };

    window.lqSpotOpenQuestions = function () {
        var text = questions().join('\n');
        var mask = ensureMask('lqSpotQMask');
        mask.innerHTML = '<div class="lq-spot-sheet">'
            + '<h4>查岗问题库</h4>'
            + '<p class="lq-spot-hint">' + esc(partnerName()) + ' 查你的时候，会从这些句子里抽一句。一行一条，最多 40 句。</p>'
            + '<textarea id="lqSpotQsTa" class="lq-spot-ta" rows="7" placeholder="在干嘛呢&#10;喝水了没&#10;今天有没有想我"></textarea>'
            + '<div class="lq-spot-btns">'
            + '<button type="button" class="lq-spot-cancel">取消</button>'
            + '<button type="button" class="lq-spot-save">保存</button>'
            + '</div></div>';
        mask.classList.add('on');
        var ta = document.getElementById('lqSpotQsTa');
        if (ta) {
            ta.value = text;
            setTimeout(function () { try { ta.focus(); } catch (e) {} }, 200);
        }
        var close = function () { mask.classList.remove('on'); };
        mask.onclick = function (e) {
            if (e.target === mask) { close(); return; }
            if (e.target.closest('.lq-spot-cancel')) { close(); return; }
            if (e.target.closest('.lq-spot-save')) {
                var raw = ta ? ta.value : '';
                var lines = [];
                var parts = String(raw).split(/\n/);
                for (var i = 0; i < parts.length; i++) {
                    var t = parts[i].trim();
                    if (t) lines.push(t);
                }
                lines = lines.slice(0, 40);
                if (!lines.length) { toast('至少留一句'); return; }
                var s = S();
                if (s) {
                    s.spotQuestions = lines;
                    save();
                }
                close();
                toast('问题库已保存（' + lines.length + ' 句）');
                try { if (window.__lqSpotRefreshSettings) window.__lqSpotRefreshSettings(); } catch (e) {}
            }
        };
    };

    /* ---------------- 主页 App ---------------- */

    window.lqSpotRenderApp = function () {
        var body = document.getElementById('lqAvBody');
        if (!body) return;
        var arr = [];
        var all = msgList();
        for (var i = 0; i < all.length; i++) {
            if (all[i] && all[i].type === 'lq-spot') arr.push(all[i]);
        }
        arr.sort(function (a, b) {
            return new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime();
        });
        var inN = 0, outN = 0, roundSum = 0;
        for (var j = 0; j < arr.length; j++) {
            if (arr[j].spotDir === 'out') outN++; else inN++;
            roundSum += Math.max(1, Number(arr[j].spotRound) || 1);
        }
        var avgR = arr.length ? (Math.round(roundSum / arr.length * 10) / 10) : 0;
        var filtered = [];
        for (var k = 0; k < arr.length; k++) {
            if (appFilter === 'in' && arr[k].spotDir === 'out') continue;
            if (appFilter === 'out' && arr[k].spotDir !== 'out') continue;
            filtered.push(arr[k]);
        }
        var pn = esc(partnerName());
        var h = '<div class="lq-spot-app">';
        h += '<div class="lq-spot-stats">'
            + '<div class="lq-spot-stat"><b>' + arr.length + '</b><span>全部</span></div>'
            + '<div class="lq-spot-stat"><b>' + inN + '</b><span>' + pn + ' 查我</span></div>'
            + '<div class="lq-spot-stat"><b>' + outN + '</b><span>我查 ' + pn + '</span></div>'
            + '<div class="lq-spot-stat"><b>' + avgR + '</b><span>平均回合</span></div>'
            + '</div>';
        h += '<div class="lq-spot-seg">'
            + '<button type="button" data-f="all" class="' + (appFilter === 'all' ? 'on' : '') + '">全部</button>'
            + '<button type="button" data-f="in" class="' + (appFilter === 'in' ? 'on' : '') + '">' + pn + ' 查我</button>'
            + '<button type="button" data-f="out" class="' + (appFilter === 'out' ? 'on' : '') + '">我查 ' + pn + '</button>'
            + '</div>';
        if (!filtered.length) {
            h += '<div class="lq-spot-empty"><b>还没有查岗记录</b>'
                + '<span>点右上角「＋」，或者聊天输入栏的「+ → 查岗」，先查 ' + pn + ' 一次。</span></div>';
        } else {
            h += '<div class="lq-spot-hist">';
            for (var m2 = 0; m2 < filtered.length; m2++) {
                var it = filtered[m2];
                var st = it.spotStatus || 'waiting';
                var isDone = (st === 'satisfied' || st === 'answered');
                var label = isDone ? '已完成' : (st === 'judging' ? '正在答' : (st === 'retry' ? '重新解释' : '等待中'));
                var cls = isDone ? 'ok' : (st === 'retry' ? 'bad' : 'wait');
                var last = (it.spotAnswers && it.spotAnswers.length) ? it.spotAnswers[it.spotAnswers.length - 1] : null;
                var snip = last ? (last.text || '[照片]') : '—';
                if (snip.length > 30) snip = snip.slice(0, 30) + '…';
                h += '<div class="lq-spot-hrow">'
                    + '<div class="lq-spot-hrow-top">'
                    + '<span class="lq-spot-dir ' + (it.spotDir === 'out' ? 'out' : 'in') + '">' + (it.spotDir === 'out' ? ('我查 ' + pn) : (pn + ' 查我')) + '</span>'
                    + '<b>' + esc(it.spotQuestion || '') + '</b>'
                    + '<span class="lq-spot-hs ' + cls + '">' + label + '</span>'
                    + '</div>'
                    + '<div class="lq-spot-hrow-sub"><span class="sn">' + esc(snip) + '</span><span class="tm">' + fmtDay(it.timestamp) + '</span></div>'
                    + '</div>';
            }
            h += '</div>';
        }
        h += '</div>';
        body.innerHTML = h;
        var seg = body.querySelector('.lq-spot-seg');
        if (seg) seg.addEventListener('click', function (e) {
            var b = e.target.closest('button[data-f]');
            if (!b) return;
            appFilter = b.getAttribute('data-f') || 'all';
            window.lqSpotRenderApp();
        });
    };

    /* 测试 / 调试用 */
    window.lqSpotDebugAsk = function () {
        var s = S();
        if (s) {
            s.spotEnabled = true;
            s.spotChance = 100;
            if (!s.spotMeta) s.spotMeta = {};
            s.spotMeta.lastPartnerAt = 0;
        }
        lastTryAt = 0;
        window.lqSpotMaybePartnerAsk();
    };
})();
