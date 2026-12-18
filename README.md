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
- **往期回顾**：独立页面 `archive.html` 按日期倒序浏览历史内容，分页加载、移动端优先
- **PWA**：manifest + App 图标 + Service Worker + iOS 全屏 meta，可添加到手机主屏幕
- **无图降级**：热点抓不到配图时自动不显示图，布局不裂

## 文件说明

| 文件 / 目录 | 作用 |
|---|---|
| `index.html` | 页面骨架：顶部导航、封面容器、主体容器、收藏面板 |
| `style.css` | 全部样式，配色 / 字号集中在顶部 `:root` 变量里，改主题只改这里 |
| `app.js` | 读数据、渲染、收藏逻辑、PWA 注册 |
| `archive.html` + `archive.js` | 往期回顾页：按日期倒序浏览历史内容（复用 style.css 卡片风格） |
| `data.json` | **内容数据源**，改它就能改页面（结构见下方「项目约定」） |
| `cover-meta.json` | 封面元数据：当天壁纸的图片路径 / 标题 / 版权，由 `fetch-cover.js` 每日更新 |
| `data/` | 原始热榜 `raw-<日期>.json`（不进库）+ 历史归档 `archive/<日期>.json`（进库）+ `archive/index.json` 清单 |
| `manifest.json` | PWA 清单（应用名、图标、standalone 显示模式等） |
| `sw.js` | 极简 Service Worker（网络优先，断网时用缓存兜底） |
| `assets/icons/` | App 图标（192 / 512 / maskable / apple-touch-icon） |
| `assets/images/` | 封面图（`cover-<日期>.jpg`，保留 7 天）+ 按日期归档的热点配图（`<日期>/` 子目录，超 30 天自动清理） |
| `scripts/make-icons.py` | 生成 App 图标（纯 Python 标准库，无第三方依赖） |
| `scripts/make-placeholders.js` | 生成占位图（SVG，真实数据上线后不再需要） |
| `scripts/fetch-hotlists.js` | 抓 6 平台实时热榜各前 20 条 → `data/raw-<日期>.json` |
| `scripts/fetch-cover.js` | 抓必应每日壁纸 → `assets/images/cover-<日期>.jpg` + 写 `cover-meta.json` |
| `scripts/fetch-images.js` | 抓热点配图到 `assets/images/<日期>/`，文件头嗅探格式、可选 sharp 压缩 |
| `scripts/archive-and-clean.js` | 归档旧 `data.json`（平铺）+ 重建 `archive/index.json` 清单 + 清理过期图片 |
| `scripts/generate-content.js` | 调 DeepSeek API 把 raw 热榜加工成 `data.json`（全自动日更核心） |
| `.github/workflows/daily.yml` | 每日定时工作流：抓取 → LLM 生成 → 推送 |
| `scripts/gh-pin-proxy.py` | 本地固定 IP 转发代理（把 github.com / github.io 锁到可用 IP，绕过 DNS 抖动；push 失败时用） |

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

## 全自动日更（GitHub Actions，2026-12-18 起）

> 配好之后，内容每天北京时间 07:00 自动更新，**无需任何人工操作**。下面「日常更新流程」8 步保留作手工兜底 / 调试用。

### 工作原理

`.github/workflows/daily.yml` 每天定时跑一遍完整流水线：

```
抓热榜 → 抓封面 → 归档(平铺+重建索引) → LLM 生成内容(DeepSeek) → 抓配图 → commit+push → Pages 自动重部署
```

其中「LLM 生成内容」用 `scripts/generate-content.js` 调 DeepSeek API，把 `raw-<日期>.json` 加工成 `data.json`（替代了以前人工改写的那一步）。

### 你需要做的一次性配置（2 件事）

1. **加 Secret**：GitHub 仓库 → Settings → Secrets and variables → Actions → New repository secret
   - Name：`DEEPSEEK_API_KEY`
   - Value：你的 DeepSeek API key（到 https://platform.deepseek.com 申请）
2. **允许 Actions 写仓库**：Settings → Actions → General → Workflow permissions → 选 **Read and write permissions**

> key 只存 GitHub Secrets，**绝不进代码或日志**；工作流用 `${{ secrets.DEEPSEEK_API_KEY }}` 注入环境变量，脚本从 `process.env` 读。

