/* =====================================================================
 * FDAY · 逻辑脚本
 * ---------------------------------------------------------------------
 * 文件结构：
 *   index.html     页面骨架
 *   style.css      样式
 *   app.js         逻辑（本文件）
 *   data.json      内容数据（改它就能改页面）
 *   manifest.json  PWA 清单
 *   sw.js          极简 Service Worker
 *
 * 运行方式（重要）：
 *   因为要用 fetch 读取 data.json，请用「本地服务器」打开本页，
 *   不要直接双击 index.html（浏览器会拦截本地文件的 fetch 请求）。
 *   最简单的方法：在本目录下运行  python -m http.server
 *   然后浏览器打开  http://localhost:8000
 * ===================================================================== */

'use strict';

/* ---------------- 1. 常量配置 ---------------- */
const DATA_URL = './data.json';      // 数据文件地址
const COVER_META_URL = './cover-meta.json';  // 封面元数据（每日壁纸标题/版权/图片）
const FAV_KEY  = 'fday-favorites';    // 收藏存在 localStorage 里的键名

/* ---------------- 2. 全局状态 ---------------- */
let data = null;            // 读进来的 data.json 内容
let coverMeta = null;       // 读进来的 cover-meta.json（封面标题/版权/图片）
let favorites = loadFavs(); // 收藏集合（一个对象），键 = 内容 id
let itemById = {};          // id -> { type, item }，方便按 id 找回完整内容

/* ---------------- 3. 收藏的读写（localStorage） ----------------
 * 收藏集合是一个「对象」，键是每条内容的 id，值是完整快照：
 * {
 *   "h001": {
 *     "id": "h001",
 *     "type": "hot",                // hot=热点  suggest=建议
 *     "date": "2026-12-12",         // 内容所属日期（用于排序）
 *     "dateLabel": "2026年12月12日…",// 展示用日期
 *     "snapshot": { ...完整文本快照... }, // 关键：存全文，不是只存标题
 *     "favoritedAt": 1730000000000  // 收藏时间戳（毫秒）
 *   },
 *   ...
 * }
 * 存完整快照的好处：即使以后某天的 data.json 改了，
 * 已经收藏的内容也不会跟着变或失效。
 * ---------------------------------------------------------------- */
function loadFavs() {
  try {
    return JSON.parse(localStorage.getItem(FAV_KEY)) || {};
  } catch (err) {
    console.warn('读取收藏失败，已重置为空：', err);
    return {};
  }
}

function saveFavs() {
  localStorage.setItem(FAV_KEY, JSON.stringify(favorites));
}

function isFav(id) {
  return Boolean(favorites[id]);
}

/* 切换收藏：entry 是完整快照对象 */
function toggleFav(entry) {
  if (!entry) return;
  if (isFav(entry.id)) {
    delete favorites[entry.id];
  } else {
    favorites[entry.id] = entry;
  }
  saveFavs();
  refreshFavUI();
}

/* 根据 id，从当前数据里生成一条「完整快照」 */
function makeEntry(id) {
  const found = itemById[id];
  if (!found) return null;
  const type = found.type;
  const item = found.item;

  const snapshot = (type === 'hot')
    ? {
        title: item.title,
        source: item.source,
        link: item.link,
        why: item.why,
        background: item.background
      }
    : {
        tag: item.type,
        title: item.title,
        desc: item.desc,
        keywords: item.keywords
      };

  return {
    id: id,
    type: type,
    date: data.date,
    dateLabel: data.dateLabel,
    snapshot: snapshot,
    favoritedAt: Date.now()
  };
}

/* ---------------- 4. 小工具 ---------------- */

/* 把文字里的特殊字符转义，避免数据里的 < > 等破坏 HTML 结构 */
function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* 富文本：把 **文字** 转成 <strong>，用于标出“为什么”里的关键句 */
function rich(s) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

