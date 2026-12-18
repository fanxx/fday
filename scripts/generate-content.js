#!/usr/bin/env node
/* =====================================================================
 * generate-content.js —— 用 LLM 把「原始热榜」加工成「当日 data.json」
 * ---------------------------------------------------------------------
 * 这是全自动日更的核心：之前这一步是人工在对话里做的，现在交给 LLM。
 *
 * 流程：
 *   1. 读 data/raw-<日期>.json（fetch-hotlists.js 的产物）
 *   2. 归一化成 [{index, platform, title, link, image, heat}]
 *   3. 组装 prompt（含读者画像 + 输出格式 + ref 引用机制）
 *   4. 调 LLM API（DeepSeek，OpenAI 兼容），重试 3 次
 *   5. 用 ref 回填真实的 link/image/source，组装最终 data.json
 *   6. 只在成功时写 data.json；失败退出码非 0，保留昨日数据
 *
 * 环境变量：
 *   DEEPSEEK_API_KEY  必填，DeepSeek 的 API key（存 GitHub Secrets）
 *   LLM_API_URL       可选，默认 https://api.deepseek.com/chat/completions
 *   LLM_MODEL         可选，默认 deepseek-chat
 *
 * 用法：
 *   node scripts/generate-content.js            # 处理今天
 *   node scripts/generate-content.js 2026-12-17 # 处理指定日期
 * ===================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const DATA_FILE = path.join(ROOT, 'data.json');

const API_URL = process.env.LLM_API_URL || 'https://api.deepseek.com/chat/completions';
const API_KEY = process.env.DEEPSEEK_API_KEY || '';
const MODEL = process.env.LLM_MODEL || 'deepseek-chat';
const MAX_RETRY = 3;
const RETRY_BASE_MS = 2000;
const TIMEOUT = 90000;

/* 平台名 -> data.json 里的 source 展示名 */
const SOURCE_MAP = {
  '微博热搜': '微博热搜',
  '知乎热榜': '知乎',
  'B站热门': 'B站',
  '36氪': '36氪',
  '少数派': '少数派',
  '抖音热点': '抖音热点',
};

/* 目标日期：命令行参数优先，否则本地时区今天（工作流会设 TZ=Asia/Shanghai） */
function targetDate() {
  if (process.argv[2] && /^\d{4}-\d{2}-\d{2}$/.test(process.argv[2])) return process.argv[2];
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dateLabel(date) {
  const p = date.split('-').map(Number);
  const wd = ['日', '一', '二', '三', '四', '五', '六'][new Date(p[0], p[1] - 1, p[2]).getDay()];
  return `${p[0]}年${p[1]}月${p[2]}日 · 星期${wd}`;
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

/* 读 raw 并归一化 */
function loadItems(date) {
  const f = path.join(DATA_DIR, `raw-${date}.json`);
  if (!fs.existsSync(f)) throw new Error(`找不到原始热榜文件：${f}`);
  const raw = JSON.parse(fs.readFileSync(f, 'utf8'));
  const items = [];
  let idx = 0;
  for (const p of raw.platforms || []) {
    for (const it of p.items || []) {
      if (!it.title) continue;
      items.push({
        index: idx++,
        platform: p.name,
        title: it.title,
        link: it.link || '',
        image: it.image || '',
        heat: it.heat || 0,
      });
    }
  }
  if (items.length === 0) throw new Error('原始热榜为空，无法生成内容');
  return items;
}

/* 组装 prompt */
function buildPrompt(items) {
  const lines = items.map((it) => `${it.index}. [${it.platform}] ${it.title}`);
  return [
    '你是一位资深「每日情报」编辑，为一位大三 · 电气工程及其自动化专业的学生精选当天新闻。',
    '',
    '## 读者画像',
    '- 大三，电气工程及其自动化专业',
    '- 内容偏好：要「跟我有关系 / 能学到东西 / 值得聊」的；纯娱乐八卦、饭圈、游戏赛事一律不要',
    '- 关注：AI、芯片半导体、新能源、电力、宏观经济、科技趋势，以及能和电气专业产生联系的话题',
    '',
    '## 任务',
    '下面是从 6 个平台抓到的今日热榜（格式：`编号. [平台] 标题`）。',
    '从中挑选 8-10 条最值得关注的，覆盖至少 4 个不同领域。',
    '',
    '对每条写：',
    '1. title：精炼、有信息量的标题（可改写，忠于原意）',
    '2. why：「为什么值得关注」，口语化、可加生活类比，最关键一句话用 ** ** 包裹',
    '3. background：「背景知识」，按「从哪来 → 为什么现在发生 → 跟这位电气学生有什么关系」三段写',
    '',
    '另外写：',
    '4. brief：今日速览，100 字以内，概括 1-2 条主线',
    '5. suggestions：5 条建议，每条含 type（商机/值得学的技能/可以关注的人或产品）、title、desc、keywords',
    '6. word：今日一词，从热点挑一个术语，含 term、explain、example（生活化例子）',
    '7. question：每日一问，引导这位电气学生把趋势和自己的专业联系起来思考',
    '',
    '## 输出格式（严格 JSON，不要输出 JSON 以外的任何文字）',
    '{',
    '  "brief": "…",',
    '  "hot": [ {"ref": 编号, "title": "…", "why": "…", "background": "…"} ],',
    '  "suggestions": [ {"type": "…", "title": "…", "desc": "…", "keywords": "…"} ],',
    '  "word": {"term": "…", "explain": "…", "example": "…"},',
    '  "question": "…"',
    '}',
    '',
    '硬性要求：',
    '- hot 每条必须带 ref 字段，值必须是下方热榜条目的编号（整数），禁止编造',
    '- hot 数量 8-10 条',
    '- 全部文字用简体中文',
    '',
    '## 今日热榜数据',
    ...lines,
  ].join('\n');
}

/* 从 LLM 返回文本里稳健提取 JSON 对象 */
function extractJSON(text) {
  const s = String(text || '').trim();
  try { return JSON.parse(s); } catch (e) { /* 继续尝试剥离 markdown 代码块 */ }
  const m = s.match(/\{[\s\S]*\}/);
  if (m) {
    try { return JSON.parse(m[0]); } catch (e) { /* fallthrough */ }
  }
  throw new Error('无法从 LLM 返回中解析 JSON');
}

/* 调 LLM，重试 MAX_RETRY 次 */
async function callLLM(prompt) {
  let lastErr;
  for (let attempt = 1; attempt <= MAX_RETRY; attempt++) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), TIMEOUT);
      const res = await fetch(API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + API_KEY,
        },
        body: JSON.stringify({
          model: MODEL,
          messages: [
            { role: 'system', content: '你是 FDAY 的每日情报编辑，输出严格 JSON。' },
            { role: 'user', content: prompt },
          ],
          temperature: 0.7,
          max_tokens: 8000,
          response_format: { type: 'json_object' },
        }),
        signal: ctrl.signal,
      });
      clearTimeout(t);
      if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + (await res.text()).slice(0, 200));
      const j = await res.json();
      const content = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      if (!content) throw new Error('LLM 返回为空');
      const parsed = extractJSON(content);
      console.log(`  ✓ 第 ${attempt} 次调用成功`);
      return parsed;
    } catch (err) {
      lastErr = err;
      console.warn(`  ⚠ 第 ${attempt}/${MAX_RETRY} 次调用失败：${err.message}`);
      if (attempt < MAX_RETRY) await sleep(RETRY_BASE_MS * Math.pow(2, attempt - 1));
    }
  }
  throw new Error('LLM 调用 ' + MAX_RETRY + ' 次全部失败：' + (lastErr && lastErr.message));
}