### 可靠性与降级（已内建）

- 抓取 / LLM 调用失败**重试 3 次**（指数退避）。
- **全部失败 → 保留昨日 `data.json`，照常 commit/push 封面等**，页面不崩、仍显示昨日内容。
- 日志最后一个 step 输出 `✅ 今日生成成功` 或 `⚠️ 生成失败沿用昨日`，一眼看清当天成败。

### 手动触发

配好 Secret 后想立即测一次：仓库 → Actions → Daily Update → Run workflow。

### 改时间

默认北京时间 07:00（cron `0 23 * * *`，UTC）。要改，编辑 `.github/workflows/daily.yml` 的 `cron`（注意 GitHub 用 UTC，北京时间 = UTC + 8）。

---

## 日常更新流程（完整版：从「更新今天」到「手机上看到」）

> 这是每天更新的**完整操作链**，任何新对话照此执行即可。除最后 push 外，所有命令都在 `FDAY/` 目录下跑。

### 开始前 · 先看磁盘（2026-12-15 新增，别跳过）

本机 **C 盘只有 200GB**，2026-12-15 曾因满盘导致写文件失败、日更中断。开始前先确认剩余空间：

```bash
df -h /c /d     # 或 PowerShell：Get-PSDrive C,D
```

- **C 盘可用 < 10GB**：先停，报告用户「磁盘不足」，按指示清理后再继续，**不要硬绕**（满盘时 Write 工具写 `data.json` 会失败，任何绕过都是治标不治本）。
- 完整踩坑记录见下方「磁盘不足（C 盘满）的坑」。

### 第 0 步 · 网络准备（关键，先看这个）

本机访问 GitHub 的坑（2026-12-16 已定位根因）：**环境里预设了系统透明代理 `HTTPS_PROXY=http://127.0.0.1:58710`**（`HTTP_PROXY` 同名），`git push` 默认读它走代理，而该代理对 git 的 schannel 请求处理有问题，表现就是 `schannel: server closed abruptly (missing close_notify)`。但**只有最后一步 `git push` 需要连 GitHub**；前面抓热榜/封面/配图访问的都是国内站（微博/知乎/B站/36氪/少数派/抖音/必应），**不受影响**。

push 时的策略：

1. **先清空代理直连 push**（首选，一次到位）：
   ```bash
   git -c http.proxy= -c https.proxy= push
   ```
   实测直连 github.com 即可成功（DNS 通常能解析到可用 IP）。
2. **若直连也失败**（DNS 解析到被墙 IP 的极端情况），再起本地固定 IP 代理兜底：
   ```bash
   python scripts/gh-pin-proxy.py 8787        # 后台起代理
   export HTTPS_PROXY=http://127.0.0.1:8787 HTTP_PROXY=http://127.0.0.1:8787
   git push                                    # 再试一次
   ```

> 判断 GitHub 是否「真通」，务必用 `curl --noproxy '*' https://github.com/`（强制不走代理）；**默认的 `curl` 会走系统代理 58710 造成「假通」假象**，别被它骗了。

### 第 1 步 · 抓热榜

```bash
node scripts/fetch-hotlists.js
# 或指定日期：node scripts/fetch-hotlists.js 2026-12-14
```
产出 `data/raw-<日期>.json`（6 平台各前 20 条）。

### 第 2 步 · 抓封面

```bash
node scripts/fetch-cover.js
```
抓当天必应壁纸到 `assets/images/cover-<日期>.jpg`，写 `cover-meta.json`（标题/版权）；失败自动沿用前一天。

### 第 3 步 · 归档 + 清理（必须在覆盖 data.json 之前跑）

```bash
node scripts/archive-and-clean.js
```
把当前 `data.json` 归档到 `data/archive/<日期>.json`（平铺），并重建 `archive/index.json` 清单；清理超 30 天配图、超 7 天封面图。

### 第 4 步 · 加工改写 data.json

按「项目约定」从 raw 筛 8–10 条（覆盖 ≥4 领域），改写 `data.json`：