/* 星形收藏按钮的 HTML，active=true 时显示实心 */
function favBtnHTML(id, active) {
  return '<button class="fav-btn' + (active ? ' active' : '') +
    '" type="button" data-id="' + esc(id) + '" aria-label="收藏">' +
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">' +
    '<path d="M12 2.5l2.94 5.95 6.56.96-4.75 4.63 1.12 6.53L12 17.55l-5.87 3.02 1.12-6.53L2.5 9.41l6.56-.96L12 2.5z"/>' +
    '</svg></button>';
}

/* 章节标题：编号 + 标题 + 细分隔线 */
function secHead(num, title) {
  return '<div class="sec-head">' +
    (num ? '<span class="sec-num">' + esc(num) + '</span>' : '') +
    '<h2 class="sec-title">' + esc(title) + '</h2>' +
  '</div>';
}

/* 由 date 字符串（如 "2026-12-12"）推导封面上的大号日期和星期 */
function deriveDate(dateStr) {
  const p = dateStr.split('-');
  const y = Number(p[0]), m = Number(p[1]), d = Number(p[2]);
  const wd = ['日', '一', '二', '三', '四', '五', '六'][new Date(y, m - 1, d).getDay()];
  return {
    dateBig: m + '.' + d,
    dateSub: '星期' + wd + ' · ' + y
  };
}

/* ---------------- 4.5 主题色轮换（7 套低饱和配色） ----------------
 * 规则：按「今天是一年的第 N 天」取模 7，得到 0..6 的主题索引，
 *       写到 <html data-theme="N">，由 style.css 切换 --accent 等变量。
 * 不用随机数，所以同一天在任何设备上看到的主题色都一致、可复现。
 * 附：URL 带 ?date=YYYY-MM-DD 可临时预览指定日期的主题色（调试用）。 */
const THEME_COUNT = 7;

function themeDate() {
  const q = new URLSearchParams(location.search).get('date');
  if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return new Date(q + 'T00:00:00');
  return new Date();
}

function dayOfYear(d) {
  const start = new Date(d.getFullYear(), 0, 0);
  return Math.floor((d - start) / 86400000);
}

function applyTheme() {
  const idx = dayOfYear(themeDate()) % THEME_COUNT;
  document.documentElement.setAttribute('data-theme', String(idx));
}

/* ---------------- 5. 各区块的渲染函数 ---------------- */

/* 今日封面：大图 + 压在图片下方的大号日期 + FDAY 字样 + 出处小字 */
function renderCover() {
  const d = deriveDate(data.date);
  // 封面图优先读 cover-meta.json（每日壁纸）；读不到才回退到 data.cover.image
  const img = (coverMeta && coverMeta.image) || (data.cover && data.cover.image) || '';
  const imgTag = img
    ? '<img class="cover-img" src="' + esc(img) + '" alt="今日封面" onerror="this.style.display=\'none\'">'
    : '';
  // 封面角落小字：标题 + 版权（必应壁纸自带），有才显示
  const capParts = [];
  if (coverMeta && coverMeta.title) capParts.push(coverMeta.title);
  if (coverMeta && coverMeta.copyright) capParts.push(coverMeta.copyright);
  const cap = capParts.length
    ? '<div class="cover-caption">' + capParts.map(esc).join('<br>') + '</div>'
    : '';
  return '<div class="cover-wrap"><div class="cover">' + imgTag +
    '<div class="cover-date">' +
      '<div class="cover-brand">FDAY</div>' +
      '<div class="cover-date-big">' + esc(d.dateBig) + '</div>' +
      '<div class="cover-date-sub">' + esc(d.dateSub) + '</div>' +
    '</div>' + cap +
  '</div></div>';
}

function renderBrief() {
  return '<section class="brief">' +
    secHead('01', '今日速览') +
    '<p class="brief-text">' + esc(data.brief) + '</p>' +
  '</section>';
}

