// 給与明細の保存用ページ（12/8 版66・設計.md 3-26）。LINE の外のブラウザで開く。
// 流れ: URL の # のうしろの合い札を読む → すぐ URL から消す → 受け口（smeisaiToru。ID トークンなし・合い札は1回きり・2分）→ PDF を受け取って
//       「保存する」（<a download>）と「開く」を出す。
// 守り: 合い札は # のうしろ（サーバーへ送られない・referrer にも出ない）。受け取った PDF はこのページのメモリの中だけ（localStorage・IndexedDB に書かない）。
//       ページを閉じる・読み直すと消える（合い札は使い切りなので、もう一度 LINE の画面から押す）
(function () {
  var C = window.TRAIN_CONFIG || {};
  var DEMO = new URLSearchParams(location.search).has('demo');
  var NG = '期限が切れました。LINE の画面からもう一度押してください。';
  var $ = function (id) { return document.getElementById(id); };
  var m = /^#t=([0-9a-z]{5,64})$/.exec(location.hash || ''), T = m ? m[1] : '';
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { try { location.hash = ''; } catch (e2) {} }

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    for (var k in (attrs || {})) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  function say(kind, head, body) {
    var b = $('msg');
    b.className = 'msg ' + kind;
    b.textContent = '';
    if (kind === 'wait') b.appendChild(el('span', { 'class': 'spin' }));
    if (head) b.appendChild(kind === 'wait' ? document.createTextNode(head) : el('b', null, head));
    if (body) b.appendChild(document.createTextNode(body));
  }
  function bytes(s) {
    var a = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 255;
    return a;
  }
  function show(name, a, pages) {
    // %PDF で始まらないものは出さない（受け口の返事がこわれているとき）
    if (!(a.length > 4 && a[0] === 37 && a[1] === 80 && a[2] === 68 && a[3] === 70)) return say('ng', '保存できませんでした', NG);
    var url = URL.createObjectURL(new Blob([a], { type: 'application/pdf' }));
    $('fname').textContent = name;
    $('finfo').textContent = pages + 'ページ（1ページ＝1か月）・' + Math.max(1, Math.round(a.length / 1024)) + ' KB';
    $('save').href = url;
    $('save').setAttribute('download', name);
    $('open').href = url;
    $('box').hidden = false;
    say('ok', '用意できました', '「保存する」を押してください。');
  }
  // 見本（?demo）: 字が1行だけの小さい PDF をその場で作る（受け口には行かない）
  function mihonPdf() {
    var st = 'BT /F1 22 Tf 72 760 Td (MIHON - kyuyo meisai (sample)) Tj ET';
    var objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
      '<< /Length ' + st.length + ' >>\nstream\n' + st + '\nendstream', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
    var out = '%PDF-1.4\n', off = [];
    objs.forEach(function (o, i) { off.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    var x = out.length;
    out += 'xref\n0 6\n0000000000 65535 f \n' + off.map(function (n) { return ('0000000000' + n).slice(-10) + ' 00000 n \n'; }).join('') +
      'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF\n';
    return bytes(out);
  }

  if (C.LABEL) { $('label').textContent = C.LABEL + (DEMO ? '・見本' : ''); $('label').hidden = false; }
  else if (DEMO) { $('label').textContent = '見本'; $('label').hidden = false; }
  if (!T) return say('ng', '保存できませんでした', NG);
  if (DEMO) {
    setTimeout(function () { show('給与明細_見本.pdf', mihonPdf(), 1); }, 300);
    return;
  }
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(C.API_URL || '')) return say('ng', '保存できませんでした', 'この画面はまだ準備中です。');
  fetch(C.API_URL, {
    method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'smeisaiToru', t: T })
  }).then(function (r) { return r.json(); }).then(function (res) {
    T = '';
    if (!res || !res.ok || typeof res.b64 !== 'string') return say('ng', '保存できませんでした', NG);   // 受け口が何と言っても、出す文は1つ
    var name = /^給与明細_\d{4}年(分|\d{1,2}月)\.pdf$/.test(res.name || '') ? res.name : '給与明細.pdf';
    var a;
    try { a = bytes(atob(res.b64)); } catch (e) { return say('ng', '保存できませんでした', NG); }
    show(name, a, +res.pages || 1);
  }).catch(function () {
    say('ng', '保存できませんでした', '通信できませんでした。LINE の画面からもう一度押してください。');
  });
})();
