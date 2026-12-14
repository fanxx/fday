#!/usr/bin/env node
/* =====================================================================
 * fetch-cover.js —— 每日封面抓取脚本
 * ---------------------------------------------------------------------
 * 作用：抓取「必应每日壁纸」当天那张图，下载到 assets/images/cover-<日期>.jpg，
 *       并把标题 / 版权 / 来源等信息写进 cover-meta.json，供前端封面区块读取。
 *
 * 图源优先级：
 *   1. 必应官方接口（含标题 + 版权 + 图片地址，信息最全）
 *      https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=zh-CN
 *   2. 备选镜像（只返回图片二进制，没有标题/版权）
 *      https://api.bimg.cc/today?w=1920&h=1080&mkt=zh-CN
 *
 * 失败兜底：两个图源都拿不到、或下载失败时，本脚本不写任何文件、
 *           直接退出——前端会继续沿用昨天的 cover-meta.json 和封面图，不裂图。
 *
 * 压缩：目标 500KB 以内。装了 sharp 会自动压缩；没装则原样保存并提示。
 *
 * 用法：  node scripts/fetch-cover.js            # 抓今天
 *         node scripts/fetch-cover.js 2026-12-13 # 抓指定日期
 * ===================================================================== */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const IMG_DIR = path.join(ROOT, 'assets', 'images');
const META_FILE = path.join(ROOT, 'cover-meta.json');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
           '(KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const TIMEOUT = 20000;
const MAX_SIZE = 500 * 1024;    // 500KB

const BING_API = 'https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=zh-CN';
const BING_MIRROR = 'https://api.bimg.cc/today?w=1920&h=1080&mkt=zh-CN';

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

/* 从必应官方接口拿：图片地址 + 标题 + 版权 */
async function fromBing() {
  const res = await timeoutFetch(BING_API, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const j = await res.json();
  const img = j.images && j.images[0];
  if (!img || !img.url) throw new Error('Bing 返回里没有 url');
  const imageUrl = /^https?:\/\//i.test(img.url)
    ? img.url
    : 'https://www.bing.com' + img.url;
  return { imageUrl, title: img.title || '', copyright: img.copyright || '' };
}

/* 下载图片，返回 Buffer */
async function downloadBuf(url) {
  const res = await timeoutFetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return Buffer.from(await res.arrayBuffer());
}

/* 嗅探文件头，返回真实扩展名（jpg/png/webp/gif），嗅不出返回 '' */
function sniffExt(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.length >= 6) {
    const g = buf.toString('ascii', 0, 6);
    if (g === 'GIF87a' || g === 'GIF89a') return 'gif';
  }
  return '';
}

/* 压缩：装了 sharp 才做；把 jpg/png/webp 压成宽度≤1920 的 jpg，控制体积 */
async function compressIfNeeded(file) {
  try {
    const sharp = require('sharp');
    const tmp = file.replace(/\.[^.]+$/, '.opt.jpg');
    await sharp(file)
      .resize({ width: 1920, withoutEnlargement: true })
      .jpeg({ quality: 78 })
      .toFile(tmp);
    const orig = fs.statSync(file).size;
    const comp = fs.statSync(tmp).size;
    if (comp < orig) {
      fs.writeFileSync(file, fs.readFileSync(tmp));
    }
    fs.unlinkSync(tmp);
    return fs.statSync(file).size;
  } catch (e) {
    if (e.code === 'MODULE_NOT_FOUND') {
      console.log('  （未安装 sharp，图片原样保存。可运行 npm i sharp 启用压缩）');
    } else {
      console.warn('  压缩失败，保留原图：', e.message);
    }
    return fs.statSync(file).size;
  }
}

async function main() {
  const date = targetDate();
  fs.mkdirSync(IMG_DIR, { recursive: true });

  /* 1. 找图源（优先必应，失败退回镜像） */
  let info = null;
  try {
    const b = await fromBing();
    info = { imageUrl: b.imageUrl, title: b.title, copyright: b.copyright, source: 'Bing 每日壁纸' };
    console.log('✓ 使用必应官方接口');
  } catch (e) {
    console.warn('✗ 必应接口失败（' + e.message + '），改用镜像…');
    info = { imageUrl: BING_MIRROR, title: '', copyright: '', source: 'Bing 壁纸镜像' };
  }

  /* 2. 下载并保存（失败则不写任何文件，前端沿用昨天的封面） */
  let buf;
  try {
    buf = await downloadBuf(info.imageUrl);
  } catch (e) {
    console.log('⚠ 下载失败（' + e.message + '），保留昨天的封面，本次未做改动。');
    return;
  }

  const ext = sniffExt(buf) || 'jpg';
  const file = path.join(IMG_DIR, 'cover-' + date + '.' + ext);
  fs.writeFileSync(file, buf);

  /* 3. 体积控制到 500KB 内（无 sharp 则原样保留） */
  let size = buf.length;
  if (size > MAX_SIZE) {
    console.log('  原图 ' + (size / 1024).toFixed(0) + 'KB 超 500KB，尝试压缩…');
    size = await compressIfNeeded(file);
  }

  /* 4. 写 cover-meta.json */
  const meta = {
    date,
    image: path.join('assets', 'images', path.basename(file)).replace(/\\/g, '/'),
    title: info.title || '',
    copyright: info.copyright || '',
    source: info.source,
    url: info.imageUrl,
    size,
    fetchedAt: new Date().toISOString(),
  };
  fs.writeFileSync(META_FILE, JSON.stringify(meta, null, 2) + '\n');

  const kb = (size / 1024).toFixed(0);
  console.log('✓ 已保存封面 ->', meta.image, '(' + kb + 'KB' + (size > MAX_SIZE ? '，仍超500KB' : '') + ')');
  console.log('  标题：', meta.title || '（无）');
  console.log('  版权：', meta.copyright || '（无）');
  console.log('  来源：', meta.source);
}

main().catch((e) => { console.error('脚本异常：', e); process.exit(1); });