function renderHot() {
  const cards = data.hot.map(function (item) {
    // 有图才渲染图片容器；没图就完全不渲染，布局不会裂开。
    // onerror：图片加载失败时隐藏整个图片容器，自动降级为无图。
    const img = item.image
      ? '<div class="hot-img"><img src="' + esc(item.image) + '" alt="' + esc(item.title) +
        '" loading="lazy" onerror="this.parentNode.style.display=\'none\'"></div>'
      : '';
    return '<article class="card hot-card">' +
      favBtnHTML(item.id, isFav(item.id)) +
      img +
      '<div class="hot-body">' +
        '<h3 class="hot-title">' + esc(item.title) + '</h3>' +
        '<div class="hot-meta">来源：' + esc(item.source) + ' · ' +
          '<a href="' + esc(item.link) + '" target="_blank" rel="noopener">原文 ↗</a></div>' +
        '<div class="why-block">' +
          '<span class="why-label">为什么值得关注</span>' +
          '<p class="hot-why">' + rich(item.why) + '</p>' +
        '</div>' +
        '<div class="bg-card">' +
          '<span class="bg-label">背景知识</span>' +
          '<p class="bg-text">' + esc(item.background) + '</p>' +
        '</div>' +
      '</div>' +
    '</article>';
  }).join('');

  return '<section class="section">' + secHead('02', '今日热点') + cards + '</section>';
}

function renderSuggestions() {
  const cards = data.suggestions.map(function (item) {
    return '<article class="card sug-card">' +
      favBtnHTML(item.id, isFav(item.id)) +
      '<span class="tag">' + esc(item.type) + '</span>' +
      '<h4 class="sug-title">' + esc(item.title) + '</h4>' +
      '<p class="sug-desc">' + esc(item.desc) + '</p>' +
      '<div class="sug-keywords">想深入了解，可搜索：<em>' + esc(item.keywords) + '</em></div>' +
    '</article>';
  }).join('');

  return '<section class="section">' + secHead('03', '商机与学习') + cards + '</section>';
}

function renderWord() {
  const w = data.word;
  return '<section class="section word">' +
    secHead('04', '今日一词') +
    '<div class="word-term">' + esc(w.term) + '</div>' +
    '<p class="word-explain">' + esc(w.explain) + '</p>' +
    '<div class="word-example">' +
      '<span class="example-label">生活化例子</span>' +
      '<p>' + esc(w.example) + '</p>' +
    '</div>' +
  '</section>';
}

function renderQuestion() {
  return '<section class="section question">' +
    secHead('05', '每日一问') +
    '<p class="question-text">' + esc(data.question) + '</p>' +
  '</section>';
}

/* 往期日期切换：先做成样子，功能后面再加 */
function renderArchive() {
  const parts = data.date.split('-').map(Number);
  const base = new Date(parts[0], parts[1] - 1, parts[2]);
  let pills = '';
  for (let i = 1; i <= 5; i++) {
    const t = new Date(base);
    t.setDate(base.getDate() - i);
    const label = (t.getMonth() + 1) + '月' + t.getDate() + '日';
    pills += '<button class="pill" type="button" disabled>' + label + '</button>';
  }
  return '<section class="archive">' +
    secHead('', '往期') +
    '<div class="date-pills">' + pills + '</div>' +
    '<p class="note">往期日期切换功能开发中，敬请期待。</p>' +
  '</section>';
}

/* 封面单独写入 #cover，其余内容写入 #app */
function renderApp() {
  document.getElementById('cover').innerHTML = renderCover();
  document.getElementById('app').innerHTML =
    renderBrief() +
    renderHot() +
    renderSuggestions() +
    renderWord() +
    renderQuestion() +
    renderArchive();

  document.title = 'FDAY · ' + data.dateLabel;
  refreshFavUI();
}

/* ---------------- 6. 收藏面板 ---------------- */

function renderFavList() {
  const listEl = document.getElementById('favList');
  const list = Object.values(favorites);

  if (list.length === 0) {
    listEl.innerHTML = '<p class="fav-empty">还没有收藏任何内容。<br>点热点或建议右上角的星标即可收藏。</p>';
    return;
  }

  // 按日期倒序，同一天内按收藏时间倒序
  list.sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return (b.favoritedAt || 0) - (a.favoritedAt || 0);
  });

  // 按日期分组展示
  const groups = {};
  list.forEach(function (f) {
    if (!groups[f.dateLabel]) groups[f.dateLabel] = [];
    groups[f.dateLabel].push(f);
  });

  let html = '';
  Object.keys(groups).forEach(function (label) {
    html += '<div class="fav-group-date">' + esc(label) + '</div>';
    groups[label].forEach(function (f) {
      html += renderFavItem(f);
    });
  });
  listEl.innerHTML = html;
}