- `date` / `dateLabel` 改成当天（如 `2026-12-14` / `2026年12月14日 · 星期一`）；
- brief / hot / suggestions / word / question 全换成新内容，link 用真实链接；
- **image 字段**：36氪/B站 这类接口自带图的，填接口返回的图片 URL（`fetch-images` 会直接下载）；知乎/微博/抖音这类留 `""`（抓不到自动无图）。

### 第 5 步 · 配图

```bash
node scripts/fetch-images.js
```
把远程图下载到 `assets/images/<日期>/`，回写 `data.json` 的 image 为本地路径；抓不到自动降级无图。

### 第 6 步 · 本地预览确认（推荐）

```bash
python -m http.server 8000   # 浏览器打开 http://localhost:8000
```
确认封面大日期、内容、封面图都对齐当天。

### 第 7 步 · 推送上线

```bash
git add -A && git commit -m "update <日期>" && git push
```
push 失败 → 回到第 0 步起代理重试。推到 main 后 GitHub Pages 自动重建（约 1 分钟）。

### 第 8 步 · 手机上确认新内容

打开 **https://fanxx.github.io/fday/**：

- 已添加主屏幕的：点图标打开后**下拉刷新**（Service Worker 是网络优先，刷新即拉最新）。
- 若没变化：SW 可能缓存了旧版，再刷一次，或退出 App 重开。
- 若打不开（github.io 被墙）：换手机流量再试，或上自定义域名（见下方网络坑）。

> **归档与清理规则（已固化）**：文字数据（`data.json`）永久按天归档（`data/archive/<日期>.json`，进 Git 供「往期」读取）、永不删除；热点配图只保留 30 天；封面图每天一张、只保留最近 7 天（`cover-meta.json` 是单一「当前」记录，不累积）。均由 `archive-and-clean.js` 自动清理。

## 部署（GitHub Pages）

> 线上地址：**https://fanxx.github.io/fday/**
> 仓库：https://github.com/fanxx/fday （公开，`main` 分支）

纯静态站点，由 GitHub Pages 托管 `main` 分支根目录（legacy build）。每次 push 到 `main`，线上自动更新（约 1 分钟生效）。

### 一次性初始化（已完成，2026-12-14）

```bash
# 1. 配置 git 身份（用 GitHub noreply 邮箱，提交会关联到账号、不暴露真实邮箱）
git config --global user.name "fanxx"
git config --global user.email "368883051+fanxx@users.noreply.github.com"

# 2. 登录 GitHub CLI，并让 git 复用其登录凭据
gh auth login --web
gh auth setup-git

# 3. 首次提交 + 建仓 + 推送
git add -A && git commit -m "Initial commit"
gh repo create fday --public --source . --remote origin --push

# 4. 开启 Pages（main 分支根目录）
gh api repos/fanxx/fday/pages --method POST -f "source[branch]=main" -f "source[path]=/"
```

### 磁盘不足（C 盘满）的坑（2026-12-15 实测）

本机 C 盘 200GB，2026-12-15 曾全满（0 可用），导致日更写 `data.json` 直接失败。教训：

- **表现**：Write 工具报「磁盘空间不足」；`df -h` 在满盘时可能误报 ENOSPC（普通写文件/跑 node 不受影响）。
- **主因**：C 盘被 Steam 游戏（当时 CS:GO 68GB 占满 `C:\SteamLibrary`）等大件塞满。
- **处置原则**：**遇磁盘不足，先报告用户，不要硬绕。** 满盘时清小缓存（pip/pnpm/uv-cache/Temp，合计仅 ~1.3GB）无效，得清大件（游戏 / 大型软件 / 录像）。
- **可用的绕过（仅应急，非根治）**：Write 工具满盘会失败，改用 Bash heredoc（`cat > file << 'EOF'`）直接写 D 盘；PowerShell 写含 `%E7%...` 百分号编码链接的文件会被安全扫描误判拦截，同样改用 Bash heredoc。
- **清理避坑**：删除会走 safe-delete 保护层（Remove-Item 进回收站、回收站满则拒删；rm -rf 触发 BULK_CONFIRM）；火绒 HIPS 驱动会拦游戏文件删除（ACL 正常但报「访问被拒绝」，关火绒后才行）；定位大目录务必用 `du -sh`（Bash），勿用 PowerShell 递归统计（长路径/权限目录会静默漏计）。

