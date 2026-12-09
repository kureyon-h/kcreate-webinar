// 共通（フォーム・管理画面）2026-12-09
(function (g) {
  var LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  g.WBN = {
    API: LOCAL ? '' : 'https://kcreate-webinar.k-create.workers.dev',
    INDUSTRIES: ['建設・住宅・不動産', '製造', '卸売・商社', '小売', '飲食・宿泊', '医療・福祉・介護', '美容・健康', '教育・スクール', '士業', 'コンサルティング', 'IT・情報通信', '広告・メディア・印刷', '人材・採用', '運輸・物流', '金融・保険', 'その他サービス', '官公庁・自治体・各種団体', 'その他'],
    EMPLOYEES: ['1〜9名', '10〜29名', '30〜49名', '50〜99名', '100〜299名', '300名以上'],
    REFERRERS: ['中広', '関西ぱど', 'ケイ・クリエイト'], // 2026-12-09 3社だけ（「分からない・その他」は外した・過去の回答はそのまま）
    REFERRERS_APPLY: ['中広', '関西ぱど', 'ケイ・クリエイト', '分からない・その他'], // 申込フォームだけ「分からない・その他」あり（2026-12-09）
    SATISFACTION: ['非常に満足', '満足', 'どちらともいえない', 'やや不満', '不満'],
    AI_INTENT: ['ぜひ活用したい', '活用したい', '検討したい', 'まだ分からない', '現時点では考えていない'],
    NEXT_STEP: ['自社でのAI活用について個別に相談したい', 'AIブートキャンプについて詳しい説明を聞きたい', 'AIブートキャンプへの参加を検討したい', 'AIブートキャンプへ仮申し込みしたい', '現時点では特になし'],
    CONTACT: ['メール', '電話', 'どちらでも可'],
    NONE: 'none',
    esc: function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); },
    api: function (path, body, key) {
      var h = { 'Content-Type': 'application/json' }; if (key) h['X-Admin-Key'] = key;
      return fetch(WBN.API + path, body ? { method: 'POST', headers: h, body: JSON.stringify(body) } : { headers: h, cache: 'no-store' })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || ('通信に失敗しました（' + r.status + '）')); e.status = r.status; throw e; } return j; }); },
          function () { throw new Error('通信できませんでした。電波・ネットワークを確かめてもう一度お試しください'); });
    },
    // 控えめな動き（Motion が読めないとき・動きを減らす設定のときは何もしない）
    reveal: function (els, opt) {
      if (!g.Motion || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      try { g.Motion.animate(els, { opacity: [0, 1], transform: ['translateY(8px)', 'none'] }, Object.assign({ duration: 0.35, delay: g.Motion.stagger ? g.Motion.stagger(0.04) : 0, easing: 'ease-out' }, opt || {})); } catch (e) {}
    }
  };
  // フォームの部品
  WBN.choices = function (name, list, type) {
    return '<div class="choices">' + list.map(function (v) { var o = typeof v === 'string' ? { v: v, l: v } : v; return '<label class="choice"><input type="' + (type || 'radio') + '" name="' + name + '" value="' + WBN.esc(o.v) + '"><span>' + WBN.esc(o.l) + '</span></label>'; }).join('') + '</div>';
  };
  WBN.q = function (label, required, inner, help, id) {
    return '<div class="card" data-q="' + (id || '') + '"' + (required ? ' data-req="1"' : '') + '><span class="q">' + WBN.esc(label) + (required ? '<span class="req">必須</span>' : '<span class="opt">任意</span>') + '</span>' + (help ? '<p class="help">' + WBN.esc(help) + '</p>' : '') + inner + '<p class="err" role="alert"></p></div>';
  };
  WBN.formValue = function (form, name) {
    var els = form.querySelectorAll('[name="' + name + '"]'); if (!els.length) return '';
    if (els[0].type === 'radio' || els[0].type === 'checkbox') { var c = [].filter.call(els, function (e) { return e.checked; }); return c.length ? c[0].value : ''; }
    return els[0].value.trim();
  };
  WBN.markError = function (card, msg) { card.classList.toggle('invalid', !!msg); card.querySelector('.err').textContent = msg || ''; };
})(window);