/* 收藏列表里的一条（用快照渲染，所以内容永远完整） */
function renderFavItem(f) {
  const s = f.snapshot;
  let body = '';
  if (f.type === 'hot') {
    body =
      '<div class="fav-kind">热点</div>' +
      '<h4 class="fav-item-title">' + esc(s.title) + '</h4>' +
      '<div class="fav-item-meta">来源：' + esc(s.source) + '</div>' +
      '<p class="fav-item-text">' + rich(s.why) + '</p>' +
      '<p class="fav-item-text muted">' + esc(s.background) + '</p>';
  } else {
    body =
      '<div class="fav-kind">' + esc(s.tag) + '</div>' +
      '<h4 class="fav-item-title">' + esc(s.title) + '</h4>' +
      '<p class="fav-item-text">' + esc(s.desc) + '</p>' +
      '<p class="fav-item-text muted">搜索：' + esc(s.keywords) + '</p>';
  }
  return '<div class="card fav-item">' +
    favBtnHTML(f.id, true) +   // active=true，点击即可取消收藏
    body +
  '</div>';
}

/* 收藏数量变化后，统一刷新：计数、所有星形按钮、收藏列表 */
function refreshFavUI() {
  const count = Object.keys(favorites).length;
  const cnt = document.getElementById('favCount');
  if (cnt) cnt.textContent = count;

  document.querySelectorAll('.fav-btn').forEach(function (btn) {
    const id = btn.getAttribute('data-id');
    btn.classList.toggle('active', isFav(id));
  });

  const overlay = document.getElementById('favOverlay');
  if (overlay && !overlay.hidden) {
    renderFavList();
  }
}

/* ---------------- 7. 事件绑定 ---------------- */

function bindEvents() {
  // 用「事件委托」统一监听所有收藏按钮的点击
  document.addEventListener('click', function (e) {
    const btn = e.target.closest('.fav-btn');
    if (btn) {
      const id = btn.getAttribute('data-id');
      toggleFav(makeEntry(id));
      return;
    }
  });

  const overlay = document.getElementById('favOverlay');

  document.getElementById('favEntry').addEventListener('click', function () {
    renderFavList();
    overlay.hidden = false;
  });

  document.getElementById('favClose').addEventListener('click', function () {
    overlay.hidden = true;
  });

  // 点击遮罩空白处也可关闭
  overlay.addEventListener('click', function (e) {
    if (e.target === overlay) overlay.hidden = true;
  });
}

/* ---------------- 8. 启动 ---------------- */

/* 把 data.json 里的内容建成 id 索引，方便收藏时按 id 找回完整信息 */
function buildIndex() {
  itemById = {};
  data.hot.forEach(function (it) { itemById[it.id] = { type: 'hot', item: it }; });
  data.suggestions.forEach(function (it) { itemById[it.id] = { type: 'suggest', item: it }; });
}

async function init() {
  bindEvents();
  try {
    // 并行读取 data.json 与 cover-meta.json；封面元数据缺失不影响主体内容
    const [resp, cmResp] = await Promise.all([
      fetch(DATA_URL),
      fetch(COVER_META_URL).catch(function () { return null; }),
    ]);
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    data = await resp.json();
    if (cmResp && cmResp.ok) {
      try { coverMeta = await cmResp.json(); } catch (e) { coverMeta = null; }
    }
    buildIndex();
    renderApp();
  } catch (err) {
    console.error(err);
    document.getElementById('loading').textContent =
      '加载失败：' + err.message +
      '。请用本地服务器打开本页（例如在项目目录运行 python -m http.server）。';
  }

  // 注册 Service Worker（PWA）：在 http 局域网地址下会静默失败，不影响使用
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }
}

applyTheme();
init();
