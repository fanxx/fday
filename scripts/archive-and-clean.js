#!/usr/bin/env node
/* =====================================================================
 * archive-and-clean.js —— 归档旧数据 + 清理过期图片
 * ---------------------------------------------------------------------
 * 每次「覆盖 data.json 之前」都要先跑一遍本脚本，做三件事：
 *   1. 归档：把当前 data.json 按它的 date 字段，存到
 *      data/archive/<年-月>/<日期>.json（文字数据永久保留，不删除）。
 *   2. 清理热点配图：扫描 assets/images/ 下形如「YYYY-MM-DD」的日期文件夹，
 *      删除超过 30 天的（配图只保留 30 天，避免项目体积越滚越大）。
 *   3. 清理封面图：删除超过 7 天的 cover-YYYY-MM-DD.* 顶层图片文件
 *      （封面每天一张、只保留最近 7 天；cover-meta.json 是单一「当前」记录，
 *       不累积、无需清理）。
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
const MAX_AGE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/* 1. 归档当前 data.json */
function archiveData() {
  if (!fs.existsSync(DATA_FILE)) {
    console.log('（data.json 不存在，跳过归档）');
    return;
  }
  const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  const date = data.date || 'unknown';
  const [y, m] = date.split('-');
  const monthDir = path.join(ARCHIVE_DIR, y + '-' + m);
  fs.mkdirSync(monthDir, { recursive: true });

  let dest = path.join(monthDir, date + '.json');
  // 同名已存在时加时间戳后缀，绝不覆盖历史归档
  if (fs.existsSync(dest)) {
    dest = dest.replace(/\.json$/, '-' + Date.now() + '.json');
  }
  fs.writeFileSync(dest, JSON.stringify(data, null, 2) + '\n');
  console.log('✓ 已归档旧数据 ->', path.relative(ROOT, dest));
}

/* 2. 删除超过 30 天的日期图片文件夹 */
function cleanImages() {
  if (!fs.existsSync(IMG_DIR)) return;
  const cutoff = Date.now() - MAX_AGE_DAYS * DAY_MS;
  const entries = fs.readdirSync(IMG_DIR, { withFileTypes: true });
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const m = e.name.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) continue; // 只处理日期文件夹，其余（如遗留占位图）不动
    const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
    if (t < cutoff) {
      fs.rmSync(path.join(IMG_DIR, e.name), { recursive: true, force: true });
      console.log('✓ 已删除过期图片文件夹 ->', e.name);
    }
  }
  console.log('✓ 图片清理检查完成（仅删除超过 ' + MAX_AGE_DAYS + ' 天的日期文件夹）');
}

/* 3. 删除超过 7 天的封面图（cover-YYYY-MM-DD.*，位于 images/ 顶层的文件） */
const COVER_MAX_AGE_DAYS = 7;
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
cleanImages();
cleanCovers();