/* 用 LLM 结果 + 原始条目，组装最终 data.json 内容 */
function assemble(date, llm, items) {
  const hot = [];
  (llm.hot || []).forEach((h, i) => {
    const it = items.find((x) => x.index === Number(h.ref));
    if (!it) { console.warn(`  ⚠ 跳过 ref=${h.ref}（无效编号）`); return; }
    hot.push({
      id: 'h' + String(i + 1).padStart(3, '0'),
      title: String(h.title || it.title),
      source: SOURCE_MAP[it.platform] || it.platform,
      link: it.link,
      image: it.image || '',
      why: String(h.why || ''),
      background: String(h.background || ''),
    });
  });
  if (hot.length === 0) throw new Error('LLM 结果里没有可用热点');

  const suggestions = (llm.suggestions || []).map((s, i) => ({
    id: 's' + String(i + 1).padStart(3, '0'),
    type: String(s.type || '商机'),
    title: String(s.title || ''),
    desc: String(s.desc || ''),
    keywords: String(s.keywords || ''),
  }));

  const word = {
    term: String((llm.word && llm.word.term) || ''),
    explain: String((llm.word && llm.word.explain) || ''),
    example: String((llm.word && llm.word.example) || ''),
  };

  return {
    _readme: `全自动生成（${date}，DeepSeek）。image 为 http(s) 开头是待抓取远程图，跑 fetch-images.js 后变本地路径；空串无图。`,
    date,
    dateLabel: dateLabel(date),
    cover: { image: 'assets/images/cover.svg' },
    brief: String(llm.brief || ''),
    hot,
    suggestions,
    word,
    question: String(llm.question || ''),
  };
}

async function main() {
  const date = targetDate();
  if (!API_KEY) { console.error('✗ 未设置环境变量 DEEPSEEK_API_KEY'); process.exit(1); }

  console.log('== generate-content ==');
  console.log('日期:', date);

  const items = loadItems(date);
  console.log('✓ 读入原始热榜', items.length, '条');

  const prompt = buildPrompt(items);
  console.log('→ 调用 LLM 生成内容…');

  const llm = await callLLM(prompt);
  console.log('✓ LLM 返回成功');

  const data = assemble(date, llm, items);
  console.log('✓ 组装完成：hot', data.hot.length, '条 / suggestions', data.suggestions.length, '条');

  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2) + '\n');
  console.log('✓ 已写回 data.json');
}

main().catch((e) => {
  console.error('✗ generate-content 失败：', e.message);
  console.error('  （data.json 未改动，将沿用昨日内容）');
  process.exit(1);
});
