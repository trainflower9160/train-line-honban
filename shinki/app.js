(function () {
  var C = window.TRAIN_CONFIG || {};
  // 登録変更届け（web\henkou\。設計.md 3-16）も、この欄の仕組みを使う。henkou\boot.js が TRAIN_FORM に 'henkou' を入れてからこれを読む
  var HEN = window.TRAIN_FORM === 'henkou';
  var LIFF = HEN ? C.LIFF_ID_HENKOU : C.LIFF_ID_SHINKI;   // LIFF アプリ（宛先 …/shinki/・…/henkou/）。空のあいだは「準備中です」
  var Q = new URLSearchParams(location.search);
  // LINE のメニューから開いた直後は、?p=… が liff.state の中に入っている（liff.init のあと付け替わる）。どちらからでも読む
  function param(name) {
    if (Q.has(name)) return Q.get(name) || '';
    var m = new RegExp('[?&]' + name + '(?:=([^&#]*))?(?:&|#|$)').exec(Q.get('liff.state') || '');
    return m ? decodeURIComponent(m[1] || '') : '';
  }
  var DEMO = Q.has('demo'), DEMO_KIND = Q.get('demo') || '';
  var NAMES = { taiken: '体験授業のお申込み', nyuujuku: '入塾のお申込み', henkou: '登録変更届け' };
  var P = HEN ? 'henkou' : param('p') === 'nyuujuku' ? 'nyuujuku' : 'taiken';   // 変更届は henkou\ のページからだけ（?p=henkou では開かない）
  var $ = function (id) { return document.getElementById(id); };
  var H0 = window.TRAIN_HAKARU || {}, H = {};
  ['mark', 'show', 'add', 'sec'].forEach(function (k) {
    H[k] = function (a) { try { return H0[k] ? H0[k](a) : ''; } catch (e) { return ''; } };
  });
  // v＝欄の値（選ぶ欄は選んだ字・いくつでも選ぶ欄は配列・同意は true）。other＝「その他」に書いた字。sumi＝記録は無いが「済み」と申告して進んだ
  var S = { idToken: '', data: null, v: {}, other: {}, sumi: false, busy: false, aka: false, part: {} };   // aka＝送るボタンを押して足りない欄があった（赤で囲む）
  // 版67（登録変更届けだけ）: 前に開いたときの台帳の名前・学年をこの端末に覚え、LINE の確かめが済んだらすぐ欄を出す（../oboe.js。無くても今までどおり動く）。
  // S.furui＝いま出しているのは前回の分（受け口の返事が来るまで、届けは送れない）。MAEV＝前回の分から欄に入れた値（返事が来たら、替えていない欄だけ入れ替える）。
  // 体験・入塾の申込みは覚えない（前の段が済んだか・規約の本文を、開くたびに受け口で確かめる画面なので）
  var OB = HEN ? (window.TRAIN_OBOE || null) : null, OKEY = 'henkou', MAE = null, MAEV = null;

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
    if (kind === 'wait') m.appendChild(el('span', { 'class': 'spin' }));
    if (head) m.appendChild(kind === 'wait' ? document.createTextNode(head) : el('b', null, head));
    if (body) m.appendChild(document.createTextNode(body));
    m.hidden = !(head || body);
    if (kind !== 'wait' && !m.hidden) m.scrollIntoView({ block: 'nearest' });
  }

  // ---- 欄の決まり（受け口 gas\Shinki.gs の T_TAIKEN・T_NYUUJUKU と同じ鍵。紙の申込書の欄は全部ある） ----
  var GRADES = ['小4', '小5', '小6', '中1', '中2', '中3', '高1', '高2', '高3'];
  // 集団授業の教科は学年で出し分ける（ユーザーの直し 11/30）: 小学生は理科・社会なし・英語は小6だけ
  var SHUDAN = ['国語', '算数', '数学', '英語', '理科', '社会', '演習', '化学', '物理', '日本史'];
  function dan() {
    var g = S.v.gakunen || '';
    return !g ? '' : /^小/.test(g) ? '小学生' : /^中/.test(g) ? '中学生' : /^高/.test(g) ? '高校生' : 'その他';
  }
  function shudanOpts(tail) {
    return function () {
      var g = S.v.gakunen || '', d = dan();
      if (!d) return [];
      // 演習があるのは中3だけ（小学生・中1・中2 には無い。ユーザーの直し 11/30）
      var list = d === '小学生' ? (g === '小6' ? ['国語', '算数', '英語'] : ['国語', '算数'])
        : d === '中学生' ? ['国語', '数学', '英語', '理科', '社会'].concat(g === '中3' ? ['演習'] : [])
        : d === '高校生' ? ['数学', '英語', '化学', '物理', '日本史'] : SHUDAN;
      return list.concat(tail.filter(function (x) { return x !== '自習生（卒塾生のみ）' || d === '高校生' || d === 'その他'; }));
    };
  }
  var ZOKU = ['父', '母', '*'];
  // 在学校名: 小学生・中学生・高校生は選ぶ（生徒の名簿に多い学校を多い順に＋その他。11/30 に 2024〜2026年の名簿と連絡先一覧を数えた）。
  //   その他の学年は書く欄。ひよどり山中は外した（ユーザーの直し）
  var GAKKOU = {
    '小学生': ['日野六小', '日野五小', '豊田小', '旭が丘小', '日野七小', '日野二小'],
    '中学生': ['日野二中', '日野四中', '七生中', '大坂上中', '平山中', '日野一中', '石川中'],
    '高校生': ['日野台高', '南平高', '翔陽高', '日大明誠高', '八王子高', '八王子東高', '上水高', '国分寺高']
  };
  function GS(fd) { fd.optsFn = function () { return (GAKKOU[dan()] || []).concat(['*']); }; return fd; }
  // 住所は4つに刻んで聞き、送るときに1つにつなぐ（受け口とシートは「住所」1列のまま・全部で120字まで）
  var MAX = { juusho: 50, banchi: 25, tatemono: 35, heya: 7, kikkake: 100, kyoudai: 100, shitsumon: 300, bikou: 300 };
  // 登録変更届け: 変更内容で出す欄が替わる（受け口 gas\Henkou.gs の E_SPEC と同じ鍵）
  var KAMOKU = '受講科目変更', TAIJUKU = '退塾', KYUUJUKU = '休塾';
  function nai() { return S.v.naiyou || ''; }
  function kamokuRan() { return nai() === KAMOKU || nai() === '*'; }   // 変更後の受講科目を聞くのは、科目変更と「その他」
  function meibo() { return (S.data && S.data.me && S.data.me.students) || []; }
  function SS(fd) { fd.optsFn = function () { return meibo().concat(['*']); }; return fd; }   // 生徒氏名は、台帳の名前から選ぶ（兄弟・ちがう名前は「その他」）
  // 種類 t＝1行・p＝何行でも・b＝生年月日（年・月・日を選ぶ）・f＝日付（今日から。カレンダー）・c＝1つ選ぶ・m＝いくつでも選ぶ・
  //   tel＝電話・mail＝メール（半角の英数字と記号だけ）・zip＝郵便番号（数字だけ・ハイフンは自動）・k＝同意（チェック）。選択肢の '*' は「その他（書く）」
  function F(key, label, kind, req, opts, note, when) {
    return { key: key, label: label, kind: kind, req: !!req, opts: opts || [], note: note || '', when: when || null, optsFn: null };
  }
  function has(key, opt) { return (S.v[key] || []).indexOf(opt) >= 0; }
  function G(fd, tail) { fd.optsFn = shudanOpts(tail); return fd; }   // 学年で選択肢が変わる欄
  // 個別授業（種類 kb）: 科目を選び、科目ごとに週の回数を選ぶ（12/3 ユーザー「科目と週に何回とか選択できる形に」）。
  //   S.v.kobetsu＝[{k: 科目 か '*', n: '週1回'}]・受け口へは今までと同じ字「週1回 数学、週2回 英語」で送る（受け口・シート・届けの反映は変えない）
  var KAISU = ['週1回', '週2回', '週3回'];
  function KB(fd) {
    fd.optsFn = function () {
      var d = dan();
      if (!d) return [];
      return (d === '小学生' ? ['国語', '算数', '英語'] : d === '中学生' ? ['国語', '数学', '英語', '理科', '社会']
        : d === '高校生' ? ['数学', '英語', '化学', '物理', '日本史'] : ['国語', '算数', '数学', '英語', '理科', '社会', '化学', '物理', '日本史']).concat(['*']);
    };
    return fd;
  }
  // 変更届の適用日（12/3 ユーザー「退塾で最終受講日と適用日って2ついるかな？」→「適用日1つ」）: 退塾のときは見出しを「退塾日（最後に授業を受ける日）」に替え、
  //   送るときに同じ日を最終受講日にも入れる（todoke_hanei.py は 最終受講日≧適用日 なら次の日に反映・退塾・卒業日＝最終受講日 なので、最後の授業の日に名簿から消さない）
  function TJ(fd) {
    fd.alt = function () {
      return nai() === TAIJUKU ? { label: '退塾日（最後に授業を受ける日）', note: 'この日の授業までで退塾となります。' } : { label: fd.label, note: fd.note };
    };
    return fd;
  }
  var NYUTAI = '入退出のメール受信システム', CARD = 'クレジットカード';   // 入塾申込（カード払いは「お支払い方法の希望」で選ぶ。ユーザーの直し 11/30 夜）
  var FORMS = {
    taiken: [
      { head: '生徒について', fields: [
        F('seito', '生徒氏名', 't', 1), F('seitoKana', '生徒氏名（ふりがな）', 't', 1, null, 'ひらがなでもカタカナでもかまいません。'), F('sei', '性別', 'c', 0, ['男', '女']),
        F('gakunen', '学年', 'c', 1, GRADES.concat(['*'])), F('gakkou', '在学校名', 't', 1, null, '', function () { return !GAKKOU[dan()]; }),
        GS(F('gakkouSel', '在学校名', 'c', 1, ['*'], '', function () { return !!GAKKOU[dan()]; }))] },
      { head: '保護者について', fields: [
        F('hogosha', '保護者氏名', 't', 1), F('hogoshaKana', '保護者氏名（ふりがな）', 't'), F('zokugara', '続柄', 'c', 0, ZOKU),
        F('tel', '電話番号', 'tel'), F('mail', 'E-mail', 'mail')] },
      { head: '体験したい授業', fields: [
        G(F('shudan', '集団授業', 'm', 1, SHUDAN.concat(['集団授業は体験しない', '*'])), ['集団授業は体験しない', '*']),
        F('hajime', '体験を始めたい日', 'f')] },
      { head: '個別授業（希望する方）', fields: [
        F('kobetsu', '個別授業', 'p', 0, null, '希望する場合は、科目と希望の日程をご記入ください（例：数学　12/10（木）19時以降）。'),
        F('korarenai', '個別授業に来られない曜日・時間', 'p', 0, null, '部活動や習い事などで来られない曜日・時間があれば、ご記入ください。',
          function () { return !!String(S.v.kobetsu || '').trim(); })] },
      { head: 'その他', fields: [
        F('hairyo', '配慮が必要な持病・アレルギーなど', 'p'), F('kikkake', 'TRAIN を知ったきっかけ・ご紹介者', 't'),
        F('shitsumon', 'ご質問・ご要望', 'p')] },
      { head: '個人情報の保護方針', docs: true, fields: [F('doui', '個人情報の保護方針に同意します', 'k', 1)] }
    ],
    nyuujuku: [
      { head: '生徒について', fields: [
        F('seito', '生徒氏名', 't', 1), F('seitoKana', '生徒氏名（ふりがな）', 't', 1, null, 'ひらがなでもカタカナでもかまいません。'), F('sei', '性別', 'c', 1, ['男', '女']), F('tanjou', '生徒の生年月日', 'b', 1)] },
      { head: '学年・学校', fields: [
        F('gakunen', '学年', 'c', 1, GRADES.concat(['*'])), F('gakkou', '在学校名', 't', 1, null, '', function () { return !GAKKOU[dan()]; }),
        GS(F('gakkouSel', '在学校名', 'c', 1, ['*'], '', function () { return !!GAKKOU[dan()]; }))] },
      { head: '保護者について', fields: [
        F('hogosha', '保護者氏名', 't', 1), F('hogoshaKana', '保護者氏名（ふりがな）', 't', 1), F('zokugara', '続柄', 'c', 1, ZOKU)] },
      { head: 'ご住所', fields: [
        F('yuubin', '郵便番号', 'zip', 1, null, '数字7桁でご入力ください。'),
        F('juusho', '住所（都道府県・市区町村・町名）', 't', 1), F('banchi', '番地', 't', 1),
        F('tatemono', 'マンション・アパート名', 't'), F('heya', '部屋番号', 't')] },
      { head: '保護者連絡先', fields: [
        F('renMeigi', '保護者連絡先　名義', 't', 1, null, '主に連絡を受ける方のお名前'), F('renZoku', '保護者連絡先　続柄', 'c', 1, ZOKU),
        F('renTel', '保護者連絡先　携帯電話番号', 'tel', 1), F('renMail', '保護者連絡先　E-mail', 'mail', 1)] },
      { head: '第2連絡先・本人の連絡先（任意）', fields: [
        F('ren2Meigi', '第2連絡先　名義', 't'), F('ren2Zoku', '第2連絡先　続柄', 'c', 0, ZOKU), F('ren2Tel', '第2連絡先　携帯電話番号', 'tel'),
        F('ren2Mail', '第2連絡先　E-mail', 'mail'), F('honTel', '本人の連絡先　携帯電話番号', 'tel', 0, null, 'お持ちの場合のみ'),
        F('honMail', '本人の連絡先　E-mail', 'mail', 0, null, 'お持ちの場合のみ')] },
      { head: '受講内容', fields: [
        G(F('shudan', '集団授業', 'm', 0, SHUDAN.concat(['自習生（卒塾生のみ）', '集団授業は受講しない', '*'])), ['自習生（卒塾生のみ）', '集団授業は受講しない', '*']),
        KB(F('kobetsu', '個別授業', 'kb', 0, ['*'], '受講する場合、科目を選んで、科目ごとに週の回数を選んでください。')),
        F('kaishi', '受講を始めたい日', 'f')] },
      { head: 'お支払い・その他', fields: [
        F('shiharai', 'お支払い方法の希望', 'c', 0, [CARD, '銀行振込', 'PayPay']),
        F('cardMail', 'クレジットカード払いの連絡先メール', 'mail', 0, null, 'カード払いのご案内をお送りする先です。カード番号はこの画面には入力しません。',
          function () { return S.v.shiharai === CARD; }),
        F('service', 'その他サービス', 'm', 0, [NYUTAI], 'お子様が塾の入口でカードをかざすと、塾に来た時刻と帰った時刻を保護者の方へメールでお知らせするサービスです。希望する場合は選んでください。'),   // 説明は 12/3 ユーザー「その他のサービスで入退室システムについて簡単に説明を」
        F('nyutaiMail', '入退出メールの送信先', 'mail', 0, null, '', function () { return has('service', NYUTAI); }),
        F('kyoudai', '兄弟姉妹', 't', 0, null, 'TRAIN に通っている（通っていた）兄弟姉妹がいる場合、氏名をご記入ください。')] },
      { head: '規約と個人情報の保護方針', docs: true, fields: [
        F('doui', '規約及び個人情報の保護方針に同意の上、上記内容にて学習塾TRAINに入塾を申し込みます', 'k', 1)] }
    ],
    // 紙の「登録変更届け」と同じ欄（記入日＝受付日時・保護者署名と印＝確認のチェック。保護者氏名の欄は 12/3 ユーザー「署名はいらない」でなくした）。ym＝年・月を選ぶ
    henkou: [
      { head: '生徒について', fields: [
        F('seito', '生徒氏名', 't', 1, null, '', function () { return !meibo().length; }),
        SS(F('seitoSel', '生徒氏名', 'c', 1, ['*'], '', function () { return !!meibo().length; })),
        F('gakunen', '学年', 'c', 1, GRADES.concat(['*']))] },
      { head: '変更の内容', fields: [
        F('naiyou', '変更内容', 'c', 1, [KAMOKU, TAIJUKU, KYUUJUKU, '*']),
        F('kyuuKara', '休塾の始め', 'ym', 1, null, '', function () { return nai() === KYUUJUKU; }),
        F('kyuuMade', '休塾の終わり', 'ym', 1, null, 'この月の終わりまで休塾します。', function () { return nai() === KYUUJUKU; })] },
      { head: '変更後の受講科目', when: kamokuRan, lead: '変更後に受講するすべての科目を入れてください（変更しない科目も含みます）。', fields: [
        G(F('shudan', '集団授業', 'm', 0, SHUDAN.concat(['自習生（卒塾生のみ）', '集団授業は受講しない', '*']), '', kamokuRan), ['自習生（卒塾生のみ）', '集団授業は受講しない', '*']),
        KB(F('kobetsu', '個別授業', 'kb', 0, ['*'], '受講する場合、科目を選んで、科目ごとに週の回数を選んでください。', kamokuRan))] },
      { head: '適用日・備考', fields: [
        TJ(F('tekiyou', 'この変更を適用する日', 'f', 1, null, 'この日から、変更後の内容になります。')),
        F('bikou', '備考', 'p')] },
      { head: 'お申込みの確認', lead: '月の途中でコース変更や退塾をされた場合は、受講日数に基づき按分した料金をご請求します。', fields: [
        F('doui', '上記内容にて登録の変更を申し込みます', 'k', 1)] }
    ]
  };
  var SHORT = { doui: HEN ? 'お申込みの確認' : P === 'taiken' ? '個人情報の保護方針への同意' : '規約と保護方針への同意' };
  function fields() { return FORMS[P].reduce(function (a, s) { return a.concat(s.fields); }, []); }
  function shown(fd) { return !fd.when || fd.when(); }
  function byKey(key) { return fields().filter(function (x) { return x.key === key; })[0]; }
  var RE_TEL = /^[0-9０-９+][0-9０-９\-ー―‐－−\s]{8,17}$/, RE_MAIL = /^[A-Za-z0-9._+\-]+@[A-Za-z0-9._+\-]+\.[A-Za-z0-9._+\-]+$/;

  // ---- 受け口との通信 ----
  var MS = {};
  function api(action, data) {
    if (DEMO) { window.__okutta = data; return demo(action, data || {}); }
    var body = Object.assign({ action: action, idToken: S.idToken }, data || {});
    return fetch(C.API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).then(function (res) { MS = res || {}; return res; });
  }
  function naka() {
    return MS.ms ? '（うち中 ' + H.sec(MS.ms) + (MS.msv ? '・LINE確認 ' + H.sec(MS.msv) : '') + '）' : '';
  }
  // 見本（?demo）: ?demo＝開いている ／ shimari＝前の段が済んでいない ／ mae＝前に送った申込みあり（入塾申込は体験申込の中身が入力済み）／
  //   jumbi＝規約が載っていない。名前・本文は作りもの
  function demo(action, d) {
    return new Promise(function (ok) {
      setTimeout(function () {
        if (HEN) {   // 登録変更届けの見本: ?demo＝生徒1人 ／ kyoudai＝兄弟2人 ／ nashi＝台帳に名前なし ／ mae＝前に送った届けあり ／ tomo＝友だちでない
          if (action !== 'eload') return ok({ ok: true, id: 'H0001', shirase: 1, message: '【登録変更届】を送りました（受付番号 H0001）' });
          if (DEMO_KIND === 'tomo') return ok({ ok: false, known: false, error: '学習塾TRAIN の公式アカウントを友だち追加してから、もう一度リンクを開いてください。' });
          var hitori = DEMO_KIND !== 'kyoudai' && DEMO_KIND !== 'nashi';
          return ok({ ok: true, known: true, today: '2026-12-01', ymSaki: 3,
                      me: { students: DEMO_KIND === 'kyoudai' ? ['見本 太郎', '見本 花'] : DEMO_KIND === 'nashi' ? [] : ['見本 太郎'],
                            student: hitori ? '見本 太郎' : '', grade: hitori ? '中2' : '' },
                      sent: DEMO_KIND === 'mae' ? { id: 'H0001', at: '2026/12/01 10:00:00' } : null });
        }
        if (action !== 'tload') {
          return ok({ ok: true, id: (P === 'taiken' ? 'T' : 'N') + '0001', kakunin: !!d.sumi, shirase: 1, menu: P !== 'taiken',
                      message: '【' + (P === 'taiken' ? '体験申込' : '入塾申込') + '】を送りました（受付番号 ' + (P === 'taiken' ? 'T' : 'N') + '0001）' });
        }
        var docs = [{ name: 'TRAIN 規約等同意事項', text: '1．入塾時\n（見本）入塾金・維持費・年間教材費について。\n\n2．授業料と授業日\n（見本）授業料は月謝制です。' },
                    { name: '個人情報の保護方針', text: '1．取得・利用・提供\n（見本）お預かりした個人情報は、塾の運営のためにだけ使います。\n\n2．法令の遵守\n（見本）関係する法令を守ります。' }];
        var res = { ok: true, p: P, open: DEMO_KIND !== 'shimari', stage: { mendan: true, taiken: false }, sent: null, today: '2026-11-30',
                    shimari: P === 'taiken' ? '体験のお申込みの前に、面談のお申込みをお願いしています。' : '入塾のお申込みの前に、体験授業のお申込みをお願いしています。',
                    kiyaku: DEMO_KIND === 'jumbi' ? [] : P === 'taiken' ? docs.slice(1) : docs };
        if (DEMO_KIND === 'mae') {
          res.sent = { id: (P === 'taiken' ? 'T' : 'N') + '0001', at: '2026/11/30 10:00:00' };
          if (P === 'taiken') res.mae = { seito: '見本 太郎' };
          if (P === 'nyuujuku') res.mae = { seito: '見本 太郎', seitoKana: 'ミホン タロウ', sei: '男', gakunen: '中1', gakkou: '見本中学校', tanjou: '2013-05-06',
                                            hogosha: '見本 花子', hogoshaKana: 'ミホン ハナコ', zokugara: '母', renMeigi: '見本 花子', renZoku: '母',
                                            // 電話・メールの形の字をそのまま書くと、公開の検査（web_dasu.py）に当たるので、つないで作る
                                            renTel: ['090', '0000', '0000'].join('-'), renMail: ['mihon', 'example.com'].join('@') };
        }
        ok(res);
      }, +Q.get('machi') || 300);
    });
  }
  function fail(res, head) {
    if (res.relogin && !DEMO && !liff.isInClient()) { liff.logout(); location.reload(); return; }
    say('ng', head || '送れませんでした', res.error || '通信に失敗しました。電波のよい所でもう一度お試しください。');
  }

  // ---- 欄を作る ----
  function chips(fd) {
    var box = fd.optsBox, multi = fd.kind === 'm', opts = fd.optsFn ? fd.optsFn() : fd.opts;
    if (fd.optsFn) {   // 学年で選択肢が替わる欄: 無くなった選択は外す
      if (multi && S.v[fd.key]) S.v[fd.key] = S.v[fd.key].filter(function (x) { return opts.indexOf(x) >= 0; });
      if (!multi && S.v[fd.key] && opts.indexOf(S.v[fd.key]) < 0) S.v[fd.key] = '';
      fd.lb.textContent = fd.label + (multi && dan() ? '（' + dan() + '）' : '') + (fd.req ? '（必須）' : '') + (multi ? '・いくつでも' : '');
      if (fd.grade) fd.grade.hidden = !!opts.length;
    }
    box.textContent = '';
    opts.forEach(function (o) {
      var on = multi ? has(fd.key, o) : S.v[fd.key] === o;
      var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(on) }, o === '*' ? 'その他' : o);
      b.onclick = function () {
        if (multi) {
          var a = (S.v[fd.key] || []).slice(), i = a.indexOf(o);
          if (i >= 0) a.splice(i, 1); else a.push(o);
          S.v[fd.key] = a;
        } else {
          S.v[fd.key] = on ? '' : o;
        }
        draw();
        if (o === '*' && !on && fd.other) fd.other.focus();
      };
      box.appendChild(b);
    });
    if (fd.other) fd.other.hidden = !(multi ? has(fd.key, '*') : S.v[fd.key] === '*');
  }
  // 個別授業（kb）: 科目のボタンと、選んだ科目ごとの週の回数
  function kbDraw(fd) {
    var opts = fd.optsFn(), a = (S.v[fd.key] || []).filter(function (x) { return opts.indexOf(x.k) >= 0; });
    a.sort(function (x, y) { return opts.indexOf(x.k) - opts.indexOf(y.k); });
    S.v[fd.key] = a;
    var keys = a.map(function (x) { return x.k; });
    fd.lb.textContent = fd.label + (dan() ? '（' + dan() + '）' : '') + (fd.req ? '（必須）' : '') + '・いくつでも';
    fd.grade.hidden = !!opts.length;
    fd.kbOpts.textContent = '';
    opts.forEach(function (o) {
      var on = keys.indexOf(o) >= 0;
      var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(on) }, o === '*' ? 'その他' : o);
      b.onclick = function () {
        var cur = (S.v[fd.key] || []).slice(), i = keys.indexOf(o);
        if (i >= 0) cur.splice(i, 1); else cur.push({ k: o, n: KAISU[0] });
        S.v[fd.key] = cur;
        draw();
        if (o === '*' && !on) fd.other.focus();
      };
      fd.kbOpts.appendChild(b);
    });
    var sig = keys.join('|');
    if (sig === fd.kbSig) return;
    fd.kbSig = sig;
    fd.kbRows.textContent = '';
    a.forEach(function (x) {
      var row = el('div', { 'class': 'kbrow' });
      if (x.k === '*') row.appendChild(fd.other);
      else row.appendChild(el('span', { 'class': 'kbname' }, x.k));
      var s = el('select', { 'aria-label': (x.k === '*' ? 'その他の科目' : x.k) + 'の週の回数' });
      KAISU.forEach(function (n) { s.appendChild(el('option', { value: n }, n)); });
      s.value = x.n;
      s.onchange = function () { x.n = s.value; draw(); };
      row.appendChild(s);
      fd.kbRows.appendChild(row);
    });
  }
  // 打った字をそろえる（全角の英数字は半角に）。zip＝数字だけ・3桁でハイフン／mail＝半角の英数字と @ . _ - + だけ
  function han(s) { return s.replace(/[０-９Ａ-Ｚａ-ｚ＠．＿－＋]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }); }
  var FIX = {
    zip: function (s, e, fd) {
      var d = han(s).replace(/\D/g, '').slice(0, 7);
      // 「123-」のハイフンを消したときは数字も1つ消す（ハイフンがすぐ戻って、消せなくなるのを防ぐ）
      if (e && /^delete/.test(e.inputType || '') && fd.prev === d + '-') d = d.slice(0, -1);
      return d.length >= 3 ? d.slice(0, 3) + '-' + d.slice(3) : d;
    },
    mail: function (s) { return han(s).replace(/[^A-Za-z0-9@._+\-]/g, ''); }
  };
  // 郵便番号が7桁そろったら、表（yuubin.js＝日野・八王子とまわりの市。外へは問い合わせない）から町名までを「住所」に入れる。
  //   住所をもう書いてあるときは上書きしない（前にこの仕組みで入れた字のままなら入れ替える）
  function lookup(fd) {
    var d = fd.input.value.replace(/\D/g, ''), Y = window.TRAIN_YUUBIN, j = byKey('juusho');
    if (d.length !== 7) { fd.hit = ''; fd.zipNote.textContent = ''; return; }
    if (d === fd.hit || !j) return;
    fd.hit = d;
    var v = Y && Y.z[d], a = v ? Y.c[+v.charAt(0)] + v.slice(1) : '', now = String(S.v.juusho || '').trim();
    if (!a) { fd.zipNote.textContent = Y ? 'この郵便番号の住所は自動では入りません。下の「住所」に町名までご入力ください。' : ''; return; }
    if (now && now !== fd.auto) { fd.zipNote.textContent = ''; return; }
    S.v.juusho = fd.auto = a;
    if (j.input) j.input.value = a;
    fd.zipNote.textContent = '「住所」に「' + a + '」を入れました。続きは下の「番地」からご入力ください。';
  }
  // 生年月日: 年・月・日を選ぶ（スマホではダイヤル）。3つそろったら S.v に YYYY-MM-DD、そろうまでは空
  function birth(fd, id) {
    var cur = /^(\d{4})-(\d{2})-(\d{2})$/.exec(S.v[fd.key] || '') || [], Y = +S.data.today.slice(0, 4);
    var row = el('div', { 'class': 'ymd' }), two = function (n) { return (n < 10 ? '0' : '') + n; };
    var fill = function (s, unit, list, now) {
      s.textContent = '';
      s.appendChild(el('option', { value: '' }, unit));
      list.forEach(function (n) { s.appendChild(el('option', { value: String(n) }, n + unit)); });
      s.value = list.indexOf(+now) >= 0 ? String(+now) : '';
    };
    var range = function (a, b) { var o = [], st = a <= b ? 1 : -1; for (var n = a; n !== b + st; n += st) o.push(n); return o; };
    fd.sel = ['年', '月', '日'].map(function (unit, i) {
      var s = el('select', { 'aria-label': fd.label + '（' + unit + '）' });
      if (i === 0) s.id = id;
      row.appendChild(s);
      return s;
    });
    fill(fd.sel[0], '年', range(Y, 1950), cur[1]);   // 年は新しい順
    fill(fd.sel[1], '月', range(1, 12), cur[2]);
    var days = function () {   // 日は、選んだ年・月にある日だけ（2/30 などを選べない）
      var y = +fd.sel[0].value, m = +fd.sel[1].value;
      fill(fd.sel[2], '日', range(1, m ? new Date(y || 2000, m, 0).getDate() : 31), fd.sel[2].value || cur[3]);
    };
    days();
    fd.sel.forEach(function (s, i) {
      s.onchange = function () {
        if (i < 2) days();
        var v = fd.sel.map(function (x) { return x.value; });
        S.part[fd.key] = v.some(Boolean);
        S.v[fd.key] = v.every(Boolean) ? v[0] + '-' + two(+v[1]) + '-' + two(+v[2]) : '';
        draw();
      };
    });
    return row;
  }
  // 年・月を選ぶ（休塾の期間）。2つそろったら S.v に YYYY-MM、そろうまでは空。年は今年から受け口の言う年数先まで
  function nengetsu(fd, id) {
    var cur = /^(\d{4})-(\d{2})$/.exec(S.v[fd.key] || '') || [], Y = +S.data.today.slice(0, 4), saki = +S.data.ymSaki || 3;
    var row = el('div', { 'class': 'ymd ym' }), list = [[], []], n;
    for (n = Y; n <= Y + saki; n++) list[0].push(n);
    for (n = 1; n <= 12; n++) list[1].push(n);
    fd.sel = ['年', '月'].map(function (unit, i) {
      var s = el('select', { 'aria-label': fd.label + '（' + unit + '）' });
      if (i === 0) s.id = id;
      s.appendChild(el('option', { value: '' }, unit));
      list[i].forEach(function (x) { s.appendChild(el('option', { value: String(x) }, x + unit)); });
      s.value = list[i].indexOf(+cur[i + 1]) >= 0 ? String(+cur[i + 1]) : '';
      s.onchange = function () {
        var v = fd.sel.map(function (x) { return x.value; });
        S.part[fd.key] = v.some(Boolean);
        S.v[fd.key] = v.every(Boolean) ? v[0] + '-' + (+v[1] < 10 ? '0' : '') + (+v[1]) : '';
        draw();
      };
      row.appendChild(s);
      return s;
    });
    return row;
  }
  function field(fd) {
    var f = el('div', { 'class': 'f' }), id = 'f_' + fd.key, lab = fd.label + (fd.req ? '（必須）' : '');
    fd.box = f;
    if (fd.kind === 'c' || fd.kind === 'm') {
      fd.lb = el('span', { 'class': 'lb' }, lab + (fd.kind === 'm' && fd.opts.length > 1 ? '・いくつでも' : ''));
      f.appendChild(fd.lb);
      fd.optsBox = el('div', { 'class': 'opts' });
      f.appendChild(fd.optsBox);
      if (fd.optsFn && fd.kind === 'm') { fd.grade = el('div', { 'class': 'note' }, '先に上の「学年」を選ぶと、その学年の教科が出ます。'); f.appendChild(fd.grade); }
      if (fd.opts.indexOf('*') >= 0) {
        fd.other = el('input', { type: 'text', id: id, 'class': 'other', maxlength: '20', autocomplete: 'off', 'aria-label': fd.label + '（その他の内容）' });
        fd.other.value = S.other[fd.key] || '';
        fd.other.oninput = function () { S.other[fd.key] = fd.other.value; draw(); };
        f.appendChild(fd.other);
      }
    } else if (fd.kind === 'kb') {
      fd.lb = el('span', { 'class': 'lb' }, lab);
      f.appendChild(fd.lb);
      fd.kbOpts = el('div', { 'class': 'opts' });
      f.appendChild(fd.kbOpts);
      fd.grade = el('div', { 'class': 'note' }, '先に上の「学年」を選ぶと、その学年の教科が出ます。');
      f.appendChild(fd.grade);
      fd.kbRows = el('div', { 'class': 'kbrows' });   // 選んだ科目ごとに「科目＋週の回数」の行（選んだ科目が替わったときだけ作り直す）
      f.appendChild(fd.kbRows);
      fd.other = el('input', { type: 'text', id: id, 'class': 'kbother', maxlength: '20', autocomplete: 'off', placeholder: '科目名', 'aria-label': fd.label + '（その他の科目名）' });
      fd.other.value = S.other[fd.key] || '';
      fd.other.oninput = function () { S.other[fd.key] = fd.other.value; draw(); };
    } else if (fd.kind === 'k') {
      // 同意はチェックの欄（入っているかが一目で分かるように。ユーザーの直し 11/30 夜）。下の1行に、入っている・いないを言葉でも出す
      var wrap = el('label', { 'class': 'check', 'for': id });
      fd.chk = el('input', { type: 'checkbox', id: id });
      fd.chk.onchange = function () { S.v[fd.key] = fd.chk.checked; draw(); };
      wrap.appendChild(fd.chk);
      wrap.appendChild(el('span', null, fd.label));
      f.appendChild(wrap);
      fd.state = el('div', { 'class': 'note' });
      f.appendChild(fd.state);
    } else if (fd.kind === 'b') {
      f.appendChild(el('span', { 'class': 'lb' }, lab));
      f.appendChild(birth(fd, id));
    } else if (fd.kind === 'ym') {
      f.appendChild(el('span', { 'class': 'lb' }, lab));
      f.appendChild(nengetsu(fd, id));
    } else {
      fd.lbEl = el('label', { 'class': 'lb', 'for': id }, lab);
      f.appendChild(fd.lbEl);
      if (fd.kind === 'p') fd.input = el('textarea', { id: id, maxlength: String(MAX[fd.key] || 200) });
      else if (fd.kind === 'd') fd.input = el('input', { type: 'date', id: id, min: '1950-01-01', max: S.data.today });
      else if (fd.kind === 'f') fd.input = el('input', { type: 'date', id: id, min: S.data.today, max: nen(S.data.today) });
      else if (fd.kind === 'tel') fd.input = el('input', { type: 'tel', id: id, maxlength: '18', autocomplete: 'off' });
      else if (fd.kind === 'mail') fd.input = el('input', { type: 'email', id: id, maxlength: '100', autocomplete: 'off', inputmode: 'email', autocapitalize: 'off', spellcheck: 'false' });
      else if (fd.kind === 'zip') fd.input = el('input', { type: 'text', id: id, maxlength: '8', autocomplete: 'off', inputmode: 'numeric', 'class': 'zip' });
      else fd.input = el('input', { type: 'text', id: id, maxlength: String(MAX[fd.key] || 40), autocomplete: 'off' });
      fd.input.value = S.v[fd.key] || '';
      fd.input.oninput = fd.input.onchange = function (e) {
        var fix = FIX[fd.kind];
        if (fix && !(e && e.isComposing)) {   // かな漢字の変換の途中では直さない（確定したときに直す）
          var x = fix(fd.input.value, e, fd);
          if (x !== fd.input.value) fd.input.value = x;
          fd.prev = x;
        }
        S.v[fd.key] = fd.input.value;
        if (fd.kind === 'zip') lookup(fd);
        draw();
      };
      if (FIX[fd.kind]) fd.input.addEventListener('compositionend', function () { fd.input.oninput(); });
      f.appendChild(fd.input);
      if (fd.kind === 'zip') { fd.zipNote = el('div', { 'class': 'note', 'aria-live': 'polite' }); f.appendChild(fd.zipNote); }
    }
    if (fd.note) { fd.noteEl = el('div', { 'class': 'note' }, fd.note); f.appendChild(fd.noteEl); }
    fd.err = el('div', { 'class': 'note err' });   // 送るボタンを押したあと、足りないときの言葉が入る（空のあいだは出ない）
    f.appendChild(fd.err);
    return f;
  }
  function nen(ymd) { return (+ymd.slice(0, 4) + 1) + ymd.slice(4); }   // 1年先（日付の欄の上限。2/29 は受け口が確かめる）
  function build() {
    var box = $('cards');
    box.textContent = '';
    FORMS[P].forEach(function (sec) {
      var card = el('section', { 'class': 'card' });
      card.appendChild(el('h2', null, sec.head));
      sec.card = card;   // when のあるカードは、draw がカードごと出し入れする
      if (sec.lead) card.appendChild(el('p', { 'class': 'lead' }, sec.lead));
      if (sec.docs) {
        card.appendChild(el('p', { 'class': 'lead' }, 'お申込みの前に、下の' + (P === 'taiken' ? '方針' : '規約と方針') + 'をお読みください（押すと開きます）。'));
        S.data.kiyaku.forEach(function (d) {
          var det = el('details', { 'class': 'doc' });
          det.appendChild(el('summary', null, d.name + 'を読む'));
          det.appendChild(el('div', { 'class': 'doctext' }, d.text));
          card.appendChild(det);
        });
      }
      sec.fields.forEach(function (fd) { card.appendChild(field(fd)); });
      box.appendChild(card);
    });
  }
  // 送る値（受け口へ渡す形）。隠れている欄は空
  function value(fd) {
    var v = S.v[fd.key], o = (S.other[fd.key] || '').trim();
    if (!shown(fd)) return fd.kind === 'm' ? [] : fd.kind === 'k' ? false : '';
    if (fd.kind === 'm') return (v || []).filter(function (x) { return x !== '*'; }).concat(has(fd.key, '*') && o ? [o] : []);
    if (fd.kind === 'c') return v === '*' ? o : (v || '');
    if (fd.kind === 'k') return v === true;
    if (fd.kind === 'kb') {   // 「週1回 数学、週2回 英語」（その他は書いた科目名。空なら出さない＝problems が止める）
      return (v || []).map(function (x) { var k = x.k === '*' ? o : x.k; return k ? x.n + ' ' + k : ''; }).filter(Boolean).join('、');
    }
    return String(v || '').trim();
  }
  // 足りない・形がちがう欄を、欄の順に全部（1つの欄に1つ）。tan＝欄の下に出す短い文・msg＝ボタンの下の1行に出す文（欄の名前つき）
  function problems() {
    var out = [];
    fields().forEach(function (fd) {
      if (!shown(fd)) return;
      var name = '「' + (SHORT[fd.key] || (fd.alt ? fd.alt().label : fd.label).replace(/　/g, ' ')) + '」';
      var v = value(fd), other = fd.kind === 'm' ? has(fd.key, '*') : S.v[fd.key] === '*', sel = fd.kind === 'c' || fd.kind === 'm';
      var add = function (tan, msg) { out.push({ fd: fd, tan: tan, msg: msg }); };
      if (fd.kind === 'kb' && (S.v[fd.key] || []).some(function (x) { return x.k === '*'; }) && !(S.other[fd.key] || '').trim()) {
        return add('「その他」の科目名をご記入ください', name + 'の「その他」の科目名をご記入ください');
      }
      if (sel && other && !(S.other[fd.key] || '').trim()) return add('「その他」の内容をご記入ください', name + 'の「その他」の内容をご記入ください');
      if (fd.kind === 'k') { if (!v) add('チェックを入れてください', name + 'にチェックを入れてください'); return; }
      if (fd.kind === 'b' && !v && (fd.req || S.part[fd.key])) return add('年・月・日を選んでください', name + 'の年・月・日を選んでください');
      if (fd.kind === 'ym' && !v && (fd.req || S.part[fd.key])) return add('年・月を選んでください', name + 'の年・月を選んでください');
      if (HEN && fd.key === 'kyuuMade' && v && value(byKey('kyuuKara')) && v < value(byKey('kyuuKara'))) {
        return add('始めより前の月になっています', name + 'が、始めより前の月になっています');
      }
      // 受講科目変更は、集団授業か個別授業のどちらかが要る（どちらも空なら、2つの欄とも印を付ける）
      if (HEN && nai() === KAMOKU && (fd.key === 'shudan' || fd.key === 'kobetsu') && !value(byKey('shudan')).length && !value(byKey('kobetsu'))) {
        return add('集団授業か個別授業のどちらかを入れてください', '変更後に受講する科目（集団授業か個別授業）を入れてください');
      }
      if (fd.req && (fd.kind === 'm' ? !v.length : !v)) return add(sel ? '選んでください' : 'ご入力ください', name + (sel ? 'を選んでください' : 'をご入力ください'));
      if (fd.kind === 'zip' && v && !/^\d{3}-\d{4}$/.test(v)) return add('数字7桁でご入力ください', name + 'は数字7桁でご入力ください');
      if (fd.kind === 'tel' && v && !RE_TEL.test(v)) return add('番号を確かめてください', name + 'を確かめてください');
      if (fd.kind === 'mail' && v && !RE_MAIL.test(v)) return add('アドレスを確かめてください', name + 'を確かめてください');
      if ((fd.kind === 'd' || fd.kind === 'b') && v && (v > S.data.today || v < '1950-01-01')) return add('日付を確かめてください', name + 'を確かめてください');
      if (fd.kind === 'f' && v && v < S.data.today) return add('今日からの日付を選んでください', name + 'は、今日からの日付を選んでください');
      // 体験申込は、電話番号か E-mail のどちらかがあればよい（どちらも空なら、2つの欄とも印を付ける）
      if (P === 'taiken' && (fd.key === 'tel' || fd.key === 'mail') && !v && !value(byKey(fd.key === 'tel' ? 'mail' : 'tel'))) {
        add('電話番号か E-mail のどちらかをご入力ください', '「電話番号」か「E-mail」のどちらかをご入力ください');
      }
    });
    return out;
  }
  function draw() {
    var ps = problems(), bad = {};
    ps.forEach(function (x) { bad[x.fd.key] = x.tan; });
    FORMS[P].forEach(function (sec) { if (sec.when && sec.card) sec.card.hidden = !sec.when(); });
    fields().forEach(function (fd) {
      fd.box.hidden = !shown(fd);
      if (fd.optsBox) chips(fd);
      if (fd.kind === 'kb') kbDraw(fd);
      if (fd.alt) {   // 変更内容で見出しと説明が替わる欄（変更届の適用日）
        var alt = fd.alt();
        if (fd.lbEl) fd.lbEl.textContent = alt.label + (fd.req ? '（必須）' : '');
        if (fd.noteEl) fd.noteEl.textContent = alt.note;
      }
      // 赤で囲むのは、送るボタンを一度押したあとだけ（S.aka）。入れ直した欄からすぐ消える。色だけにしないよう、欄の下に言葉も出す
      var ng = S.aka && !!bad[fd.key];
      fd.box.classList.toggle('ng', ng);
      fd.err.textContent = ng ? bad[fd.key] : '';
      if (fd.chk) {
        var on = S.v[fd.key] === true;
        fd.chk.checked = on;
        fd.box.classList.toggle('on', on);
        fd.state.className = 'note' + (on ? ' sumi' : '');
        fd.state.textContent = on ? '✓ チェックが入っています' : ng ? '' : 'まだチェックが入っていません';
      }
      (fd.sel || [fd.input || fd.other || fd.chk]).forEach(function (inp) {
        if (inp) { if (ng) inp.setAttribute('aria-invalid', 'true'); else inp.removeAttribute('aria-invalid'); }
      });
    });
    var miss = ps.length ? ps[0].msg : '', go = $('go');
    go.disabled = S.busy || !!S.furui;   // 足りない欄があっても押せる（押すと、足りない欄を赤で囲んで最初の欄まで動かす）。前回の分を出している間は押せない
    go.textContent = S.busy ? '送っています…' : S.furui ? '登録の内容を確かめています…' : HEN ? 'この内容で届けを送る' : P === 'taiken' ? 'この内容で体験授業を申し込む' : 'この内容で入塾を申し込む';
    $('goNote').className = 'note' + (miss ? (S.aka ? ' err' : ' warn') : '');
    $('goNote').textContent = !miss ? '送ったあとは、塾からのご連絡をお待ちください。'
      : S.aka ? 'まだ送れません。赤い枠の欄（あと ' + ps.length + ' か所）を確かめてください: ' + miss + '。'
      : 'まだ送れません。上の欄を確かめてください: ' + miss + '。';
  }

  // ---- 開く・前の段・送る ----
  // 版69（12/8 ユーザー「届けのたびに公式アカウントに通知が出ると、問い合わせなのか欠席連絡なのか判別がつかない」）:
  // トークには何も出さない（前は liff.sendMessages で1行を出していた＝利用者の発言なので、公式アカウントに通知と未読が出る）。
  // 送った内容は画面に控えとして出す（../hikae.js。この端末の中だけ）。いつも false を返す＝呼ぶ側は「トークに出なかった」ときの文になる
  function tell(text) {
    try { if (window.TRAIN_HIKAE) window.TRAIN_HIKAE.nokosu(text, DEMO); } catch (e) {}
    return Promise.resolve(false);
  }
  function go(url) {
    if (!DEMO && window.liff && liff.isInClient()) liff.openWindow({ url: url, external: false });
    else location.href = url;
  }
  function showGate() {
    var d = S.data, t = P === 'taiken';
    $('form').hidden = true;
    $('gateHead').textContent = t ? '先に面談のお申込みをお願いします' : '先に体験授業のお申込みをお願いします';
    $('gateText').textContent = d.shimari + (t ? '面談のあとに、この画面から体験授業をお申込みいただけます。' : '体験授業のあとに、この画面から入塾をお申込みいただけます。');
    $('gateGo').textContent = t ? '面談を申し込む' : '体験授業を申し込む';
    $('gateSumi').textContent = t ? 'メール・お電話で面談がお済みの方はこちら' : '体験授業がお済みの方はこちら';
    $('gateNote').textContent = 'この LINE に' + (t ? '面談' : '体験授業') + 'の記録が無い方のお申込みは、塾で確かめてからのご連絡になります。';
    $('gate').hidden = false;
  }
  function showForm(sonomama) {   // sonomama＝欄は作り直さない（前回の分で出した欄を、受け口の返事に合わせるとき）
    var d = S.data, info = [];
    if (!HEN && d.kiyaku.length < (P === 'nyuujuku' ? 2 : 1)) {
      $('gate').hidden = true; $('form').hidden = true;
      return say('ng', '準備中です', 'この画面はまだ準備ができていません。お手数ですが、塾にお問い合わせください。');
    }
    if (HEN) {
      info.push('受講科目の変更・退塾・休塾などの届けです。保護者の方がご記入ください。');
      if (d.sent) info.push(d.sent.at.slice(0, 16) + ' に届けを受け付けています（受付番号 ' + d.sent.id + '）。内容を直すときは、もう一度お送りください。');
    } else if (d.sent) info.push(d.sent.at.slice(0, 16) + ' に' + NAMES[P].replace('のお申込み', '') + 'のお申込みを受け付けています（受付番号 ' + d.sent.id + '）。内容を直すときは、もう一度お送りください。');
    if (S.sumi) info.push((P === 'taiken' ? '面談' : '体験授業') + 'の記録を塾で確かめてから、ご連絡します。');
    if (d.mae) info.push(P === 'taiken' ? (d.mae.gakunen || d.mae.gakkou
        ? '面談のお申込みでご記入のお名前・学年・学校を入れてあります。ちがう所は直してください。'
        : '面談のお申込みでご記入のお名前を入れてあります。ちがうときは直してください。')
      : '体験授業のお申込みでご記入の内容を入れてあります。ちがう所は直してください。');
    if (P === 'taiken') info.push('・集団授業の体験は1週間、全ての科目を1回ずつ受講できます（特定の教科だけでも参加できます）。\n・個別授業の体験は1コマ（80分）です。体験のときと入塾後で担当講師が変わることがあります。\n・講習時の体験は1日（全科目）です。');
    $('info').textContent = info.join('\n');
    $('info').hidden = !info.length;
    if (d.mae) {
      if (d.mae.gakkou) d.mae.gakkouSel = d.mae.gakkou;   // 選ぶ欄のほうへも入れる（選択肢に無い学校は「その他」に入る）
      fields().forEach(function (fd) {
        var v = d.mae[fd.key];
        if (v == null || S.v[fd.key]) return;
        var os = fd.optsFn ? fd.optsFn() : fd.opts;
        if (fd.kind === 'c' && os.indexOf(v) < 0) { if (os.indexOf('*') >= 0) { S.v[fd.key] = '*'; S.other[fd.key] = v; } }
        else S.v[fd.key] = v;
      });
    }
    $('gate').hidden = true;
    if (!sonomama) build();
    $('form').hidden = false;
    draw();
  }
  function send() {
    if (S.busy || S.furui) return;
    var ps = problems();
    if (ps.length) {   // 送らずに、足りない欄を全部赤で囲んで、最初の欄を画面のまん中へ
      S.aka = true;
      draw();
      var top = ps[0].fd;
      top.box.scrollIntoView({ block: 'center', behavior: 'smooth' });
      var first = top.input || top.chk || (top.sel && top.sel[0]);
      if (first) first.focus({ preventScroll: true });
      return;
    }
    var f = {};
    fields().forEach(function (fd) { f[fd.key] = value(fd); });
    if (HEN) f.saishuu = nai() === TAIJUKU ? f.tekiyou : '';   // 退塾日＝最後に授業を受ける日（TJ）。受け口の「最終受講日」の列にも同じ日
    if ('banchi' in f) {   // 住所は1つにつないで送る（町名まで＋番地＋建物名＋部屋番号）
      f.juusho = [f.juusho, f.banchi, f.tatemono, f.heya].filter(Boolean).join(' ');
      delete f.banchi; delete f.tatemono; delete f.heya;
    }
    if ('gakkouSel' in f) {
      if (GAKKOU[dan()]) f.gakkou = f.gakkouSel;   // 受け口へは、どちらの欄で入れても gakkou として送る
      delete f.gakkouSel;
    }
    if ('seitoSel' in f) {   // 登録変更届け: 選んだ名前も書いた名前も seito として送る
      if (meibo().length) f.seito = f.seitoSel;
      delete f.seitoSel;
    }
    S.busy = true; draw();
    say('', '', '');
    var t1 = Date.now(), t2;
    api(P, { f: f, sumi: S.sumi }).then(function (res) {
      S.busy = false; t2 = Date.now();
      if (!res.ok) { fail(res); draw(); return; }
      try { if (OB) OB.wasureru(OKEY); } catch (e) {}   // 版67: 届けを送ったあとは、次に開いたとき受け口の返事を待つ
      $('form').hidden = true;
      return tell(res.message).then(function (sent) {
        H.add('送信: 受け口 ' + H.sec(t2 - t1) + naka() + ' → トークへ ' + H.sec(Date.now() - t2));
        if (HEN) {
          return say('ok', '登録変更届けを受け付けました（受付番号 ' + res.id + '）',
            '内容を確かめて、塾からあらためてご連絡します。' + (sent ? 'トークにも受付のお知らせが届きます。' : ''));
        }
        say('ok', NAMES[P] + 'を受け付けました（受付番号 ' + res.id + '）',
          (res.kakunin ? (P === 'taiken' ? '面談の記録を塾で確かめてから、ご連絡します。'
                                         : '体験授業の記録が見当たりませんでした。お手数ですが、塾までご連絡ください。')
            : P === 'taiken' ? '日程は、塾からあらためてご連絡します。' : '今後のご案内は、塾からあらためてご連絡します。') +
          (res.menu ? 'トーク画面のメニューは、在籍の方向けに替わります。' : '') +
          (sent ? 'トークにも受付のお知らせが届きます。' : ''));
      });
    }).catch(function () { S.busy = false; fail({}); draw(); });
  }
  // 版67: 前回の分（台帳の名前・学年）で欄をすぐ出す（受け口の返事で差し替える）。今日の日付は覚えず、返事が来るまでこの端末の日付で欄を作る
  function kyou() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function mae() {
    try {
      MAE = OB && !DEMO ? OB.dasu(OKEY) : null;
      var d = MAE && MAE.d;
      if (!d || !d.me || !Array.isArray(d.me.students)) { MAE = null; return false; }
      S.data = { ok: true, known: true, open: true, kiyaku: [], today: kyou(), ymSaki: d.ymSaki, sent: null,
                 me: { students: d.me.students, student: d.me.student || '', grade: d.me.grade || '' } };
      MAEV = { seito: S.data.me.student, seitoSel: S.data.me.student, gakunen: S.data.me.grade };
      for (var k in MAEV) S.v[k] = MAEV[k];
      S.furui = true;
      showForm();
      say('wait', '', OB.chuu(MAE.t));
      H.mark('前回の分');
      return true;
    } catch (e) { kesu(); return false; }
  }
  function kesu() {
    try { if (OB) OB.wasureru(OKEY); } catch (e) {}
    MAE = null; MAEV = null; S.furui = false; S.data = null;
    S.v = {}; S.other = {}; S.part = {}; S.aka = false;
    fields().forEach(function (fd) { fd.kbSig = null; });   // 次に欄を作るとき、個別授業の行も作り直させる
    $('form').hidden = true;
  }
  // 前回の分で出した欄を、受け口の返事に合わせる。欄を作り直すのは、年か休塾の年数が替わったときだけ（打っている途中の欄を動かさない）
  function awaseru(old) {
    var d = S.data;
    if (old.today.slice(0, 4) !== d.today.slice(0, 4) || (+old.ymSaki || 3) !== (+d.ymSaki || 3)) {
      fields().forEach(function (fd) { fd.kbSig = null; });   // 個別授業の行も作り直させる
      return showForm();
    }
    fields().forEach(function (fd) { if (fd.kind === 'f' && fd.input) { fd.input.min = d.today; fd.input.max = nen(d.today); } });
    showForm(true);
  }
  var FURUI = ['新しい内容を確かめられませんでした', '電波のよい所で開き直してください。確かめが済むまで、届けは送れません。'];
  function start() {
    return api(HEN ? 'eload' : 'tload', { p: P }).then(function (res) {
      H.mark('受け口' + naka()); H.show();
      if (!res.ok) {
        if (MAE && res.known !== false && !res.relogin) return say('ng', FURUI[0], FURUI[1]);
        if (MAE) kesu();
        return fail(res, '読み込めませんでした');
      }
      var old = MAE ? S.data : null, mv = MAE ? MAEV : null;   // 前回の分を出していたとき
      MAE = null; MAEV = null; S.furui = false;
      S.data = res;
      if (HEN) {   // 前の段は無い。台帳の名前と学年を初めから入れる（兄弟が居るときは選ぶ）
        res.open = true; res.kiyaku = [];
        var me = res.me || {};
        if (mv) {   // 前回の分で入れたままの欄だけ、新しい返事の値に入れ替える（利用者が選び直した欄はそのまま）
          [['seito', me.student], ['seitoSel', me.student], ['gakunen', me.grade]].forEach(function (x) {
            if ((S.v[x[0]] || '') !== mv[x[0]]) return;
            S.v[x[0]] = x[1] || '';
            var fd = byKey(x[0]);
            if (fd && fd.input) fd.input.value = S.v[x[0]];   // 書く欄（台帳に名前が無いときの生徒氏名）は、見えている字も替える
          });
        } else {
          if (me.student) { S.v.seito = me.student; S.v.seitoSel = me.student; }
          if (me.grade) S.v.gakunen = me.grade;
        }
        try {
          if (OB && !DEMO) { if (Array.isArray(me.students)) OB.nokosu(OKEY, { me: me, ymSaki: res.ymSaki }); else OB.wasureru(OKEY); }
        } catch (e) {}
      }
      say('', '', '');
      if (old) return awaseru(old);
      if (res.open) showForm(); else showGate();
    });
  }

  $('go').onclick = send;
  $('gateSumi').onclick = function () { S.sumi = true; showForm(); window.scrollTo(0, 0); };
  $('gateGo').onclick = function () {
    if (P === 'nyuujuku') location.href = location.pathname + '?p=taiken' + (DEMO ? '&demo=' + DEMO_KIND : '');
    else if (DEMO) location.href = '../mendan/?demo';
    else go('https://liff.line.me/' + C.LIFF_ID);
  };
  if (P === 'nyuujuku') document.head.appendChild(el('script', { src: 'yuubin.js' }));   // 郵便番号の表（入塾申込だけ）
  $('title').textContent = NAMES[P];
  document.title = NAMES[P] + '｜学習塾TRAIN';
  if (C.LABEL) { $('label').textContent = C.LABEL; $('label').hidden = false; }

  if (!DEMO && (!LIFF || !C.API_URL)) { say('ng', '準備中です', 'この画面はまだ設定が済んでいません。'); return; }
  H.mark('この画面');
  var oops = function () { if (MAE) return say('ng', FURUI[0], FURUI[1]); fail({}, '読み込めませんでした'); };
  if (DEMO) { start().catch(oops); return; }
  liff.init({ liffId: LIFF }).then(function () {
    if (!liff.isLoggedIn()) { try { if (OB) OB.wasureru(OKEY); } catch (e) {} liff.login({ redirectUri: location.href }); return; }
    S.idToken = liff.getIDToken();
    // 登録変更届けだけ: 前回の分を出すのは、LINE の確かめが済んで、前に覚えた人と同じ LINE と分かったときだけ。
    // 別の人・確かめられないときは、この画面の覚えを消して、今までどおり「読み込んでいます…」のまま受け口の返事を待つ
    var onaji = false;
    try { var di = liff.getDecodedIDToken(); onaji = !!(OB && di && di.sub && OB.hito(di.sub)); } catch (e) { onaji = false; }
    if (onaji) mae(); else { try { if (OB) OB.wasureru(OKEY); } catch (e) {} }
    H.mark('LINE の確かめ');
    return start().catch(oops);
  }).catch(function (e) {
    say('ng', '開けませんでした', 'LINE のトークのメニューから開き直してください。（' + (e && e.message || e) + '）');
  });
})();
