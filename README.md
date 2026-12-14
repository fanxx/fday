# FDAY · 个人每日情报页面

> 一个每天打开看的个人情报与学习页面：花 10 分钟，既知道世界在发生什么，又顺带学到新东西。
> 纯静态实现（HTML + CSS + JS），无后端、无框架、无数据库。

---

## 已完成的功能

- **今日封面**：每天自动抓取必应壁纸，左下角叠加大号衬线日期 + FDAY 字样，右下角淡色显示标题/版权出处；抓取失败自动沿用前一天
- **主题色每日轮换**：7 套低饱和配色（灰绿/雾蓝/暖沙/陶土/灰紫/青灰/灰粉），按「一年第 N 天 % 7」确定性切换，强调色、收藏星标、关键句标色自动跟随
- **今日速览**：100 字以内概括当天最值得关注的 1–2 件事
- **今日热点**：8–10 条，每条含 标题 / 来源 / 原文链接 / 配图 /「为什么值得关注」（口语化 + 生活类比）/「背景知识」卡片（从哪来 → 为什么现在 → 跟我什么关系）
- **商机与学习**：3–5 条，标注类型（商机 / 值得学的技能 / 可以关注的人或产品），并给出搜索关键词
- **今日一词**：从当天热点挑一个术语，用外行听得懂的话 + 生活化例子讲清楚
- **每日一问**：结合热点，引导把趋势和自己的专业联系起来思考
- **收藏**：每条右上角星标收藏，存 localStorage（存完整文本快照，不是只存标题），刷新不丢、按日期分组、可取消
- **往期日期切换**：样式占位，功能待做
- **PWA**：manifest + App 图标 + Service Worker + iOS 全屏 meta，可添加到手机主屏幕
- **无图降级**：热点抓不到配图时自动不显示图，布局不裂

## 文件说明

| 文件 / 目录 | 作用 |
|---|---|
| `index.html` | 页面骨架：顶部导航、封面容器、主体容器、收藏面板 |
| `style.css` | 全部样式，配色 / 字号集中在顶部 `:root` 变量里，改主题只改这里 |
| `app.js` | 读数据、渲染、收藏逻辑、PWA 注册 |
| `data.json` | **内容数据源**，改它就能改页面（结构见下方「项目约定」） |
| `cover-meta.json` | 封面元数据：当天壁纸的图片路径 / 标题 / 版权，由 `fetch-cover.js` 每日更新 |
| `data/` | 原始热榜 `raw-<日期>.json` + 历史归档 `archive/<月>/<日期>.json` |
| `manifest.json` | PWA 清单（应用名、图标、standalone 显示模式等） |
| `sw.js` | 极简 Service Worker（网络优先，断网时用缓存兜底） |
| `assets/icons/` | App 图标（192 / 512 / maskable / apple-touch-icon） |
| `assets/images/` | 封面图（`cover-<日期>.jpg`，保留 7 天）+ 按日期归档的热点配图（`<日期>/` 子目录，超 30 天自动清理） |
| `scripts/make-icons.py` | 生成 App 图标（纯 Python 标准库，无第三方依赖） |
| `scripts/make-placeholders.js` | 生成占位图（SVG，真实数据上线后不再需要） |
| `scripts/fetch-hotlists.js` | 抓 6 平台实时热榜各前 20 条 → `data/raw-<日期>.json` |
| `scripts/fetch-cover.js` | 抓必应每日壁纸 → `assets/images/cover-<日期>.jpg` + 写 `cover-meta.json` |
| `scripts/fetch-images.js` | 抓热点配图到 `assets/images/<日期>/`，文件头嗅探格式、可选 sharp 压缩 |
| `scripts/archive-and-clean.js` | 归档旧 `data.json` + 清理超过 30 天的日期图片文件夹 |

## 文件夹结构

```
FDAY/
├── index.html
├── style.css
├── app.js
├── data.json
├── cover-meta.json              # 封面元数据（每日壁纸标题/版权/图片）
├── manifest.json
├── sw.js
├── README.md
├── data/
│   ├── raw-<日期>.json           # 抓取到的原始热榜
│   └── archive/<月>/<日期>.json  # 历史归档（文字永久保留）
├── assets/
│   ├── icons/                    # App 图标
│   └── images/                   # 封面图(cover-<日期>) + 按日期归档的热点配图
└── scripts/
    ├── make-icons.py
    ├── make-placeholders.js
    ├── fetch-hotlists.js
    ├── fetch-cover.js
    ├── fetch-images.js
    └── archive-and-clean.js
```

## 本地预览

因为页面要用 `fetch` 读取 `data.json`，请用本地服务器打开，**不要直接双击 `index.html`**：

```bash
cd FDAY
python -m http.server 8000
```

然后浏览器打开 `http://localhost:8000`。

## 日常更新流程

每天更新一期的标准五步（**顺序不能乱，第 3 步必须在覆盖 `data.json` 之前**）：

1. **抓热榜**：`node scripts/fetch-hotlists.js`（或指定日期 `node scripts/fetch-hotlists.js 2026-12-13`），产出 `data/raw-<日期>.json`。
2. **抓封面**：`node scripts/fetch-cover.js` —— 抓当天必应壁纸到 `assets/images/cover-<日期>.jpg`，写 `cover-meta.json`（标题/版权）；接口挂了自动沿用前一天封面。
3. **归档 + 清理**：`node scripts/archive-and-clean.js` —— 把当前 `data.json` 归档到 `data/archive/<月>/`，删除超 30 天热点配图、超 7 天封面图。
4. **加工改写**：按「项目约定」从 raw 数据筛 8–10 条，改写 `data.json`（标题 / why / background / 速览 / 商机 / 一词 / 一问），link 用真实链接。
5. **配图**：`node scripts/fetch-images.js` —— 抓配图到 `assets/images/<日期>/`，抓不到自动降级为无图。