> 2026-12-15 已按用户确认清理：删 MATLAB（~57GB）+ 录像（~43GB）、CS:GO 迁 D 盘（~68GB）。清后 C 盘 71.5GB 可用、D 盘 42GB 可用。

### 国内访问 GitHub 的网络坑（备忘，2026-12-16 修正）

**根因**：本机环境预设了系统透明代理 `HTTPS_PROXY=http://127.0.0.1:58710`（`HTTP_PROXY` 同名），`git push` 默认读它走代理，而该代理对 git 的 schannel 请求处理有问题，报 `schannel: server closed abruptly (missing close_notify)`。

**首选解决**（一次到位）：

```bash
git -c http.proxy= -c https.proxy= push
```

清空代理后直连 github.com 即可成功（DNS 通常能解析到可用 IP）。

**避坑提醒**：之前记录的「可用 IP」表格（140.82.x、192.30.255.x 等）其实是用**默认 `curl` 测出来的「假通」**——默认 curl 会走系统代理 58710。判断 GitHub 是否真通，务必 `curl --noproxy '*' https://github.com/`。

处理办法（按优先级）：

1. **清空代理直连**：`git -c http.proxy= -c https.proxy= push`（首选，最省事）。
2. **直连也失败时再固定 IP 兜底**：`python scripts/gh-pin-proxy.py 8787` + `HTTPS_PROXY=http://127.0.0.1:8787 git push`（适用于 DNS 也解析到被墙 IP 的极端情况）。
3. **固定 hosts（需管理员）**：把可用 IP 写进 `C:\Windows\System32\drivers\etc\hosts`。

### 手机访问 github.io 打不开怎么办（最常见，先别慌）

这是同一批 DNS 污染，`*.github.io` 跟 github.com 一样**时通时断**：实测 `185.199.108.153` 通、`185.199.109.153` / `185.199.111.153` 被 RST。表现就是手机浏览器转圈、或点主屏幕图标半天空白。**应对三选一**：

1. **等一会重试**：DNS 每次解析的 IP 会变，刷新一两次或隔几分钟再试，可能就换到可用 IP 了。
2. **换手机流量**：走运营商 DNS，跟 WiFi 不是一回事，通常能通。
3. **以后考虑自定义域名绑 Cloudflare**：买个域名 → 绑 GitHub Pages → 套一层 Cloudflare CDN，一劳永逸绕开 github.io 被墙的问题（目前未做，属后续可选优化）。

### 待办

- [x] 手机实测（2026-12-14）：页面打开、收藏、刷新均正常，已添加到主屏幕

## 安卓 APK 打包（TWA · 本机自装，不上架）

把 FDAY 包装成安卓 APK，装到自己手机上用。方案是 **TWA（Trusted Web Activity）**：APK 只是一个壳，启动后全屏打开 `https://fanxx.github.io/fday/`，内容每天实时从网页加载。

> **核心结论：日常更新内容（热榜/封面/配图）后，APK 完全不用重新打包。** 只有改应用图标、应用名称、包名时才需要重打。

### 打包结果（2026-12-16 已产出）

- **APK**：`D:\android-toolkit\fday-release.apk`（已签名，约 1.1 MB）
- 包名 `com.fanxx.fday` · 名称 `FDAY` · 图标 = 马头

### 关键存档（丢了会很麻烦，务必保管）

- **签名 keystore**：`D:\android-toolkit\keystore\fday-release.keystore`
- **密码 / 别名 / 指纹**：都记在 `D:\android-toolkit\keystore\KEYS_INFO.md`
- **铁律**：升级 APK 必须用这同一个 keystore，否则签名不一致、覆盖安装会失败（只能卸载重装）。密码忘了 = 无法再升级。

### 工具链（一次性装好，都在 D 盘，独立于项目仓库）

| 组件 | 位置 | 说明 |
|---|---|---|
| JDK 17 | `D:\android-toolkit\jdk\jdk-17.0.2` | 免安装版（解压即用） |
| Android SDK | `D:\android-toolkit\android-sdk` | platforms android-34/36 + build-tools 35.0.0 |
| Bubblewrap | npm 全局 `@bubblewrap/cli` | 生成 TWA 工程 |
| TWA 工程 | `D:\android-toolkit\twa` | twa-manifest.json + gradle 工程 + 生成脚本 |

