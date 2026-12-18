#!/usr/bin/env node
/* =====================================================================
 * archive-and-clean.js —— 归档旧数据 + 重建索引 + 清理过期图片
 * ---------------------------------------------------------------------
 * 每次「覆盖 data.json 之前」都要先跑一遍本脚本，做四件事：
 *   1. 归档：把当前 data.json 按它的 date 字段，存到 data/archive/<日期>.json
 *      （平铺、一天一个文件，文字数据永久保留，进 Git 版本库）。
 *   2. 重建清单：扫描 data/archive/ 下所有 <日期>.json，生成 index.json
 *      （日期倒序列表），供「往期」页面渲染日期列表用。
 *   3. 清理热点配图：删除超过 30 天的日期图片文件夹（配图只留 30 天）。
 *   4. 清理封面图：删除超过 7 天的 cover-<日期>.* 顶层图片文件。
 *
 * 用法：  node scripts/archive-and-clean.js
 * ===================================================================== */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA_FILE = path.join(ROOT, 'data.json');
const IMG_DIR = path.join(ROOT, 'assets', 'images');
const ARCHIVE_DIR = path.join(ROOT, 'data', 'archive');
const INDEX_FILE = path.join(ARCHIVE_DIR, 'index.json');
const MAX_AGE_DAYS = 30;
const COVER_MAX_AGE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/* 1. 归档当前 data.json 到平铺 data/archive/<日期>.json（同名覆盖，一天一份） */
function archiveData() {
  if (!fs.existsSync(DATA_FILE)) {
    console.log('（data.json 不存在，跳过归档）');
    return;
  }
  let data;
  try {
    data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (e) {
    console.warn('（data.json 解析失败，跳过归档：' + e.message + '）');
    return;
  }
  const date = data.date;
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    console.log('（data.json 缺少有效 date 字段，跳过归档）');
    return;
  }
  fs.mkdirSync(ARCHIVE_DIR, { recursive: true });
  const dest = path.join(ARCHIVE_DIR, date + '.json');
  fs.writeFileSync(dest, JSON.stringify(data, null, 2) + '\n');
  console.log('✓ 已归档 ->', path.relative(ROOT, dest));
}

/* 2. 重建 index.json 清单（扫描 archive 下所有 <日期>.json，日期倒序）
 *    每个条目带上 date / brief（摘要）/ hotCount，供往期列表直接展示摘要 */
function rebuildIndex() {
  fs.mkdirSync(ARCHIVE_DIR, { recursive: true });
  const items = [];
  for (const e of fs.readdirSync(ARCHIVE_DIR, { withFileTypes: true })) {
    if (!e.isFile()) continue;
    const m = e.name.match(/^(\d{4}-\d{2}-\d{2})\.json$/);
    if (!m) continue; // 只认 <日期>.json，忽略 index.json 等
    const date = m[1];
    let brief = '';
    let hotCount = 0;
    try {
      const d = JSON.parse(fs.readFileSync(path.join(ARCHIVE_DIR, e.name), 'utf8'));
      brief = d.brief || '';
      hotCount = (d.hot || []).length;
    } catch (err) { /* 单个归档读失败只跳过摘要，不影响整体 */ }
    items.push({ date, brief, hotCount });
  }
  items.sort((a, b) => (a.date < b.date ? 1 : -1)); // 倒序（新的在前）
  const index = { updatedAt: new Date().toISOString(), count: items.length, items };
  fs.writeFileSync(INDEX_FILE, JSON.stringify(index, null, 2) + '\n');
  console.log('✓ 已重建索引 -> data/archive/index.json（' + items.length + ' 个日期）');
}

/* 3. 删除超过 30 天的日期图片文件夹 */
function cleanImages() {
  if (!fs.existsSync(IMG_DIR)) return;
  const cutoff = Date.now() - MAX_AGE_DAYS * DAY_MS;
  const entries = fs.readdirSync(IMG_DIR, { withFileTypes: true });
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const m = e.name.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) continue; // 只处理日期文件夹，其余不动
    const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
    if (t < cutoff) {
      fs.rmSync(path.join(IMG_DIR, e.name), { recursive: true, force: true });
      console.log('✓ 已删除过期图片文件夹 ->', e.name);
    }
  }
  console.log('✓ 图片清理检查完成（仅删除超过 ' + MAX_AGE_DAYS + ' 天的日期文件夹）');
}

/* 4. 删除超过 7 天的封面图（cover-<日期>.*，位于 images/ 顶层的文件） */
function cleanCovers() {
  if (!fs.existsSync(IMG_DIR)) return;
  const cutoff = Date.now() - COVER_MAX_AGE_DAYS * DAY_MS;
  for (const e of fs.readdirSync(IMG_DIR, { withFileTypes: true })) {
    if (!e.isFile()) continue;
    const m = e.name.match(/^cover-(\d{4}-\d{2}-\d{2})\./);
    if (!m) continue;
    const t = new Date(m[1] + 'T00:00:00').getTime();
    if (t < cutoff) {
      fs.rmSync(path.join(IMG_DIR, e.name), { force: true });
      console.log('✓ 已删除过期封面图 ->', e.name);
    }
  }
  console.log('✓ 封面清理检查完成（仅保留最近 ' + COVER_MAX_AGE_DAYS + ' 天）');
}

archiveData();
rebuildIndex();
cleanImages();
cleanCovers();
