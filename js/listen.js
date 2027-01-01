/* ============================================================
   一起听 v2
   - 网易云扫码登录 / 歌单 / VIP 播放（走本机 /api）
   - 一个人时不显示头像；TA 接受邀请后：左我、右 TA
   - 邀请弹窗：接受 / 拒绝 + 倒计时
   - 点唱片进入歌词页
   ============================================================ */
(function lqListenModule() {
    'use strict';

    var LSKEY = 'q2_listen_v1';
    var AKEY = 'q2_ncm_v1';
    var CHATKEY = 'q2_listen_chat_v1';
    var API_BASE = window.LQ_API_BASE || 'https://api.2leo.top';
    /* 主接口挂了以后的备用源：meting 只读歌单和歌，不能登录 */
    var METING_BASE = 'https://api.injahow.cn/meting/';

    var DEF = {
        auto: true,
        luck: 45,
        sec: 0,
        idx: 0,
        taName: 'TA',
        theme: 'light',
        bg: '',
        together: false,
        waiting: false,
        waitUntil: 0,
        togetherStart: 0,
        inviteSec: 30,
        veil: 48,
        floatSync: true,
        /* v130：播放模式 order / shuffle / heart */
        mode: 'order',
        /* v130：TA 切歌 / 推歌 */
        taAct: true,
        cutChance: 8,
        pushChance: 12,
        /* v131：歌曲点赞 */
        likes: {},
        likeChance: 35,
        taLikeAt: 0,
        songs: [
            { n: '情非得已 (童声版)', a: '群星', id: '33894312', pic: '' }
        ]
    };

    function readJSON(key, fallback) {
        try {
            var raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch (e) { return fallback; }
    }
    function byId(id) { return document.getElementById(id); }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function fmt(s) {
        s = Math.max(0, Math.floor(Number(s) || 0));
        var m = Math.floor(s / 60), ss = s % 60;
        return (m < 10 ? '0' : '') + m + ':' + (ss < 10 ? '0' : '') + ss;
    }
    function hoursTxt(sec) {
        sec = Math.max(0, Math.floor(Number(sec) || 0));
        var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
        if (h > 0) return h + ' 小时 ' + m + ' 分 ' + s + ' 秒';
        if (m > 0) return m + ' 分 ' + s + ' 秒';
        return s + ' 秒';
    }
    function toast(msg) {
        try {
            if (typeof window.loveqToast === 'function') window.loveqToast(msg);
            else if (typeof loveqToast === 'function') loveqToast(msg);
        } catch (e) {}
    }

    var LS = readJSON(LSKEY, {});
    if (!LS || typeof LS !== 'object') LS = {};
    for (var dk in DEF) { if (!(dk in LS)) LS[dk] = DEF[dk]; }
    /* v129：悬浮器同步默认打开，老用户只迁移一次 */
    try {
        if (!localStorage.getItem('lqFloatSyncDefaultV129')) {
            LS.floatSync = true;
            localStorage.setItem('lqFloatSyncDefaultV129', '1');
            localStorage.setItem(LSKEY, JSON.stringify(LS));
        }
    } catch (e) {}
    if (!Array.isArray(LS.songs) || !LS.songs.length) LS.songs = DEF.songs.slice();
    if (LS.inviteSec !== 60) LS.inviteSec = 30;
    if (!isFinite(Number(LS.veil))) LS.veil = DEF.veil;
    LS.veil = Math.max(0, Math.min(100, Math.round(Number(LS.veil))));
    /* v130：旧数据没有 mode，统一补成顺序播放 */
    if (LS.mode !== 'shuffle' && LS.mode !== 'heart') LS.mode = 'order';
    if (typeof LS.taAct !== 'boolean') LS.taAct = true;
    LS.cutChance = Math.max(0, Math.min(100, Math.round(Number(LS.cutChance) || 0)));
    LS.pushChance = Math.max(0, Math.min(100, Math.round(Number(LS.pushChance) || 0)));
    /* v131：点赞 */
    if (!LS.likes || typeof LS.likes !== 'object' || Array.isArray(LS.likes)) LS.likes = {};
    LS.likeChance = Math.max(0, Math.min(100, Math.round(Number(LS.likeChance) || 0)));

    var ACCT = readJSON(AKEY, null);
    if (!ACCT || typeof ACCT !== 'object') ACCT = {};
    if (typeof ACCT.cookie !== 'string') ACCT.cookie = '';
    if (!Array.isArray(ACCT.playlists)) ACCT.playlists = [];

    /* v128：把「同步悬浮音乐器」的开关状态写给桌面悬浮播放器 */
    var __lastSongSig = '';
    function songSig() {
        try {
            return (LS.songs || []).map(function (s) { return (s && (s.id || s.url)) || ''; }).join('|');
        } catch (e) { return ''; }
    }
    function syncFloatFlag() {
        try { localStorage.setItem('lqFloatSyncListen', LS.floatSync ? '1' : '0'); } catch (e) {}
    }
    function pushFloatSync() {
        syncFloatFlag();
        try { window.dispatchEvent(new CustomEvent('lq-float-sync')); } catch (e) {}
    }
    __lastSongSig = songSig();
    syncFloatFlag();

    function save() {
        try { localStorage.setItem(LSKEY, JSON.stringify(LS)); } catch (e) {}
        var sig = songSig();
        if (sig !== __lastSongSig) {
            __lastSongSig = sig;
            if (LS.floatSync) pushFloatSync();
        }
    }
    function saveAcct() {
        try { localStorage.setItem(AKEY, JSON.stringify(ACCT)); } catch (e) {}
    }

    /* ---------------- DOM ---------------- */
    var elL = byId('lqListen');
    if (!elL) return;

    var elTopSub = byId('lqLsTopSub');
    var elName = byId('lqLsName');
    var elArtist = byId('lqLsArtist');
    var elTip = byId('lqLsTip');
    var elDisc = byId('lqLsDisc');
    var elCover = byId('lqLsCover');
    var elFill = byId('lqLsFill');
    var elDot = byId('lqLsDot');
    var elCur = byId('lqLsCur');
    var elDur = byId('lqLsDur');
    var elPlayIco = byId('lqLsPlayIco');
    var elLive = byId('lqLsLive');
    var elLiveTxt = byId('lqLsLiveTxt');
    var elDuo = byId('lqLsDuo');
    var elAvMe = byId('lqLsAvMe');
    var elAvTa = byId('lqLsAvTa');
    var elMeLabel = byId('lqLsMeLabel');
    var elTaLabel = byId('lqLsTaLabel');
    var elPending = byId('lqLsPending');
    var elPendingTxt = byId('lqLsPendingTxt');
    var elInvite = byId('lqLsInvite');
    var elFoot = byId('lqLsFoot');
    var elEndConfirm = byId('lqLsEndConfirm');
    var elDrawer = byId('lqLsDrawer');
    var elDBody = byId('lqLsDBody');
    var elDTitle = byId('lqLsDTitle');
    var elInv = byId('lqLsInv');
    var elInvAv = byId('lqLsInvAv');
    var elInvName = byId('lqLsInvName');
    var elInvTime = byId('lqLsInvTime');
    var elInvBar = byId('lqLsInvBar');
    var elModeBox = byId('lqLsModeBox');
    var elLike = byId('lqLsLike');
    var elLikeTxt = byId('lqLsLikeTxt');
    var elLikeTa = byId('lqLsLikeTa');

    var elLyr = byId('lqLsLyric');
    var elLyrBody = byId('lqLsLyrBody');
    var elLyrTitle = byId('lqLsLyrTitle');
    var elLyrSub = byId('lqLsLyrSub');
    var elLyrCover = byId('lqLsLyrCover');
    var elLyrSong = byId('lqLsLyrSong');
    var elLyrArtist = byId('lqLsLyrArtist');
    var elLyrPlay = byId('lqLsLyrPlay');
    var elLyrPlayIco = byId('lqLsLyrPlayIco');
    var elLyrFill = byId('lqLsLyrFill');
    var elLyrCur = byId('lqLsLyrCur');
    var elLyrDur = byId('lqLsLyrDur');

    /* ---------------- 基础状态 ---------------- */
    var audio = new Audio();
    audio.preload = 'none';
    var playing = false;
    var silentMode = false;
    var cur = 0, dur = 0;
    var loadSeq = 0;
    var failedUrl = {};
    var timers = { prog: null, sec: null, wait: null, decide: null, inv: null, lyric: null };
    var drawerMode = '';
    var searchSongs = [];
    var plLoading = false;
    var plFetching = null;
    var lastSearchAt = 0;

    function song() {
        return LS.songs[LS.idx] || LS.songs[0] || { n: '还没开始', a: '', id: '' };
    }

    /* v131：点赞 —— 按歌曲存，我和 TA 各一颗心，只记「喜欢过」这个事实 */
    function likeKey(s) {
        s = s || {};
        var k = String(s.id || '').trim();
        if (k) return 'id:' + k;
        var n = String(s.n || '').trim();
        return n ? ('nm:' + n + '|' + String(s.a || '').trim()) : '';
    }
    function likeMap() {
        if (!LS.likes || typeof LS.likes !== 'object' || Array.isArray(LS.likes)) LS.likes = {};
        return LS.likes;
    }
    function likeOf(s) {
        var k = likeKey(s);
        var v = k ? likeMap()[k] : null;
        return (v && typeof v === 'object') ? v : {};
    }
    function setLike(s, who, on) {
        var k = likeKey(s);
        if (!k) return;
        var m = likeMap();
        var v = m[k];
        if (!v || typeof v !== 'object') v = m[k] = {};
        if (on) v[who] = Date.now(); else delete v[who];
        if (s && s.n) v.n = s.n;
        if (s && s.a) v.a = s.a;
        v.at = Date.now();
        if (!v.me && !v.ta) {
            delete m[k];
        } else {
            /* 只留最近 300 条，别把本地存撑爆 */
            var ks = Object.keys(m);
            if (ks.length > 300) {
                ks.sort(function (a, b) { return (Number(m[b].at) || 0) - (Number(m[a].at) || 0); });
                for (var i = 300; i < ks.length; i++) delete m[ks[i]];
            }
        }
        save();
    }
    function taLikedSongs(limit) {
        var m = likeMap(), out = [];
        for (var k in m) {
            if (!Object.prototype.hasOwnProperty.call(m, k)) continue;
            var v = m[k];
            if (v && typeof v === 'object' && v.ta) out.push({ k: k, n: v.n || '未命名', a: v.a || '', at: Number(v.at) || 0 });
        }
        out.sort(function (a, b) { return b.at - a.at; });
        return out.slice(0, limit || 8);
    }
    function paintLike() {
        if (!elLike) return;
        var s = song() || {};
        var v = likeOf(s);
        var mine = !!v.me, theirs = !!v.ta;
        elLike.classList.toggle('on', mine);
        var label = mine ? '已喜欢' : '喜欢';
        if (elLikeTxt && elLikeTxt.textContent !== label) elLikeTxt.textContent = label;
        if (elLikeTa) {
            var nm = esc(partnerName());
            var html = theirs
                ? (mine ? '♥ 你们都喜欢这首' : ('♥ <b>' + nm + '</b> 也喜欢这首'))
                : '';
            if (elLikeTa.innerHTML !== html) elLikeTa.innerHTML = html;
        }
    }
    if (elLike) elLike.addEventListener('click', function () {
        var s = song();
        if (!s) return;
        var on = !likeOf(s).me;
        setLike(s, 'me', on);
        paintLike();
        toast(on ? ('已喜欢《' + (s.n || '这首') + '》，记下来了') : '取消喜欢了');
    });
    function partnerName() {
        var el = byId('partner-name');
        var n = el ? String(el.textContent || '').trim() : '';
        if (n) return n;
        return LS.taName || 'TA';
    }
    function myName() {
        var el = byId('my-name');
        var n = el ? String(el.textContent || '').trim() : '';
        return n || '我';
    }
    function avatarOf(which) {
        var img = document.querySelector(which === 'me' ? '#my-avatar img' : '#partner-avatar img');
        return img && img.getAttribute('src') ? img.getAttribute('src') : '';
    }

    /* ---------------- 外观 ---------------- */
    function applyLook() {
        var t = (LS.theme === 'dark') ? 'dark' : 'light';
        elL.setAttribute('data-lst', t);
        if (LS.bg) {
            elL.style.backgroundImage = 'url("' + LS.bg + '")';
            elL.classList.add('has-bg');
        } else {
            elL.style.backgroundImage = '';
            elL.classList.remove('has-bg');
        }
        elL.style.setProperty('--lq-ls-veil', String(Math.max(0, Math.min(100, Number(LS.veil))) / 100));
        if (elDrawer) elDrawer.setAttribute('data-lst', t);
    }

    /* ---------------- 头像 / 状态 ---------------- */
    function paintAvatar(el, src, fallbackText) {
        if (!el) return;
        if (src) {
            el.style.backgroundImage = 'url("' + src + '")';
            el.textContent = '';
            el.classList.add('has-img');
        } else {
            el.style.backgroundImage = '';
            el.textContent = String(fallbackText || '?').slice(0, 1);
            el.classList.remove('has-img');
        }
    }
    function paintAvatars() {
        paintAvatar(elAvMe, avatarOf('me'), myName());
        paintAvatar(elAvTa, avatarOf('ta'), partnerName());
        if (elMeLabel) elMeLabel.textContent = myName();
        if (elTaLabel) elTaLabel.textContent = partnerName();
        paintAvatar(elInvAv, avatarOf('ta'), partnerName());
        if (elInvName) elInvName.textContent = partnerName();
        if (elLiveTxt) elLiveTxt.textContent = '和 ' + partnerName() + ' 正在一起听';
    }

    function waitLeft() {
        return Math.max(0, Math.ceil(((LS.waitUntil || 0) - Date.now()) / 1000));
    }

    function paintState() {
        var together = !!LS.together;
        var waiting = !!LS.waiting && !together;
        var name = partnerName();

        elL.classList.toggle('together', together);
        elL.classList.toggle('waiting', waiting);
        if (elLive) elLive.classList.toggle('on', together);
        if (elDuo) elDuo.classList.toggle('on', together);
        if (elPending) elPending.classList.toggle('on', waiting);

        if (elTopSub) {
            elTopSub.textContent = together
                ? ('和 ' + name + ' 正在一起听')
                : (waiting ? ('正在等 ' + name + ' 回应') : '一个人听会儿歌');
        }
        if (elTip) {
            elTip.textContent = together ? ('你们在一起听了 ' + hoursTxt(LS.sec || 0)) : '';
            elTip.style.display = together ? '' : 'none';
        }
        if (elPendingTxt) {
            elPendingTxt.textContent = waiting
                ? ('等待 ' + name + ' 接受邀请 · ' + waitLeft() + ' 秒')
                : '';
        }
        if (elInvite) {
            elInvite.classList.toggle('is-together', together);
            elInvite.classList.toggle('is-waiting', waiting);
            elInvite.textContent = together
                ? ('正在和 ' + name + ' 一起听 · 点此结束')
                : (waiting ? ('等待 ' + name + ' 接受 · ' + waitLeft() + ' 秒') : ('邀请 ' + name + ' 一起听'));
        }
    }

    function paintSong() {
        var s = song() || {};
        if (elName) elName.textContent = s.n || '还没开始';
        if (elArtist) elArtist.textContent = s.a || '网易云音乐';
        if (elCover) {
            if (s.pic) {
                elCover.textContent = '';
                elCover.style.backgroundImage = 'url("' + s.pic + '")';
            } else {
                elCover.style.backgroundImage = '';
                elCover.textContent = '♪';
            }
        }
        if (elDur) elDur.textContent = dur ? fmt(dur) : (s.dt ? fmt(Math.round(s.dt / 1000)) : '--:--');
        if (elInvName) elInvName.textContent = partnerName();
        paintLike();

        if (elLyrTitle) elLyrTitle.textContent = s.n || '还没开始';
        if (elLyrSub) elLyrSub.textContent = s.a || '网易云音乐';
        if (elLyrSong) elLyrSong.textContent = s.n || '还没开始';
        if (elLyrArtist) elLyrArtist.textContent = s.a || '网易云音乐';
        if (elLyrCover) {
            elLyrCover.textContent = s.pic ? '' : '♪';
            elLyrCover.style.backgroundImage = s.pic ? 'url("' + s.pic + '")' : '';
        }
        if (elLyrDur) elLyrDur.textContent = dur ? fmt(dur) : (s.dt ? fmt(Math.round(s.dt / 1000)) : '--:--');

        if (lyricsOpen) {
            updateLyricHead();
            loadLyrics();
        }
        updateMediaSession();
        if (elDrawer && elDrawer.classList.contains('on') && drawerMode === 'list') {
            renderSongList();
        }
    }

    function updateMediaSession() {
        if (!('mediaSession' in navigator)) return;
        try {
            var s = song() || {};
            navigator.mediaSession.metadata = new MediaMetadata({
                title: s.n || '一起听',
                artist: s.a || '网易云音乐',
                album: '一起听',
                artwork: s.pic ? [{ src: s.pic, sizes: '300x300' }] : []
            });
        } catch (e) {}
    }

    /* ---------------- 进度 / 播放 ---------------- */
    function setBar(pct) {
        pct = Math.max(0, Math.min(100, pct || 0));
        if (elFill) elFill.style.width = pct + '%';
        if (elDot) elDot.style.left = pct + '%';
    }
    function setPlayIcon(on) {
        var html = on
            ? '<rect x="7" y="5" width="3.6" height="14" rx="1.4" fill="currentColor" stroke="none"/><rect x="13.4" y="5" width="3.6" height="14" rx="1.4" fill="currentColor" stroke="none"/>'
            : '<path d="M8 4.5l11 7.5-11 7.5z" fill="currentColor" stroke="none"/>';
        if (elPlayIco) elPlayIco.innerHTML = html;
        if (elLyrPlayIco) elLyrPlayIco.innerHTML = html;
    }
    function stopTick() {
        if (timers.prog) { clearInterval(timers.prog); timers.prog = null; }
    }
    function startSilentTick() {
        stopTick();
        if (!dur) dur = 210;
        timers.prog = setInterval(function () {
            if (!playing) return;
            cur += 1;
            if (cur >= dur) { cur = 0; next(true); return; }
            setBar(cur / dur * 100);
            if (elCur) elCur.textContent = fmt(cur);
        }, 1000);
    }

    function proxyAudio(u) {
        if (!u) return '';
        // 现在直连公共接口，音频地址直接给播放器（网易云 CDN 支持 https）
        return String(u).replace(/^http:\/\//i, 'https://');
    }

    function fetchMeta(s) {
        if (!s || !s.id) return Promise.resolve();
        if (s.__metaAt && Date.now() - s.__metaAt < 3600000) return Promise.resolve();
        return api('song/detail?ids=' + encodeURIComponent(s.id)).then(function (j) {
            var d = j && j.songs && j.songs[0];
            if (!d) return;
            s.n = d.name || s.n;
            var ar = d.ar || d.artists || [];
            if (ar.length) s.a = ar.map(function (x) { return x.name; }).join(' / ');
            if (d.al && d.al.picUrl) s.pic = d.al.picUrl;
            if (d.dt) s.dt = d.dt;
            if (typeof d.fee !== 'undefined') s.fee = d.fee;
            s.__metaAt = Date.now();
            save();
            paintSong();
        }).catch(function () {});
    }

    function metingUrl(id) {
        return METING_BASE + '?server=netease&type=url&id=' + encodeURIComponent(id);
    }
    function probeMeting(id) {
        return fetch(metingUrl(id), { method: 'HEAD', cache: 'no-store' }).then(function (r) {
            var ct = String((r.headers && r.headers.get && r.headers.get('content-type')) || '');
            return (r.ok && ct.indexOf('audio') >= 0) ? metingUrl(id) : '';
        }).catch(function () { return ''; });
    }
    function resolveSongUrl(s) {
        if (!s) return Promise.resolve('');
        /* v129：官方外链会重定向到 http，被浏览器拦截并弹安全提示，直接弃用 */
        if (s.url && /music\.163\.com\/song\/media\/outer/i.test(s.url)) { s.url = ''; s.urlAt = 0; }
        if (s.url && s.urlAt && Date.now() - s.urlAt < 8 * 60 * 1000) return Promise.resolve(s.url);
        if (s.url && !s.urlAt) return Promise.resolve(s.url);
        if (!s.id) return Promise.resolve(s.url || '');
        var old = s.url || '';

        function take(u) {
            if (!u) return '';
            u = String(u).replace(/^http:\/\//i, 'https://');
            s.url = u;
            s.urlAt = Date.now();
            save();
            return u;
        }
        return api('song/url/v1?id=' + encodeURIComponent(s.id) + '&level=exhigh').then(function (j) {
            var d = j && j.data && j.data[0];
            if (j && j.code === 200 && d && d.url) {
                s.br = d.br || 0;
                s.size = d.size || 0;
                return take(d.url);
            }
            return '';
        }).catch(function () { return ''; }).then(function (u) {
            if (u) return u;
            return api('song/url?id=' + encodeURIComponent(s.id) + '&br=320000').then(function (j2) {
                var d2 = j2 && j2.data && j2.data[0];
                if (j2 && j2.code === 200 && d2 && d2.url) {
                    s.br = d2.br || 0;
                    s.size = d2.size || 0;
                    return take(d2.url);
                }
                return '';
            }).catch(function () { return ''; });
        }).then(function (u) {
            if (u) return u;
            /* 主接口两路都失败：用备用源试一次；再失败就返回空，让页面提示，不再塞会弹安全面板的外链 */
            return probeMeting(s.id).then(function (mu) { return take(mu); });
        });
    }

    function load(autoplay) {
        var s = song();
        if (!s) return;
        var seq = ++loadSeq;
        cur = 0; silentMode = false;
        dur = s.dt ? Math.round(s.dt / 1000) : 0;
        setBar(0);
        if (elCur) elCur.textContent = '00:00';
        if (elDur) elDur.textContent = dur ? fmt(dur) : '--:--';
        stopTick();
        try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (e) {}
        if (elDisc) elDisc.classList.add('loading');
        paintSong();
        if (!s.id) {
            if (elDisc) elDisc.classList.remove('loading');
            return;
        }
        if (!s.pic || !s.dt) {
            fetchMeta(s).then(function () {
                if (seq === loadSeq) paintSong();
            });
        }
        resolveSongUrl(s).then(function (url) {
            if (seq !== loadSeq) return;
            if (elDisc) elDisc.classList.remove('loading');
            if (url) {
                audio.src = proxyAudio(url);
                audio.load();
                if (autoplay || playing) play();
            } else {
                silentMode = true;
                if (autoplay || playing) play();
                toast('《' + (s.n || '这首歌') + '》暂时拿不到播放地址，可能是 VIP 或版权限制');
            }
            paintSong();
        });
    }

    function play() {
        playing = true;
        if (elDisc) elDisc.classList.add('spinning');
        setPlayIcon(true);
        if (audio.src) {
            silentMode = false;
            stopTick();
            var p = audio.play();
            if (p && p.catch) p.catch(function () { fallbackSilent(); });
        } else {
            if (!dur) dur = song().dt ? Math.round(song().dt / 1000) : 210;
            startSilentTick();
        }
        if (elTip && LS.together) elTip.textContent = '你们在一起听了 ' + hoursTxt(LS.sec || 0);
    }
    function pause() {
        playing = false;
        if (elDisc) elDisc.classList.remove('spinning');
        setPlayIcon(false);
        try { audio.pause(); } catch (e) {}
        stopTick();
    }
    function fallbackSilent() {
        silentMode = true;
        if (!dur) dur = song().dt ? Math.round(song().dt / 1000) : 210;
        startSilentTick();
    }

    audio.addEventListener('loadedmetadata', function () {
        if (isFinite(audio.duration) && audio.duration > 1) {
            dur = audio.duration;
            silentMode = false;
            stopTick();
            if (elDur) elDur.textContent = fmt(dur);
            if (elLyrDur) elLyrDur.textContent = fmt(dur);
        }
    });
    audio.addEventListener('timeupdate', function () {
        if (silentMode) return;
        cur = audio.currentTime || 0;
        if (dur) setBar(cur / dur * 100);
        if (elCur) elCur.textContent = fmt(cur);
    });
    audio.addEventListener('ended', function () { next(true); });
    audio.addEventListener('error', function () {
        var s = song();
        if (s && s.id && !failedUrl[s.id]) {
            failedUrl[s.id] = 1;
            s.url = '';
            s.urlAt = 0;
            save();
            load(playing);
            return;
        }
        fallbackSilent();
    });

    function playIdx(i, auto) {
        if (!LS.songs.length) return;
        LS.idx = ((i % LS.songs.length) + LS.songs.length) % LS.songs.length;
        var s = LS.songs[LS.idx];
        if (s) s.lastPlay = Date.now();
        save();
        load(true);
        paintSong();
        renderSongList();
    }
    /* v130：按模式挑下一首：顺序 / 随机 / 心动（优先很久没听的） */
    function pickNextIdx() {
        var n = LS.songs.length;
        if (n < 2) return LS.idx;
        var mode = LS.mode || 'order';
        if (mode === 'order') return (LS.idx + 1) % n;
        if (mode === 'heart') {
            var pool = [];
            for (var i = 0; i < n; i++) { if (i !== LS.idx) pool.push(i); }
            pool.sort(function (a, b) {
                return (Number(LS.songs[a].lastPlay) || 0) - (Number(LS.songs[b].lastPlay) || 0);
            });
            var half = Math.max(1, Math.ceil(pool.length / 2));
            return pool[Math.floor(Math.random() * half)];
        }
        var j = LS.idx;
        while (j === LS.idx) j = Math.floor(Math.random() * n);
        return j;
    }
    function next(auto) { playIdx(pickNextIdx(), auto); }
    function prev() { playIdx(LS.idx - 1); }

    /* v130：只要在一起听且正在播放就一直累计，退出一起听界面也不停 */
    var _secLastAt = 0;
    timers.sec = setInterval(function () {
        if (!LS.together || !playing) { _secLastAt = 0; return; }
        var now = Date.now();
        if (!_secLastAt) _secLastAt = now;
        var dt = now - _secLastAt;
        if (dt < 400) return;
        _secLastAt = now;
        /* 后台被节流时按真实时间补，单次最多补 10 秒，防止长时间冻结后暴加 */
        LS.sec = (LS.sec || 0) + Math.max(1, Math.min(10, Math.round(dt / 1000)));
        if (LS.sec % 10 === 0) save();
        if (elTip) elTip.textContent = '你们在一起听了 ' + hoursTxt(LS.sec);
    }, 1000);

    /* ---------------- 打开 / 关闭 ---------------- */
    function openListen() {
        elL.classList.add('on');
        elL.setAttribute('aria-hidden', 'false');
        applyLook();
        paintAvatars();
        paintState();
        paintSong();
        if (LS.idx >= LS.songs.length) LS.idx = 0;
        if (!playing) load(false);
    }
    function closeListen() {
        elL.classList.remove('on');
        elL.setAttribute('aria-hidden', 'true');
        closeDrawer();
        closeLyrics();
        closeChat();
        closeModeBox();
    }
    window.lqOpenListen = openListen;
    window.lqCloseListen = closeListen;

    /* v129：给桌面「悬浮音乐器」提供歌单（只给 ID，悬浮器不再自己拉会失败的外链） */
    window.lqListenPlaylistForPlayer = function () {
        var out = [];
        (LS.songs || []).forEach(function (s) {
            if (!s || (!s.id && !s.url)) return;
            var u = (s.url && /^https:\/\//i.test(s.url)) ? s.url : '';
            out.push({
                title: s.n || '未命名歌曲',
                sub: s.a || '一起听',
                url: u,
                pic: s.pic || '',
                listenId: s.id ? String(s.id) : ''
            });
        });
        return out;
    };
    window.lqListenGetSongUrl = function (id) {
        var hit = null;
        (LS.songs || []).forEach(function (x) { if (x && String(x.id) === String(id)) hit = x; });
        if (!hit) return Promise.resolve('');
        return resolveSongUrl(hit).then(function (u) { return u ? proxyAudio(u) : ''; });
    };

    /* v129：悬浮器镜像一起听的播放状态，两边不再各放各的 */
    window.lqListenMirror = {
        state: function () {
            var s = song() || null;
            return {
                playing: !!playing,
                silent: !!silentMode,
                cur: Number(cur) || 0,
                dur: Number(dur) || 0,
                idx: LS.idx | 0,
                count: (LS.songs || []).length,
                together: !!LS.together,
                song: s ? { title: s.n || '未命名歌曲', sub: s.a || '一起听', pic: s.pic || '' } : null
            };
        },
        toggle: function () {
            if (playing) { pause(); }
            else if (!audio.src && !silentMode) { load(true); }
            else { play(); }
        },
        next: function () { next(false); },
        prev: function () { prev(); },
        playIndex: function (i) { playIdx(Number(i) || 0, true); },
        seek: function (ratio) {
            var r = Math.max(0, Math.min(1, Number(ratio) || 0));
            if (silentMode || !dur) {
                cur = r * (dur || 210);
                setBar(r * 100);
                if (elCur) elCur.textContent = fmt(cur);
            } else {
                try { audio.currentTime = r * (audio.duration || dur || 0); } catch (e) {}
            }
        },
        open: function () { openListen(); }
    };

    /* ---------------- 一起听状态 ---------------- */
    function stopWaitTimer() {
        if (timers.wait) { clearInterval(timers.wait); timers.wait = null; }
        if (timers.decide) { clearTimeout(timers.decide); timers.decide = null; }
    }
    function startWaitTimer() {
        stopWaitTimer();
        if (!LS.waiting) return;
        paintState();
        timers.wait = setInterval(function () {
            if (!LS.waiting) { stopWaitTimer(); return; }
            if (waitLeft() <= 0) {
                LS.waiting = false;
                LS.waitUntil = 0;
                save();
                stopWaitTimer();
                paintState();
                toast(partnerName() + ' 没有回应，邀请过期了');
                return;
            }
            paintState();
        }, 500);
    }
    function acceptTogether(byMe) {
        var wasTogether = !!LS.together;
        LS.waiting = false;
        LS.waitUntil = 0;
        LS.together = true;
        if (!LS.togetherStart) LS.togetherStart = Date.now();
        save();
        stopWaitTimer();
        hideInvite();
        hideEndConfirm();
        paintState();
        paintAvatars();
        if (!elL.classList.contains('on')) openListen();
        if (!playing) playIdx(LS.idx, true);
        if (!wasTogether) {
            toast(byMe
                ? (partnerName() + ' 接受了邀请，你们正在一起听')
                : (partnerName() + ' 和你一起听歌了'));
        }
    }
    function endTogether(silent) {
        LS.together = false;
        LS.togetherStart = 0;
        LS.waiting = false;
        LS.waitUntil = 0;
        save();
        stopWaitTimer();
        hideEndConfirm();
        paintState();
        if (!silent) toast('已结束一起听，你还可以自己听');
    }
    function offerInvite() {
        if (LS.together) { showEndConfirm(); return; }
        if (LS.waiting) {
            LS.waiting = false;
            LS.waitUntil = 0;
            save();
            stopWaitTimer();
            paintState();
            toast('已取消邀请');
            return;
        }
        LS.waiting = true;
        LS.waitUntil = Date.now() + 30000;
        save();
        paintState();
        startWaitTimer();
        clearTimeout(timers.decide);
        timers.decide = setTimeout(function () {
            timers.decide = null;
            if (!LS.waiting) return;
            if (Math.random() < 0.85) {
                acceptTogether(true);
            } else {
                LS.waiting = false;
                LS.waitUntil = 0;
                save();
                stopWaitTimer();
                paintState();
                toast(partnerName() + ' 现在没空，晚点再试试');
            }
        }, 3000 + Math.random() * 4000);
    }
    function showEndConfirm() {
        if (!elEndConfirm) return;
        elEndConfirm.classList.add('on');
        if (elFoot) elFoot.classList.add('confirm');
    }
    function hideEndConfirm() {
        if (elEndConfirm) elEndConfirm.classList.remove('on');
        if (elFoot) elFoot.classList.remove('confirm');
    }

    /* ---------------- TA 邀请我 ---------------- */
    function stopInvTimer() {
        if (timers.inv) { clearInterval(timers.inv); timers.inv = null; }
    }
    function hideInvite() {
        if (elInv) elInv.classList.remove('on');
        stopInvTimer();
    }
    /* 把百分比翻译成“大概多久来一次”，这样调多少心里有数 */
    function lsLuckHint(v) {
        v = Math.max(0, Math.min(100, Number(v) || 0));
        if (v <= 0) return '0% 就是永远不自己来，只能你主动邀。';
        var gap = Math.round(360000 * (50 / Math.max(1, v))) / 60000;
        var txt;
        if (gap >= 60) txt = (gap / 60).toFixed(1).replace('.0', '') + ' 小时';
        else txt = Math.round(gap) + ' 分钟';
        return '现在是 ' + v + '%：大约每 ' + txt + ' 最多来一次（不会 20 秒试一次了）。';
    }

    function showPartnerInvite() {
        if (!LS.auto) return;
        if (LS.together || LS.waiting) return;
        if (document.visibilityState !== 'visible') return;
        if (elL.classList.contains('on')) return;
        if (elInv && elInv.classList.contains('on')) return;
        if (document.querySelector('#lqAppView.on')) return;
        var _luck = Math.max(0, Math.min(100, LS.luck || 0));
        if (_luck <= 0) return;
        /* 中规中矩：一次冷却按概率给，5% ≈ 一小时左右最多一次，50% ≈ 六分钟一次 */
        var _gap = Math.round(360000 * (50 / Math.max(1, _luck)));
        if (_gap < 180000) _gap = 180000;
        if (_gap > 6 * 3600000) _gap = 6 * 3600000;
        var _last = Math.max(window.__lsInvT || 0, Number(LS.lastInv || 0) || 0);
        if (Date.now() - _last < _gap) return;
        if (Math.random() * 100 > _luck) {
            /* 没中也要等下一轮，避免每 20 秒反复抽 */
            LS.lastInv = Date.now();
            window.__lsInvT = Date.now();
            save();
            return;
        }

        LS.lastInv = Date.now();
        window.__lsInvT = Date.now();
        save();
        paintAvatars();
        var sec = LS.inviteSec === 60 ? 60 : 30;
        var endAt = Date.now() + sec * 1000;
        if (elInvTime) elInvTime.textContent = sec + 's';
        if (elInvBar) elInvBar.style.width = '100%';
        if (elInv) elInv.classList.add('on');
        stopInvTimer();
        timers.inv = setInterval(function () {
            var left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
            if (elInvTime) elInvTime.textContent = left + 's';
            if (elInvBar) elInvBar.style.width = Math.max(0, (left / sec) * 100) + '%';
            if (left <= 0) {
                hideInvite();
                window.__lsInvT = Date.now();
                LS.lastInv = Date.now();
                save();
                toast('邀请已经过期了');
            }
        }, 250);
    }
    function acceptPartnerInvite() {
        hideInvite();
        acceptTogether(false);
    }
    function rejectPartnerInvite() {
        hideInvite();
        window.__lsInvT = Date.now();
        LS.lastInv = Date.now();
        save();
        toast('你拒绝了这次一起听邀请');
    }

    /* ---------------- 聊天 ---------------- */
    var chatMsgs = readJSON(CHATKEY, []);
    if (!Array.isArray(chatMsgs)) chatMsgs = [];
    var elChat = byId('lqLsChat');
    var elChatBody = byId('lqLsChatBody');
    var elChatInput = byId('lqLsChatInput');
    var elChatTitle = byId('lqLsChatTitle');

    function saveChat() {
        try { localStorage.setItem(CHATKEY, JSON.stringify(chatMsgs.slice(-200))); } catch (e) {}
    }
    function renderChat() {
        if (!elChatBody) return;
        if (!chatMsgs.length) {
            elChatBody.innerHTML = '<div class="hint">这里只有你们两个人的聊天<br>主界面的传讯收不到</div>';
            return;
        }
        var h = '';
        for (var i = 0; i < chatMsgs.length; i++) {
            var m = chatMsgs[i];
            h += '<div class="lq-ls-msg ' + (m.w === 'me' ? 'me' : 'ta') + '">' + esc(m.x) + '</div>';
        }
        elChatBody.innerHTML = h;
        elChatBody.scrollTop = elChatBody.scrollHeight;
    }
    var chatOpenLock = 0;
    function openChat() {
        if (!elChat) return;
        var now = Date.now();
        if (now - chatOpenLock < 350) return;
        chatOpenLock = now;
        if (elChatTitle) elChatTitle.textContent = '和 ' + partnerName() + ' 聊天';
        /* v130：先把内容排好再显示，避免面板滑入时内容重排造成闪动 */
        renderChat();
        void elChat.offsetHeight;
        elChat.classList.add('on');
        if (!chatMsgs.length) {
            setTimeout(function () {
                if (!chatMsgs.length && elChat.classList.contains('on')) taReply();
            }, 700);
        }
    }
    function closeChat() { if (elChat) elChat.classList.remove('on'); }

    function cardPool() {
        var src = null;
        try {
            if (typeof customReplies !== 'undefined' && customReplies && customReplies.length) src = customReplies;
        } catch (e) {}
        if (!src && window._customReplies && window._customReplies.length) src = window._customReplies;
        if (!src && window.LQ_CARDS && window.LQ_CARDS.length) src = window.LQ_CARDS;
        if (!Array.isArray(src)) return [];
        var out = [];
        for (var i = 0; i < src.length; i++) {
            var v = src[i];
            if (typeof v === 'string') { v = v.trim(); if (v) out.push(v); }
            else if (v && typeof v.text === 'string' && v.text.trim()) out.push(v.text.trim());
            else if (v && typeof v.content === 'string' && v.content.trim()) out.push(v.content.trim());
        }
        return out;
    }
    function taReply() {
        if (!elChat || !elChat.classList.contains('on')) return;
        var pool = cardPool();
        if (!pool.length) {
            chatMsgs.push({ w: 'ta', t: Date.now(), x: '（字卡库是空的，先去主界面「字卡库」加几张）' });
            renderChat(); saveChat();
            return;
        }
        var t = pool[Math.floor(Math.random() * pool.length)];
        chatMsgs.push({ w: 'ta', t: Date.now(), x: t });
        renderChat(); saveChat();
    }
    function sendChat() {
        if (!elChatInput) return;
        var v = (elChatInput.value || '').trim();
        if (!v) return;
        chatMsgs.push({ w: 'me', t: Date.now(), x: v });
        elChatInput.value = '';
        renderChat(); saveChat();
        setTimeout(taReply, 1000 + Math.random() * 1800);
    }

    /* ---------------- 歌词 ---------------- */
    var lyricsOpen = false;
    var lyricState = { id: '', lines: [], loading: false, active: -1 };
    var lyricScrollLock = 0;

    function parseLrc(text) {
        var out = [];
        if (!text) return out;
        var lines = String(text).split(/\r?\n/);
        for (var i = 0; i < lines.length; i++) {
            var line = lines[i];
            var times = [];
            var re = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
            var m;
            while ((m = re.exec(line))) {
                var frac = m[3] || '0';
                var ms = parseInt(frac, 10) || 0;
                if (frac.length === 2) ms *= 10;
                else if (frac.length === 1) ms *= 100;
                times.push((parseInt(m[1], 10) || 0) * 60 + (parseInt(m[2], 10) || 0) + ms / 1000);
            }
            var txt = line.replace(/\[[^\]]*\]/g, '').trim();
            if (!txt) continue;
            if (!times.length) continue;
            for (var k = 0; k < times.length; k++) out.push({ t: times[k], x: txt, tr: '' });
        }
        out.sort(function (a, b) { return a.t - b.t; });
        return out;
    }
    function mergeTranslation(lines, trText) {
        var tr = parseLrc(trText);
        if (!tr.length) return;
        for (var i = 0; i < tr.length; i++) {
            var best = null;
            for (var j = 0; j < lines.length; j++) {
                if (Math.abs(lines[j].t - tr[i].t) < 0.45) { best = lines[j]; break; }
            }
            if (best) best.tr = tr[i].x;
        }
    }
    function renderLyrics() {
        if (!elLyrBody) return;
        if (lyricState.loading) {
            elLyrBody.innerHTML = '<div class="lq-ls-lyr-empty">正在加载歌词…</div>';
            return;
        }
        if (!lyricState.lines.length) {
            elLyrBody.innerHTML = '<div class="lq-ls-lyr-empty">这首歌还没有歌词<br><span>可以试试别的歌</span></div>';
            return;
        }
        var h = '';
        for (var i = 0; i < lyricState.lines.length; i++) {
            var l = lyricState.lines[i];
            h += '<p class="lq-ls-lyr-line" data-i="' + i + '" data-t="' + l.t + '">'
                + '<span>' + esc(l.x) + '</span>'
                + (l.tr ? '<em>' + esc(l.tr) + '</em>' : '')
                + '</p>';
        }
        elLyrBody.innerHTML = h;
        lyricState.active = -1;
        updateLyricHighlight(true);
    }
    function loadLyrics() {
        var s = song() || {};
        var id = String(s.id || '');
        if (lyricState.id === id && !lyricState.loading) return;
        if (lyricState.loading && lyricState.id === id) return;
        lyricState = { id: id, lines: [], loading: true, active: -1 };
        renderLyrics();
        if (!id) {
            lyricState.loading = false;
            renderLyrics();
            return;
        }
        api('lyric?id=' + encodeURIComponent(id)).then(function (j) {
            if (String((song() || {}).id || '') !== id) return;
            var lrc = j && j.lrc && j.lrc.lyric ? j.lrc.lyric : '';
            var tly = j && j.tlyric && j.tlyric.lyric ? j.tlyric.lyric : '';
            lyricState.lines = parseLrc(lrc);
            mergeTranslation(lyricState.lines, tly);
            lyricState.loading = false;
            renderLyrics();
        }).catch(function () {
            lyricState.loading = false;
            renderLyrics();
        });
    }
    function currentTime() {
        return silentMode ? cur : (audio.currentTime || 0);
    }
    function updateLyricHighlight(force) {
        if (!elLyrBody) return;
        var t = currentTime();
        var idx = -1;
        for (var i = 0; i < lyricState.lines.length; i++) {
            if (lyricState.lines[i].t <= t + 0.25) idx = i;
            else break;
        }
        if (!force && idx === lyricState.active) return;
        var old = elLyrBody.querySelector('.lq-ls-lyr-line.on');
        if (old) old.classList.remove('on');
        var line = elLyrBody.querySelector('.lq-ls-lyr-line[data-i="' + idx + '"]');
        if (line) {
            line.classList.add('on');
            if (Date.now() > lyricScrollLock) {
                var top = line.offsetTop - elLyrBody.clientHeight / 2 + line.offsetHeight / 2;
                try { elLyrBody.scrollTo({ top: Math.max(0, top), behavior: force ? 'auto' : 'smooth' }); }
                catch (e) { elLyrBody.scrollTop = Math.max(0, top); }
            }
        }
        lyricState.active = idx;
    }
    function lyricTick() {
        if (!lyricsOpen) return;
        updateLyricHighlight(false);
        var t = currentTime();
        if (elLyrFill && dur) elLyrFill.style.width = Math.max(0, Math.min(100, t / dur * 100)) + '%';
        if (elLyrCur) elLyrCur.textContent = fmt(t);
        if (elLyrDur && dur) elLyrDur.textContent = fmt(dur);
    }
    function openLyrics() {
        if (!elLyr) return;
        lyricsOpen = true;
        elLyr.classList.add('on');
        updateLyricHead();
        loadLyrics();
        updateLyricHighlight(true);
        if (timers.lyric) clearInterval(timers.lyric);
        timers.lyric = setInterval(lyricTick, 250);
        lyricTick();
    }
    function closeLyrics() {
        lyricsOpen = false;
        if (elLyr) elLyr.classList.remove('on');
        if (timers.lyric) { clearInterval(timers.lyric); timers.lyric = null; }
    }
    function updateLyricHead() {
        var s = song() || {};
        if (elLyrTitle) elLyrTitle.textContent = s.n || '一起听';
        if (elLyrSub) elLyrSub.textContent = (LS.together ? '和 ' + partnerName() + ' 一起听' : '一个人听') + (s.a ? ' · ' + s.a : '');
        if (elLyrSong) elLyrSong.textContent = s.n || '一起听';
        if (elLyrArtist) elLyrArtist.textContent = s.a || '网易云音乐';
        if (elLyrCover) {
            elLyrCover.textContent = s.pic ? '' : '♪';
            elLyrCover.style.backgroundImage = s.pic ? 'url("' + s.pic + '")' : '';
        }
    }
    function seekTo(t) {
        if (!isFinite(t) || t < 0) return;
        if (silentMode) {
            cur = Math.min(t, dur || t);
            setBar(dur ? cur / dur * 100 : 0);
            if (elCur) elCur.textContent = fmt(cur);
            updateLyricHighlight(true);
        } else if (dur) {
            try { audio.currentTime = Math.min(t, Math.max(0, dur - 0.1)); } catch (e) {}
        }
    }

    /* ---------------- 网易云 API ---------------- */
    /* 登录 cookie 不走 URL（避免被本地 API 日志记下来），
       而是同步到当前站点的 cookie 里，由浏览器通过 Cookie 请求头带给代理。 */
    var JAR_NAMES = ['MUSIC_U', '__csrf', 'NMTID', 'MUSIC_A', 'MUSIC_R', 'MUSIC_SNS', '__remember_me'];
    function syncCookieJar() {
        if (!ACCT.cookie) return;
        var parts = String(ACCT.cookie).split(';');
        for (var i = 0; i < parts.length; i++) {
            var eq = parts[i].indexOf('=');
            if (eq < 1) continue;
            var n = parts[i].slice(0, eq).trim();
            var v = parts[i].slice(eq + 1).trim();
            if (!n || !v) continue;
            if (/^(expires|max-age|path|domain|secure|httponly|samesite)$/i.test(n)) continue;
            if (/[;,\s]/.test(v)) continue;
            try {
                document.cookie = n + '=' + v + '; path=/; max-age=2592000; samesite=lax';
            } catch (e) {}
        }
    }
    function clearCookieJar() {
        for (var i = 0; i < JAR_NAMES.length; i++) {
            try { document.cookie = JAR_NAMES[i] + '=; path=/; max-age=0'; } catch (e) {}
        }
    }
    if (ACCT.cookie) syncCookieJar(); else clearCookieJar();

    function api(path, opts) {
        opts = opts || {};
        var url = API_BASE + '/' + String(path).replace(/^\/+/, '');
        var sep = url.indexOf('?') >= 0 ? '&' : '?';
        url += sep + 'timestamp=' + Date.now();
        if (opts.cookie !== false && ACCT.cookie) {
            url += '&cookie=' + encodeURIComponent(ACCT.cookie);
        }
        return fetch(url, { cache: 'no-store', credentials: 'omit' }).then(function (r) {
            return r.json();
        }).catch(function () {
            return { code: -1, message: '网络错误' };
        });
    }

    function isVip() {
        var p = ACCT.profile || {};
        if (p.vipType && Number(p.vipType) > 0) return true;
        var vr = p.vipRights || {};
        if (vr.redVipLevel > 0) return true;
        if (vr.associator && vr.associator.vipCode) return true;
        var v = ACCT.vip || {};
        if (v.redVipLevel > 0) return true;
        if (v.associator && v.associator.vipCode) return true;
        if (v.musicPackage && v.musicPackage.vipCode) return true;
        return false;
    }

    function mapTrack(t) {
        t = t || {};
        var ar = t.ar || t.artists || [];
        var al = t.al || t.album || {};
        return {
            id: String(t.id || ''),
            n: t.name || '未命名',
            a: ar.map(function (x) { return x.name; }).filter(Boolean).join(' / '),
            pic: al.picUrl || t.pic || '',
            dt: t.dt || t.duration || 0,
            fee: t.fee,
            url: '',
            urlAt: 0
        };
    }

    function loadPlaylist(pid, append, autoplay) {
        if (plLoading) return;
        plLoading = true;
        toast('正在读取歌单…');
        api('playlist/track/all?id=' + encodeURIComponent(pid) + '&limit=1000&offset=0').then(function (j) {
            var list = (j && j.songs ? j.songs : []).map(mapTrack).filter(function (s) { return s.id; });
            if (!list.length) throw new Error('empty');
            if (append) {
                var seen = {};
                LS.songs.forEach(function (s) { seen[String(s.id)] = 1; });
                var added = 0;
                for (var i = 0; i < list.length && LS.songs.length < 1000; i++) {
                    if (!seen[String(list[i].id)]) {
                        seen[String(list[i].id)] = 1;
                        LS.songs.push(list[i]);
                        added++;
                    }
                }
                save();
                renderSongList();
                paintSong();
                toast(added ? ('追加了 ' + added + ' 首') : '这些歌都已经在歌单里了');
            } else {
                LS.songs = list.slice(0, 1000);
                LS.idx = 0;
                save();
                renderSongList();
                closeDrawer();
                playIdx(0);
                toast('已导入 ' + LS.songs.length + ' 首');
            }
        }).catch(function () {
            /* 主接口读不到，换备用源再试一次 */
            return fetch(METING_BASE + '?type=playlist&id=' + encodeURIComponent(pid), { cache: 'no-store' })
                .then(function (r) { return r.json(); })
                .then(function (arr) {
                    if (!Array.isArray(arr) || !arr.length) throw new Error('empty');
                    var list2 = arr.map(function (it) {
                        var m = String(it.url || '').match(/[?&]id=(\d{4,20})/);
                        if (!m) return null;
                        return { id: m[1], n: it.name || '未命名', a: it.artist || '', pic: it.pic || '', dt: 0, url: '', urlAt: 0 };
                    }).filter(Boolean);
                    if (!list2.length) throw new Error('empty');
                    return { songs: list2.map(function (x) {
                        return { id: x.id, name: x.n, ar: [{ name: x.a }], al: { picUrl: x.pic }, dt: 0 };
                    }) };
                }).then(function (j) {
                    var list = (j && j.songs ? j.songs : []).map(mapTrack).filter(function (x) { return x.id; });
                    if (!list.length) throw new Error('empty');
                    if (append) {
                        var seen = {};
                        LS.songs.forEach(function (x) { seen[String(x.id)] = 1; });
                        var added = 0;
                        for (var i = 0; i < list.length && LS.songs.length < 1000; i++) {
                            if (!seen[String(list[i].id)]) { seen[String(list[i].id)] = 1; LS.songs.push(list[i]); added++; }
                        }
                        save(); renderSongList(); paintSong();
                        toast(added ? ('备用源追加了 ' + added + ' 首') : '这些歌都已经在歌单里了');
                    } else {
                        LS.songs = list.slice(0, 1000);
                        LS.idx = 0;
                        save(); renderSongList(); closeDrawer(); playIdx(0);
                        toast('主接口不通，已用备用源导入 ' + LS.songs.length + ' 首');
                    }
                });
        }).catch(function () {
            toast('没读到歌单，检查一下链接或登录状态');
        }).then(function () { plLoading = false; });
    }

    function addTrack(track, playNow) {
        if (!track || !track.id) return;
        var idx = -1;
        for (var i = 0; i < LS.songs.length; i++) {
            if (String(LS.songs[i].id) === String(track.id)) { idx = i; break; }
        }
        if (idx >= 0) {
            LS.songs[idx].n = track.n || LS.songs[idx].n;
            LS.songs[idx].a = track.a || LS.songs[idx].a;
            if (track.pic) LS.songs[idx].pic = track.pic;
            if (track.dt) LS.songs[idx].dt = track.dt;
        } else {
            if (LS.songs.length >= 1000) { toast('歌单最多放 1000 首'); return; }
            LS.songs.push(track);
            idx = LS.songs.length - 1;
        }
        save();
        if (playNow) {
            LS.idx = idx;
            save();
            closeDrawer();
            playIdx(idx);
        } else {
            renderSongList();
            toast('加进歌单了');
        }
    }

    /* ---------------- 抽屉 ---------------- */
    function openDrawer(mode) {
        drawerMode = mode;
        elDrawer.classList.add('on');
        renderDrawer(mode);
    }
    function closeDrawer() {
        elDrawer.classList.remove('on');
        drawerMode = '';
    }

    function renderSongList() {
        var box = byId('lqLsSongsBox');
        if (!box) return;
        var MAXR = 150;
        var total = LS.songs.length;
        var n = Math.min(total, MAXR);
        var h = '';
        for (var i = 0; i < n; i++) {
            var s = LS.songs[i];
            var lv = likeOf(s);
            var mk = (lv.ta ? '<span class="lk ta" title="' + esc(partnerName()) + ' 喜欢">♥</span>' : '')
                + (lv.me ? '<span class="lk me" title="我喜欢">♥</span>' : '');
            h += '<div class="lq-ls-song' + (i === LS.idx ? ' on' : '') + '" data-i="' + i + '">'
                + '<span class="nm">' + (i + 1) + '. ' + esc(s.n || '未命名') + '</span>'
                + mk
                + '<span class="ar">' + esc(s.a || '') + '</span>'
                + '<button class="rm" data-rm="' + i + '" type="button" aria-label="移除">×</button></div>';
        }
        if (total > n) {
            h += '<p class="lq-ls-note">只列出前 ' + n + ' 首，全部 ' + total + ' 首都在播放列表里，上一首/下一首都能切到。</p>';
        }
        box.innerHTML = h || '<p class="lq-ls-empty">歌单还是空的</p>';
    }

    function isLogged() {
        return !!(ACCT.cookie && ACCT.profile);
    }

    /* ---------------- 扫码登录（公共接口 api.2leo.top） ---------------- */
    var qrTimer = null;
    var qr = { key: '', img: '', status: '', active: false };

    function stopQr() {
        if (qrTimer) { clearInterval(qrTimer); qrTimer = null; }
        qr.active = false;
    }
    function qrHtml() {
        if (qr.img) {
            return '<div class="lq-ls-qrwrap">'
                + '<img class="lq-ls-qr" src="' + qr.img + '" alt="网易云登录二维码">'
                + '<div class="lq-ls-qrtip">' + esc(qr.status || '打开网易云 App 扫码') + '</div>'
                + '<button class="lq-ls-qrrefresh" id="lqLsQrRefresh" type="button">刷新二维码</button>'
                + '</div>';
        }
        if (qr.status) {
            var tip = esc(qr.status);
            if (qr.status !== '正在生成二维码…') {
                tip += '<br><button class="lq-ls-qrrefresh" id="lqLsQrRefresh" type="button">重新生成</button>';
            }
            return '<div class="lq-ls-qrwait">' + tip + '</div>';
        }
        return '<div class="lq-ls-qrwait">二维码会在打开时自动生成</div>';
    }
    function paintQr() {
        var box = byId('lqLsQrBox');
        if (box) box.innerHTML = qrHtml();
    }
    function startQrLogin(force) {
        if (qr.active && !force) return;
        stopQr();
        qr = { key: '', img: '', status: '正在生成二维码…', active: true };
        paintQr();
        api('login/qr/key', { cookie: false }).then(function (j) {
            if (!j || !j.data || !j.data.unikey) throw new Error('key');
            qr.key = j.data.unikey;
            return api('login/qr/create?key=' + encodeURIComponent(qr.key) + '&qrimg=true', { cookie: false });
        }).then(function (j) {
            if (!j || !j.data || !j.data.qrimg) throw new Error('qr');
            qr.img = j.data.qrimg;
            qr.status = '打开网易云 App 扫码';
            paintQr();
            stopQr();
            qr.active = true;
            qrTimer = setInterval(checkQr, 2000);
        }).catch(function () {
            qr.status = '二维码没生成出来，点下面重试。要是老不行，就双击电脑上的「启动一起听.bat」用本地接口登录';
            qr.active = false;
            paintQr();
        });
    }
    function checkQr() {
        if (!qr.key) return;
        api('login/qr/check?key=' + encodeURIComponent(qr.key), { cookie: false }).then(function (j) {
            if (!j) return;
            if (j.code === 802) {
                qr.status = '已扫码，请在手机上点确认';
                paintQr();
            } else if (j.code === 800) {
                stopQr();
                qr.status = '二维码过期了，点重新生成';
                paintQr();
            } else if (j.code === 803 && j.cookie) {
                stopQr();
                ACCT.cookie = j.cookie;
                ACCT.at = Date.now();
                saveAcct();
                qr = { key: '', img: '', status: '', active: false };
                toast('网易云登录成功');
                loadAccount(true).then(function () {
                    if (drawerMode === 'list' && elDrawer.classList.contains('on')) renderDrawer('list');
                });
            }
        }).catch(function () {});
    }
    function loadAccount(refreshPlaylists) {
        return api('user/account').then(function (j) {
            if (j && j.code === 200 && j.profile) {
                ACCT.profile = j.profile;
                ACCT.at = Date.now();
                saveAcct();
                if (refreshPlaylists) return loadPlaylists(true).then(function () { return true; });
                return true;
            }
            if (j && j.code === 200 && !j.profile) {
                ACCT.cookie = ''; ACCT.profile = null; ACCT.playlists = []; ACCT.plAt = 0;
                saveAcct();
            }
            return false;
        }).catch(function () { return false; });
    }
    function loadPlaylists(force) {
        if (!ACCT.profile || !ACCT.profile.userId) return Promise.resolve();
        if (plFetching) return plFetching;
        if (!force && ACCT.plAt && Date.now() - ACCT.plAt < 5 * 60 * 1000) return Promise.resolve();
        plFetching = api('user/playlist?uid=' + encodeURIComponent(ACCT.profile.userId) + '&limit=1000').then(function (j) {
            if (j && j.code === 200 && Array.isArray(j.playlist)) {
                ACCT.playlists = j.playlist;
                ACCT.plErr = '';
            } else {
                ACCT.plErr = (j && (j.message || j.msg)) || '读取失败';
            }
            ACCT.plAt = Date.now();
            saveAcct();
        }).catch(function () {
            ACCT.plErr = '网络错误';
            ACCT.plAt = Date.now();
            saveAcct();
        }).then(function () { plFetching = null; });
        return plFetching;
    }
    function renderPlaylists() {
        var list = (ACCT.playlists || []).slice().sort(function (a, b) {
            if (a.specialType === 5) return -1;
            if (b.specialType === 5) return 1;
            return 0;
        });
        if (!list.length) {
            if (ACCT.plErr) return '<p class="lq-ls-empty">歌单读取失败：' + esc(ACCT.plErr) + '</p>';
            return ACCT.plAt
                ? '<p class="lq-ls-empty">这个账号下还没有歌单</p>'
                : '<p class="lq-ls-empty">还没读到歌单，点上面「刷新」试试</p>';
        }
        var h = '';
        for (var i = 0; i < list.length; i++) {
            var p = list[i];
            var cover = p.coverImgUrl ? (p.coverImgUrl + '?param=96y96') : '';
            h += '<div class="lq-ls-pl" data-pid="' + esc(p.id) + '">'
                + '<span class="cov"' + (cover ? ' style="background-image:url(' + esc(cover) + ')"' : '') + '>'
                + (cover ? '' : (p.specialType === 5 ? '♥' : '♪')) + '</span>'
                + '<span class="i"><b>' + esc(p.name || '未命名歌单') + '</b><span>' + (p.trackCount || 0) + ' 首'
                + (p.specialType === 5 ? ' · 我喜欢的音乐' : '') + '</span></span>'
                + '<button class="plus" data-act="add" type="button" aria-label="追加">＋</button>'
                + '<button class="go" data-act="play" type="button">播放</button>'
                + '</div>';
        }
        return h;
    }

    function renderListDrawer() {
        var logged = isLogged();
        var h = '';
        elDTitle.textContent = '歌单';

        if (logged) {
            var p = ACCT.profile || {};
            var av = p.avatarUrl || '';
            var vip = isVip();
            h += '<div class="lq-ls-acct">'
                + '<span class="lq-ls-acct-av"' + (av ? ' style="background-image:url(' + esc(av) + ')"' : '') + '>'
                + (av ? '' : esc(String(p.nickname || '云').slice(0, 1))) + '</span>'
                + '<span class="lq-ls-acct-info"><b>' + esc(p.nickname || '网易云用户')
                + (vip ? '<i class="lq-ls-vip">VIP</i>' : '') + '</b>'
                + '<span>' + (vip ? '会员已登录，VIP 歌曲能听完整' : '已登录，可以读你的歌单') + '</span></span>'
                + '<button class="lq-ls-logout" id="lqLsLogout" type="button">退出</button>'
                + '</div>';
            h += '<div class="lq-ls-h"><span>我的歌单</span><button class="lq-ls-mini" id="lqLsPlRefresh" type="button">刷新</button></div>';
            h += '<div id="lqLsPlList">' + renderPlaylists() + '</div>';
        } else {
            h += '<div class="lq-ls-acct">'
                + '<span class="lq-ls-acct-av">云</span>'
                + '<span class="lq-ls-acct-info"><b>还没登录网易云</b><span>扫码登录后直接读你的歌单，VIP 歌也能完整听</span></span>'
                + '</div>'
                + '<div class="lq-ls-qrbox" id="lqLsQrBox">' + qrHtml() + '</div>'
                + '<p class="lq-ls-priv">登录状态只存在你这台设备的浏览器里，不会传给别的网站。</p>';
        }

        h += '<div class="lq-ls-h">从链接导入歌单</div>'
            + '<div class="lq-ls-search"><input type="text" id="lqLsPl" placeholder="粘贴歌单链接或歌单ID" autocomplete="off"><button id="lqLsPlGo" type="button">读取</button></div>'
            + '<p class="lq-ls-priv">网易云 App 打开歌单 → 右上角「…」→ 分享 → 复制链接。</p>';

        h += '<div class="lq-ls-h">搜索歌曲</div>'
            + '<div class="lq-ls-search"><input type="text" id="lqLsSearchIn" placeholder="歌名 / 歌手" autocomplete="off"><button id="lqLsSearchGo" type="button">搜索</button></div>'
            + '<div id="lqLsSearchRes"></div>';

        h += '<div class="lq-ls-h">当前歌单（点一首直接播）</div><div id="lqLsSongsBox"></div>';

        h += '<details class="lq-ls-more"><summary>手动加一首</summary>'
            + '<div class="lq-ls-field"><label>歌名</label><input type="text" id="lqLsNewN" placeholder="歌名"></div>'
            + '<div class="lq-ls-field"><label>歌手</label><input type="text" id="lqLsNewA" placeholder="可不填"></div>'
            + '<div class="lq-ls-field"><label>歌曲ID</label><input type="text" id="lqLsNewId" placeholder="song?id= 后面那串数字"></div>'
            + '<button class="lq-ls-add" id="lqLsAdd" type="button">＋ 加进歌单</button></details>';

        elDBody.innerHTML = h;
        renderSongList();

        if (!logged && !qr.active && !qr.img) {
            setTimeout(function () {
                if (!isLogged() && drawerMode === 'list' && elDrawer.classList.contains('on')) startQrLogin();
            }, 120);
        }
        if (logged && !ACCT.playlists.length && !ACCT.plAt) {
            var listBox = byId('lqLsPlList');
            if (listBox) listBox.innerHTML = '<p class="lq-ls-empty">正在读取你的歌单…</p>';
            loadPlaylists().then(function () {
                if (drawerMode === 'list' && elDrawer.classList.contains('on')) renderDrawer('list');
            });
        }
    }

    function veilHint(v) {
        v = Number(v) || 0;
        if (v <= 15) return '几乎没有遮罩，图最清楚；字可能会有点吃力，自己看着调。';
        if (v <= 40) return '图比较清楚，字也还能看清。想要照片感就停在这一档。';
        if (v <= 65) return '中间档：图和字都能照顾到，默认就停在这里。';
        return '遮罩偏重，图会变得很淡，只留一点氛围。';
    }

    function renderSettings() {
        var name = partnerName();
        elDTitle.textContent = '一起听设置';
        elDBody.innerHTML = ''
            + '<div class="lq-ls-h">外观</div>'
            + '<div class="lq-ls-sw' + (LS.theme === 'dark' ? ' on' : '') + '" id="lqLsSwDark"><span>夜间模式' + (LS.theme === 'dark' ? '（现在是黑的）' : '（现在是白的）') + '</span><i></i></div>'
            + '<div class="lq-ls-field" style="margin-top:12px"><label>背景图</label><button class="lq-ls-add" id="lqLsBgPick" type="button" style="margin:0;height:36px;border-style:solid">从相册选一张</button></div>'
            + '<button class="lq-ls-add" id="lqLsBgClear" type="button" style="margin-top:8px">恢复默认背景</button>'
            + '<div class="lq-ls-field" style="margin-top:12px"><label>背景遮罩</label>'
            + '<input type="range" min="0" max="100" step="4" id="lqLsVeil" value="' + LS.veil + '">'
            + '<span id="lqLsVeilV" class="lq-ls-rangeval">' + LS.veil + '%</span></div>'
            + '<p class="lq-ls-priv" id="lqLsVeilHint">' + veilHint(LS.veil) + '</p>'
            + '<div class="lq-ls-h">双人状态</div>'
            + '<div class="lq-ls-staterow">'
            + '<span class="dot' + (LS.together ? ' on' : '') + '"></span>'
            + '<span class="t" id="lqLsStateTxt">' + (LS.together ? ('正在和 ' + esc(name) + ' 一起听') : '一个人听') + '</span>'
            + (LS.together ? '<button class="end" id="lqLsTogBtn" type="button">结束一起听</button>' : '')
            + '</div>'
            + '<p class="lq-ls-priv">头像和称呼跟主界面资料一致：你的是左边，' + esc(name) + ' 的是右边。一个人听的时候不显示头像。</p>'
            + '<div class="lq-ls-h">互动</div>'
            + '<div class="lq-ls-sw' + (LS.auto ? ' on' : '') + '" id="lqLsSwAuto"><span>' + esc(name) + ' 会主动邀请你</span><i></i></div>'
            + '<div class="lq-ls-field"><label>主动概率</label><input type="range" min="0" max="100" step="5" id="lqLsLuck" value="' + (LS.luck || 0) + '"><span id="lqLsLuckV" class="lq-ls-rangeval">' + (LS.luck || 0) + '%</span></div>'
            + '<p class="lq-ls-priv" id="lqLsLuckHint">' + lsLuckHint(LS.luck || 0) + '</p>'
            + '<div class="lq-ls-h">TA 的主动动作</div>'
            + '<div class="lq-ls-sw' + (LS.taAct ? ' on' : '') + '" id="lqLsSwTaAct"><span>' + esc(name) + ' 可以切歌 / 推歌</span><i></i></div>'
            + '<div class="lq-ls-field"><label>切歌概率</label><input type="range" min="0" max="100" step="5" id="lqLsCutChance" value="' + (LS.cutChance || 0) + '"><span id="lqLsCutChanceV" class="lq-ls-rangeval">' + (LS.cutChance || 0) + '%</span></div>'
            + '<div class="lq-ls-field"><label>推歌概率</label><input type="range" min="0" max="100" step="5" id="lqLsPushChance" value="' + (LS.pushChance || 0) + '"><span id="lqLsPushChanceV" class="lq-ls-rangeval">' + (LS.pushChance || 0) + '%</span></div>'
            + '<p class="lq-ls-priv">开启后，' + esc(name) + ' 偶尔会切到别的歌，或把一首歌推给你，每次动作都会有小提示。概率越高动作越勤。</p>'
            + '<div class="lq-ls-field"><label>点赞概率</label><input type="range" min="0" max="100" step="5" id="lqLsLikeChance" value="' + (LS.likeChance || 0) + '"><span id="lqLsLikeChanceV" class="lq-ls-rangeval">' + (LS.likeChance || 0) + '%</span></div>'
            + '<p class="lq-ls-priv">你们一起听的时候，' + esc(name) + ' 听到喜欢的歌会点个心。两次点赞至少隔 5 分钟，不会刷屏。</p>'
            + '<div class="lq-ls-h">' + esc(name) + ' 喜欢的歌</div>'
            + (function () {
                var arr = taLikedSongs(8);
                if (!arr.length) return '<p class="lq-ls-priv">还没有。等你们一起听的时候，TA 点了心就会出现在这里。</p>';
                var hh = '';
                for (var i = 0; i < arr.length; i++) {
                    hh += '<div class="lq-ls-liked"><i>♥</i><b>' + esc(arr[i].n) + '</b><span>' + esc(arr[i].a) + '</span></div>';
                }
                return hh;
            })()
            + '<div class="lq-ls-h">邀请弹窗停留时间</div>'
            + '<div class="lq-ls-seg" id="lqLsSegInv">'
            + '<button type="button" data-sec="30" class="' + (LS.inviteSec !== 60 ? 'on' : '') + '">30 秒</button>'
            + '<button type="button" data-sec="60" class="' + (LS.inviteSec === 60 ? 'on' : '') + '">60 秒</button>'
            + '</div>'
            + '<p class="lq-ls-priv">' + esc(name) + ' 来邀你时，弹窗会显示这么久；你可以点接受，也可以点拒绝。</p>'
            + '<div class="lq-ls-h">悬浮音乐器</div>'
            + '<div class="lq-ls-sw' + (LS.floatSync ? ' on' : '') + '" id="lqLsSwFloat"><span>同步这里的歌单</span><i></i></div>'
            + '<p class="lq-ls-priv">打开后，桌面上的悬浮音乐器直接播放这里的歌单，不会再放那些打不开的默认歌。</p>'
            + '<div class="lq-ls-h">聊天</div>'
            + '<p class="lq-ls-priv" id="lqLsCardHint">' + esc(name) + ' 说的话会从你的字卡库里随机抽。</p>';

        var swDark = byId('lqLsSwDark');
        if (swDark) swDark.addEventListener('click', function () {
            LS.theme = (LS.theme === 'dark') ? 'light' : 'dark';
            save(); applyLook(); renderDrawer('set');
        });
        var bgPick = byId('lqLsBgPick');
        if (bgPick) bgPick.addEventListener('click', function () {
            var inp = document.createElement('input');
            inp.type = 'file'; inp.accept = 'image/*';
            inp.onchange = function () {
                var f = inp.files && inp.files[0];
                if (!f) return;
                var fr = new FileReader();
                fr.onload = function () {
                    var im = new Image();
                    im.onload = function () {
                        var maxW = 1000;
                        var sc = Math.min(1, maxW / im.width);
                        var cv = document.createElement('canvas');
                        cv.width = Math.round(im.width * sc);
                        cv.height = Math.round(im.height * sc);
                        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
                        LS.bg = cv.toDataURL('image/jpeg', 0.8);
                        save(); applyLook();
                        toast('背景换好了');
                    };
                    im.src = fr.result;
                };
                fr.readAsDataURL(f);
            };
            inp.click();
        });
        var bgClear = byId('lqLsBgClear');
        if (bgClear) bgClear.addEventListener('click', function () {
            LS.bg = ''; save(); applyLook();
            toast('已恢复默认背景');
        });
        var vl = byId('lqLsVeil');
        var vlv = byId('lqLsVeilV');
        var vlh = byId('lqLsVeilHint');
        if (vl) vl.addEventListener('input', function () {
            LS.veil = Math.max(0, Math.min(100, parseInt(vl.value, 10) || 0));
            if (vlv) vlv.textContent = LS.veil + '%';
            if (vlh) vlh.textContent = veilHint(LS.veil);
            applyLook();
            save();
        });

        var swAuto = byId('lqLsSwAuto');
        if (swAuto) swAuto.addEventListener('click', function () {
            LS.auto = !LS.auto;
            save();
            swAuto.classList.toggle('on', LS.auto);
        });
        var lk = byId('lqLsLuck');
        var lkv = byId('lqLsLuckV');
        if (lk) lk.addEventListener('input', function () {
            LS.luck = parseInt(lk.value, 10) || 0;
            if (lkv) lkv.textContent = LS.luck + '%';
            var lkh = byId('lqLsLuckHint');
            if (lkh) lkh.textContent = lsLuckHint(LS.luck);
            save();
        });

        var swTaAct = byId('lqLsSwTaAct');
        if (swTaAct) swTaAct.addEventListener('click', function () {
            LS.taAct = !LS.taAct;
            save();
            swTaAct.classList.toggle('on', LS.taAct);
        });
        var cc = byId('lqLsCutChance');
        var ccv = byId('lqLsCutChanceV');
        if (cc) cc.addEventListener('input', function () {
            LS.cutChance = Math.max(0, Math.min(100, parseInt(cc.value, 10) || 0));
            if (ccv) ccv.textContent = LS.cutChance + '%';
            save();
        });
        var pc = byId('lqLsPushChance');
        var pcv = byId('lqLsPushChanceV');
        if (pc) pc.addEventListener('input', function () {
            LS.pushChance = Math.max(0, Math.min(100, parseInt(pc.value, 10) || 0));
            if (pcv) pcv.textContent = LS.pushChance + '%';
            save();
        });
        var lc = byId('lqLsLikeChance');
        var lcv = byId('lqLsLikeChanceV');
        if (lc) lc.addEventListener('input', function () {
            LS.likeChance = Math.max(0, Math.min(100, parseInt(lc.value, 10) || 0));
            if (lcv) lcv.textContent = LS.likeChance + '%';
            save();
        });

        var seg = byId('lqLsSegInv');
        if (seg) seg.addEventListener('click', function (e) {
            var b = e.target.closest('button[data-sec]');
            if (!b) return;
            LS.inviteSec = parseInt(b.getAttribute('data-sec'), 10) === 60 ? 60 : 30;
            save();
            renderDrawer('set');
        });
        var tog = byId('lqLsTogBtn');
        if (tog) tog.addEventListener('click', function () { endTogether(); renderDrawer('set'); });

        var swFloat = byId('lqLsSwFloat');
        if (swFloat) swFloat.addEventListener('click', function () {
            LS.floatSync = !LS.floatSync;
            save();
            swFloat.classList.toggle('on', LS.floatSync);
            if (LS.floatSync) {
                try {
                    if (typeof settings !== 'undefined') settings.musicPlayerEnabled = true;
                    if (typeof saveData === 'function') saveData();
                } catch (e) {}
                var pl = byId('player');
                if (pl) pl.classList.add('visible');
                pushFloatSync();
                toast('悬浮器会跟着一起听同步播放');
            } else {
                pushFloatSync();
                toast('悬浮器已恢复独立歌单');
            }
        });

        var hint = byId('lqLsCardHint');
        if (hint) {
            var pool = cardPool();
            hint.textContent = pool.length
                ? ('TA 说的话会从你的字卡库里随机抽，现在库里有 ' + pool.length + ' 条。')
                : '你的字卡库现在是空的，先用主界面的「字卡库」加几张，TA 才有话可说。';
        }
    }

    function renderDrawer(mode) {
        if (!elDBody) return;
        if (mode === 'list') renderListDrawer();
        else renderSettings();
    }

    /* ---------------- 抽屉事件（委托） ---------------- */
    function drawerClick(e) {
        var t = e.target;
        if (!t || !elDBody) return;

        if (t.closest('#lqLsLogin')) { startQrLogin(true); return; }
        if (t.closest('#lqLsQrRefresh')) { startQrLogin(true); return; }
        if (t.closest('#lqLsLogout')) {
            if (!window.confirm('退出网易云登录？')) return;
            ACCT.cookie = ''; ACCT.profile = null; ACCT.playlists = []; ACCT.vip = null;
            saveAcct();
            stopQr();
            qr = { key: '', img: '', status: '', active: false };
            renderDrawer('list');
            toast('已退出网易云');
            return;
        }
        if (t.closest('#lqLsPlRefresh')) {
            toast('正在刷新歌单…');
            loadPlaylists(true).then(function () {
                if (drawerMode === 'list' && elDrawer.classList.contains('on')) renderDrawer('list');
                toast('歌单已刷新');
            });
            return;
        }

        var pl = t.closest('.lq-ls-pl');
        if (pl) {
            var pid = pl.getAttribute('data-pid');
            var act = t.closest('[data-act]');
            var append = !!(act && act.getAttribute('data-act') === 'add');
            loadPlaylist(pid, append, !append);
            return;
        }

        var res = t.closest('.lq-ls-res');
        if (res) {
            var si = parseInt(res.getAttribute('data-si'), 10) || 0;
            var addOnly = !!t.closest('[data-act="add"]');
            var tr = searchSongs[si];
            if (tr) addTrack(tr, !addOnly);
            return;
        }

        var rm = t.closest('[data-rm]');
        if (rm) {
            var i = parseInt(rm.getAttribute('data-rm'), 10);
            if (LS.songs.length <= 1) { toast('至少留一首'); return; }
            LS.songs.splice(i, 1);
            if (LS.idx >= LS.songs.length) LS.idx = 0;
            save(); renderSongList(); paintSong();
            return;
        }
        var row = t.closest('.lq-ls-song');
        if (row) {
            playIdx(parseInt(row.getAttribute('data-i'), 10));
            return;
        }

        if (t.closest('#lqLsPlGo')) {
            var raw = (byId('lqLsPl') && byId('lqLsPl').value || '').trim();
            var m = raw.match(/(\d{4,})/);
            if (!m) { toast('链接里没找到歌单ID'); return; }
            loadPlaylist(m[1], false, true);
            return;
        }
        if (t.closest('#lqLsSearchGo')) {
            doSearch();
            return;
        }
        if (t.closest('#lqLsAdd')) {
            var n = (byId('lqLsNewN') && byId('lqLsNewN').value || '').trim();
            var a = (byId('lqLsNewA') && byId('lqLsNewA').value || '').trim();
            var id = (byId('lqLsNewId') && byId('lqLsNewId').value || '').trim();
            if (!id) { toast('填一下歌曲 ID'); return; }
            addTrack({ id: id, n: n || ('歌曲 ' + id), a: a, pic: '', dt: 0, url: '', urlAt: 0 }, false);
            if (byId('lqLsNewN')) byId('lqLsNewN').value = '';
            if (byId('lqLsNewA')) byId('lqLsNewA').value = '';
            if (byId('lqLsNewId')) byId('lqLsNewId').value = '';
            return;
        }
    }

    function drawerKeydown(e) {
        if (e.key !== 'Enter') return;
        if (e.target && e.target.id === 'lqLsSearchIn') { e.preventDefault(); doSearch(); }
        if (e.target && e.target.id === 'lqLsPl') {
            e.preventDefault();
            var btn = byId('lqLsPlGo');
            if (btn) btn.click();
        }
    }

    function doSearch() {
        var kw = (byId('lqLsSearchIn') && byId('lqLsSearchIn').value || '').trim();
        var box = byId('lqLsSearchRes');
        if (!kw) { if (box) box.innerHTML = ''; return; }
        if (Date.now() - lastSearchAt < 600) return;
        lastSearchAt = Date.now();
        if (box) box.innerHTML = '<p class="lq-ls-empty">搜索中…</p>';
        api('search?keywords=' + encodeURIComponent(kw) + '&limit=20&type=1').then(function (j) {
            if (!box) return;
            var songs = (j && j.result && j.result.songs) || [];
            searchSongs = songs.map(mapTrack).filter(function (s) { return s.id; });
            if (!searchSongs.length) {
                box.innerHTML = '<p class="lq-ls-empty">没搜到，换个关键词试试</p>';
                return;
            }
            var h = '';
            for (var i = 0; i < searchSongs.length; i++) {
                h += '<div class="lq-ls-res" data-si="' + i + '">'
                    + '<span class="i"><b>' + esc(searchSongs[i].n) + '</b><span>' + esc(searchSongs[i].a || '') + '</span></span>'
                    + '<button data-act="add" type="button" aria-label="加入歌单">＋</button>'
                    + '</div>';
            }
            box.innerHTML = h;
        }).catch(function () {
            if (box) box.innerHTML = '<p class="lq-ls-empty">搜索失败，检查一下网络</p>';
        });
    }

    /* ---------------- 事件绑定 ---------------- */
    var elClose = byId('lqLsClose');
    if (elClose) elClose.addEventListener('click', closeListen);
    var elPlayBtn = byId('lqLsPlay');
    if (elPlayBtn) elPlayBtn.addEventListener('click', function () { if (playing) pause(); else play(); });
    var elNext = byId('lqLsNext');
    if (elNext) elNext.addEventListener('click', function () { next(); });
    var elPrev = byId('lqLsPrev');
    if (elPrev) elPrev.addEventListener('click', function () { prev(); });
    /* v130：左下角按钮改成弹出播放模式选择，不再直接切歌 */
    var elShuffle = byId('lqLsShuffle');
    function paintModeIcon() {
        if (!elShuffle) return;
        var mode = LS.mode || 'order';
        var html;
        if (mode === 'shuffle') {
            html = '<svg viewBox="0 0 24 24"><path d="M3 6h4l10 12h4"/><path d="M3 18h4L17 6h4"/><path d="M18 3.5l2.5 2.5L18 8.5"/><path d="M18 15.5l2.5 2.5L18 20.5"/></svg>';
        } else if (mode === 'heart') {
            html = '<svg viewBox="0 0 24 24"><path d="M12 20s-7.2-4.6-9.2-9A5.2 5.2 0 0 1 12 6.8 5.2 5.2 0 0 1 21.2 11c-2 4.4-9.2 9-9.2 9z"/></svg>';
        } else {
            html = '<svg viewBox="0 0 24 24"><path d="M4 7h2.4M11 7h9"/><path d="M4 12h9M16 12h4"/><path d="M4 17h2.4M11 17h9"/></svg>';
        }
        elShuffle.innerHTML = html;
        var label = mode === 'heart' ? '心动模式' : (mode === 'shuffle' ? '随机播放' : '顺序播放');
        elShuffle.setAttribute('aria-label', label);
        elShuffle.setAttribute('title', label);
        if (elModeBox) {
            var btns = elModeBox.querySelectorAll('button[data-mode]');
            for (var i = 0; i < btns.length; i++) {
                btns[i].classList.toggle('on', btns[i].getAttribute('data-mode') === mode);
            }
        }
    }
    function closeModeBox() { if (elModeBox) elModeBox.classList.remove('on'); }
    if (elShuffle) elShuffle.addEventListener('click', function (e) {
        e.stopPropagation();
        if (elModeBox) elModeBox.classList.toggle('on');
        paintModeIcon();
    });
    if (elModeBox) elModeBox.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-mode]');
        if (!b) return;
        e.stopPropagation();
        var m = b.getAttribute('data-mode');
        if (m !== 'shuffle' && m !== 'heart') m = 'order';
        LS.mode = m;
        save();
        paintModeIcon();
        closeModeBox();
        toast(m === 'heart' ? '心动模式：优先放很久没听的歌'
            : (m === 'shuffle' ? '随机播放已打开' : '顺序播放已打开'));
    });
    document.addEventListener('click', function (e) {
        if (!elModeBox || !elModeBox.classList.contains('on')) return;
        if (elModeBox.contains(e.target) || (elShuffle && elShuffle.contains(e.target))) return;
        closeModeBox();
    });
    paintModeIcon();
    var elListBtn = byId('lqLsList');
    if (elListBtn) elListBtn.addEventListener('click', function () { openDrawer('list'); });
    var elMore = byId('lqLsMore');
    if (elMore) elMore.addEventListener('click', function () { openDrawer('set'); });
    var elChatBtn = byId('lqLsChatBtn');
    if (elChatBtn) elChatBtn.addEventListener('click', openChat);
    var elChatClose = byId('lqLsChatClose');
    if (elChatClose) elChatClose.addEventListener('click', closeChat);
    var elChatSend = byId('lqLsChatSend');
    if (elChatSend) elChatSend.addEventListener('click', sendChat);
    if (elChatInput) {
        elChatInput.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); sendChat(); }
        });
        elChatInput.addEventListener('focus', function () {
            setTimeout(function () { if (elChatBody) elChatBody.scrollTop = elChatBody.scrollHeight; }, 260);
        });
    }
    if (elChat) elChat.addEventListener('click', function (e) {
        if (e.target === elChat) closeChat();
    });

    if (elDisc) {
        elDisc.addEventListener('click', openLyrics);
        elDisc.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLyrics(); }
        });
    }
    var elLyrBack = byId('lqLsLyrBack');
    if (elLyrBack) elLyrBack.addEventListener('click', closeLyrics);
    if (elLyrPlay) elLyrPlay.addEventListener('click', function () { if (playing) pause(); else play(); });
    if (elLyrBody) {
        elLyrBody.addEventListener('click', function (e) {
            var p = e.target.closest('.lq-ls-lyr-line');
            if (!p) return;
            var t = parseFloat(p.getAttribute('data-t'));
            if (isFinite(t)) seekTo(t);
        });
        elLyrBody.addEventListener('touchstart', function () { lyricScrollLock = Date.now() + 3000; }, { passive: true });
        elLyrBody.addEventListener('wheel', function () { lyricScrollLock = Date.now() + 3000; }, { passive: true });
    }

    var elProg = byId('lqLsProg');
    if (elProg) elProg.addEventListener('click', function (e) {
        var r = elProg.getBoundingClientRect();
        var p = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        if (silentMode) {
            cur = p * (dur || 0);
            setBar(p * 100);
            if (elCur) elCur.textContent = fmt(cur);
        } else if (dur) {
            audio.currentTime = p * dur;
        }
    });

    if (elInvite) elInvite.addEventListener('click', offerInvite);
    var elInvGo = byId('lqLsInvGo');
    if (elInvGo) elInvGo.addEventListener('click', acceptPartnerInvite);
    var elInvNo = byId('lqLsInvNo');
    if (elInvNo) elInvNo.addEventListener('click', rejectPartnerInvite);
    var elEndYes = byId('lqLsEndYes');
    if (elEndYes) elEndYes.addEventListener('click', function () { endTogether(); });
    var elEndNo = byId('lqLsEndNo');
    if (elEndNo) elEndNo.addEventListener('click', hideEndConfirm);

    var elDClose = byId('lqLsDClose');
    if (elDClose) elDClose.addEventListener('click', closeDrawer);
    if (elDBody) {
        elDBody.addEventListener('click', drawerClick);
        elDBody.addEventListener('keydown', drawerKeydown);
    }

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            if (lyricsOpen) closeLyrics();
            else if (elDrawer.classList.contains('on')) closeDrawer();
        }
    });

    /* ---------------- 初始化 ---------------- */
    applyLook();
    paintAvatars();
    paintState();
    paintSong();
    setBar(0);
    setPlayIcon(false);

    if (LS.waiting && waitLeft() > 0) startWaitTimer();
    else { LS.waiting = false; LS.waitUntil = 0; save(); paintState(); }

    if (ACCT.cookie) {
        loadAccount(false).then(function () {
            if (drawerMode === 'list' && elDrawer && elDrawer.classList.contains('on')) renderDrawer('list');
        });
    }

    setInterval(showPartnerInvite, 20000);

    /* v130：TA 偶尔切歌 / 推歌，只在你们一起听且正在播放时动作，低概率 + 冷却 */
    var taActAt = Number(LS.taActAt) || 0;
    setInterval(function () {
        if (!LS.taAct || !LS.together || !playing) return;
        if (LS.songs.length < 2) return;
        if (Date.now() - taActAt < 150000) return;
        var cutP = Math.max(0, Math.min(100, Number(LS.cutChance) || 0));
        var pushP = Math.max(0, Math.min(100, Number(LS.pushChance) || 0));
        if (cutP + pushP <= 0) return;
        var r = Math.random() * 100;
        if (r >= cutP + pushP) return;
        taActAt = Date.now();
        LS.taActAt = taActAt;
        save();
        if (r < cutP) {
            var i = LS.idx;
            while (i === LS.idx) i = Math.floor(Math.random() * LS.songs.length);
            playIdx(i, true);
            toast(partnerName() + ' 切歌了，换到了《' + ((song() && song().n) || '另一首') + '》');
        } else {
            var j = LS.idx;
            while (j === LS.idx) j = Math.floor(Math.random() * LS.songs.length);
            var ps = LS.songs[j];
            LS.songs.splice(j, 1);
            if (LS.idx > j) LS.idx = LS.idx - 1;
            LS.songs.splice(LS.idx + 1, 0, ps);
            save();
            playIdx(LS.idx + 1, true);
            toast(partnerName() + ' 把《' + ((ps && ps.n) || '一首歌') + '》推给了你');
        }
    }, 45000);

    /* v131：TA 听到喜欢的歌会点赞，低概率 + 5 分钟冷却 */
    var taLikeAt = Number(LS.taLikeAt) || 0;
    function taMaybeLike() {
        try {
            if (!LS.taAct || !LS.together || !playing) return;
            var p = Math.max(0, Math.min(100, Number(LS.likeChance) || 0));
            if (p <= 0) return;
            var s = song();
            if (!s || !s.n) return;
            if (likeOf(s).ta) return;
            if (Date.now() - taLikeAt < 300000) return;
            if (Math.random() * 100 >= p) return;
            taLikeAt = Date.now();
            LS.taLikeAt = taLikeAt;
            setLike(s, 'ta', true);
            paintLike();
            var both = !!likeOf(s).me;
            toast(both
                ? (partnerName() + ' 也喜欢《' + (s.n || '这首') + '》，跟你想的一样')
                : (partnerName() + ' 喜欢了《' + (s.n || '这首') + '》'));
        } catch (e) {}
    }
    setInterval(taMaybeLike, 40000);
    try { setTimeout(taMaybeLike, 12000); } catch (e) {}

    /* 给调试和外部调用留一个口子 */
    window.__lqListen = {
        state: function () {
            return {
                together: !!LS.together,
                waiting: !!LS.waiting,
                playing: playing,
                idx: LS.idx,
                song: song().n,
                logged: isLogged(),
                songs: LS.songs.length,
                likeChance: LS.likeChance,
                liked: likeOf(song()),
                taLiked: taLikedSongs(50),
                likes: likeMap()
            };
        },
        like: function (who) {
            var s = song();
            if (!s) return null;
            who = (who === 'ta') ? 'ta' : 'me';
            var on = !likeOf(s)[who];
            setLike(s, who, on);
            paintLike();
            return likeOf(s);
        },
        taLike: function () { taMaybeLike(); return likeOf(song()); },
        open: openListen,
        close: closeListen,
        together: function (on) { if (on) acceptTogether(true); else endTogether(); },
        invite: showPartnerInvite,
        lyrics: openLyrics
    };
})();
