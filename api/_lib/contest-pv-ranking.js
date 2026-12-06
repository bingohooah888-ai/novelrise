// Standalone first-interim page. Reuses the owner-approved navy/gold card layout.
// All snapshot data is escaped before HTML output; no reader identifiers are used.
const FIRST_DAY = Date.parse('2026-12-07T00:00:00+09:00');
const CONTEST_END = Date.parse('2027-01-01T00:00:00+09:00');
const BASE = 'https://novelight.jp';
const CSS = `.pv-main{max-width:1060px;margin:auto;padding:28px 18px 56px}.pv-hero{text-align:center;padding:30px 0 20px}.pv-hero small{letter-spacing:.2em;color:#c6aa6e}.pv-main h1{font-size:clamp(24px,5vw,38px);margin:12px 0;color:#f2d495}.pv-notice{font-size:13px;line-height:1.65;color:#c0cbd9}.pv-cards{display:grid;gap:13px;list-style:none;padding:0}.pv-card{--accent:#aab5c5;display:grid;grid-template-columns:52px 102px minmax(0,1fr);gap:16px;align-items:center;background:#172438;border:1px solid #40516a;border-radius:12px;padding:18px}.pv-r1{--accent:#f3cc64}.pv-r2{--accent:#d3dce9}.pv-r3{--accent:#cd9569}.pv-r4,.pv-r5{--accent:#e4c47e}.pv-r1,.pv-r2,.pv-r3,.pv-r4,.pv-r5{border-color:var(--accent)}.pv-place{text-align:center;color:var(--accent);font-weight:750;font-size:20px}.pv-mark{display:block;font-size:27px}.pv-cover{width:100%;aspect-ratio:2/3;object-fit:cover;border-radius:6px;background:#25344a}.pv-body{min-width:0}.pv-head{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center;gap:12px}.pv-title{color:inherit;text-decoration:none;font-size:clamp(16px,2vw,21px);font-weight:750;overflow-wrap:anywhere}.pv-author{font-size:13px;color:#bcc8d7;margin-top:7px}.pv-score{text-align:center;color:var(--accent);font-weight:750;font-size:clamp(25px,3vw,34px);font-variant-numeric:tabular-nums}.pv-score small{font-size:.48em;margin-left:4px}.pv-desc{margin:12px 0 0;border-top:1px solid #40516a;padding-top:10px;font-size:14px;line-height:1.6;color:#d2d9e3;white-space:pre-line;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:5;overflow:hidden;overflow-wrap:anywhere}.pv-footnote{color:#9faec0;font-size:12px;text-align:center;margin-top:24px}@media(max-width:760px){.pv-card{grid-template-columns:36px 72px minmax(0,1fr);gap:10px;padding:12px}.pv-head{grid-template-columns:minmax(0,1fr);gap:8px}.pv-place{font-size:15px}.pv-score{text-align:left}.pv-desc{font-size:12px}}.pv-filter{display:block;text-align:center;color:#c0cbd9;font-size:13px}.pv-card[hidden]{display:none}body.novelight-page-contest .pv-main .pv-hero h1{color:#ffe2a3!important;opacity:1!important;font-size:clamp(36px,5.5vw,56px)!important;font-weight:800;line-height:1.25;text-shadow:0 2px 12px #09111f,0 0 20px rgba(255,214,137,.15)}body.novelight-page-contest .pv-main .pv-hero small{font-size:18px!important;color:#f0d28d!important}body.novelight-page-contest .pv-main :is(.pv-notice,.pv-filter){font-size:19px!important;color:#e1e7ee!important}body.novelight-page-contest .pv-main .pv-place{font-size:28px!important}body.novelight-page-contest .pv-main .pv-mark{font-size:36px!important}body.novelight-page-contest .pv-main .pv-title{font-size:clamp(22px,2.7vw,30px)!important;line-height:1.4;color:#f9f2e1!important}body.novelight-page-contest .pv-main .pv-author{font-size:19px!important;color:#c6d1df!important}body.novelight-page-contest .pv-main .pv-score{font-size:clamp(34px,4vw,48px)!important;color:var(--accent)!important}body.novelight-page-contest .pv-main .pv-desc{font-size:20px!important;line-height:1.65;color:#e1e7ee!important}body.novelight-page-contest .pv-main .pv-footnote{font-size:17px!important;color:#d5deea!important}@media(max-width:760px){body.novelight-page-contest .pv-main .pv-hero h1{font-size:clamp(28px,8vw,42px)!important}body.novelight-page-contest .pv-main .pv-hero small{font-size:16px!important}body.novelight-page-contest .pv-main :is(.pv-notice,.pv-filter){font-size:16px!important}body.novelight-page-contest .pv-main .pv-title{font-size:21px!important}body.novelight-page-contest .pv-main .pv-place{font-size:20px!important}body.novelight-page-contest .pv-main .pv-mark{font-size:25px!important}body.novelight-page-contest .pv-main .pv-author{font-size:16px!important}body.novelight-page-contest .pv-main .pv-desc{font-size:17px!important}body.novelight-page-contest .pv-main .pv-score{font-size:36px!important}body.novelight-page-contest .pv-main .pv-footnote{font-size:15px!important}}`;
const HEADER = "<header class=\"contest-site-header\">\n    <div class=\"contest-header-inner\">\n      <a class=\"contest-brand\" href=\"/index.html\" aria-label=\"NOVELIGHT ホーム\">\n        <img src=\"/assets/novelight-header-logo.webp\" alt=\"NOVELIGHT\">\n      </a>\n      <nav class=\"contest-header-nav\" aria-label=\"ページメニュー\">\n        <a href=\"/contest#entries\">参加作品</a>\n        <a href=\"/contest#rules\">参加方法</a>\n        <a href=\"/contest-terms\">応募要項</a>\n        <a href=\"/my-novels.html\">自分の作品</a>\n      </nav>\n    </div>\n  </header>";
const FOOTER = "<footer class=\"contest-footer\">\n    <a href=\"/index.html\">NOVELIGHT</a>\n    <span>すべての物語に、光を。</span>\n    <a href=\"/contact.html\">お問い合わせ</a>\n  </footer>";
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

