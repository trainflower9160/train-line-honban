/* 職員の届け（住所・振込先の変更。設計.md 3-36。12/14）。職員の画面の ?p=todoke。app.js が window.TRAIN_TODOKE(ctx) を呼ぶ。
 * 入口は「給与明細・勤務のまとめ」の画面の下のリンク（リッチメニューは変えない）。
 * 受け口: jnload（本人の名前・欄の決まり・前に送った届けの状態）・jntodoke（送る＝タブ「職員の届け」に1行・管理者へ1通）
 * 守り: この画面は端末に何も覚えない（localStorage・IndexedDB・送った控え hikae.js も使わない）。打った中身は画面を閉じると消え、
 *       送ったあとは欄を空にする。確かめの画面と送ったあとの画面に出す口座番号は下4桁だけ。
 */
(function () {
  var KIND = { jusho: '住所', furikomi: '振込先' };

  window.TRAIN_TODOKE = function (c) {
    var $ = c.$, el = c.el, say = c.say, fail = c.fail;
    var api = c.DEMO ? demo : c.api;
    var box = $('todokeBox');
    var S = { res: null, kind: 'jusho', f: kara(), busy: false, kakunin: false, done: null };

    function kara() {
      return { yuubin: '', jusho: '', tenkyo: '', tsukin: '', houhou: [], sonota: '', ginkou: '', shiten: '', shubetsu: '普通', bangou: '', meigi: '', memo: '' };
    }
    function card(title) {
      var s = el('section', { 'class': 'card' });
      if (title) s.appendChild(el('h2', { 'class': 'skh' }, title));
      return s;
    }
    function han(s) { return String(s || '').replace(/[０-９]/g, function (x) { return String.fromCharCode(x.charCodeAt(0) - 0xFEE0); }); }
    function md(d) { var p = String(d || '').split(/[-\/]/); return p.length === 3 ? +p[0] + '年' + +p[1] + '月' + +p[2] + '日' : ''; }
    function field(parent, id, label, attrs, note) {
      var f = el('div', { 'class': 'f' });
      f.appendChild(el('label', { 'class': 'lb', 'for': id }, label));
      var a = Object.assign({ id: id, type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' }, attrs || {});
      var inp = el(a.type === 'textarea' ? 'textarea' : 'input', a.type === 'textarea' ? { id: id, maxlength: a.maxlength, autocomplete: 'off' } : a);
      var key = id.replace(/^td/, '').toLowerCase();
      inp.value = S.f[key] || '';
      inp.oninput = function () { S.f[key] = inp.value; };
      f.appendChild(inp);
      if (note) f.appendChild(el('div', { 'class': 'note' }, note));
      parent.appendChild(f);
      return inp;
    }
    function opts(parent, label, list, isOn, onTap) {
      var f = el('div', { 'class': 'f' });
      f.appendChild(el('span', { 'class': 'lb' }, label));
      var o = el('div', { 'class': 'opts', role: 'group', 'aria-label': label });
      list.forEach(function (v) {
        var b = el('button', { type: 'button', 'class': 'opt', 'aria-pressed': String(!!isOn(v)) }, v.text || v);
        b.onclick = function () { onTap(v); draw(); };
        o.appendChild(b);
      });
      f.appendChild(o);
      parent.appendChild(f);
      return f;
    }

    // ---------- 入力 ----------
    function draw() {
      var res = S.res;
      box.textContent = '';
      if (res.noname) {
        say('ng', 'まだ届けを出せません', 'この LINE は、まだ勤務表と結ばれていません。塾にお知らせください。');
        drawSent();
        box.hidden = false;
        return;
      }
      if (S.done) drawDone();
      if (S.kakunin) { drawKakunin(); box.hidden = false; return; }
      var top = card(res.me.name + ' さんの変更届');
      top.appendChild(el('p', { 'class': 'note' }, '住所（通勤経路を含む）か、給与の振込先が変わったときに届け出てください。送った内容は塾だけが見ます。'));
      opts(top, '届けるもの', [{ k: 'jusho', text: '住所・通勤経路' }, { k: 'furikomi', text: '給与の振込先' }],
        function (v) { return S.kind === v.k; }, function (v) { S.kind = v.k; });
      box.appendChild(top);
      var fc = card(S.kind === 'jusho' ? '新しい住所' : '新しい振込先');
      var fm = res.form;
      if (S.kind === 'jusho') {
        field(fc, 'tdYuubin', '郵便番号', { inputmode: 'numeric', maxlength: '8', placeholder: '191-0011' });
        field(fc, 'tdJusho', '住所（建物名・部屋番号まで）', { maxlength: '100' });
        var d = field(fc, 'tdTenkyo', '転居日（引っ越す日・引っ越した日）', { type: 'date', min: fm.kara, max: fm.made });
        d.onchange = d.oninput;
        opts(fc, '通勤経路は変わりますか', [{ k: 'kawaru', text: '変わる' }, { k: 'kawaranai', text: '変わらない' }],
          function (v) { return S.f.tsukin === v.k; }, function (v) { S.f.tsukin = v.k; });
        if (S.f.tsukin === 'kawaru') {
          opts(fc, '新しい通勤方法（いくつでも）', fm.tsukin, function (v) { return S.f.houhou.indexOf(v) >= 0; }, function (v) {
            var i = S.f.houhou.indexOf(v);
            if (i >= 0) S.f.houhou.splice(i, 1); else S.f.houhou.push(v);
          });
          field(fc, 'tdSonota', 'ほかの通勤方法（あれば）', { maxlength: '20' });
        }
        field(fc, 'tdMemo', 'メモ（最寄り駅・経路など。任意）', { type: 'textarea', maxlength: '200' });
        fc.appendChild(el('p', { 'class': 'note' }, '塾が確かめたあと、転居日に社員名簿へ反映します。'));
      } else {
        fc.appendChild(el('p', { 'class': 'note' }, 'LINE だけでは確かめません。届いたら、塾から対面か電話で確かめます。確かめが済むまでは今の口座に振り込みます。'));
        field(fc, 'tdGinkou', '銀行名', { maxlength: '30', placeholder: '◯◯銀行' });
        field(fc, 'tdShiten', '支店名', { maxlength: '30', placeholder: '◯◯支店' });
        opts(fc, '種別', fm.shubetsu, function (v) { return S.f.shubetsu === v; }, function (v) { S.f.shubetsu = v; });
        field(fc, 'tdBangou', '口座番号（数字' + fm.keta + '桁）', { inputmode: 'numeric', maxlength: '9' },
          fm.keta + '桁に満たないときは、頭に0を付けてください。ゆうちょ銀行は「振込用の店名・口座番号」を入れてください。');
        field(fc, 'tdMeigi', '口座名義（カタカナ）', { maxlength: '40', placeholder: 'トレイン タロウ' });
        field(fc, 'tdMemo', 'メモ（任意）', { type: 'textarea', maxlength: '200' });
      }
      var go = el('button', { type: 'button', 'class': 'go' }, '入力を確かめる');
      go.onclick = function () {
        var e = mikata();
        if (e) { say('ng', '入力を確かめてください', e); return; }
        say('', '', '');
        S.kakunin = true; draw();
      };
      fc.appendChild(go);
      fc.appendChild(el('p', { 'class': 'note' }, 'この画面は、打った内容をスマホに残しません。閉じると消えます。'));
      box.appendChild(fc);
      drawSent();
      box.hidden = false;
    }

    // 画面でも先に確かめる（正は受け口。ここは打ち間違いを早く知らせるだけ）
    function mikata() {
      var f = S.f;
      if (S.kind === 'jusho') {
        if (!/^\d{3}-?\d{4}$/.test(han(f.yuubin).replace(/[\s〒]/g, '').replace(/[－ー―‐]/g, '-'))) return '「郵便番号」は数字7桁で入れてください。';
        if (String(f.jusho).trim().length < 5) return '「住所」を入れてください。';
        if (!f.tenkyo) return '「転居日」を選んでください。';
        if (!f.tsukin) return '「通勤経路は変わりますか」を選んでください。';
        if (f.tsukin === 'kawaru' && !f.houhou.length && !String(f.sonota).trim()) return '「新しい通勤方法」を選んでください。';
        return '';
      }
      if (!String(f.ginkou).trim()) return '「銀行名」を入れてください。';
      if (!String(f.shiten).trim()) return '「支店名」を入れてください。';
      if (!new RegExp('^\\d{' + S.res.form.keta + '}$').test(han(f.bangou).replace(/[\s\-]/g, ''))) return '「口座番号」は数字' + S.res.form.keta + '桁で入れてください。';
      if (!String(f.meigi).trim()) return '「口座名義（カタカナ）」を入れてください。';
      return '';
    }

    // ---------- 確かめて送る ----------
    function kv(parent, k, v) {
      var r = el('div', { 'class': 'item' });
      r.appendChild(el('div', { 'class': 'ln sub' }, k));
      r.appendChild(el('div', { 'class': 'nm' }, v || '（なし）'));
      parent.appendChild(r);
    }
    function drawKakunin() {
      var f = S.f, cc = card(S.kind === 'jusho' ? 'この内容で住所の変更を届けます' : 'この内容で振込先の変更を届けます');
      if (S.kind === 'jusho') {
        kv(cc, '郵便番号', han(f.yuubin));
        kv(cc, '住所', f.jusho);
        kv(cc, '転居日', md(f.tenkyo));
        kv(cc, '通勤経路', f.tsukin === 'kawaru' ? '変わる（' + f.houhou.concat(String(f.sonota).trim() ? [String(f.sonota).trim()] : []).join('・') + '）' : '変わらない');
      } else {
        var b = han(f.bangou).replace(/[\s\-]/g, '');
        kv(cc, '銀行・支店', f.ginkou + ' ' + f.shiten);
        kv(cc, '種別', f.shubetsu);
        kv(cc, '口座番号', '下4桁 ' + b.slice(-4) + '（' + b.length + '桁）');
        kv(cc, '口座名義', f.meigi);
      }
      if (String(f.memo).trim()) kv(cc, 'メモ', f.memo);
      var acts = el('div', { 'class': 'acts' });
      var back = el('button', { type: 'button', 'class': 'sub-btn plain' }, '直す');
      back.onclick = function () { if (!S.busy) { S.kakunin = false; draw(); } };
      var go = el('button', { type: 'button', 'class': 'go' }, S.busy ? '送っています…' : '送る');
      go.disabled = S.busy;
      go.onclick = okuru;
      acts.appendChild(back); acts.appendChild(go);
      cc.appendChild(acts);
      if (S.kind === 'furikomi') cc.appendChild(el('p', { 'class': 'note' }, '送ったあと、塾から対面か電話で確かめます。'));
      box.appendChild(cc);
    }
    function okuru() {
      if (S.busy) return;
      S.busy = true; draw();
      say('wait', '送っています…');
      var f = S.f, kind = S.kind;
      var body = kind === 'jusho'
        ? { yuubin: f.yuubin, jusho: f.jusho, tenkyo: f.tenkyo, tsukin: f.tsukin, houhou: f.tsukin === 'kawaru' ? f.houhou.slice() : [], sonota: f.tsukin === 'kawaru' ? f.sonota : '', memo: f.memo }
        : { ginkou: f.ginkou, shiten: f.shiten, shubetsu: f.shubetsu, bangou: f.bangou, meigi: f.meigi, memo: f.memo };
      api('jntodoke', { kind: kind, f: body }, 20000).then(function (res) {
        S.busy = false;
        if (!res || !res.ok) {
          if (res && res.staff === false) { box.hidden = true; return fail(res); }
          draw();
          return say('ng', '送れませんでした', (res && res.error) || '通信に失敗しました。');
        }
        S.f = kara(); S.kakunin = false; body = null;   // 打った中身は残さない
        S.done = { id: res.id, kind: kind, kotae: res.kotae, shimo4: res.shimo4 || '' };
        say('ok', '届けを送りました', '受付番号 ' + res.id);
        return api('jnload').then(function (r) { if (r && r.ok) S.res = r; draw(); }, function () { draw(); });
      }, function (e) {
        S.busy = false; draw();
        if (e && e.matta) say('ng', '届いたかわかりません', '返事がありませんでした。下の「前に送った届け」に出ていなければ、もう一度送ってください。');
        else fail({});
      });
    }
    function drawDone() {
      var d = S.done, cc = card(KIND[d.kind] + 'の変更届を受け付けました');
      cc.appendChild(el('p', null, d.kotae || ''));
      var r = el('div', { 'class': 'item' });
      r.appendChild(el('div', { 'class': 'nm' }, '受付番号 ' + d.id));
      if (d.shimo4) r.appendChild(el('div', { 'class': 'ln sub' }, '届けた口座番号の下4桁 ' + d.shimo4));
      cc.appendChild(r);
      box.appendChild(cc);
    }

    // ---------- 前に送った届け（状態だけ。中身は出さない） ----------
    function drawSent() {
      var sent = (S.res && S.res.sent) || [];
      if (!sent.length) return;
      var cc = card('前に送った届け');
      sent.forEach(function (x) {
        var r = el('div', { 'class': 'item' });
        var nm = el('div', { 'class': 'nm' }, KIND[x.kind] + 'の変更届');
        nm.appendChild(el('span', null, x.id + '・' + md(x.at)));
        r.appendChild(nm);
        r.appendChild(el('div', { 'class': 'ln' }, x.jotai));
        cc.appendChild(r);
      });
      box.appendChild(cc);
    }

    function load() {
      return api('jnload').then(function (res) {
        if (!res || !res.ok) return fail(res || {}, '読み込めませんでした');
        if (!res.form) return fail({ error: 'この画面はまだ準備中です。' }, '読み込めませんでした');   // 受け口が前の版のまま
        S.res = res;
        say('', '', '');
        draw();
      });
    }

    // ---------- 見本（?demo&p=todoke）: ?demo=hoka＝職員でない人・?demo=nashi＝氏名の結びがない職員。名前は作りもの ----------
    var DN = 0;
    function demo(action, d) {
      var t = new Date(), ymd = function (x) { return x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2) + '-' + ('0' + x.getDate()).slice(-2); };
      var plus = function (n) { var x = new Date(t.getTime()); x.setDate(x.getDate() + n); return ymd(x); };
      if (c.DEMO_KIND === 'hoka') return Promise.resolve({ ok: false, staff: false, error: 'この画面は職員の方だけが開けます。' });
      if (action === 'jnload') {
        return Promise.resolve({ ok: true, staff: true, me: { name: '見本 太郎' }, noname: c.DEMO_KIND === 'nashi',
          form: { kara: plus(-90), made: plus(180), today: ymd(t), tsukin: ['徒歩', '自転車', 'バイク', '車', 'バス', '電車'], shubetsu: ['普通', '当座'], keta: 7, nichiMax: 3 },
          sent: DN ? [{ id: 'J000' + (DN + 1), kind: d && d.kind || 'jusho', at: ymd(t).replace(/-/g, '/'), jotai: '塾の確かめを待っています' }]
            : [{ id: 'J0001', kind: 'jusho', at: plus(-20).replace(/-/g, '/'), jotai: '社員名簿に反映しました' }] });
      }
      if (action === 'jntodoke') {
        DN++;
        var fu = d.kind === 'furikomi';
        return new Promise(function (ok) {
          setTimeout(function () {
            ok({ ok: true, id: 'J000' + (DN + 1), kind: d.kind, shimo4: fu ? han(d.f.bangou).replace(/\D/g, '').slice(-4) : undefined,
                 kotae: fu ? '受け付けました。塾から口頭で確かめます。確かめが済むまでは今の口座に振り込みます。' : '受け付けました。塾が確かめたあと、転居日に社員名簿へ反映します。' });
          }, 400);
        });
      }
      return Promise.resolve({ ok: false, error: '分からない依頼です' });
    }

    return load();
  };
})();
