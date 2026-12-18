/* =====================================================================
 * FDAY · 往期回顾逻辑（archive.html 专用）
 * ---------------------------------------------------------------------
 * 功能：
 *   1. 列表视图：读 data/archive/index.json，按日期倒序分页列出历史日期，
 *      每条显示日期 + 摘要（brief），点击进入详情。
 *   2. 详情视图：读 data/archive/<日期>.json，复用现有卡片样式渲染完整内容。
 *   用 URL hash 做轻量路由：archive.html 是列表，#2026-12-16 是详情。
 * ===================================================================== */
'use strict';

const INDEX_URL = './data/archive/index.json';
const ARCHIVE_BASE = './data/archive/';
const PAGE_SIZE = 30;

let allItems = [];   // index.json 的 items（含 date/brief/hotCount）
let shownCount = 0;

/* ---------- 工具函数（与 app.js 保持一致） ---------- */
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function rich(s) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}
function secHead(num, title) {
  return '<div class="sec-head">' +
    (num ? '<span class="sec-num">' + esc(num) + '</span>' : '') +
    '<h2 class="sec-title">' + esc(title) + '</h2></div>';
}
function dateLabel(dateStr) {
  const p = dateStr.split('-').map(Number);
  const wd = ['日', '一', '二', '三', '四', '五', '六'][new Date(p[0], p[1] - 1, p[2]).getDay()];
  return p[0] + '年' + p[1] + '月' + p[2] + '日 · 星期' + wd;
}

/* 主题色：与 app.js 一致，按今天取模 7，往期页与今日页同主题 */
function applyTheme() {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  const idx = Math.floor((now - start) / 86400000) % 7;
  document.documentElement.setAttribute('data-theme', String(idx));
}

/* ---------- 详情视图的区块渲染（复用卡片类名，无收藏按钮） ---------- */
function renderBrief(data) {
  if (!data.brief) return '';
  return '<section class="brief">' + secHead('01', '今日速览') +
    '<p class="brief-text">' + esc(data.brief) + '</p></section>';
}

function renderHot(data) {
  const cards = (data.hot || []).map(function (item) {
    const img = item.image
      ? '<div class="hot-img"><img src="' + esc(item.image) + '" alt="' + esc(item.title) +
        '" loading="lazy" onerror="this.parentNode.style.display=\'none\'"></div>'
      : '';
    return '<article class="card hot-card">' + img +
      '<div class="hot-body">' +
        '<h3 class="hot-title">' + esc(item.title) + '</h3>' +
        '<div class="hot-meta">来源：' + esc(item.source) + ' · ' +
          '<a href="' + esc(item.link) + '" target="_blank" rel="noopener">原文 ↗</a></div>' +
        '<div class="why-block"><span class="why-label">为什么值得关注</span>' +
          '<p class="hot-why">' + rich(item.why) + '</p></div>' +
        '<div class="bg-card"><span class="bg-label">背景知识</span>' +
          '<p class="bg-text">' + esc(item.background) + '</p></div>' +
      '</div></article>';
  }).join('');
  return '<section class="section">' + secHead('02', '今日热点') + cards + '</section>';
}

function renderSuggestions(data) {
  const cards = (data.suggestions || []).map(function (item) {
    return '<article class="card sug-card">' +
      '<span class="tag">' + esc(item.type) + '</span>' +
      '<h4 class="sug-title">' + esc(item.title) + '</h4>' +
      '<p class="sug-desc">' + esc(item.desc) + '</p>' +
      '<div class="sug-keywords">想深入了解，可搜索：<em>' + esc(item.keywords) + '</em></div>' +
    '</article>';
  }).join('');
  return '<section class="section">' + secHead('03', '商机与学习') + cards + '</section>';
}

function renderWord(data) {
  const w = data.word;
  if (!w || !w.term) return '';
  return '<section class="section word">' + secHead('04', '今日一词') +
    '<div class="word-term">' + esc(w.term) + '</div>' +
    '<p class="word-explain">' + esc(w.explain) + '</p>' +
    '<div class="word-example"><span class="example-label">生活化例子</span>' +
      '<p>' + esc(w.example) + '</p></div>' +
  '</section>';
}

function renderQuestion(data) {
  if (!data.question) return '';
  return '<section class="section question">' + secHead('05', '每日一问') +
    '<p class="question-text">' + esc(data.question) + '</p></section>';
}

function renderDetailHTML(data) {
  return '<div class="archive-head">' +
      '<div class="archive-head-date">' + esc(dateLabel(data.date)) + '</div>' +
      '<div class="archive-head-sub">' + (data.hot ? data.hot.length : 0) + ' 条热点 · 往期内容仅供回顾</div>' +
      '<div class="archive-head-actions"><a class="back-entry" href="#">← 返回列表</a></div>' +
    '</div>' +
    renderBrief(data) +
    renderHot(data) +
    renderSuggestions(data) +
    renderWord(data) +
    renderQuestion(data);
}

/* ---------- 列表视图 ---------- */
function dateItem(it) {
  return '<a class="date-item" href="#' + esc(it.date) + '">' +
    '<span class="date-item-date">' + esc(it.date) + '</span>' +
    '<span class="date-item-sub">' + esc(dateLabel(it.date)) + ' · ' + esc(String(it.hotCount || 0)) + ' 条</span>' +
    (it.brief ? '<p class="date-item-brief">' + esc(it.brief) + '</p>' : '') +
  '</a>';
}

function renderListHTML() {
  const list = allItems.slice(0, shownCount);
  let html = '<section class="section">' + secHead('', '往期回顾') + '</section><div class="date-list">';
  html += list.map(dateItem).join('');
  html += '</div>';
  if (shownCount < allItems.length) {
    html += '<button class="load-more" id="loadMore" type="button">加载更多（' +
      shownCount + ' / ' + allItems.length + '）</button>';
  }
  return html;
}

function bindListEvents() {
  const btn = document.getElementById('loadMore');
  if (btn) {
    btn.addEventListener('click', function () {
      shownCount += PAGE_SIZE;
      renderList();
    });
  }
}

function renderList() {
  document.getElementById('app').innerHTML = renderListHTML();
  bindListEvents();
  document.title = 'FDAY · 往期回顾';
}

/* ---------- 详情视图 ---------- */
async function renderDetail(date) {
  document.getElementById('app').innerHTML = '<p class="loading">正在加载 ' + esc(date) + ' …</p>';
  try {
    const res = await fetch(ARCHIVE_BASE + date + '.json');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    document.getElementById('app').innerHTML = renderDetailHTML(data);
    document.title = data.dateLabel ? 'FDAY · ' + data.dateLabel : 'FDAY · ' + date;
    window.scrollTo(0, 0);
  } catch (err) {
    document.getElementById('app').innerHTML =
      '<p class="loading">加载失败：' + esc(err.message) + '<br><a href="index.html">回今日</a></p>';
  }
}

/* ---------- 路由（hash：空 = 列表，#日期 = 详情） ---------- */
function route() {
  const date = location.hash.replace(/^#/, '');
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    renderDetail(date);
  } else {
    renderList();
  }
}

async function init() {
  applyTheme();
  window.addEventListener('hashchange', route);

  const date = location.hash.replace(/^#/, '');
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    renderDetail(date);
    return;
  }

  try {
    const res = await fetch(INDEX_URL);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const index = await res.json();
    allItems = index.items || [];
    shownCount = PAGE_SIZE;
    renderList();
  } catch (err) {
    document.getElementById('app').innerHTML =
      '<p class="loading">加载失败：' + esc(err.message) + '<br><a href="index.html">回今日</a></p>';
  }
}

init();
