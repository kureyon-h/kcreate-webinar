// 申込とアンケートを1行にまとめる（管理画面・テストで共通）2026-12-09
// 1) アンケートに紐づけ先（app_id）が手で決めてあればそれ。'none' なら紐づけない
// 2) なければ同じメールアドレスの申込 3) それもなければ 会社名＋氏名 が同じ申込
//    候補が複数ならアンケートより前の申込のうちいちばん新しいもの（なければいちばん新しいもの）
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.WBNLink = factory(); })(typeof self !== "undefined" ? self : globalThis, function () {
  function em(s) { return String(s || '').normalize('NFKC').trim().toLowerCase(); }
  function nm(s) { return String(s || '').normalize('NFKC').replace(/株式会社|有限会社|合同会社|一般社団法人|\(株\)|\(有\)|[\s・.,、。]/g, '').toLowerCase(); }
  function pick(cands, when) {
    if (!cands.length) return null;
    var before = cands.filter(function (a) { return a.created_at <= when; });
    var list = before.length ? before : cands;
    return list.reduce(function (x, y) { return y.created_at > x.created_at ? y : x; });
  }
  function build(apps, surveys) {
    var byId = {}, byEmail = {}, byNC = {}, rows = [], rowOf = {};
    apps.forEach(function (a) {
      byId[a.id] = a; var e = em(a.email); if (e) (byEmail[e] = byEmail[e] || []).push(a);
      var k = nm(a.company) + '|' + nm(a.name); if (nm(a.company) && nm(a.name)) (byNC[k] = byNC[k] || []).push(a);
      var r = { key: 'a:' + a.id, app: a, surveys: [], how: '' }; rows.push(r); rowOf[a.id] = r;
    });
    surveys.forEach(function (s) {
      var a = null, how = '';
      if (s.app_id === 'none') a = null;
      else if (s.app_id && byId[s.app_id]) { a = byId[s.app_id]; how = '手動'; }
      else {
        var e = em(s.email); a = e ? pick(byEmail[e] || [], s.created_at) : null; if (a) how = 'メール';
        if (!a && nm(s.company) && nm(s.name)) { a = pick(byNC[nm(s.company) + '|' + nm(s.name)] || [], s.created_at); if (a) how = '会社名＋氏名'; }
      }
      if (a) { rowOf[a.id].surveys.push(s); rowOf[a.id].how = rowOf[a.id].how || how; }
      else rows.push({ key: 's:' + s.id, app: null, surveys: [s], how: '' });
    });
    rows.forEach(function (r) {
      r.surveys.sort(function (x, y) { return x.created_at < y.created_at ? 1 : -1; });
      r.sv = r.surveys[0] || null; // いちばん新しいアンケート
      r.when = r.app ? r.app.created_at : r.sv.created_at;
    });
    rows.sort(function (x, y) { return x.when < y.when ? 1 : -1; });
    return rows;
  }
  return { build: build, em: em, nm: nm };
});
