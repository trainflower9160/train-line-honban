(function () {
  // 成績の写真を送る画面（設計.md 3-20）。受け口は gas\Seiseki.gs（rload＝開く・seiseki＝写真を1枚送る）。
  // 聞くのは お子様の名前・写真・ひとこと だけ（版39〜。種類・回・検定の名前や級は聞かない＝紙に書いてある）。
  // 写真はこの画面で小さくして（長い辺 2000px まで・JPEG）から、1枚ずつ送る。受け口は読まない＝ドライブに置いてタブに1行書くだけ
  var C = window.TRAIN_CONFIG || {};
  var LIFF = C.LIFF_ID_SEISEKI;
  var Q = new URLSearchParams(location.search);
  var DEMO = Q.has('demo'), TEST = Q.has('test') || /[?&]test(=|&|$)/.test(Q.get('liff.state') || '');
  var $ = function (id) { return document.getElementById(id); };
  var H0 = window.TRAIN_HAKARU || {}, H = {};
  ['mark', 'show', 'add', 'sec'].forEach(function (k) {
    H[k] = function (a) { try { return H0[k] ? H0[k](a) : ''; } catch (e) { return ''; } };
  });
  var MAX_MAI = 10;        // 1回に送れる写真の数（受け口の R_MAX_MAI と同じ）
  var MAX_B64 = 1300000;   // 写真1枚の長さ（受け口は 1400000 まで受ける）
  var SIZES = [[2000, 0.82], [1800, 0.75], [1600, 0.7], [1400, 0.62], [1200, 0.55]];   // 長い辺と JPEG の質。大きすぎたら次へ
  var SEIMEI = '姓と名の両方を、あいだを空けて入れてください（例 山田 太郎）';

  // photos の1枚: { b64, thumb, small, sent }。uke＝途中で止まった受付の番号（もう一度押すと、続きを同じ受付に足す）
  var S = { idToken: '', data: null, ready: false, touched: {}, photos: [], loading: 0, busy: false, uke: '', prog: '' };
  var KEEP = 'train.seiseki';   // この端末に、前回の名前だけ覚えておく
  // 版67: 前に開いたときの名簿の名前（me）をこの端末に覚え、LINE の確かめが済んだらすぐ出す（../oboe.js。無くても今までどおり動く）。
  // 覚えるのは名前だけ（写真の枚数の上限・前回の受付は覚えない）。送るボタンは今までどおり、受け口の返事（S.ready）が来るまで押せない
  var OB = window.TRAIN_OBOE || null, OKEY = 'seiseki', MAE = null;

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    for (var k in (attrs || {})) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  if (TEST) document.addEventListener('securitypolicyviolation', function (e) {
    var p = $('csp') || document.querySelector('main').appendChild(el('div', { id: 'csp', 'class': 'note' }, 'CSP が止めた先: '));
    p.textContent += (e.violatedDirective + ' ' + e.blockedURI).slice(0, 120) + ' ／ ';
  });
  function say(kind, head, body) {
    var m = $('msg');
    m.className = 'msg ' + kind;
    m.textContent = '';
    if (head) m.appendChild(el('b', null, head));
    if (body) m.appendChild(document.createTextNode(body));
    m.hidden = !(head || body);
    if (kind !== 'wait') m.scrollIntoView({ block: 'nearest' });
  }
  var ONAJI = DEMO;   // 版69: LINE の確かめが済み、端末の覚えがその人の物と分かったら true（それまで keep() は何も返さない）
  function keep(v) {
    try {
      if (v) localStorage.setItem(KEEP, JSON.stringify(v));
      if (!ONAJI) return {};
      return JSON.parse(localStorage.getItem(KEEP) || '{}') || {};
    } catch (e) { return {}; }
  }

  // ---- 受け口との通信 ----
  var MS = {};
  function api(action, data) {
    if (DEMO) return demo(action, data);
    // action と idToken を先頭に置く（受け口は大きい本文を開く前に、頭の ID トークンだけ確かめる）
    var body = Object.assign({ action: action, idToken: S.idToken }, data || {});
    return fetch(C.API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).then(function (res) { MS = res || {}; return res; });
  }
  function naka() {
    return MS.ms ? '（うち中 ' + H.sec(MS.ms) + (MS.msv ? '・LINE確認 ' + H.sec(MS.msv) : '') + '）' : '';
  }
  // 見本: ?demo＝名簿に1人 ／ ?demo=kyoudai＝兄弟 ／ ?demo=nashi＝名簿に結びが無い ／ ?demo=tomo＝友だちでない ／ ?demo=mae＝前に送った
  //       ?demo=shippai＝2枚目で断られる ／ ?demo=osoi＝2枚目で「この受付には足せません」（新しい受付で続ける）
  var DEMO_N = 0, DEMO_ID = 0;
  function demo(action, d) {
    var q = Q.get('demo');
    return new Promise(function (ok) {
      setTimeout(function () {
        if (action === 'rload') {
          if (q === 'tomo') return ok({ ok: false, known: false, error: '学習塾TRAIN の公式アカウントを友だち追加してから、もう一度開いてください。' });
          return ok({ ok: true, known: true, form: { maxMai: MAX_MAI },
            me: q === 'kyoudai' ? { students: ['見本 太郎', '見本 花子'], student: '' }
              : q === 'nashi' ? { students: [], student: '' } : { students: ['見本 太郎'], student: '見本 太郎' },
            sent: q === 'mae' ? { id: 'S0003', at: '2026/12/01 19:02:11', mai: '2' } : null });
        }
        if (!d.id) { DEMO_ID++; DEMO_N = 0; }
        if (q === 'shippai' && DEMO_N === 1) return ok({ ok: false, error: '写真を受け取れませんでした。写真を選び直してください。' });
        if (q === 'osoi' && d.id && DEMO_ID === 1) return ok({ ok: false, fresh: true, error: '時間がたったので、この受付には足せません。残りの写真は、もう一度送ってください。' });
        DEMO_N++;
        var id = 'S000' + DEMO_ID;
        ok({ ok: true, id: id, mai: DEMO_N, message: '【成績の写真】を送りました（受付番号 ' + id + '・' + DEMO_N + '枚）' });
      }, 300);
    });
  }

  // ---- 写真を小さくする ----
  function shrink(file) {
    return new Promise(function (ok, ng) {
      if (file.type && !/^image\//.test(file.type)) return ng(new Error('type'));
      var fr = new FileReader();
      fr.onerror = function () { ng(new Error('read')); };
      fr.onload = function () {
        var img = new Image();
        img.onerror = function () { ng(new Error('decode')); };
        img.onload = function () {
          var w = img.naturalWidth, h = img.naturalHeight, long = Math.max(w, h);
          if (!long) return ng(new Error('size'));
          var cut = function (max, q) {
            var k = Math.min(1, max / long), cv = document.createElement('canvas');
            cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
            var cx = cv.getContext('2d');
            cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
            cx.drawImage(img, 0, 0, cv.width, cv.height);
            return cv.toDataURL('image/jpeg', q);
          };
          var url = '', b64 = '';
          for (var i = 0; i < SIZES.length; i++) {
            url = cut(SIZES[i][0], SIZES[i][1]);
            b64 = url.slice(url.indexOf(',') + 1);
            if (b64.length <= MAX_B64) break;
          }
          if (!/^data:image\/jpeg/.test(url) || b64.length > MAX_B64) return ng(new Error('big'));
          ok({ b64: b64, thumb: cut(360, 0.7), w: w, h: h, small: long < 1200, sent: false });
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }
  function addFiles(files) {
    var room = maxMai() - S.photos.length - S.loading;
    var list = Array.prototype.slice.call(files || [], 0, Math.max(0, room));
    var over = (files || []).length > list.length, bad = 0;
    if (!list.length) { if (over) say('ng', '写真は ' + maxMai() + ' 枚までです', '入れ替えるときは、先に「外す」を押してください。'); return; }
    say('', '', '');
    S.loading += list.length; draw();
    var p = Promise.resolve();
    list.forEach(function (f) {
      p = p.then(function () {
        return shrink(f).then(function (ph) { S.photos.push(ph); }, function () { bad++; })
          .then(function () { S.loading--; draw(); });
      });
    });
    p.then(function () {
      if (bad) say('ng', '読めない写真がありました', bad + '枚を読めませんでした。別の写真を選ぶか、撮り直してください。');
      else if (over) say('ng', '写真は ' + maxMai() + ' 枚までです', '入りきらなかった写真は、このあともう一度送ってください。');
    });
  }

  // ---- 画面 ----
  function maxMai() { return Math.max(1, Math.min(MAX_MAI, +(S.data && S.data.form && S.data.form.maxMai) || MAX_MAI)); }
  function nokori() { return S.photos.filter(function (p) { return !p.sent; }); }
  function chips(box, list, isOn, onTap) {
    box.textContent = '';
    list.forEach(function (v) {
      var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(!!isOn(v)) }, v);
      b.onclick = function () { if (S.busy) return; onTap(v); draw(); };
      box.appendChild(b);
    });
  }
  function missing() {
    var nm = $('student').value.trim();
    if (!nm) return 'お子様のお名前を入れてください';
    // 姓だけで送らせない（12/2 実機の1件めが姓だけだった。同じ姓の生徒がいると取り違える）。名簿から入った名前はそのまま通す
    var meibo = S.data && S.data.me && S.data.me.students || [];
    if (meibo.indexOf(nm) < 0 && !/\s/.test(nm) && nm.length <= 3) return SEIMEI;
    if (S.loading) return '写真を読み込んでいます…';
    if (!nokori().length) return '写真を選んでください';
    return '';
  }
  function goText(miss) {
    if (S.busy) return '送っています…（' + S.prog + '枚目）';
    if (miss) return miss;
    if (!S.ready) return '準備しています…';
    return (S.uke ? '残りの写真 ' : '写真 ') + nokori().length + ' 枚を送る';
  }
  function drawThumbs() {
    var box = $('thumbs');
    box.textContent = '';
    S.photos.forEach(function (ph, i) {
      var t = el('div', { 'class': 'thumb' });
      t.appendChild(el('img', { src: ph.thumb, alt: (i + 1) + '枚目の写真' }));
      var cap = el('div', { 'class': 'cap' + (ph.small && !ph.sent ? ' warn' : '') });
      cap.appendChild(el('span', null, (i + 1) + '枚目' + (ph.sent ? '（送信済み）' : ph.small ? '（小さめ）' : '')));
      if (!ph.sent) {
        var del = el('button', { type: 'button', 'class': 'sub-btn' }, '外す');
        del.onclick = function () { if (S.busy) return; S.photos.splice(i, 1); draw(); };
        cap.appendChild(del);
      }
      t.appendChild(cap);
      box.appendChild(t);
    });
  }
  function draw() {
    var d = S.data;
    $('formCard').hidden = false; $('photoCard').hidden = false;

    var st = $('students');
    st.hidden = d.me.students.length < 2;
    chips(st, d.me.students, function (v) { return $('student').value.trim() === v; },
      function (v) { $('student').value = v; S.touched.student = 1; });

    $('maiMax').textContent = maxMai();
    drawThumbs();
    var full = S.photos.length + S.loading >= maxMai();
    $('pick').disabled = S.busy || full;
    $('pick').textContent = S.loading ? '写真を読み込んでいます…' : full ? '写真は ' + maxMai() + ' 枚までです'
      : S.photos.length ? '写真を足す' : '写真をえらぶ・撮る';
    var small = nokori().some(function (p) { return p.small; });
    $('photoNote').className = 'note' + (small ? ' warn' : '');
    $('photoNote').textContent = small ? '小さめの写真があります。字が読みにくいときは、近づいて撮り直してください（このまま送ることもできます）。'
      : S.photos.length ? '字が読めるかを、送る前に写真でお確かめください。' : '';

    var miss = missing(), go = $('go');
    go.disabled = S.busy || !!miss || !S.ready;
    go.textContent = goText(miss);
  }

  function fail(res, head) {
    if (res.relogin && !DEMO && !liff.isInClient()) { liff.logout(); location.reload(); return; }
    say('ng', head || '送れませんでした', res.error || '通信に失敗しました。電波のよい所でもう一度お試しください。写真は選んだままです。');
  }
  // 版69（12/8 ユーザー「届けのたびに公式アカウントに通知が出ると、問い合わせなのか欠席連絡なのか判別がつかない」）:
  // トークには何も出さない（前は liff.sendMessages で1行を出していた＝利用者の発言なので、公式アカウントに通知と未読が出る）。
  // 送った内容は画面に控えとして出す（../hikae.js。この端末の中だけ）。いつも false を返す＝呼ぶ側は「トークに出なかった」ときの文になる
  function tell(text) {
    try { if (window.TRAIN_HIKAE) window.TRAIN_HIKAE.nokosu(text, DEMO); } catch (e) {}
    return Promise.resolve(false);
  }
  // 1枚ずつ送る。1枚目で受付番号をもらい、2枚目からは同じ受付に足す。途中で止まったら、もう一度押すと続きから
  function send() {
    if (S.busy || !S.ready || missing()) return;
    var f = { seito: $('student').value.trim(), bikou: $('bikou').value.trim() };
    var total = S.photos.length, last = null, t1 = Date.now(), t2;
    S.busy = true; say('', '', '');
    function step() {
      var ph = nokori()[0];
      if (!ph) return Promise.resolve();
      S.prog = (S.photos.length - nokori().length + 1) + '／' + total;
      draw();
      return api('seiseki', S.uke ? { id: S.uke, photo: ph.b64 } : { f: f, photo: ph.b64 }).then(function (res) {
        if (!res || !res.ok) {
          // この受付にはもう足せない（時間切れ・枚数の上限）: 届いた分はそのまま、残りを新しい受付で続ける
          if (res && res.fresh && S.uke) {
            S.uke = '';
            S.photos = nokori(); total = S.photos.length;
            return step();
          }
          throw (res || {});
        }
        S.uke = res.id; last = res; ph.sent = true;
        return step();
      });
    }
    step().then(function () {
      S.busy = false; t2 = Date.now();
      keep({ student: f.seito });
      S.photos = []; S.uke = ''; $('bikou').value = '';
      return tell(last.message).then(function (sent) {
        H.add('送信: 受け口 ' + H.sec(t2 - t1) + naka() + ' → トークへ ' + H.sec(Date.now() - t2));
        say('ok', '写真 ' + last.mai + ' 枚を送りました（受付番号 ' + last.id + '）',
          (sent ? 'トークに受付のお知らせが届きます。' : '') + 'ありがとうございます。ほかにも送るときは、続けて選んで送ってください。');
        draw();
      });
    }).catch(function (res) {
      S.busy = false;
      var done = S.photos.length - nokori().length;
      if (done) {
        fail({ relogin: res && res.relogin, error: (res && res.error ? res.error + ' ' : '') + '届いた ' + done + ' 枚はそのまま受け付けています。下のボタンで、残りを送れます。' },
          '残りの写真を送れませんでした');
      } else fail(res && typeof res === 'object' && !(res instanceof Error) ? res : {});
      draw();
    });
  }

  // 受け口の返事を待たずに欄を出す（名前はこの端末の前回の分）
  function first() {
    var k = keep();
    S.data = { me: { students: [], student: '' }, form: { maxMai: MAX_MAI }, sent: null };
    $('student').value = k.student || '';
    say('', '', '');
    draw();
  }
  // 名簿の名前を欄に入れる（受け口の返事・前回の分のどちらでも）。利用者が自分で入れたあとは上書きしない
  function fillName(me) {
    var k = keep(), n = me.students.length;
    var pick = me.student || (n === 1 ? me.students[0] : '');
    if (S.touched.student) return;
    $('student').value = pick || (n ? '' : (k.student || ''));
    $('studentNote').textContent = n > 1 && !pick ? 'お名前を選んでください。' : pick ? 'ご兄弟のときは書き換えてください。' : '姓と名の両方をお書きください。';
  }
  // 版67: 前回の分（名簿の名前）をすぐ出す（受け口の返事で差し替える）。名簿に名前があった人の分だけ。S.ready は立てない＝返事が来るまで送れない
  function mae() {
    try {
      MAE = OB && !DEMO ? OB.dasu(OKEY) : null;
      var d = MAE && MAE.d;
      if (!d || !d.me || !Array.isArray(d.me.students) || !d.me.students.length) { MAE = null; return false; }
      S.data = { me: { students: d.me.students, student: d.me.student || '' }, form: { maxMai: MAX_MAI }, sent: null };
      fillName(S.data.me);
      draw();
      say('wait', '', OB.chuu(MAE.t));
      H.mark('前回の分');
      return true;
    } catch (e) { MAE = null; return false; }
  }
  // 覚えた分を消す。前回の分を出していたら、名前の欄を first() のときの形に戻す
  function kesu() {
    try { if (OB) OB.wasureru(OKEY); } catch (e) {}
    var dashita = !!MAE;
    MAE = null;
    if (!dashita || S.ready) return;
    S.data = { me: { students: [], student: '' }, form: { maxMai: MAX_MAI }, sent: null };
    S.touched = {};
    $('student').value = keep().student || '';
    $('studentNote').textContent = '';
    say('', '', '');
    draw();
  }
  var FURUI = ['新しい内容を確かめられませんでした', '電波のよい所で開き直してください。写真は、確かめが済んでから送れます。'];
  function load() {
    return api('rload').then(function (res) {
      H.mark('受け口' + naka()); H.show();
      if (!res.ok) {
        if (res.known === false) {
          kesu();
          $('formCard').hidden = true; $('photoCard').hidden = true;
          say('ng', '友だち追加が必要です', res.error || '');
          return;
        }
        if (MAE && !res.relogin) return say('ng', FURUI[0], FURUI[1]);
        kesu();
        return fail(res, '読み込めませんでした');
      }
      S.data = res; S.ready = true;
      try { if (OB && !DEMO) { if (res.me.students.length) OB.nokosu(OKEY, { me: res.me }); else OB.wasureru(OKEY); } } catch (e) {}
      fillName(res.me);
      if (res.sent) say('wait', '', '前回の受付: ' + res.sent.at.slice(0, 16) + '（' + (res.sent.mai ? res.sent.mai + '枚・' : '') + '受付番号 ' + res.sent.id + '）');
      else if (MAE && $('msg').className === 'msg wait') say('', '', '');   // 「前回の内容です」の1行を消す（写真の知らせが出ていたら残す）
      MAE = null;
      draw();
    }).catch(function (e) {
      if (MAE) return say('ng', FURUI[0], FURUI[1]);
      throw e;
    });
  }

  $('go').onclick = send;
  $('pick').onclick = function () { if (!S.busy) $('file').click(); };
  $('file').onchange = function () { var fs = $('file').files; addFiles(fs); $('file').value = ''; };
  $('student').oninput = function () {
    S.touched.student = 1;
    if (!S.data) return;
    var miss = missing(), go = $('go');   // 欄を作り直すと打っている字の位置が動くので、ボタンだけ直す
    go.disabled = S.busy || !!miss || !S.ready;
    go.textContent = goText(miss);
  };
  if (C.LABEL) { $('label').textContent = C.LABEL; $('label').hidden = false; }

  if (!DEMO && (!LIFF || !C.API_URL)) { say('ng', '準備中です', 'この画面はまだ設定が済んでいません。'); return; }
  first();
  H.mark('この画面');
  if (DEMO) { load(); return; }
  liff.init({ liffId: LIFF }).then(function () {
    if (!liff.isLoggedIn()) { try { if (OB) OB.wasureru(OKEY); } catch (e) {} liff.login({ redirectUri: location.href }); return; }
    S.idToken = liff.getIDToken();
    // 前回の分を出すのは、LINE の確かめが済んで、前に覚えた人と同じ LINE と分かったときだけ。
    // 別の人・確かめられないときは、この画面の覚えを消して、今までどおり受け口の返事を待つ
    var onaji = false;
    try { var di = liff.getDecodedIDToken(); onaji = !!(OB && di && di.sub && OB.hito(di.sub)); } catch (e) { onaji = false; }
    if (onaji) mae(); else { try { if (OB) OB.wasureru(OKEY); } catch (e) {} }
    // 版69: 端末に覚えた名前は、LINE の確かめが済んでから出す（別の人なら hito が消す）
    try { if (OB && di && di.sub) { ONAJI = true; if (!$('student').value) $('student').value = keep().student || ''; } } catch (e) {}
    H.mark('LINE の確かめ');
    return load();
  }).catch(function (e) {
    say('ng', '開けませんでした', 'LINE のトークのメニューから開き直してください。（' + (e && e.message || e) + '）');
  });
})();
