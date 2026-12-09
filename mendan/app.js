(function () {
  var C = window.TRAIN_CONFIG || {};
  var Q = new URLSearchParams(location.search);
  // liff.line.me/<ID>?test=1 で開くと、初めは ?liff.state=%3Ftest%3D1 の形で届く（liff.init のあとで ?test=1 になる）
  var DEMO = Q.has('demo'), TEST = Q.has('test') || /[?&]test(=|&|$)/.test(Q.get('liff.state') || '');
  var $ = function (id) { return document.getElementById(id); };
  // 時間の計測（hakaru.js）。古い hakaru.js が端末に残っていても、計測のせいで画面が止まらないようにくるむ
  var H0 = window.TRAIN_HAKARU || {}, H = {};
  ['mark', 'show', 'add', 'sec'].forEach(function (k) {
    H[k] = function (a) { try { return H0[k] ? H0[k](a) : ''; } catch (e) { return ''; } };
  });
  // 欄は受け口の返事（名前・面談の種類・空き枠）が来てから、そろえて出す。それまでは「読み込んでいます…」だけ（11/30。前は欄を先に出して、名前と空き枠があとから入っていた）
  // touched＝名前の欄を利用者が自分で入れた（送信のあとの読み直しで上書きしない）。dropped＝種類を替えたせいで外した枠の知らせ
  var S = { idToken: '', data: null, touched: false, course: '', date: '', time: '', busy: false, dropped: '', gakunen: '', gakkou: '', hokaGakunen: '' };
  // 版67: 前に開いたときの中身（名前・種類・空き枠・自分の予約）をこの端末に覚え、開いたらすぐ出す（../oboe.js）。
  // S.furui＝いま出しているのは前回の分（受け口の返事が来るまで、予約と取り消しは押せない）
  var OB = window.TRAIN_OBOE || null, OKEY = 'mendan', MAE = null;
  // 新規の面談だけ聞く欄（版56・12/4 ユーザー）: ふりがな・学年・在学校名。学年と学校の '*' は「その他（書く）」。
  //   学校の選択肢は体験申込（web\shinki\app.js の GAKKOU）と同じ。直すときは両方
  var SHINKI = '三者面談（新規）';
  var GRADES = ['小4', '小5', '小6', '中1', '中2', '中3', '高1', '高2', '高3'];
  var GAKKOU = {
    '小学生': ['日野六小', '日野五小', '豊田小', '旭が丘小', '日野七小', '日野二小'],
    '中学生': ['日野二中', '日野四中', '七生中', '大坂上中', '平山中', '日野一中', '石川中'],
    '高校生': ['日野台高', '南平高', '翔陽高', '日大明誠高', '八王子高', '八王子東高', '上水高', '国分寺高']
  };
  function dan() { var g = S.gakunen; return /^小/.test(g) ? '小学生' : /^中/.test(g) ? '中学生' : /^高/.test(g) ? '高校生' : ''; }
  // 面談の種類（見本用。本物は受け口の返事の courses を使う）
  var COURSES = [{ name: '三者面談', min: 30 }, { name: '三者面談（新規）', min: 45 }];

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    for (var k in (attrs || {})) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  // 試験のとき: CSP が止めた通信先を画面の下に出す（LIFF の通信先を実機で確かめる用）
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

  // ---- 受け口との通信 ----
  function api(action, data) {
    if (DEMO) return demo(action, data);
    var body = Object.assign({ action: action, idToken: S.idToken }, data || {});
    return fetch(C.API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).then(function (res) { MS = res || {}; return res; });
  }
  // 受け口の中でかかった時間（受け口が ms・msv を返すとき＝版5から。無ければ何も出さない）
  var MS = {};
  function naka() {
    return MS.ms ? '（うち中 ' + H.sec(MS.ms) + (MS.msv ? '・LINE確認 ' + H.sec(MS.msv) : '') + '）' : '';
  }
  // 見本: ?demo＝名簿の名前 ／ ?demo=zenkai＝前回入れた名前 ／ ?demo=kyoudai＝兄弟（前回は花子）／ ?demo=erabu＝名簿に兄弟・前回なし ／ ?demo=kara＝何も無い
  //   版77: ?demo=ko＝結んだ生徒が1人（選ぶだけ）／ ?demo=ko2＝結んだ兄弟2人（前回は花子）
  // &machi=3000 を付けると、返事が来るまでの時間（ミリ秒）を延ばせる（読み込み中の画面を見る用）
  var DM = Q.get('demo'), SH = ['三者面談（新規）'];
  var DEMO_DB = {
    me: DM === 'zenkai' ? { name: 'やまだ', student: '山田 太郎', students: ['山田 太郎'], kioku: true, known: true }
      : DM === 'kyoudai' ? { name: 'やまだ', student: '山田 花子', students: ['山田 太郎', '山田 花子'], kioku: true, known: true }
      : DM === 'erabu' ? { name: 'やまだ', student: '山田 太郎、山田 花子', students: ['山田 太郎', '山田 花子'], kioku: false, known: true }
      : DM === 'kara' ? { name: 'やまだ', student: '', students: [], kioku: false, known: true }
      : DM === 'ko' ? { name: 'やまだ', student: 'た', students: ['た'], kioku: true, known: true, ko: [{ namae: '山田 太郎', gakunen: '中２' }] }
      : DM === 'ko2' ? { name: 'やまだ', student: '山田花子', students: ['山田花子'], kioku: true, known: true,
                         ko: [{ namae: '山田 太郎', gakunen: '中２' }, { namae: '山田 花子', gakunen: '小５' }] }
      : { name: 'やまだ', student: '山田 太郎', students: ['山田 太郎'], kioku: false, known: true },
    courses: COURSES,
    // x＝その枠を取れない種類（受け口が付ける）。18:40 は新規で取れない。12/2 は 18:40 しか空いていない。12/3 は 18:40 が埋まっている（新規の 18:10 は取れない）
    slots: [
      { date: '2026-12-01', time: '18:10', label: '12/1（火）' }, { date: '2026-12-01', time: '18:40', label: '12/1（火）', x: SH },
      { date: '2026-12-01', time: '21:50', label: '12/1（火）' }, { date: '2026-12-02', time: '18:40', label: '12/2（水）', x: SH },
      { date: '2026-12-03', time: '18:10', label: '12/3（木）', x: SH }, { date: '2026-12-03', time: '21:50', label: '12/3（木）' },
      { date: '2026-12-04', time: '18:10', label: '12/4（金）' }, { date: '2026-12-05', time: '18:10', label: '12/5（土）' }
    ],
    mine: Q.get('demo') === 'mine' ? [{ id: '9000001', date: '2026-11-30', time: '18:10', end: '18:40',
      course: '三者面談', status: '予約リクエスト', student: '山田 太郎', label: '11/30（月）' }] : []
  };
  function demo(action, d) {
    return new Promise(function (ok) {
      setTimeout(function () {
        if (action === 'load') return ok(Object.assign({ ok: true }, DEMO_DB));
        if (action === 'book') return ok({ ok: true, id: '9000002', label: '12/1（火）', time: d.time, end: '18:40',
          course: d.course, message: '【面談予約】12/1（火） ' + d.time + ' ' + d.course });
        ok({ ok: true, message: '【予約取消】' });
      }, action === 'load' && +Q.get('machi') || 300);
    });
  }

  // ---- 画面 ----
  function draw() {
    var d = S.data;
    $('formCard').hidden = false;
    if (!S.course) S.course = d.courses[0].name;
    // 版77: 塾が結んだ生徒がいる家庭は、その生徒から選ぶだけ（手で書く欄は出さない）。新規の面談のときだけ、今までどおり書く
    var ko = d.me.ko || [], erabu = ko.length > 0 && S.course !== SHINKI, now = $('student').value.trim();
    var isKo = function (v) { return ko.some(function (k) { return key(k.namae) === key(v); }); };
    // 版78（12/9 ユーザー「該当するものがない場合とかあったほうがよい」）: 一覧の最後に「この中にいない」。押すと手で書く欄を出す（S.hoka）
    if (erabu && now && !isKo(now) && !S.hoka) { $('student').value = koPick(d.me); now = $('student').value; }   // 新規から戻したとき
    if (!erabu && ko.length && now && isKo(now)) { $('student').value = ''; now = ''; }                 // 新規の面談は別のお子さま
    var st = $('students');
    st.textContent = '';
    $('student').hidden = erabu && !S.hoka;
    drawHoka(erabu && !!S.hoka);
    if (erabu) {
      st.hidden = false;
      ko.forEach(function (k) {
        var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(!S.hoka && key(now) === key(k.namae)) }, k.namae);
        if (k.gakunen) b.appendChild(el('small', null, k.gakunen));
        b.onclick = function () { S.hoka = false; $('student').value = k.namae; S.touched = true; $('studentNote').textContent = ''; draw(); };
        st.appendChild(b);
      });
      var nb = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(!!S.hoka) }, 'この中にいない');
      nb.onclick = function () {
        if (S.hoka) return;
        S.hoka = true; S.touched = true;
        $('student').value = '';
        $('studentNote').textContent = 'お子さまのお名前を書いてください。';
        draw();
        $('student').focus();
      };
      st.appendChild(nb);
    } else {
      // 名前が2人以上あるとき（兄弟）は、欄の上にボタンを出して選べるようにする
      var names = ko.length ? [] : (d.me.students || []);
      st.hidden = names.length < 2;
      names.forEach(function (v) {
        var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(now === v) }, v);
        b.onclick = function () { $('student').value = v; S.touched = true; $('studentNote').textContent = ''; draw(); };
        st.appendChild(b);
      });
    }

    var cs = $('courses'); cs.textContent = '';
    // その種類で取れる枠か。受け口が枠ごとに x（取れない種類）を付けてくる: 新規（45分）は 18:40 から取れない・終わりまでに埋まった枠がある時刻も取れない
    var can = function (s, course) { return !(s.x && s.x.indexOf(course) >= 0); };
    d.courses.forEach(function (c) {
      var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(S.course === c.name) }, c.name);
      b.appendChild(el('small', null, c.min + '分'));
      b.onclick = function () {
        // 選んであった枠が、替えた種類では取れないとき: 外して理由を1行出す
        var cur = d.slots.filter(function (s) { return s.date === S.date && s.time === S.time; })[0];
        S.dropped = (cur && !can(cur, c.name))
          ? c.name + 'は' + c.min + '分のため、' + cur.label + ' ' + cur.time + '〜 は選べません。別の時刻を選んでください。' : '';
        if (S.dropped) S.time = '';
        S.course = c.name; draw();
      };
      cs.appendChild(b);
    });
    $('coursesNote').textContent = S.dropped;
    drawShinki();

    var open = d.slots.filter(function (s) { return can(s, S.course); });
    var days = [], seen = {};
    open.forEach(function (s) { if (!seen[s.date]) { seen[s.date] = 1; days.push(s); } });
    if (S.date && !seen[S.date]) { S.date = ''; S.time = ''; }
    var ds = $('dates'); ds.textContent = '';
    days.forEach(function (s) {
      var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(S.date === s.date) }, s.label);
      b.onclick = function () { S.date = s.date; S.time = ''; S.dropped = ''; draw(); };
      ds.appendChild(b);
    });
    $('datesNote').textContent = days.length ? '' : 'いま受け付けられる枠がありません。お手数ですがトークでご相談ください。';

    var ts = $('times'); ts.textContent = '';
    var times = open.filter(function (s) { return s.date === S.date; });
    if (S.time && !times.some(function (s) { return s.time === S.time; })) S.time = '';
    times.forEach(function (s) {
      var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(S.time === s.time) }, s.time + '〜');
      b.onclick = function () { S.time = s.time; S.dropped = ''; draw(); };
      ts.appendChild(b);
    });
    $('timesBox').hidden = !S.date;

    var go = $('go');
    var pick = days.filter(function (s) { return s.date === S.date; })[0];
    go.disabled = S.busy || S.furui || !(S.date && S.time);
    go.textContent = S.busy ? '送っています…' : (S.date && S.time)
      ? (S.furui ? '空き枠を確かめています…' : pick.label + ' ' + S.time + '〜 でリクエストする') : '日にちと時刻を選んでください';
    $('raceBox').hidden = !(TEST && S.date && S.time);

    var mc = $('mineCard'), m = $('mine'); m.textContent = '';
    mc.hidden = !d.mine.length;
    d.mine.forEach(function (r) {
      var row = el('div', { 'class': 'row' });
      var left = el('div');
      left.appendChild(el('div', { 'class': 'when' }, r.label + ' ' + r.time + (r.end ? '〜' + r.end : '')));
      var st = el('span', { 'class': 'st' + (r.status === '予約確定' ? ' ok' : '') },
        r.status === '予約確定' ? '確定' : r.status === '予約リクエスト' ? '確認中' : r.status);
      left.appendChild(st);
      left.appendChild(document.createTextNode(' ' + r.course + (r.student ? '・' + r.student : '')));
      var x = el('button', { type: 'button', 'class': 'sub-btn' }, '取り消す');
      x.onclick = function () { cancel(r); };
      row.appendChild(left); row.appendChild(x);
      m.appendChild(row);
    });
  }

  // 版79（12/9 ユーザー）: 「この中にいない」で名前を書くときは学年も選ぶ（新規の面談の学年と同じ GRADES・要る）。
  //   「その他（書く）」は出さない＝受け口（bookNaka_）は選択肢に無い学年を断る。選んだ学年は Q列「学年」に入り、カレンダーに「中２」などが付く
  function hokaOn() { var ko = (S.data && S.data.me && S.data.me.ko) || []; return ko.length > 0 && S.course !== SHINKI && !!S.hoka; }
  function drawHoka(on) {
    $('hokaBox').hidden = !on;
    if (!on) return;
    var box = $('hokaGakunen'); box.textContent = '';
    GRADES.forEach(function (g) {
      var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(S.hokaGakunen === g) }, g);
      b.onclick = function () { S.hokaGakunen = g; S.touched = true; draw(); };
      box.appendChild(b);
    });
  }

  // 新規の欄（種類が「三者面談（新規）」のときだけ出す）。入れた字は種類を替えても消さない
  function drawShinki() {
    var on = S.course === SHINKI;
    $('shinkiBox').hidden = !on;
    if (!on) return;
    var gs = $('gakunen'); gs.textContent = '';
    GRADES.concat(['*']).forEach(function (g) {
      var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(S.gakunen === g) }, g === '*' ? 'その他' : g);
      b.onclick = function () {
        if (dan() !== (/^小/.test(g) ? '小学生' : /^中/.test(g) ? '中学生' : /^高/.test(g) ? '高校生' : '')) S.gakkou = '';   // 小中高が替われば学校を選び直す
        S.gakunen = g; draw();
        if (g === '*') $('gakunenText').focus();
      };
      gs.appendChild(b);
    });
    $('gakunenText').hidden = S.gakunen !== '*';
    var list = GAKKOU[dan()];
    var ks = $('gakkou'); ks.textContent = '';
    ks.hidden = !list;
    (list || []).concat(list ? ['*'] : []).forEach(function (k) {
      var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(S.gakkou === k) }, k === '*' ? 'その他' : k);
      b.onclick = function () { S.gakkou = k; draw(); if (k === '*') $('gakkouText').focus(); };
      ks.appendChild(b);
    });
    // 選ぶ形のときは「その他」を押したら書く欄。学年が その他・未選択 のときは書く欄だけ
    $('gakkouText').hidden = !!list && S.gakkou !== '*';
    $('gakkouText').placeholder = list ? '学校名をお書きください' : '例：日野二中';
  }
  function shinkiBody() {
    var g = S.gakunen === '*' ? $('gakunenText').value.trim() : S.gakunen;
    var k = (GAKKOU[dan()] && S.gakkou !== '*') ? S.gakkou : $('gakkouText').value.trim();
    return { seitoKana: $('kana').value.trim(), gakunen: g, gakkou: k };
  }
  // 足りない欄の名前（無ければ ''）。受け口も同じことを確かめる
  function shinkiTarinai() {
    if (S.course !== SHINKI) return '';
    var b = shinkiBody();
    if (!b.seitoKana) return 'kana';
    if (!b.gakunen) return S.gakunen === '*' ? 'gakunenText' : 'gakunen';
    if (!b.gakkou) return (GAKKOU[dan()] && S.gakkou !== '*') ? 'gakkou' : 'gakkouText';
    return '';
  }

  // 名前の欄に、受け口が返した名前を入れる（前に入れた名前。無ければ塾の名簿の名前）。利用者がもう入れていたらそのまま。
  // 版7 までの受け口は students・kioku を返さない（そのときは今までどおり名簿の名前だけ）
  function key(s) { return String(s || '').replace(/\s+/g, ''); }
  // 版77: 結んだ生徒から初めに選んでおく名前（1人ならその人・兄弟なら前回の名前の人。決まらなければ空＝選んでもらう）
  function koPick(me) {
    var ko = me.ko || [];
    if (ko.length === 1) return ko[0].namae;
    var hit = me.kioku ? ko.filter(function (k) { return key(k.namae) === key(me.student); })[0] : null;
    return hit ? hit.namae : '';
  }
  function fillName(me) {
    if (S.touched) return;
    if (me.ko && me.ko.length) {
      $('student').value = koPick(me);
      $('studentNote').textContent = $('student').value ? '' : 'お子さまを選んでください。';
      return;
    }
    var many = (me.students || []).length > 1;
    var v = (me.kioku || !many) ? (me.student || '') : '';   // 名簿に兄弟が並んでいて前回が無いときは、選んでもらう
    $('student').value = v;
    $('studentNote').textContent = !v ? (many ? 'お名前を選んでください。' : '')
      : me.kioku ? '前回のお名前を入れました。' + (many ? 'ほかのお子様のときは、上から選ぶか書き換えてください。' : 'ご兄弟のときは書き換えてください。')
      : '塾の名簿から入れました。ご兄弟のときは書き換えてください。';
  }

  // 版67: 前回の分をすぐ出す（受け口の返事で差し替える）
  function mae() {
    try {
      MAE = OB && !DEMO ? OB.dasu(OKEY) : null;
      var d = MAE && MAE.d;
      if (!d || !d.me || !d.me.known || !Array.isArray(d.slots) || !Array.isArray(d.courses) || !d.courses.length || !Array.isArray(d.mine)) { MAE = null; return false; }
      S.data = d; S.furui = true;
      fillName(d.me);
      draw();
      say('wait', '', OB.chuu(MAE.t));
      H.mark('前回の分');
      return true;
    } catch (e) { MAE = null; S.furui = false; return false; }
  }
  function kesu() {
    try { if (OB) OB.wasureru(OKEY); } catch (e) {}
    MAE = null; S.furui = false; S.data = null; $('formCard').hidden = true; $('mineCard').hidden = true;
  }
  function load(keepMsg) {
    return api('load').then(function (res) {
      if (!keepMsg) { H.mark('受け口' + naka()); H.show(); }
      if (!res.ok) {
        if (MAE && S.furui && !res.relogin) return say('ng', '新しい空き枠を読み込めませんでした', '電波のよい所で開き直してください。');
        if (S.furui) kesu();
        return fail(res, S.data ? '' : '読み込めませんでした');
      }
      S.furui = false; MAE = null;
      try { if (OB && !DEMO) { if (res.me && res.me.known) OB.nokosu(OKEY, res); else OB.wasureru(OKEY); } } catch (e) {}
      S.data = res;
      fillName(res.me);
      if (!res.courses.some(function (c) { return c.name === S.course; })) S.course = '';
      if (!res.me.known) {   // 友だちでない人には空き枠を出さない（受け口も返さない）
        $('formCard').hidden = true; $('mineCard').hidden = true;
        say('ng', '友だち追加が必要です', '学習塾TRAIN の公式アカウントを友だち追加してから、トークのメニューから開いてください。');
        return;
      }
      if (!keepMsg) say('', '', '');
      draw();
    });
  }
  function fail(res, head) {
    if (res.relogin && !DEMO && !liff.isInClient()) { liff.logout(); location.reload(); return; }
    say('ng', head || '送れませんでした', res.error || '通信に失敗しました。電波のよい所でもう一度お試しください。');
  }
  // 版69（12/8 ユーザー「届けのたびに公式アカウントに通知が出ると、問い合わせなのか欠席連絡なのか判別がつかない」）:
  // トークには何も出さない（前は liff.sendMessages で1行を出していた＝利用者の発言なので、公式アカウントに通知と未読が出る）。
  // 送った内容は画面に控えとして出す（../hikae.js。この端末の中だけ）。いつも false を返す＝呼ぶ側は「トークに出なかった」ときの文になる
  function tell(text) {
    try { if (window.TRAIN_HIKAE) window.TRAIN_HIKAE.nokosu(text, DEMO); } catch (e) {}
    return Promise.resolve(false);
  }
  function bookBody() {
    var b = { date: S.date, time: S.time, course: S.course, student: $('student').value.trim(), note: $('note').value.trim() };
    if (S.course === SHINKI) b.shinki = shinkiBody();
    else if (S.hoka) { b.hoka = true; b.gakunen = S.hokaGakunen; }   // 版78: 一覧にいない子の名前を手で書いた・版79: 学年も
    return b;
  }
  function book() {
    if (S.busy || S.furui) return;
    if (!$('student').value.trim()) {
      if ($('student').hidden) { say('ng', 'お子さまを選んでください', ''); $('students').scrollIntoView({ block: 'center' }); return; }
      say('ng', '生徒の名前を入れてください', ''); $('student').focus(); return;
    }
    if (hokaOn() && GRADES.indexOf(S.hokaGakunen) < 0) { say('ng', 'お子さまの学年を選んでください', ''); $('hokaBox').scrollIntoView({ block: 'center' }); return; }
    var t = shinkiTarinai();
    if (t) {
      say('ng', { kana: '生徒の名前のふりがなを入れてください', gakunen: '学年を選んでください', gakunenText: '学年を書いてください',
                  gakkou: '在学校名を選んでください', gakkouText: '在学校名を書いてください' }[t], '');
      var f = $(t); if (f.tagName === 'INPUT') f.focus(); else f.scrollIntoView({ block: 'center' });
      return;
    }
    S.busy = true; draw();
    var t1 = Date.now(), t2;
    api('book', bookBody()).then(function (res) {
      S.busy = false; t2 = Date.now();
      if (!res.ok) { fail(res); return load(true); }
      S.date = ''; S.time = ''; $('note').value = '';
      $('kana').value = ''; $('gakunenText').value = ''; $('gakkouText').value = ''; S.gakunen = ''; S.gakkou = '';
      return tell(res.message).then(function (sent) {
        H.add('送信: 受け口 ' + H.sec(t2 - t1) + naka() + ' → トークへ ' + H.sec(Date.now() - t2));
        say('ok', res.label + ' ' + res.time + '〜' + res.end + ' でリクエストしました',
          sent ? 'トークに受付のお知らせが届きます。日時が確定したら、あらためてご連絡します。'
               : '日時が確定したら、LINE でご連絡します。');
        return load(true);
      });
    }).catch(function () { S.busy = false; fail({}); draw(); });
  }
  function cancel(r) {
    if (S.furui) return;
    if (S.busy || !confirm(r.label + ' ' + r.time + '〜 の予約を取り消しますか？')) return;
    S.busy = true; draw();
    api('cancel', { id: r.id }).then(function (res) {
      S.busy = false;
      if (!res.ok) { fail(res); return load(true); }
      return tell(res.message).then(function () {
        say('ok', '予約を取り消しました', '');
        return load(true);
      });
    }).catch(function () { S.busy = false; fail({}); draw(); });
  }
  // 試験: 同じ枠に2件を同時に送り、片方だけ取れることを見る
  function race() {
    var b = bookBody();
    say('wait', '', '同時に2回送っています…');
    Promise.all([api('book', b), api('book', b)]).then(function (rs) {
      var won = rs.filter(function (r) { return r.ok; }).length;
      say(won === 1 ? 'ok' : 'ng', '試験の結果：取れたのは ' + won + ' 件（1件なら正しい）',
        rs.map(function (r) { return r.ok ? '○ ' + r.id : '✕ ' + r.error; }).join(' ／ '));
      return load(true);
    });
  }

  $('go').onclick = book;
  $('race').onclick = race;
  $('student').oninput = function () { S.touched = true; $('studentNote').textContent = ''; if (S.data) draw(); };
  if (C.LABEL) { $('label').textContent = C.LABEL; $('label').hidden = false; }

  if (!DEMO && (!C.LIFF_ID || !C.API_URL)) { say('ng', '準備中です', 'この画面はまだ設定が済んでいません。'); return; }
  // ここでは欄を出さない。index.html の「読み込んでいます…」のまま受け口の返事を待ち、load() が名前・種類・空き枠をそろえて出す
  H.mark('この画面');
  if (DEMO) { load(); return; }
  liff.init({ liffId: C.LIFF_ID }).then(function () {
    if (!liff.isLoggedIn()) { liff.login({ redirectUri: location.href }); return; }
    S.idToken = liff.getIDToken();
    // 前回の分は、LINE の確かめが済み、前に覚えた人と同じ LINE のときだけ出す（確かめの前には出さない＝共用の端末で前の人の中身を見せない）
    try { var di = liff.getDecodedIDToken(); if (OB && di && di.sub && OB.hito(di.sub)) mae(); else kesu(); } catch (e) {}
    H.mark('LINE の確かめ');
    return load();
  }).catch(function (e) {
    say('ng', '開けませんでした', 'LINE のトークのメニューから開き直してください。（' + (e && e.message || e) + '）');
  });
})();