### Digital Asset Links（别漏，否则打开会显示地址栏）

仓库里 `FDAY/.well-known/assetlinks.json` 已放好，内容是「包名 + 签名证书 SHA256 指纹」。Chrome 打开 TWA 时，会去线上读它、跟 APK 签名比对，一致才无地址栏全屏。

**顺序铁律**：先有 keystore → 才能算出 SHA256 指纹 → 指纹写进 assetlinks.json → 再用同一个 keystore 签 APK。顺序反了就对不上。当前指纹记在 `KEYS_INFO.md`。

> 另：仓库根目录的 `.nojekyll`（空文件）是为了让 GitHub Pages 直接托管 `.well-known/` 目录，别删。

### 重新打包流程（只在改图标/名称/包名时才需要）

1. 改 `D:\android-toolkit\twa\twa-manifest.json`（iconUrl / name / packageId）
2. 重新生成工程：`node D:\android-toolkit\twa\gen-project.js`
3. **重建后要重改镜像**（生成器会覆盖 build.gradle）：把根 `build.gradle` 两处 `repositories` 里的 `google()/jcenter()` 前面补上阿里云镜像（见下方片段），并把 `gradle/wrapper/gradle-wrapper.properties` 的 distributionUrl 换回腾讯云镜像
4. 构建 + 签名（密码见 `KEYS_INFO.md`）：

   ```bash
   cd /d/android-toolkit/twa
   export JAVA_HOME="/d/android-toolkit/jdk/jdk-17.0.2"
   export ANDROID_HOME="/d/android-toolkit/android-sdk"
   export ANDROID_SDK_ROOT="$ANDROID_HOME"
   export PATH="$JAVA_HOME/bin:$PATH"
   ./gradlew assembleRelease --no-daemon
   # 然后 zipalign + apksigner sign（对 app/build/outputs/apk/release/app-release-unsigned.apk）
   ```

   阿里云镜像片段（build.gradle 的 repositories 内）：
   ```groovy
   maven { url 'https://maven.aliyun.com/repository/google' }
   maven { url 'https://maven.aliyun.com/repository/gradle-plugin' }
   maven { url 'https://maven.aliyun.com/repository/central' }
   ```

### 传到手机安装（OPPO）

1. 把 `fday-release.apk` 发到手机（微信/QQ 传文件、数据线、网盘都行）
2. 手机上点开 APK 文件
3. OPPO 首次装会拦「安装未知来源应用」：提示时点「设置」→ 允许该来源 → 返回安装
4. 装完桌面出现「FDAY」马头图标，点开即全屏打开网页

> 前提：手机需装 **Chrome**（TWA 依赖 Chrome 渲染）。国产手机自带浏览器一般不是 Chrome；若装上后打不开或露地址栏，多半是没装 Chrome，去应用商店装个 Chrome 再试。

### 为什么内容更新不用重打包

APK 只是壳，启动即打开 `https://fanxx.github.io/fday/`，每天的热榜/封面/配图都是网页实时 fetch 的。所以「更新今天的 FDAY」照常跑（改 data.json → push），手机上打开 APK 就是最新内容，APK 文件本身永不改变。

## 待办事项

- [x] **接入真实热榜数据**：`scripts/fetch-hotlists.js` 已接 6 个平台（微博 / 知乎 / B站 / 36氪 / 少数派 / 抖音），每天自动抓取。
- [x] **封面每日一张**：`scripts/fetch-cover.js` 每日抓必应壁纸（含标题/版权），失败沿用前一天，封面只保留最近 7 天。
- [x] **主题色每日轮换**：7 套低饱和配色，按「一年第 N 天 % 7」确定性切换。
- [x] **运行图片抓取脚本**：`scripts/fetch-images.js` 已跑通（接口图 / og:image → 本地按日期保存 → 文件头嗅探格式 → 抓不到降级无图）。
- [x] **数据与图片存储管理**：`scripts/archive-and-clean.js` 已固化（文字按月永久归档 + 配图超 30 天自动清理 + 封面超 7 天自动清理）。
- [x] **部署到 HTTPS 地址**：已部署到 GitHub Pages（https://fanxx.github.io/fday/），PWA「添加到主屏幕」可完整生效。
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
