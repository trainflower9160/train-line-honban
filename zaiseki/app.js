(function () {
  // 在籍の登録の画面（設計.md 3-21）。受け口は gas\Aisatsu.gs の zaiseki_（Code.gs の api_ の action 'zaiseki'）。
  // 友だち追加のあいさつで「在籍している」を押した人が開く。聞くのは 送る方・お子さまの氏名と学年 だけ。
  // 送っても何も結ばれない（塾が名簿で確かめてから PC の道具で結ぶ → 10分おきの見回りでメニューが替わる）
  var C = window.TRAIN_CONFIG || {};
  var LIFF = C.LIFF_ID_ZAISEKI;
  var Q = new URLSearchParams(location.search);
  var DEMO = Q.has('demo');
  var $ = function (id) { return document.getElementById(id); };
  var H0 = window.TRAIN_HAKARU || {}, H = {};
  ['mark', 'show', 'add', 'sec'].forEach(function (k) {
    H[k] = function (a) { try { return H0[k] ? H0[k](a) : ''; } catch (e) { return ''; } };
  });
  // 受け口の AZ_ZOKU・AZ_GRADES・AZ_KO_MAX と同じ
  var ZOKU = ['母', '父', 'その他の保護者', '生徒本人'];
  var GRADES = ['小学４年', '小学５年', '小学６年', '中学１年', '中学２年', '中学３年', '高校１年', '高校２年', '高校３年'];
  var KO_MAX = 4;
  var SEIMEI = '姓と名の両方を、あいだを空けて入れてください（例 山田 太郎）';

  var S = { idToken: '', ready: false, busy: false, sumi: false, zoku: '', kos: [{ namae: '', gakunen: '' }] };

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    for (var k in (attrs || {})) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  function say(kind, head, body) {
    var m = $('msg');
    m.className = 'msg ' + kind;
    m.textContent = '';
    if (head) m.appendChild(el('b', null, head));
    if (body) m.appendChild(document.createTextNode(body));
    m.hidden = !(head || body);
    if (kind !== 'wait') m.scrollIntoView({ block: 'nearest' });
  }

  // ---- 受け口との通信 ----
  var MS = {};
  function api(action, data) {
    if (DEMO) return demo(action, data);
    var body = Object.assign({ action: action, idToken: S.idToken }, data || {});
    return fetch(C.API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).then(function (res) { MS = res || {}; return res; });
  }
  function naka() {
    return MS.ms ? '（うち中 ' + H.sec(MS.ms) + (MS.msv ? '・LINE確認 ' + H.sec(MS.msv) : '') + '）' : '';
  }
  // 見本: ?demo＝送れる ／ ?demo=tomo＝友だちでない ／ ?demo=sumi＝今日はもう3回送った
  function demo(action, d) {
    var q = Q.get('demo');
    return new Promise(function (ok) {
      setTimeout(function () {
        if (q === 'tomo') return ok({ ok: false, known: false, error: '学習塾TRAIN の公式アカウントを友だち追加してからご利用ください。' });
        if (q === 'sumi') return ok({ ok: false, sumi: true, error: '本日はもう受け付けています。塾で確かめますので、しばらくお待ちください。' });
        ok({ ok: true, okutta: true, shirase: 1 });
      }, 300);
    });
  }

  // ---- 画面 ----
  function chips(box, list, isOn, onTap) {
    box.textContent = '';
    list.forEach(function (v) {
      var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(!!isOn(v)) }, v);
      b.onclick = function () { if (S.busy || S.sumi) return; onTap(v); draw(); };
      box.appendChild(b);
    });
  }
  function honnin() { return S.zoku === '生徒本人'; }
  function missing() {
    if (!S.zoku) return 'お送りになる方を選んでください';
    for (var i = 0; i < S.kos.length; i++) {
      var k = S.kos[i], nm = k.namae.trim(), who = honnin() ? 'お名前' : (S.kos.length > 1 ? (i + 1) + '人目のお名前' : 'お子さまのお名前');
      if (!nm) return who + 'を入れてください';
      if (!/\s/.test(nm) && nm.length <= 3) return SEIMEI;
      if (!k.gakunen) return (S.kos.length > 1 ? (i + 1) + '人目の' : '') + '学年を選んでください';
    }
    return '';
  }
  function drawGo() {
    var miss = missing(), go = $('go');
    go.disabled = S.busy || S.sumi || !!miss || !S.ready;
    go.textContent = S.busy ? '送っています…' : S.sumi ? '送りました' : miss || (S.ready ? '塾へ知らせる' : '準備しています…');
  }
  function drawKos() {
    var box = $('kos');
    box.textContent = '';
    S.kos.forEach(function (k, i) {
      var w = el('div', { 'class': 'f ko' });
      var head = el('div', { 'class': 'ko-head' });
      var id = 'namae' + i;
      head.appendChild(el('label', { 'class': 'lb', 'for': id },
        honnin() ? 'あなたのお名前' : S.kos.length > 1 ? (i + 1) + '人目のお子さま' : 'お子さまのお名前'));
      if (S.kos.length > 1 && !S.sumi) {
        var del = el('button', { type: 'button', 'class': 'sub-btn' }, '外す');
        del.onclick = function () { if (S.busy || S.sumi) return; S.kos.splice(i, 1); draw(); };
        head.appendChild(del);
      }
      w.appendChild(head);
      var inp = el('input', { type: 'text', id: id, maxlength: '30', autocomplete: 'off', placeholder: '例 山田 太郎' });
      inp.value = k.namae;
      inp.disabled = S.busy || S.sumi;
      inp.oninput = function () { k.namae = inp.value; drawGo(); };   // 欄を作り直すと打っている字の位置が動くので、ボタンだけ直す
      w.appendChild(inp);
      var g = el('div', { 'class': 'opts gap', role: 'group', 'aria-label': '学年' });
      chips(g, GRADES, function (v) { return k.gakunen === v; }, function (v) { k.gakunen = v; });
      w.appendChild(g);
      box.appendChild(w);
    });
  }
  function draw() {
    $('formCard').hidden = false;
    chips($('zoku'), ZOKU, function (v) { return S.zoku === v; }, function (v) {
      S.zoku = v;
      if (v === '生徒本人') S.kos = S.kos.slice(0, 1);   // 生徒本人は自分の名前だけ（受け口も2人は断る）
    });
    drawKos();
    $('tasu').hidden = honnin();
    $('tasu').disabled = S.busy || S.sumi || S.kos.length >= KO_MAX;
    $('tasu').textContent = S.kos.length >= KO_MAX ? 'お知らせできるのは ' + KO_MAX + ' 人までです' : 'ご兄弟を足す';
    drawGo();
  }

  function fail(res) {
    if (res.relogin && !DEMO && !liff.isInClient()) { liff.logout(); location.reload(); return; }
    if (res.known === false) { $('formCard').hidden = true; say('ng', '友だち追加が必要です', res.error || ''); return; }
    if (res.sumi) { S.sumi = true; say('wait', '受け付けています', res.error || ''); draw(); return; }
    say('ng', '送れませんでした', res.error || '通信に失敗しました。電波のよい所でもう一度お試しください。');
  }
  function send() {
    if (S.busy || S.sumi || !S.ready || missing()) return;
    var t1 = Date.now();
    S.busy = true; say('', '', ''); draw();
    api('zaiseki', { zoku: S.zoku, ko: S.kos.map(function (k) { return { namae: k.namae.trim().replace(/\s+/g, ' '), gakunen: k.gakunen }; }) })
      .then(function (res) {
        S.busy = false;
        H.add('送信: 受け口 ' + H.sec(Date.now() - t1) + naka());
        if (!res || !res.ok) { fail(res || {}); draw(); return; }
        S.sumi = true;
        say('ok', '塾へお知らせしました', '名簿と確かめたあと、メニューが在籍の方向けに切り替わります（数日かかることがあります）。それまでの欠席・遅刻のご連絡は、トークに直接お送りください。');
        draw();
      }, function () { S.busy = false; fail({}); draw(); });
  }

  $('go').onclick = send;
  $('tasu').onclick = function () {
    if (S.busy || S.sumi || S.kos.length >= KO_MAX) return;
    S.kos.push({ namae: '', gakunen: '' }); draw();
    var last = $('namae' + (S.kos.length - 1)); if (last) last.focus();
  };
  if (C.LABEL) { $('label').textContent = C.LABEL; $('label').hidden = false; }

  if (!DEMO && (!LIFF || !C.API_URL)) { say('ng', '準備中です', 'この画面はまだ設定が済んでいません。'); return; }
  say('', '', '');
  draw();
  H.mark('この画面');
  if (DEMO) { S.ready = true; draw(); H.show(); return; }
  liff.init({ liffId: LIFF }).then(function () {
    if (!liff.isLoggedIn()) { liff.login({ redirectUri: location.href }); return; }
    S.idToken = liff.getIDToken();
    S.ready = true;
    H.mark('LINE の確かめ'); H.show();
    draw();
  }).catch(function (e) {
    say('ng', '開けませんでした', 'LINE のトークから開き直してください。（' + (e && e.message || e) + '）');
  });
})();