> **归档与清理规则（已固化）**：文字数据（`data.json`）永久按月归档、永不删除；热点配图只保留 30 天；封面图每天一张、只保留最近 7 天（`cover-meta.json` 是单一「当前」记录，不累积）。均由 `archive-and-clean.js` 自动清理。

## 部署进度（GitHub Pages · 进行中）

> 目标：部署到 GitHub Pages，让手机端 PWA「添加到主屏幕」完整生效；以后每天更新最后加一步 `git push`。

### 网络诊断结论（2026-12-14）

| 检查项 | 结果 |
|---|---|
| 直连 github.com（绕代理） | ✅ HTTP 200 |
| 全新无头浏览器访问 | ✅ 抓回 569KB 真实页面 |
| 系统代理 | 无（ProxyEnable=0） |
| DNS 解析 | 不稳定，返回 IP 会变（疑似污染/缓存） |

**根因**：机器本身能直连 GitHub，问题是浏览器缓存了被污染的 DNS（无痕模式也走系统 DNS 缓存，所以无痕同样打不开）。已执行 `ipconfig /flushdns`，浏览器已恢复访问 GitHub。

> 关于 hosts：机器已能直连，改 hosts 非必需。若以后想求稳，需用「验证过的 IP 清单」——原清单中 `raw.githubusercontent.com` 和 `github.global.ssl.fastly.net` 两个 IP 已失效，直接写入会指向死 IP。

### 已完成

- [x] `gh`（GitHub CLI）2.106.1 已通过 winget 安装
- [x] FDAY 目录 git 仓库已初始化，分支为 `main`
- [x] `.gitignore` 已写好，排除 node_modules、截图、临时文件、`data/raw-*.json`、`data/archive/`、废弃占位图 `h*.svg`
- [x] 27 个文件已暂存（`git add -A` 完成，尚未提交）
- [x] DNS 已刷新，浏览器已恢复访问 GitHub

### 待办（等注册好 GitHub 后继续）

1. 配置 git 身份（user.name / user.email）
2. 首次提交（commit）
3. 用 gh 创建公开仓库 `fday`
4. 推送（push）
5. 开启 GitHub Pages（main 分支根目录）
6. 线上验证（无头浏览器实测页面 / 封面 / 配图 / data.json fetch；留意 sw.js 缓存残留旧版）
7. 手机实测（打开网址 + 添加到主屏幕）
8. README 补「部署方式 + 推送流程」章节（含日常更新最后加 `git push` 一步）

## 待办事项

- [x] **接入真实热榜数据**：`scripts/fetch-hotlists.js` 已接 6 个平台（微博 / 知乎 / B站 / 36氪 / 少数派 / 抖音），每天自动抓取。
- [x] **封面每日一张**：`scripts/fetch-cover.js` 每日抓必应壁纸（含标题/版权），失败沿用前一天，封面只保留最近 7 天。
- [x] **主题色每日轮换**：7 套低饱和配色，按「一年第 N 天 % 7」确定性切换。
- [x] **运行图片抓取脚本**：`scripts/fetch-images.js` 已跑通（接口图 / og:image → 本地按日期保存 → 文件头嗅探格式 → 抓不到降级无图）。
- [x] **数据与图片存储管理**：`scripts/archive-and-clean.js` 已固化（文字按月永久归档 + 配图超 30 天自动清理 + 封面超 7 天自动清理）。
- [ ] **部署到 HTTPS 地址**：让手机端 PWA「添加到主屏幕」完整生效（Chrome 要求 HTTPS）。
- [ ] **往期日期切换**：目前只是样式占位，尚未实现切换逻辑。
- [ ] **压缩依赖（可选）**：`npm i sharp` 后可对配图、封面做压缩，减小体积（未装时原样保存）。

## 项目约定

### 1. 数据文件结构（data.json）

所有内容都放在 `data.json` 里，页面通过 `app.js` 读取渲染。顶层字段：

```jsonc
{
  "date": "2026-12-12",                        // 当天日期
  "dateLabel": "2026年12月12日 · 星期六",        // 展示用日期
  "cover": { "image": "assets/images/cover.svg" }, // 封面图（兜底；优先读 cover-meta.json 的每日壁纸）
  "brief": "今日速览（100 字以内）",
  "hot": [ { "id", "title", "source", "link", "image", "why", "background" } ],
  "suggestions": [ { "id", "type", "title", "desc", "keywords" } ],
  "word": { "term", "explain", "example" },
  "question": "每日一问"
}
```

- `hot[].why`：3–4 句，口语化 + 生活类比 + 当场解释术语。
- `hot[].background`：4–5 句，走「从哪来 → 为什么现在发生 → 跟我什么关系」三层。
- `hot[].image`：配图路径；留空则自动不显示图。

### 2. 关键句标记语法

在 `why` 文本里，用 `**...**` 把关键句包起来，渲染时会**加粗并用强调色标出**。例如：

```
"why": "……**谁先学会「指挥」它，谁就先尝到效率翻倍的甜头**。"
```

### 3. 图片策略（已确认）

热点配图策略：**抓得到原文图片就贴，抓不到就不贴，不额外配图。** 前端无图降级逻辑保持现状即可。

---

> 以后每次大改动后，记得同步更新本 README。
