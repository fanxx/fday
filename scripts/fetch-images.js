/* =====================================================================
 * fetch-images.js —— 真实数据上线后的「图片抓取」脚本（本轮不运行）
 * ---------------------------------------------------------------------
 * 作用：把 data.json 里每条热点的新闻原文配图，下载到本地并压缩，
 *       再把 data.json 里的 image 字段改成指向本地文件。
 *
 * 抓取优先级（按顺序）：
 *   1. 读取原文页面的 og:image（Open Graph 分享图）标签
 *   2. 退而求其次读 twitter:image
 *   3. 都抓不到 → 该条 image 字段留空，前端自动降级为「无图显示」
 *
 * 为什么下载到本地、不直接引用外站地址？
 *   很多新闻站有防盗链，直接 <img src="外站"> 会被拦截成裂图；
 *   下载到 assets/images/ 下就一劳永逸。
 *
 * 用法（需要 Node 18+，自带 fetch）：
 *   node scripts/fetch-images.js
 * 可选：装了 sharp 会自动压缩图片；没装也能跑（原样保存并提示）。
 * ===================================================================== */

'use strict';

const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, '..', 'data.json');
const IMG_DIR = path.join(__dirname, '..', 'assets', 'images');
const MAX_WIDTH = 1200; // 目标：宽不超过 1200px（够卡片用），兼顾体积

async function main() {
  const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  // 按日期建子文件夹：assets/images/<date>/，配合 archive-and-clean.js 的 30 天自动清理
  const dateFolder = data.date || 'images';
  const dateDir = path.join(IMG_DIR, dateFolder);
  fs.mkdirSync(dateDir, { recursive: true });

  for (const item of data.hot || []) {
    // 若 item.image 已是接口给出的图片地址（如 36氪 widgetImage），直接下载；
    // 否则回退到「读原文页抓 og:image」
    const direct = (item.image && /^https?:\/\//i.test(item.image)) ? item.image : '';
    const imgUrl = direct || await pickImage(item.link);       // 1. 找分享图
    if (!imgUrl) {
      item.image = '';                                          // 3. 抓不到 → 留空
      console.log('⚠ 无图（前端将降级为无图显示）：', item.id, item.link);
      continue;
    }
    const saved = await download(imgUrl, dateDir, item.id);     // 2. 下载到本地（存进日期文件夹）
    item.image = path.join('assets', 'images', dateFolder, path.basename(saved)).replace(/\\/g, '/');
    console.log('✓ 已下载：', item.image, '来自', imgUrl);
  }

  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2) + '\n');
  console.log('完成，已回写 data.json');
}

/* 读取原文 HTML，提取 og:image / twitter:image */
async function pickImage(url) {
  if (!url) return '';
  try {
    const html = await (await fetch(url, { redirect: 'follow' })).text();
    const m =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
    return m ? m[1] : '';
  } catch (e) {
    console.warn('抓取页面失败：', url, e.message);
    return '';
  }
}

/* 嗅探文件头判断真实格式（比 URL 后缀 / Content-Type 都可靠） */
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

/* 下载图片并按真实格式保存到本地 */
async function download(url, dir, id) {
  const res = await fetch(url);
  const buf = Buffer.from(await res.arrayBuffer());
  // 优先用文件头嗅探的真实格式；嗅不出再退回 URL 后缀；最后兜底 jpg
  const ext = sniffExt(buf) || (url.match(/\.(jpe?g|png|webp|gif)/i) || [])[1] || 'jpg';
  const file = path.join(dir, id + '.' + ext);
  fs.writeFileSync(file, buf);
  await compressIfPossible(file);
  return file;
}

/* 压缩：优先用 sharp；没装就原样保留，仅提示 */
async function compressIfPossible(file) {
  try {
    const sharp = require('sharp');
    const tmp = file.replace(/(\.[^.]+)$/, '.jpg');
    await sharp(file)
      .resize({ width: MAX_WIDTH, withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toFile(tmp);
    fs.writeFileSync(file, fs.readFileSync(tmp));
    fs.unlinkSync(tmp);
    console.log('  已压缩到宽 ≤', MAX_WIDTH);
  } catch (e) {
    if (e.code === 'MODULE_NOT_FOUND') {
      console.log('  （未安装 sharp，图片原样保存。可运行 npm i sharp 启用压缩）');
    } else {
      console.warn('  压缩失败，保留原图：', e.message);
    }
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
