(function () {
  // 在籍の登録を結ぶ画面（設計.md 3-21「結ぶ画面」・版47）。受け口は gas\Aisatsu.gs の zkakunin_・zmusubu_（Code.gs の api_）。
  // 在籍の登録の知らせ（「申込」の受け取り役へ）の URL …?r=Z0001 から開く。使えるのは タブ「職員」の C列に「申込」がある職員だけ（受け口が断る）。
  // お子さまごとに名簿の写しの候補を出す → 1人ずつ選ぶ（学年の一覧からも選べる）→ 区分（保護者／生徒本人）→［結ぶ］か［見送る］。
  // 結んだあとメニューを替えるのは 10分おきの見回り（この画面は塾の結び・台帳の M列・依頼の行を書くだけ）
  // 版62（守りの点検 高1・12/7 ユーザーの決め「警告＋記録」）: 選んだ生徒に、すでに結んである LINE があれば「すでに◯件結んであります（保護者◯・本人◯）」を
  //   目立つ形で出す（受け口の zkakunin が候補ごとに sude を返す）。［結ぶ］の前に「確かめ方」を選ばせる（選ばなくても結べる）。選んだ字は依頼の行の「確かめ方」の列に残る
  // 版55: 入り口は2つ（管理者ページ 版54 と同じ作り）。LINE の中で開いたら今までどおり LINE。ブラウザで開いたら［Google でログイン］か［LINE でログイン］を選ぶ。
  //   Google は塾のアカウントだけ（受け口の Kanri.gs の knGoogleTok_ が確かめ、「申込」の受け取り役と同じに扱う）。クライアントは管理者ページと同じ。
  var C = window.TRAIN_CONFIG || {};
  var LIFF = C.LIFF_ID_MUSUBU;
  var GID = C.GOOGLE_ID_KANRI;
  var Q = new URLSearchParams(location.search);
  var DEMO = Q.has('demo');
  var R = /^Z\d{4,}$/.test(Q.get('r') || '') ? Q.get('r') : '';
  var $ = function (id) { return document.getElementById(id); };
  var H0 = window.TRAIN_HAKARU || {}, H = {};
  ['mark', 'show', 'add', 'sec'].forEach(function (k) {
    H[k] = function (a) { try { return H0[k] ? H0[k](a) : ''; } catch (e) { return ''; } };
  });
  var MI = '未対応';

  // S.sel[no] = { ids: [お子さまごとの生徒番号か ''], kubun, miokuri（見送るの1回目を押した）, tashikame（確かめ方・版62） }
  var S = { idToken: '', gToken: '', busy: '', data: null, sel: {} };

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
    if (DEMO) return demo(action, data || {});
    var body = Object.assign(S.gToken ? { action: action, gToken: S.gToken } : { action: action, idToken: S.idToken }, data || {});
    return fetch(C.API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).then(function (res) { MS = res || {}; return res; });
  }
  function naka() {
    return MS.ms ? '（うち中 ' + H.sec(MS.ms) + (MS.msv ? '・LINE確認 ' + H.sec(MS.msv) : '') + '）' : '';
  }

  // 見本: ?demo＝依頼3件（未対応2・結んだ1）／ ?demo=dame＝職員でない人 ／ ?demo=kara＝依頼なし ／ ?demo=login＝ログインのカード。名前は実在しない「見本」だけ
  var DEMO_DATA = {
    ok: true, staff: true, me: { name: '見本先生' }, asof: '2026-12-03 15:30', koMax: 4,
    irai: [
      { no: 'Z0002', at: '12/3 15:40', line: '見本ママ', zoku: '母', kubun: '保護者', taiou: MI, musunda: '', dare: '', tomo: true, ima: [],
        ko: [
          { namae: '見本 太郎', gakunen: '中学２年', kouho: [
            { id: '27A0901', namae: '見本 太郎', grade: '中学２年', ate: '名前が合う・学年も合う', sude: { kazu: 2, hogo: 2, honnin: 0 } },
            { id: '28A0902', namae: '見本 太郎', grade: '中学１年', ate: '名前が合う', sude: { kazu: 0, hogo: 0, honnin: 0 } }] },
          { namae: '見本 はなこ', gakunen: '小学５年', kouho: [] }] },
      { no: 'Z0001', at: '12/3 15:22', line: '見本さん', zoku: '生徒本人', kubun: '生徒', taiou: MI, musunda: '', dare: '', tomo: false,
        ima: [{ id: '26A0903', namae: '見本 次郎' }],
        ko: [{ namae: '見本 次郎', gakunen: '中学３年', kouho: [{ id: '26A0903', namae: '見本 次郎', grade: '中学３年', ate: '名前が合う・学年も合う' }] }] },
      { no: 'Z0000', at: '12/2 20:05', line: '見本パパ', zoku: '父', kubun: '保護者', taiou: '結んだ', musunda: '27A0904', dare: '見本先生', tashikame: '電話で折り返した', tomo: true,
        ima: [{ id: '27A0904', namae: '見本 三郎' }], ko: [{ namae: '見本 三郎', gakunen: '中学２年', kouho: [] }] }
    ],
    tashikame: ['電話で折り返した', '来塾で本人に聞いた', '申込書と同じ', '確かめていない'],
    gakunen: {
      '中学２年': [{ id: '27A0901', namae: '見本 太郎', sude: { kazu: 2, hogo: 2, honnin: 0 } }, { id: '27A0904', namae: '見本 三郎', sude: { kazu: 1, hogo: 1, honnin: 0 } }],
      '小学５年': [{ id: '31A0905', namae: '見本 花子' }, { id: '31A0906', namae: '見本 四郎' }],
      '中学３年': [{ id: '26A0903', namae: '見本 次郎' }]
    }
  };
  function demo(action, d) {
    var q = Q.get('demo');
    return new Promise(function (ok) {
      setTimeout(function () {
        if (q === 'dame') return ok({ ok: false, staff: false, error: 'この画面は、塾の担当の方だけが使えます。' });
        if (action === 'zkakunin') {
          var x = JSON.parse(JSON.stringify(DEMO_DATA));
          if (q === 'kara') x.irai = [];
          return ok(x);
        }
        if (d.miokuri) return ok({ ok: true, miokuri: true });
        if (d.no === 'Z0001') return ok({ ok: false, error: 'この LINE はもう友だちの台帳にいません（ブロックなど）。' });
        ok({ ok: true, musunda: d.ids, kubun: d.kubun, tashikame: d.tashikame || '（選ばず）' });
      }, 300);
    });
  }

  // ---- 画面 ----
  function selOf(ir) {
    if (!S.sel[ir.no]) {
      // 初めは「名前も学年も合う」候補が1人だけのとき、その人を選んでおく（違えば外せる）
      S.sel[ir.no] = {
        kubun: ir.kubun === '生徒' ? '生徒' : '保護者', miokuri: false, tashikame: '',
        ids: ir.ko.map(function (k) {
          var tsuyoi = (k.kouho || []).filter(function (c) { return c.ate === '名前が合う・学年も合う'; });
          return tsuyoi.length === 1 ? tsuyoi[0].id : '';
        })
      };
    }
    return S.sel[ir.no];
  }
  function erabareta(s) {
    var out = [];
    s.ids.forEach(function (id) { if (id && out.indexOf(id) < 0) out.push(id); });
    return out;
  }
  function koMax() { return (S.data && S.data.koMax) || 4; }
  // 版62: 生徒番号 → すでに結んである LINE の数（候補か学年の一覧の sude。無ければ null）
  function sudeOf(ir, id) {
    var hit = null;
    ir.ko.forEach(function (k) { (k.kouho || []).forEach(function (c) { if (c.id === id && c.sude) hit = c.sude; }); });
    if (hit) return hit;
    Object.keys((S.data && S.data.gakunen) || {}).forEach(function (g) {
      S.data.gakunen[g].forEach(function (m) { if (m.id === id && m.sude) hit = m.sude; });
    });
    return hit;
  }
  function sudeMoji(s) {
    return 'すでに ' + s.kazu + ' 件結んであります（保護者 ' + s.hogo + '・本人 ' + s.honnin + '）';
  }
  function missing(ir, s) {
    var ids = erabareta(s);
    if (!ids.length) return '結ぶ生徒を選んでください';
    if (s.kubun === '生徒' && ids.length > 1) return '生徒本人の LINE に結べるのは1人だけです';
    var ima = (ir.ima || []).map(function (m) { return m.id; });
    var n = ima.concat(ids.filter(function (id) { return ima.indexOf(id) < 0; })).length;
    if (n > koMax()) return '1つの LINE に結べるのは ' + koMax() + ' 人までです';
    if (ir.tomo === false) return 'この LINE は台帳にいません';
    return '';
  }
  function opt(text, sub, on, onTap, dis) {
    var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(!!on) });
    b.appendChild(document.createTextNode(text));
    if (sub) b.appendChild(el('small', null, sub));
    b.disabled = !!dis;
    b.onclick = function () { if (S.busy) return; onTap(); draw(); };
    return b;
  }

  function drawKo(box, ir, s, k, i, done) {
    var w = el('div', { 'class': 'ko' });
    w.appendChild(el('div', { 'class': 'ko-namae' }, k.namae + '（' + k.gakunen + '）'));
    if (done) { box.appendChild(w); return; }
    var kouho = k.kouho || [];
    var g = el('div', { 'class': 'opts gap', role: 'group', 'aria-label': k.namae + 'の候補' });
    kouho.forEach(function (c) {
      g.appendChild(opt(c.namae + ' ' + c.id, c.grade + '・' + c.ate + (c.sude && c.sude.kazu ? '・' + sudeMoji(c.sude) : ''), s.ids[i] === c.id, function () {
        s.ids[i] = s.ids[i] === c.id ? '' : c.id; s.miokuri = false;
      }));
    });
    if (kouho.length) w.appendChild(g);
    else w.appendChild(el('p', { 'class': 'note warn' }, '△ 名簿の写しに名前の合う生徒がいません。下の学年の一覧から選ぶか、見送ってください。'));
    // 学年の一覧（候補に無い子・名前の書き違いのとき）
    var list = (S.data.gakunen || {})[k.gakunen] || [];
    var id = 'sel_' + ir.no + '_' + i;
    var f = el('div', { 'class': 'pick' });
    f.appendChild(el('label', { 'class': 'lb', 'for': id }, k.gakunen + 'の在籍から選ぶ'));
    var sel = el('select', { id: id });
    sel.appendChild(el('option', { value: '' }, list.length ? '（選ばない）' : '（この学年の在籍が名簿の写しにありません）'));
    list.forEach(function (m) {
      var o = el('option', { value: m.id }, m.namae + ' ' + m.id + (m.sude && m.sude.kazu ? '（すでに ' + m.sude.kazu + ' 件）' : ''));
      if (s.ids[i] === m.id) o.selected = true;
      sel.appendChild(o);
    });
    sel.disabled = !!S.busy || !list.length;
    sel.onchange = function () { s.ids[i] = sel.value; s.miokuri = false; draw(); };
    f.appendChild(sel);
    w.appendChild(f);
    // 版62: 選んだ生徒にすでに結んである LINE があれば、目立つ形で出す（止めはしない）
    var sd = s.ids[i] ? sudeOf(ir, s.ids[i]) : null;
    if (sd && sd.kazu) {
      var wn = el('div', { 'class': 'sude', role: 'alert' });
      wn.appendChild(el('b', null, '⚠ この生徒には' + sudeMoji(sd)));
      wn.appendChild(el('span', null, '別の家族や知人のなりすましでないか、結ぶ前に電話や来塾で確かめてください。'));
      w.appendChild(wn);
    }
    box.appendChild(w);
  }

  function drawIrai(ir) {
    var s = selOf(ir), done = ir.taiou !== MI, busy = S.busy === ir.no;
    var c = el('section', { 'class': 'card' + (ir.no === R ? ' hit' : ''), id: 'c_' + ir.no });
    var head = el('div', { 'class': 'ir-head' });
    head.appendChild(el('span', { 'class': 'when' }, ir.no + '　' + ir.at));
    head.appendChild(el('span', { 'class': 'st' + (done ? ' ok' : '') }, done ? (ir.taiou === '結んだ' ? '✓ 結んだ' : '見送り') : '未対応'));
    c.appendChild(head);
    c.appendChild(el('p', { 'class': 'ir-who' }, '送った人: ' + ir.zoku + '　LINE名: ' + (ir.line || '（なし）')));
    if (ir.tomo === false && !done) c.appendChild(el('p', { 'class': 'note warn' }, '△ この LINE は友だちの台帳にいません（ブロックなど）。結べません。'));
    if (ir.ima && ir.ima.length) {
      c.appendChild(el('p', { 'class': 'note' }, 'いま結んである: ' + ir.ima.map(function (m) { return m.namae + ' ' + m.id; }).join('・')));
    }
    var kos = el('div');
    ir.ko.forEach(function (k, i) { drawKo(kos, ir, s, k, i, done); });
    c.appendChild(kos);

    if (done) {
      c.appendChild(el('p', { 'class': 'note' }, ir.taiou === '結んだ'
        ? '結んだ: ' + ir.musunda + (ir.dare ? '（' + ir.dare + '）' : '') + (ir.tashikame ? '　確かめ方: ' + ir.tashikame : '') + '。メニューは10分以内に替わります。'
        : '見送りました' + (ir.dare ? '（' + ir.dare + '）' : '') + '。'));
      return c;
    }
    var kb = el('div', { 'class': 'f kubun' });
    kb.appendChild(el('span', { 'class': 'lb' }, 'この LINE は'));
    var ko = el('div', { 'class': 'opts', role: 'group', 'aria-label': '区分' });
    [['保護者', '保護者の LINE'], ['生徒', '生徒本人の LINE']].forEach(function (p) {
      ko.appendChild(opt(p[1], null, s.kubun === p[0], function () { s.kubun = p[0]; s.miokuri = false; }));
    });
    kb.appendChild(ko);
    if (s.kubun !== ir.kubun) kb.appendChild(el('p', { 'class': 'note warn' }, '△ 送った人（' + ir.zoku + '）と区分が違います。'));
    c.appendChild(kb);

    // 版62: 確かめ方（選ばなくても結べる。選んだ字は依頼の行に残る）
    var tk = el('div', { 'class': 'f kubun' });
    tk.appendChild(el('span', { 'class': 'lb' }, '本人かどうかの確かめ方'));
    var tg = el('div', { 'class': 'opts', role: 'group', 'aria-label': '確かめ方' });
    ((S.data && S.data.tashikame) || []).forEach(function (t) {
      tg.appendChild(opt(t, null, s.tashikame === t, function () { s.tashikame = s.tashikame === t ? '' : t; s.miokuri = false; }));
    });
    tk.appendChild(tg);
    if (!s.tashikame) tk.appendChild(el('p', { 'class': 'note warn' }, '△ 選ばずに結ぶと「（選ばず）」と残ります。'));
    c.appendChild(tk);

    var miss = missing(ir, s);
    var go = el('button', { type: 'button', 'class': 'go' });
    go.disabled = !!S.busy || !!miss;
    go.textContent = busy && !s.miokuri ? '結んでいます…' : miss || '結ぶ（' + erabareta(s).join('・') + '）';
    go.onclick = function () { musubu(ir, false); };
    var mo = el('button', { type: 'button', 'class': 'sub-btn plain mo' });
    mo.disabled = !!S.busy;
    mo.textContent = busy && s.miokuri ? '見送っています…' : s.miokuri ? 'もう一度押すと見送ります（結ばずに対応済み）' : '見送る';
    mo.onclick = function () {
      if (S.busy) return;
      if (!s.miokuri) { s.miokuri = true; draw(); return; }
      musubu(ir, true);
    };
    var f = el('div', { 'class': 'f btns' });
    f.appendChild(go);
    f.appendChild(mo);
    c.appendChild(f);
    return c;
  }

  function draw() {
    var box = $('list');
    box.textContent = '';
    if (!S.data) return;
    var irai = S.data.irai || [];
    // ?r= の依頼を先頭に
    var top = irai.filter(function (x) { return x.no === R; }), rest = irai.filter(function (x) { return x.no !== R; });
    var mi = rest.filter(function (x) { return x.taiou === MI; }), zumi = rest.filter(function (x) { return x.taiou !== MI; });
    top.concat(mi).forEach(function (ir) { box.appendChild(drawIrai(ir)); });
    if (R && !top.length) box.insertBefore(el('p', { 'class': 'note warn' }, '△ ' + R + ' は一覧にありません（7日より前に対応済みか、番号の違い）。'), box.firstChild);
    if (!top.length && !mi.length) box.appendChild(el('p', { 'class': 'note' }, '未対応の依頼はありません。'));
    if (zumi.length) {
      box.appendChild(el('h2', { 'class': 'zumi' }, 'この7日に対応した依頼'));
      zumi.forEach(function (ir) { box.appendChild(drawIrai(ir)); });
    }
  }

  function fail(res, head) {
    if (res.relogin && S.gToken) {   // Google の証明の期限切れ（1時間）など → ログインからやり直す（選んだ所は消える）
      S.gToken = ''; S.data = null; draw(); $('asof').hidden = true;
      showLogin('ng', 'ログインし直してください', res.error || '');
      return;
    }
    if (res.relogin && !DEMO && !liff.isInClient()) { liff.logout(); location.reload(); return; }
    if (res.staff === false) { S.data = null; draw(); $('asof').hidden = true; say('ng', '開けません', res.error || ''); return; }
    say('ng', head, res.error || '通信に失敗しました。電波のよい所でもう一度お試しください。');
  }

  function load(t1) {
    return api('zkakunin').then(function (res) {
      H.add('一覧: 受け口 ' + H.sec(Date.now() - t1) + naka());
      if (!res || !res.ok) { fail(res || {}, '開けませんでした'); return; }
      S.data = res;
      var a = $('asof');
      a.textContent = '候補は名簿の写し（' + (res.asof || '時点不明') + '）から。' + (res.me && res.me.name ? '開いた人: ' + res.me.name : '');
      a.hidden = false;
      say('', '', '');
      draw();
      var hit = R && $('c_' + R);
      if (hit) hit.scrollIntoView({ block: 'start' });
    }, function () { fail({}, '開けませんでした'); });
  }

  function musubu(ir, miokuri) {
    var s = selOf(ir);
    if (S.busy || (!miokuri && missing(ir, s))) return;
    var t1 = Date.now();
    S.busy = ir.no; s.miokuri = miokuri; say('', '', ''); draw();
    var data = miokuri ? { no: ir.no, miokuri: true } : { no: ir.no, ids: erabareta(s), kubun: s.kubun, tashikame: s.tashikame || '' };
    api('zmusubu', data).then(function (res) {
      S.busy = '';
      H.add((miokuri ? '見送り' : '結ぶ') + ': 受け口 ' + H.sec(Date.now() - t1) + naka());
      if (!res || !res.ok) {
        s.miokuri = false;
        if (res && res.sumi) { say('wait', 'もう対応済みでした', res.error || ''); return load(Date.now()); }
        fail(res || {}, miokuri ? '見送れませんでした' : '結べませんでした'); draw(); return;
      }
      ir.taiou = miokuri ? '見送り' : '結んだ';
      ir.musunda = miokuri ? '' : (res.musunda || data.ids).join(',');
      ir.dare = (S.data.me && S.data.me.name) || '';
      ir.tashikame = miokuri ? '' : (res.tashikame || '');
      say('ok', miokuri ? ir.no + ' を見送りました' : ir.no + ' を結びました',
        miokuri ? '結ばずに対応済みにしました。' : '塾の結び・友だちの台帳に書きました。10分以内にメニューが在籍の方向けに替わります。');
      draw();
    }, function () { S.busy = ''; s.miokuri = false; fail({}, '送れませんでした'); draw(); });
  }

  // ---- ログイン（ブラウザで開いたとき・版55） ----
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
