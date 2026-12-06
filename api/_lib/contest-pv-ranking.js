// Standalone first-interim page. Reuses the owner-approved navy/gold card layout.
// All snapshot data is escaped before HTML output; no reader identifiers are used.
const FIRST_DAY = Date.parse('2026-12-07T00:00:00+09:00');
const CONTEST_END = Date.parse('2027-01-01T00:00:00+09:00');
const BASE = 'https://novelight.jp';
const CSS = `*{box-sizing:border-box}body{margin:0;background:#0d1726;color:#f9f2e1;font-family:system-ui,-apple-system,"Yu Gothic",sans-serif}main{max-width:1060px;margin:auto;padding:28px 18px 56px}header{border-bottom:1px solid #6d5b37;padding:18px 24px;color:#eacb83;letter-spacing:.14em;font-weight:700}.hero{text-align:center;padding:30px 0 20px}.hero small{letter-spacing:.2em;color:#c6aa6e}h1{font-size:clamp(24px,5vw,38px);margin:12px 0;color:#f2d495}.notice{font-size:13px;line-height:1.65;color:#c0cbd9}.cards{display:grid;gap:13px;list-style:none;padding:0}.card{--accent:#aab5c5;display:grid;grid-template-columns:52px 102px minmax(0,1fr);gap:16px;align-items:center;background:#172438;border:1px solid #40516a;border-radius:12px;padding:18px}.r1{--accent:#f3cc64}.r2{--accent:#d3dce9}.r3{--accent:#cd9569}.r4,.r5{--accent:#e4c47e}.r1,.r2,.r3,.r4,.r5{border-color:var(--accent)}.place{text-align:center;color:var(--accent);font-weight:750;font-size:20px}.mark{display:block;font-size:27px}.cover{width:100%;aspect-ratio:2/3;object-fit:cover;border-radius:6px;background:#25344a}.body{min-width:0}.head{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center;gap:12px}.title{color:inherit;text-decoration:none;font-size:clamp(16px,2vw,21px);font-weight:750;overflow-wrap:anywhere}.author{font-size:13px;color:#bcc8d7;margin-top:7px}.score{text-align:center;color:var(--accent);font-weight:750;font-size:clamp(25px,3vw,34px);font-variant-numeric:tabular-nums}.score small{font-size:.48em;margin-left:4px}.desc{margin:12px 0 0;border-top:1px solid #40516a;padding-top:10px;font-size:14px;line-height:1.6;color:#d2d9e3;white-space:pre-line;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:5;overflow:hidden;overflow-wrap:anywhere}footer{color:#9faec0;font-size:12px;text-align:center;margin-top:24px}@media(max-width:760px){.card{grid-template-columns:36px 72px minmax(0,1fr);gap:10px;padding:12px}.head{grid-template-columns:minmax(0,1fr);gap:8px}.place{font-size:15px}.score{text-align:left}.desc{font-size:12px}}header a,footer a{color:inherit}.filter{display:block;text-align:center;color:#c0cbd9;font-size:13px}.card[hidden]{display:none}`;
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
    const image = cover ? '<img class="cover" src="' + escape(cover) + '" alt="作品表紙" loading="lazy">' : '<div class="cover" aria-label="表紙なし"></div>';
    const mark = row.rank <= 3 ? '♛' : row.rank <= 5 ? '✦' : '';
    return '<li class="card r'+row.rank+'" data-rating="'+row.content_rating+'"'+(row.content_rating==='sensitive_15'?' hidden':'')+'><div class="place"><span class="mark" aria-hidden="true">'+mark+'</span>'+row.rank+'位</div><a href="'+href+'" aria-label="'+title+'を読む">'+image+'</a><div class="body"><div class="head"><div><a class="title" href="'+href+'">'+title+'</a><div class="author">'+escape(row.author || '作者名未取得')+'</div></div><div class="score">'+row.pv+'<small>PV</small></div></div><p class="desc">'+escape(row.description || 'あらすじ未取得')+'</p></div></li>';
  }).join('');
  return '<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,follow"><title>星灯祭 中間PVランキング | NOVELIGHT</title><style>'+CSS+'</style></head><body><header><a href="/contest">NOVELIGHT</a></header><main><section class="hero"><small>第1回 星灯祭</small><h1>中間PVランキング</h1><p class="notice">第1回 中間発表<br>集計期間：12月1日 ～ '+escape(cutoff)+'（日本時間）<br>本文ページの期間内PVによる暫定順位です。正式得点・賞金順位とは異なります。</p></section><label class="filter"><input id="hideR15" type="checkbox"> R15作品を表示しない</label><ol class="cards">'+cards+'</ol><footer>同じPVは同順位。10位以内の'+snapshot.rows.length+'作品を掲載（同率を含む）。<br><a href="/contest">星灯祭へ戻る</a></footer></main><script>(function(){const k="novelight:hide-r15-discovery",c=document.getElementById("hideR15");try{c.checked=localStorage.getItem(k)==="1"}catch{}function apply(){document.querySelectorAll("[data-rating]").forEach(el=>{el.hidden=c.checked&&el.dataset.rating==="sensitive_15"})}c.addEventListener("change",()=>{try{localStorage.setItem(k,c.checked?"1":"0")}catch{}apply()});apply()})();</script></body></html>';
}
