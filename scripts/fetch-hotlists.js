#!/usr/bin/env node
/* =====================================================================
 * fetch-hotlists.js —— 每日热榜抓取脚本
 * ---------------------------------------------------------------------
 * 作用：抓取 6 个平台的实时热榜，各取前 20 条，输出到 data/raw-<日期>.json，
 *       供后续「内容加工」环节筛选使用。
 *
 * 平台与端点（均已实测可用，2026-12-12）：
 *   微博热搜  https://weibo.com/ajax/side/hotSearch          (词条 → 搜索链接)
 *   知乎热榜  https://api.zhihu.com/topstory/hot-list         (问题 → /question/{id})
 *   B站热门   https://api.bilibili.com/x/web-interface/popular (视频 → /video/{bvid})
 *   36氪      https://gateway.36kr.com/api/mis/nav/home/nav/rank/hot (POST，文章 → /p/{id})
 *   少数派    https://sspai.com/api/v1/article/tag/page/get (热门文章 → /post/{id})
 *   抖音热点  https://www.iesdouyin.com/web/api/v2/hotsearch/billboard/word/ (词条 → 搜索链接)
 *
 * 容错：单个平台失败只跳过并标注原因，绝不让整个脚本崩掉。
 *
 * 用法：
 *   node scripts/fetch-hotlists.js            # 抓今天
 *   node scripts/fetch-hotlists.js 2026-12-12 # 抓指定日期
 * ===================================================================== */

'use strict';

const fs = require('fs');
const path = require('path');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
           '(KHTML, like Gecko) Chrome/120.0 Safari/537.36';

const TOP_N = 20;                 // 每个平台取前 N 条
const TIMEOUT = 20000;            // 单平台超时（毫秒）

/* 目标日期：命令行第一个参数，默认今天（本地时区） */
function targetDate() {
  if (process.argv[2] && /^\d{4}-\d{2}-\d{2}$/.test(process.argv[2])) {
    return process.argv[2];
  }
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/* 带超时的 fetch */
async function timeoutFetch(url, options = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

async function fetchJSON(url, options) {
  const res = await timeoutFetch(url, options);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

const top = (arr, n) => (arr || []).slice(0, n);

/* 微博词条：去掉首尾 # 号，得到干净标题 */
function cleanWord(w) {
  return String(w || '').replace(/^#+/, '').replace(/#+$/, '').trim();
}

/* ---------------------- 各平台抓取器 ----------------------
 * 每个抓取器 run() 返回 [{ title, link, heat, platform }]
 * --------------------------------------------------------- */
const fetchers = [
  {
    name: '微博热搜',
    async run() {
      const j = await fetchJSON('https://weibo.com/ajax/side/hotSearch', {
        headers: { 'User-Agent': UA, 'Referer': 'https://weibo.com/' },
      });
      return top(j.data && j.data.realtime, TOP_N).map((x) => ({
        title: cleanWord(x.word),
        link: 'https://s.weibo.com/weibo?q=' + encodeURIComponent(x.word || ''),
        heat: x.num,
        platform: '微博热搜',
      }));
    },
  },
  {
    name: '知乎热榜',
    async run() {
      const j = await fetchJSON(
        'https://api.zhihu.com/topstory/hot-list?limit=' + TOP_N + '&desktop=true',
        { headers: { 'User-Agent': UA } }
      );
      return top(j.data, TOP_N).map((x) => {
        const t = x.target || {};
        return {
          title: t.title || '',
          link: t.type === 'question'
            ? 'https://www.zhihu.com/question/' + t.id
            : 'https://www.zhihu.com/pin/' + t.id,
          heat: x.detail_text || null,
          platform: '知乎热榜',
        };
      });
    },
  },
  {
    name: 'B站热门',
    async run() {
      const j = await fetchJSON(
        'https://api.bilibili.com/x/web-interface/popular?ps=' + TOP_N + '&pn=1',
        { headers: { 'User-Agent': UA } }
      );
      return top(j.data && j.data.list, TOP_N).map((x) => ({
        title: x.title || '',
        link: 'https://www.bilibili.com/video/' + x.bvid,
        image: x.pic || '',            // 视频封面图
        heat: (x.stat && x.stat.view) || null,
        platform: 'B站热门',
      }));
    },
  },
  {
    name: '36氪',
    async run() {
      const body = JSON.stringify({
        partner_id: 'web',
        timestamp: Date.now(),
        param: { siteId: 1, platformId: 2 },
      });
      const j = await fetchJSON('https://gateway.36kr.com/api/mis/nav/home/nav/rank/hot', {
        method: 'POST',
        headers: {
          'User-Agent': UA,
          'Content-Type': 'application/json',
          'Origin': 'https://36kr.com',
          'Referer': 'https://36kr.com/hot-list/catalog',
        },
        body,
      });
      return top(j.data && j.data.hotRankList, TOP_N).map((x) => {
        const m = x.templateMaterial || {};
        return {
          title: m.widgetTitle || '',
          link: 'https://36kr.com/p/' + x.itemId,
          image: m.widgetImage || '',   // 接口自带的文章封面图
          heat: m.statRead || null,
          platform: '36氪',
        };
      });
    },
  },
  {
    name: '少数派',
    async run() {
      let j;
      try {
        // 优先「热门文章」标签；抓不到就退回最新文章
        j = await fetchJSON(
          'https://sspai.com/api/v1/article/tag/page/get?limit=' + TOP_N + '&tag=' +
            encodeURIComponent('热门文章'),
          { headers: { 'User-Agent': UA } }
        );
      } catch (e) {
        j = await fetchJSON(
          'https://sspai.com/api/v1/articles?offset=0&limit=' + TOP_N,
          { headers: { 'User-Agent': UA } }
        );
      }
      return top(j.data || j.list, TOP_N).map((x) => ({
        title: x.title || '',
        link: 'https://sspai.com/post/' + x.id,
        heat: null,                    // 少数派无热度值
        platform: '少数派',
      }));
    },
  },
  {
    name: '抖音热点',
    async run() {
      const j = await fetchJSON(
        'https://www.iesdouyin.com/web/api/v2/hotsearch/billboard/word/',
        { headers: { 'User-Agent': UA } }
      );
      return top(j.word_list, TOP_N).map((x) => ({
        title: x.word || '',
        link: 'https://www.douyin.com/search/' + encodeURIComponent(x.word || ''),
        heat: x.hot_value,
        platform: '抖音热点',
      }));
    },
  },
];

/* ---------------------- 主流程 ---------------------- */
async function main() {
  const date = targetDate();
  const result = { generatedAt: new Date().toISOString(), date, platforms: [] };

  for (const f of fetchers) {
    try {
      const items = await f.run();
      result.platforms.push({
        name: f.name,
        ok: true,
        count: items.length,
        items,
      });
      console.log('✓ ' + f.name + '：' + items.length + ' 条');
    } catch (err) {
      result.platforms.push({ name: f.name, ok: false, error: err.message, items: [] });
      console.log('✗ ' + f.name + '：失败（' + err.message + '）');
    }
  }

  const dataDir = path.join(__dirname, '..', 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const outFile = path.join(dataDir, 'raw-' + date + '.json');
  fs.writeFileSync(outFile, JSON.stringify(result, null, 2) + '\n');

  const okCount = result.platforms.filter((p) => p.ok).length;
  console.log('\n完成：' + okCount + '/' + fetchers.length + ' 平台成功，输出 -> ' +
    path.relative(process.cwd(), outFile));
}

main().catch((e) => { console.error('脚本异常：', e); process.exit(1); });
