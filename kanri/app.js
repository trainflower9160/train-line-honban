(function () {
  // 管理者ページ（設計.md 3-22・版50）。いまは「受信箱」だけ。受け口は gas\Kanri.gs の uload_・usumi_（Code.gs の api_）。
  // 使えるのは タブ「職員」の C列に「管理」がある職員だけ（受け口が断る）。
  // 返信は LINE 公式のチャットで（このページからは送らない＝月200通を使わない）。チャットの番号は userId と違うので、
  // ［チャットで返す］は LINE名をコピーしてチャットの一覧を開く（一覧の検索に貼る）。
  // 版54: 入り口は2つ。LINE の中で開いたら今までどおり LINE（職員で「管理」の人）。ブラウザで開いたら［Google でログイン］か［LINE でログイン］を選ぶ。
  //   Google は塾のアカウントだけ（受け口の Kanri.gs の knGoogleTok_ が確かめる）。アカウントを選ぶ画面が出るので、ブラウザに Google アカウントが何個あってもよい。
  var C = window.TRAIN_CONFIG || {};
  var LIFF = C.LIFF_ID_KANRI;
  var GID = C.GOOGLE_ID_KANRI;
  var Q = new URLSearchParams(location.search);
  var DEMO = Q.has('demo');
  var $ = function (id) { return document.getElementById(id); };
  var H0 = window.TRAIN_HAKARU || {}, H = {};
  ['mark', 'show', 'add', 'sec'].forEach(function (k) {
    H[k] = function (a) { try { return H0[k] ? H0[k](a) : ''; } catch (e) { return ''; } };
  });
  var MI = '未対応', SUMI = '対応済み';
  var BUN = ['すべて', 'トーク', '画面', 'そのほか'];

  var S = { idToken: '', gToken: '', busy: '', data: null, bun: 'すべて', copied: '' };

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
    if (kind !== 'wait' && (head || body)) m.scrollIntoView({ block: 'nearest' });
  }

  // ---- 受け口との通信 ----
  var MS = {};
  function api(action, data) {
    if (DEMO) return demo(action, data || {});
    var body = Object.assign(S.gToken ? { action: action, gToken: S.gToken } : { action: action, idToken: S.idToken }, data || {});
    return fetch(C.API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).then(function (res) { MS = res || {}; return res; });
  }
  function naka() {
    return MS.ms ? '（うち中 ' + H.sec(MS.ms) + (MS.msv ? '・LINE確認 ' + H.sec(MS.msv) : '') + '）' : '';
  }

  // 見本: ?demo＝未対応4件・対応済み1件 ／ ?demo=dame＝管理の担当でない人 ／ ?demo=kara＝未対応なし ／ ?demo=nochat＝チャットの画面が未設定。名前は実在しない「見本」だけ
  var DEMO_DATA = {
    ok: true, staff: true, me: { name: '見本先生' }, chat: 'https://chat.line.biz/U' + 'e'.repeat(32),
    musubu: 'https://liff.line.me/2012842054-musuBUxx', miAll: 4, furui: false, zumiDays: 3,
    mi: [
      { row: 9, sig: 's9', at: '12/3（木）19:40', line: '見本ママ', seito: '見本 太郎', kind: 'テキスト', bun: 'トーク', dare: true, jibun: false, tenpu: '', memo: '', taiou: MI, moto: '個人',
        honbun: '明日は部活の大会があるので、授業をお休みします。振替はできますか？' },
      { row: 8, sig: 's8', at: '12/3（木）19:06', line: '見本パパ', seito: '', kind: '在籍の登録依頼', bun: '画面', dare: true, jibun: true, tenpu: '', memo: '', taiou: MI, moto: '画面（在籍の登録）',
        honbun: '【在籍の登録の依頼】\n見本 次郎（中学２年）\n送った人: 父' },
      { row: 7, sig: 's7', at: '12/3（木）18:20', line: '見本さん', seito: '見本 花子', kind: '画像', bun: 'トーク', dare: true, jibun: false, tenpu: 'https://drive.google.com/file/d/mihon/view', memo: '', taiou: MI, moto: '個人',
        honbun: '（画像）' },
      { row: 5, sig: 's5', at: '12/3（木）07:10', line: '', seito: '', kind: 'エラー', bun: 'そのほか', dare: false, jibun: false, tenpu: '', memo: '', taiou: MI, moto: '見回り（体験申込）',
        honbun: '体験生の知らせ: 送れませんでした（見本）' }
    ],
    zumi: [
      { row: 3, sig: 's3', at: '12/2（水）21:15', line: '見本ママ', seito: '見本 太郎', kind: 'テキスト', bun: 'トーク', dare: true, jibun: false, tenpu: '', taiou: SUMI, moto: '個人',
        honbun: '面談の時間を変えたいです。', memo: '対応済み（見本先生 12/2 21:30）' }
    ]
  };
  function demo(action, d) {
    var q = Q.get('demo');
    return new Promise(function (ok) {
      setTimeout(function () {
        if (q === 'dame') return ok({ ok: false, staff: false, error: 'この画面は、塾の管理の担当の方だけが使えます。' });
        if (action === 'uload') {
          var x = JSON.parse(JSON.stringify(DEMO_DATA));
          if (q === 'kara') { x.mi = []; x.miAll = 0; }
          if (q === 'nochat') x.chat = '';
          return ok(x);
        }
        if (d.row === 7) return ok({ ok: false, zure: true, error: '受信ログの行がずれています。開き直してください。' });
        ok({ ok: true, taiou: d.modosu ? MI : SUMI, kiroku: (d.modosu ? '未対応に戻した' : SUMI) + '（見本先生 12/3 19:50）' });
      }, 300);
    });
  }

  // ---- 返信（チャット） ----
  var TENOBE = '下の枠の名前を選んでコピーし（スマホは長押し・PC は Ctrl+C）、チャットの一覧の検索に貼ってください。';
  // 古い形のコピー（navigator.clipboard が断られるブラウザ・枠の中があるため）
  function copyOld(name) {
    var t = el('textarea');
    t.value = name; t.setAttribute('readonly', ''); t.style.position = 'absolute'; t.style.left = '-9999px';
    document.body.appendChild(t);
    t.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(t);
    return ok;
  }
  function copyName(name) {
    S.copied = name;
    var done = function () { say('ok', '「' + name + '」をコピーしました', 'チャットの一覧の上の検索に貼って、トークを開いてください。'); };
    var dame = function () { if (copyOld(name)) { done(); return; } say('wait', 'コピーできませんでした', TENOBE); draw(); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(name).then(done, dame);
    } catch (e) { /* 下へ */ }
    dame();
    return Promise.resolve();
  }
  function openChat(it) {
    var url = S.data && S.data.chat;
    if (!url || S.busy) return;
    copyName(it.line || '').then(function () {
      if (!DEMO && window.liff && liff.isInClient && liff.isInClient()) liff.openWindow({ url: url, external: true });
      else window.open(url, '_blank', 'noopener');
      draw();
    });
  }

  // ---- 画面 ----
  function drawSum() {
    var d = S.data, box = $('sum');
    box.textContent = '';
    if (!d) { box.hidden = true; return; }
    box.hidden = false;
    var h = el('div', { 'class': 'sum-head' });
    h.appendChild(el('span', { 'class': 'sum-lb' }, '未対応'));
    h.appendChild(el('span', { 'class': 'sum-n' }, String(d.miAll || 0)));
    h.appendChild(el('span', { 'class': 'sum-lb' }, '件' + (d.miAll > (d.mi || []).length ? '（新しい ' + d.mi.length + ' 件を表示）' : '')));
    box.appendChild(h);
    var g = el('div', { 'class': 'opts', role: 'group', 'aria-label': '絞り込み' });
    BUN.forEach(function (b) {
      var n = b === 'すべて' ? d.mi.length : d.mi.filter(function (x) { return x.bun === b; }).length;
      var o = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(S.bun === b) }, b + ' ' + n);
      o.onclick = function () { S.bun = b; draw(); };
      g.appendChild(o);
    });
    box.appendChild(g);
    var notes = [];
    if (!d.chat) notes.push('△ 設定「チャットの画面」が空です。［チャットで返す］は出しません。');
    if (d.furui) notes.push('△ 受信ログの古い行（2000行より前）は読んでいません。');
    notes.push('返信は LINE 公式のチャットで（このページからは送りません）。' + (d.me && d.me.name ? '開いた人: ' + d.me.name : ''));
    notes.forEach(function (t) { box.appendChild(el('p', { 'class': 'note' + (/^△/.test(t) ? ' warn' : '') }, t)); });
  }

  function drawItem(it) {
    var done = it.taiou !== MI, busy = S.busy === it.row;
    var c = el('section', { 'class': 'card', id: 'r_' + it.row });
    var head = el('div', { 'class': 'it-head' });
    head.appendChild(el('span', { 'class': 'when' }, it.at));
    head.appendChild(el('span', { 'class': 'st' + (done ? ' ok' : ' mi') }, done ? '✓ 対応済み' : '未対応'));
    c.appendChild(head);
    var who = (it.line || '（LINE名なし）') + (it.seito ? '　生徒: ' + it.seito : '');
    c.appendChild(el('p', { 'class': 'it-who' }, who));
    c.appendChild(el('span', { 'class': 'it-kind' }, it.kind + (it.moto && it.moto !== '個人' ? '・' + it.moto : '')));
    c.appendChild(el('p', { 'class': 'it-body' }, it.honbun || ''));
    if (it.tenpu) {
      if (/^https:\/\//.test(it.tenpu)) {
        var a = el('a', { 'class': 'tenpu', href: it.tenpu, target: '_blank', rel: 'noopener' }, '添付を開く（ドライブ）↗');
        var p = el('p', { 'class': 'it-body' }); p.appendChild(a); c.appendChild(p);
      } else c.appendChild(el('p', { 'class': 'note' }, it.tenpu));
    }
    if (it.memo) c.appendChild(el('p', { 'class': 'note' }, 'メモ: ' + it.memo));
    if (S.copied && S.copied === it.line) {
      var inp = el('input', { 'class': 'copy', type: 'text', readonly: 'readonly', 'aria-label': 'コピーする LINE名' });
      inp.value = it.line;
      inp.onfocus = function () { inp.select(); };
      c.appendChild(inp);
    }

    var bt = el('div', { 'class': 'it-btns' });
    if (it.dare && it.line && S.data.chat) {
      var ch = el('button', { type: 'button', 'class': 'sub-btn plain' }, 'チャットで返す ↗');
      ch.disabled = !!S.busy;
      ch.onclick = function () { openChat(it); };
      bt.appendChild(ch);
    }
    if (it.jibun) {
      // 版55: Google で入ったときは、結ぶ画面も同じサイトのページを開く（そこでも［Google でログイン］で入れる。LIFF の URL はブラウザだと LINE のログインに回ることがある）
      if (S.data.musubu) bt.appendChild(el('a', { 'class': 'sub-btn plain', href: S.gToken ? '../musubu/' : S.data.musubu, target: '_blank', rel: 'noopener' }, '結ぶ画面で対応 ↗'));
      else c.appendChild(el('p', { 'class': 'note warn' }, '△ 在籍の登録依頼は結ぶ画面で対応します（設定「在籍の登録を結ぶ画面」が空）。'));
    } else {
      var go = el('button', { type: 'button', 'class': done ? 'sub-btn' : 'sub-btn done' });
      go.disabled = !!S.busy;
      go.textContent = busy ? '書いています…' : done ? '未対応に戻す' : '✓ 対応済みにする';
      go.onclick = function () { sumi(it, done); };
      bt.appendChild(go);
    }
    if (bt.childNodes.length) c.appendChild(bt);
    return c;
  }

  function draw() {
    drawSum();
    var box = $('list');
    box.textContent = '';
    if (!S.data) return;
    var mi = (S.data.mi || []).filter(function (x) { return S.bun === 'すべて' || x.bun === S.bun; });
    mi.forEach(function (it) { box.appendChild(drawItem(it)); });
    if (!mi.length) box.appendChild(el('p', { 'class': 'note' }, S.bun === 'すべて' ? '未対応の連絡はありません。' : '「' + S.bun + '」の未対応はありません。'));
    var zumi = S.data.zumi || [];
    if (zumi.length && S.bun === 'すべて') {
      box.appendChild(el('h2', { 'class': 'zumi' }, 'この' + (S.data.zumiDays || 3) + '日に届いて対応済みのもの'));
      zumi.forEach(function (it) { box.appendChild(drawItem(it)); });
    }
  }

  function fail(res, head) {
    if (res.relogin && S.gToken) {   // Google の証明の期限切れ（1時間）など → ログインからやり直す
      S.gToken = ''; S.data = null; draw();
      showLogin('ng', 'ログインし直してください', res.error || '');
      return;
    }
    if (res.relogin && !DEMO && !liff.isInClient()) { liff.logout(); location.reload(); return; }
    if (res.staff === false) { S.data = null; draw(); say('ng', '開けません', res.error || ''); return; }
    say('ng', head, res.error || '通信に失敗しました。電波のよい所でもう一度お試しください。');
  }

  // keep＝上の知らせ（開き直した理由）を消さない
  function load(t1, keep) {
    return api('uload').then(function (res) {
      H.add('受信箱: 受け口 ' + H.sec(Date.now() - t1) + naka());
      if (!res || !res.ok) { fail(res || {}, '開けませんでした'); return; }
      S.data = res;
      if (!keep) say('', '', '');
      draw();
    }, function () { fail({}, '開けませんでした'); });
  }

  // 対応済みにする（modosu＝未対応に戻す）。成功したら一覧の中で動かす（開き直さない）
  function sumi(it, modosu) {
    if (S.busy) return;
    var t1 = Date.now();
    S.busy = it.row; say('', '', ''); draw();
    api('usumi', { row: it.row, sig: it.sig, modosu: modosu }).then(function (res) {
      S.busy = '';
      H.add((modosu ? '戻す' : '対応済み') + ': 受け口 ' + H.sec(Date.now() - t1) + naka());
      if (!res || !res.ok) {
        if (res && (res.zure || res.sumi)) { say('wait', '一覧を開き直しました', res.error || ''); return load(Date.now(), true); }
        fail(res || {}, '書けませんでした'); draw(); return;
      }
      var d = S.data;
      it.taiou = res.taiou;
      it.memo = (it.memo ? it.memo + ' ／ ' : '') + (res.kiroku || '');
      if (modosu) {
        d.zumi = d.zumi.filter(function (x) { return x !== it; });
        d.mi = [it].concat(d.mi).sort(function (a, b) { return b.row - a.row; });
        d.miAll++;
      } else {
        d.mi = d.mi.filter(function (x) { return x !== it; });
        d.zumi = [it].concat(d.zumi).sort(function (a, b) { return b.row - a.row; });
        d.miAll = Math.max(0, d.miAll - 1);
      }
      say('ok', modosu ? '未対応に戻しました' : '対応済みにしました', (it.line || it.kind) + '（' + it.at + '）');
      draw();
    }, function () { S.busy = ''; fail({}, '送れませんでした'); draw(); });
  }

  // ---- ログイン（ブラウザで開いたとき） ----
  // Google の部品（gsi/client）は async で来るので、来るまで少し待つ
  function waitGis(cb, n) {
    if (window.google && google.accounts && google.accounts.id) return cb(true);
    if ((n || 0) > 50) return cb(false);
    setTimeout(function () { waitGis(cb, (n || 0) + 1); }, 100);
  }
  function onGoogle(r) {
    if (!r || !r.credential) { say('ng', 'Google でログインできませんでした', 'もう一度お試しください。'); return; }
    S.gToken = r.credential;
    $('login').hidden = true;
    say('wait', '読み込んでいます…', '');
    load(Date.now()).then(function () { H.show(); });
  }
  function showLogin(kind, head, body) {
    $('login').hidden = false;
    say(kind || '', head || '', body || '');
    $('linebtn').onclick = function () {
      if (DEMO) { $('login').hidden = true; load(Date.now()); return; }
      liff.login({ redirectUri: location.href });
    };
    var box = $('gbtn');
    if (!GID) { box.hidden = true; return; }
    if (box.childNodes.length) return;   // ボタンはもう出ている
    waitGis(function (ok) {
      if (!ok) { box.appendChild(el('p', { 'class': 'note warn' }, '△ Google のログインの部品を読み込めませんでした。開き直すか、LINE でログインしてください。')); return; }
      google.accounts.id.initialize({ client_id: GID, callback: DEMO ? function () { onGoogle({ credential: 'demo' }); } : onGoogle,
                                      auto_select: false, cancel_on_tap_outside: true, use_fedcm_for_button: true });
      google.accounts.id.renderButton(box, { type: 'standard', theme: 'outline', size: 'large', text: 'signin_with',
                                             shape: 'rectangular', locale: 'ja', width: 280 });
    });
  }

  if (C.LABEL) { $('label').textContent = C.LABEL; $('label').hidden = false; }
  if (!DEMO && (!LIFF || !C.API_URL)) { say('ng', '準備中です', 'この画面はまだ設定が済んでいません。'); return; }
  H.mark('この画面');
  if (DEMO && Q.get('demo') === 'login') { showLogin(); return; }
  if (DEMO) { load(Date.now()).then(function () { H.show(); }); return; }
  liff.init({ liffId: LIFF }).then(function () {
    // LINE の中では今までどおり LINE。ブラウザでは、LINE でログインして戻ってきたときだけ LINE、ほかは選んでもらう
    if (!liff.isInClient() && !liff.isLoggedIn()) { showLogin(); return; }
    if (!liff.isLoggedIn()) { liff.login({ redirectUri: location.href }); return; }
    S.idToken = liff.getIDToken();
    H.mark('LINE の確かめ');
    return load(Date.now()).then(function () { H.show(); });
  }).catch(function (e) {
    say('ng', '開けませんでした', 'LINE のトークから開き直してください。（' + (e && e.message || e) + '）');
  });
})();
