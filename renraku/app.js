// 連絡事項（設計.md 3-11）。ログインなし・全員に同じ中身。受け口（…/exec?a=renraku）が、表のタブ「連絡事項」のうち今日出す行を返す。
// 受け口は数秒かかるので、前に読んだ中身（この端末に覚えた分）を先に出し、返事が来たら入れ替える。
// 覚えた分の中で、出す日を過ぎた行はこの画面でも落とす（古い予定を出さない）。受け取った文字は HTML として差し込まない。
(function () {
  'use strict';
  var C = window.TRAIN_CONFIG || {};
  var Q = new URLSearchParams(location.search);
  var DEMO = Q.has('demo');
  // 生徒向けメニューから開いたとき（?m=seito）は、本文の「料金」を含む行と PDF のリンクの行を出さない
  // （12/2 ユーザー「料金表は生徒用で表示しなくていい」。冬期講習のお知らせの PDF は お知らせ・時間割表・料金表 が1冊）
  var SEITO = Q.get('m') === 'seito';
  function seitoMuke(b) {
    if (!SEITO || !b) return b;
    return String(b).split('\n').filter(function (l) {
      return !/料金/.test(l) && !/https:\/\/\S+\.pdf/i.test(l);
    }).join('\n').replace(/\n+$/, '');
  }
  var H = window.TRAIN_HAKARU || { mark: function () {}, show: function () {}, add: function () {}, sec: function () { return ''; } };
  var KEY = DEMO ? 'train.renraku.demo' : 'train.renraku.v1';
  var YOUBI = ['日', '月', '火', '水', '木', '金', '土'];
  var API = C.API_URL_RENRAKU || C.API_URL || '';
  function $(id) { return document.getElementById(id); }

  // 今日（日本時間）。見本では 2026-11-30 に固定し、?kyou=2026-12-07 で変えられる
  function today() {
    if (DEMO) return /^\d{4}-\d\d-\d\d$/.test(Q.get('kyou') || '') ? Q.get('kyou') : '2026-11-30';
    return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  }
  function md(ymd, youbi) {
    if (!/^\d{4}-\d\d-\d\d$/.test(ymd || '')) return '';
    var s = (+ymd.slice(5, 7)) + '/' + (+ymd.slice(8, 10));
    if (!youbi) return s;
    return s + '（' + YOUBI[new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10))).getUTCDay()] + '）';
  }
  function hm(asof) {   // '2026-11-30T02:40' → '11/30 2:40'
    var m = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(asof || '');
    return m ? md(m[1]) + ' ' + (+m[2]) + ':' + m[3] : '';
  }

  // ---- 覚える（この端末の中だけ） ----
  function oboeru(data) {
    try { localStorage.setItem(KEY, JSON.stringify({ asof: data.asof, items: data.items })); } catch (e) {}
  }
  function omoidasu() {
    try {
      var o = JSON.parse(localStorage.getItem(KEY) || 'null');
      return (o && Array.isArray(o.items)) ? o : null;
    } catch (e) { return null; }
  }

  // ---- 描く ----
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  // 本文の https:// だけ押せるようにする（ほかは文字のまま）
  function honbun(text) {
    var p = el('div', 'b');
    String(text).split(/(https:\/\/[^\s<>"'（）、。]+)/).forEach(function (part, i) {
      if (i % 2 === 0) { if (part) p.appendChild(document.createTextNode(part)); return; }
      var a = el('a', '', part);
      a.href = part; a.target = '_blank'; a.rel = 'noopener noreferrer';
      p.appendChild(a);
    });
    return p;
  }
  function yotei(x, kyou) {
    var li = el('li', 'y'), l = el('div'), r = el('div');
    l.appendChild(el('div', 'd', md(x.d, true)));
    if (x.d === kyou) l.appendChild(el('span', 'kyou', '今日'));
    r.appendChild(el('div', 't', x.t || x.b));
    if (x.t && x.b) r.appendChild(honbun(x.b));
    li.appendChild(l); li.appendChild(r);
    return li;
  }
  function oshirase(x) {
    var li = el('li', 'n');
    li.appendChild(el('div', 't', x.t || x.b));
    if (x.t && x.b) li.appendChild(honbun(x.b));
    if (x.d) li.appendChild(el('div', 'd', md(x.d) + ' 掲載'));
    return li;
  }
  function narabe(listId, nashiId, items, make) {
    var ul = $(listId);
    ul.textContent = '';
    items.forEach(function (x) { ul.appendChild(make(x)); });
    if (nashiId) $(nashiId).hidden = items.length > 0;
  }
  function draw(items) {
    var kyou = today();
    var live = (items || []).filter(function (x) { return x && (!x.u || x.u >= kyou); })
      .map(function (x) { return SEITO ? Object.assign({}, x, { b: seitoMuke(x.b) }) : x; });
    var by = function (k) { return live.filter(function (x) { return x.k === k; }); };
    var kin = by('緊急');
    narabe('listKinkyu', '', kin, oshirase);
    $('secKinkyu').hidden = kin.length === 0;
    narabe('listYotei', 'nashiYotei', by('予定'), function (x) { return yotei(x, kyou); });
    narabe('listOshirase', 'nashiOshirase', by('お知らせ'), oshirase);
    narabe('listWasure', 'nashiWasure', by('忘れ物'), oshirase);
    $('body').hidden = false;
    $('msg').hidden = true;
  }
  function asof(text, warn) {
    var p = $('asof');
    p.textContent = text;
    p.className = 'note asof' + (warn ? ' warn' : '');
    p.hidden = !text;
  }
  function ng() {
    var m = $('msg');
    m.className = 'msg ng';
    m.textContent = '読み込めませんでした。電波のよい所で、もう一度お試しください。';
    var b = el('button', 'opt yarinaoshi', 'もう一度読み込む');
    b.type = 'button';
    b.addEventListener('click', function () { location.reload(); });
    m.appendChild(el('div'));
    m.appendChild(b);
    m.hidden = false;
  }

  // ---- 受け口 ----
  function toru() {
    if (DEMO) return demo();
    if (!API) return Promise.reject(new Error('受け口の URL がありません'));
    var ac = ('AbortController' in window) ? new AbortController() : null;
    var timer = setTimeout(function () { if (ac) ac.abort(); }, 20000);
    return fetch(API + '?a=renraku', { method: 'GET', cache: 'no-store', redirect: 'follow', signal: ac ? ac.signal : undefined })
      .then(function (r) { return r.json(); })
      .then(function (o) { clearTimeout(timer); if (!o || !o.ok || !Array.isArray(o.items)) throw new Error('返事の形が違います'); return o; },
            function (e) { clearTimeout(timer); throw e; });
  }

  // 手元で見るためのにせもの（?demo=1 ふつう・kara 何もない・kinkyu 緊急あり・nagai 長い文・furui 前回の分を出したまま読み込みに失敗・ng 失敗）
  // &machi=3000 で返事を3秒遅らせる。&kyou=2026-12-07 で今日を変える
  var D_ITEMS = [
    { k: '予定', d: '2026-11-30', u: '2026-11-30', t: '自習可 16:00〜22:00', b: '', p: 0 },
    { k: '予定', d: '2026-12-06', u: '2026-12-06', t: '自習可 14:00〜20:00', b: '', p: 0 },
    { k: '予定', d: '2026-12-13', u: '2026-12-13', t: '休校', b: '', p: 0 },
    { k: 'お知らせ', d: '2026-11-30', u: '', t: '連絡事項のページを試作しています', b: 'この行は見本です。表の行を直すと、1分ほどでページに出ます。', p: 1 },
    { k: 'お知らせ', d: '2026-11-25', u: '2026-12-10', t: '（見本）申込みの締切が近づいています', b: 'くわしくはこちら https://example.com/annai をご覧ください。', p: 0 },
    { k: '忘れ物', d: '2026-11-28', u: '2026-12-12', t: '（見本）青い水筒', b: '3階の教室にありました。', p: 0 }
  ];
  function demo() {
    var mode = Q.get('demo'), wait = Math.min(+Q.get('machi') || 300, 15000);
    return new Promise(function (ok, fail) {
      setTimeout(function () {
        if (mode === 'ng' || mode === 'furui') return fail(new Error('demo'));
        var items = D_ITEMS.slice();
        if (mode === 'kara') items = [];
        if (mode === 'kinkyu') items.unshift({ k: '緊急', d: '2026-11-30', u: '2026-11-30', t: '（見本）本日の授業は休講です', b: '台風のため、本日 11/30 の授業はすべて休講にします。振替の日は後日お知らせします。', p: 0 });
        if (mode === 'nagai') {
          items = items.concat([
            { k: 'お知らせ', d: '2026-11-22', u: '', t: '（見本）見出しがとても長いお知らせのとき、折り返して最後まで読めるかを確かめるための行です', b: '本文も長い場合の見本です。\n改行はそのまま出ます。\n\nhttps://example.com/a/very/long/path/that/should/wrap/inside/the/card/without/making/the/page/scroll/sideways', p: 0 },
            { k: '予定', d: '2026-12-20', u: '2026-12-20', t: '自習可 9:00〜18:00（3階のみ・2階は使えません）', b: '冬期講習の準備のため、2階は終日使えません。', p: 0 }
          ]);
        }
        if (mode === 'ryoukin') {   // 生徒向け（&m=seito）で料金の行と PDF の行が消えるかを見る見本
          items.push({ k: 'お知らせ', d: '2026-11-30', u: '', t: '（見本）冬期講習のお知らせ', b: 'お申込みは 12/16（水）まで。\nお知らせ・時間割表・料金表（PDF）\n小学生・中学生向け https://example.com/koushu/a.pdf\n高校生向け https://example.com/koushu/b.pdf\nくわしくは https://example.com/annai', p: 1 });
        }
        ok({ ok: true, today: today(), asof: today() + 'T02:40', items: items, ms: wait });
      }, wait);
    });
  }

  // ---- 始まり ----
  if (C.LABEL) { $('label').textContent = C.LABEL; $('label').hidden = false; }
  if (DEMO && Q.get('demo') === 'furui') {
    // 前に読んだ分の見本（11/28 の夜に読んだ。11/29 の予定は過ぎたので出ないはず）
    oboeru({ asof: '2026-11-28T21:05', items: [{ k: '予定', d: '2026-11-29', u: '2026-11-29', t: '自習可 13:00〜20:00', b: '', p: 0 }].concat(D_ITEMS.slice(1)) });
  } else if (DEMO && Q.get('demo') !== 'zenkai') {
    try { localStorage.removeItem(KEY); } catch (e) {}
  }
  var mae = omoidasu();
  if (mae) {
    draw(mae.items);
    asof('前回（' + hm(mae.asof) + '）の内容です。新しい内容を確かめています…');
    H.mark('前回の内容を出す');
  }
  toru().then(function (o) {
    oboeru(o);
    draw(o.items);
    asof(hm(o.asof) + ' 現在の内容です。');
    H.mark(mae ? '新しい内容に入れ替え' : '読み込み');
    H.show();
    if (o.ms != null && H.add) H.add('受け口の中 ' + H.sec(o.ms) + (o.cache ? '（覚えた分）' : ''));
  }, function () {
    if (mae) asof('新しい内容を読み込めませんでした。前回（' + hm(mae.asof) + '）の内容を出しています。', true);
    else ng();
    H.mark('読み込み失敗');
    H.show();
  });
})();