export function canShowPvRanking(snapshot, status, now = Date.now()) {
  if (!['active','review','finalized'].includes(status) || !snapshot || !Array.isArray(snapshot.rows)) return false;
  const time = Date.parse(snapshot.asOf);
  if (!Number.isFinite(time) || time < FIRST_DAY || time > now || time >= CONTEST_END || snapshot.rows.length > 1000) return false;
  const seen = new Set();
  let priorPv = Infinity;
  let priorRank = 0;
  for (const [i,row] of snapshot.rows.entries()) {
    if (!Number.isSafeInteger(row.id) || row.id <= 0 || seen.has(row.id) ||
        !Number.isSafeInteger(row.pv) || row.pv < 0 || row.pv > priorPv ||
        !['general','sensitive_15'].includes(row.content_rating) ||
        !Number.isInteger(row.rank) || row.rank > 10 ||
        row.rank !== (row.pv === priorPv ? priorRank : i+1)) return false;
    seen.add(row.id); priorPv = row.pv; priorRank = row.rank;
  }
  return true;
}
function coverUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const u = new URL(value,BASE);
    if (u.protocol === 'https:' && !u.username && !u.password &&
        (u.origin === BASE || (u.hostname === 'fiepaguycecrredwrcwx.supabase.co' && u.pathname.startsWith('/storage/v1/object/public/')))) return u.href;
  } catch {}
  return '';
}
export function linkFirstInterimBanner(template) {
  const anchor = '<time datetime="2026-12-07">12月7日</time>\n          <span>以降に見れます。</span>';
  if (template.split(anchor).length !== 2) throw new Error('First interim banner mismatch');
  return template.replace(anchor, '<time datetime="2026-12-07">12月7日</time>\n          <span><a class="contest-rank-banner-link" href="/contest?ranking=pv">中間ランキングを見る →</a></span>');
}
export function renderPvRanking(snapshot) {
  const cutoff = new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(snapshot.asOf));
  const cards = snapshot.rows.map(row => {
    const title = escape(row.title || '無題の作品');
    const href = '/novel.html?id=' + row.id;
    const cover = coverUrl(row.thumbnail_url);
    const image = cover ? '<img class="pv-cover" src="' + escape(cover) + '" alt="作品表紙" loading="lazy" decoding="async">' : '<div class="pv-cover contest-entry-cover-placeholder novel-cover-placeholder" aria-label="表紙なし">✦</div>';
    const mark = row.rank <= 3 ? '♛' : row.rank <= 5 ? '✦' : '';
    return '<li class="pv-card pv-r'+row.rank+'" data-rating="'+row.content_rating+'"'+(row.content_rating==='sensitive_15'?' hidden':'')+'><div class="pv-place"><span class="pv-mark" aria-hidden="true">'+mark+'</span>'+row.rank+'位</div><a href="'+href+'" aria-label="'+title+'を読む">'+image+'</a><div class="pv-body"><div class="pv-head"><div><a class="pv-title" href="'+href+'">'+title+'</a><div class="pv-author">'+escape(row.author || '作者名未取得')+'</div></div><div class="pv-score">'+row.pv+'<small>PV</small></div></div><p class="pv-desc">'+escape(row.description || 'あらすじ未取得')+'</p></div></li>';
  }).join('');
  return '<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,follow"><title>星灯祭 中間PVランキング | NOVELIGHT</title><link rel="stylesheet" href="/novelight-theme.css" data-novelight-theme="sitewide"><link rel="stylesheet" href="/novelight-accessibility.css"><link rel="stylesheet" href="/novelight-contest.css"><style>'+CSS+'</style></head><body class="novelight-theme novelight-page-contest"><a href="#main-content" class="skip-link">本文へスキップ</a>'+HEADER+'<main class="pv-main" id="main-content" tabindex="-1"><section class="pv-hero"><small>第1回 星灯祭</small><h1>中間PVランキング</h1><p class="pv-notice">第1回 中間発表<br>集計期間：12月1日 ～ '+escape(cutoff)+'（日本時間）<br>本文ページの期間内PVによる暫定順位です。正式得点・賞金順位とは異なります。</p></section><label class="pv-filter"><input id="hideR15" type="checkbox"> R15作品を表示しない</label><ol class="pv-cards">'+cards+'</ol><p class="pv-footnote">同じPVは同順位。10位以内の'+snapshot.rows.length+'作品を掲載（同率を含む）。<br><a href="/contest">星灯祭へ戻る</a></p></main>'+FOOTER+'<script>(function(){const k="novelight:hide-r15-discovery",c=document.getElementById("hideR15");try{c.checked=localStorage.getItem(k)==="1"}catch{}function apply(){document.querySelectorAll("[data-rating]").forEach(el=>{el.hidden=c.checked&&el.dataset.rating==="sensitive_15"})}c.addEventListener("change",()=>{try{localStorage.setItem(k,c.checked?"1":"0")}catch{}apply()});apply()})();</script></body></html>';
}
