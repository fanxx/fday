// 生成占位图（SVG 矢量，极小、加载快）。
// 真实数据上线后，这些文件会被 fetch-images.js 下载的新闻图替换。
const fs = require('fs');
const path = require('path');

const outDir = path.join(__dirname, '..', 'assets', 'images');
fs.mkdirSync(outDir, { recursive: true });

// 低饱和色板，逐条循环使用，保持克制
const palette = [
  '#5A6E66', '#7A6B5A', '#6A6E7A', '#7C7568', '#5E7163',
  '#75655E', '#647078', '#6E6A5E', '#56665F', '#7A7268'
];

function cardSVG(w, h, bg, num) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="${bg}"/>
  <text x="${w / 2}" y="${h / 2}" font-family="Georgia, 'Times New Roman', serif" font-size="${Math.round(h * 0.24)}" fill="rgba(255,255,255,0.16)" text-anchor="middle" dominant-baseline="middle">${num}</text>
  <text x="${w / 2}" y="${h / 2 + Math.round(h * 0.20)}" font-family="Arial, sans-serif" font-size="${Math.round(h * 0.045)}" fill="rgba(255,255,255,0.30)" text-anchor="middle" letter-spacing="6">FDAY · 配图占位</text>
</svg>`;
}

function coverSVG(w, h) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="#475A52"/>
  <text x="${w / 2}" y="${h / 2}" font-family="Georgia, 'Times New Roman', serif" font-size="${Math.round(h * 0.17)}" fill="rgba(255,255,255,0.13)" text-anchor="middle" dominant-baseline="middle" letter-spacing="12">FDAY</text>
</svg>`;
}

fs.writeFileSync(path.join(outDir, 'cover.svg'), coverSVG(1200, 900));
for (let i = 1; i <= 10; i++) {
  const id = 'h' + String(i).padStart(3, '0');
  const num = String(i).padStart(2, '0');
  fs.writeFileSync(path.join(outDir, id + '.svg'), cardSVG(1200, 800, palette[i - 1], num));
}
console.log('占位图生成完毕，共 11 个文件 ->', outDir);
