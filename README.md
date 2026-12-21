# Tiger Rush · Mizzou 校园街机赛车（v0.5.1）

Vite 6 + Three.js 0.170，全程序化美术与音效。6 条赛道全部可玩，8 种界面语言，电脑和手机都能玩。

## 运行

```bash
npm install
npm run dev        # http://localhost:5173/
npm run build      # 多文件产物在 dist/（部署推荐用下面的 build:deploy）
```

URL 参数（开发用）：`?track=quad` 直接进赛道，`?lang=ja` 指定语言。

## 部署（给别人玩）

```bash
npm run build:deploy
```

生成 `deploy/tiger-rush/`：

| 文件 | 说明 |
|---|---|
| `index.html` | 整个游戏（约 1.7 MB，JS / CSS / 字体 / 地图数据全部内联）。**只上传这一个文件也能玩**，本地双击也能打开 |
| `manifest.webmanifest`、`brand/` | 可选：手机“添加到主屏幕”的图标与全屏横屏设置；`brand/mizzou-logo.png` 放官方 Logo |
| `audio/` | 可选：放 `menu-theme.mp3`、`race-theme.mp3` 正版音乐 |
| `source/` | 源码快照 |

放在任何静态网站的任意子目录都可以（路径全部是相对的）。

### 手机上玩

- 横屏。竖屏会提示旋转。
- **iPhone**：Safari 打开 → 分享 → “添加到主屏幕”，从主屏幕图标进入就是全屏横屏。iPhone 侧边静音键打开时网页游戏没有声音（系统规则）。
- **安卓**：Chrome 打开，点选赛道时自动全屏并锁定横屏。
- 画质默认“自动”：会根据实际帧率自动调整清晰度；也可以在设置里固定为高 / 中 / 低。

## 操作

| | 键盘 | 触屏（横屏） |
|---|---|---|
| 油门 / 刹车 | W / S 或 ↑ / ↓ | 右下 GAS / BRAKE（默认自动油门） |
| 转向 | A / D 或 ← / → | 左下两个方向键（手指可滑动切换） |
| 漂移 | Space | DRIFT |
| 氮气 | Shift | NITRO（圆环显示存量） |
| 复位 / 重开 | R / Shift+R | 右上复位按钮 |
| 暂停 | Esc 或 P | 右上暂停按钮 |

漂移小技巧：漂移时间越长档位越高（蓝 → 橙 → 粉），**可以一直压着漂移过长弯来攒氮气**，到直道再一口气放掉。

## 语言

English（默认）、简体中文、繁體中文、Español、Français、Deutsch、日本語、한국어。右上角切换，自动记住。

## 官方素材槽位（放进去即生效，不放则使用程序化替代）

开发时放在 `public/` 下；部署包里放在 `index.html` 旁边的同名文件夹（`brand/`、`audio/`）。槽位空着时，浏览器控制台会出现这 3 个文件的 404，属正常现象。

| 路径 | 用途 |
|---|---|
| `public/brand/mizzou-logo.png` | 封面官方 Logo（透明底 PNG，建议高 ≥ 256 px），替换文字字标 |
| `public/audio/menu-theme.mp3` | 封面/选赛道音乐，替换合成鼓乐 |
| `public/audio/race-theme.mp3` | 比赛音乐 |

## 测试

```bash
npm run test:i18n                                  # 8 种语言键值、占位符、检查点数量
npx playwright install chromium                    # 一次即可
npm run test:drive -- quad http://localhost:5173/  # 自动驾驶跑完整场
npm run test:corridor -- all http://localhost:5173/ # 6 条赛道走廊零阻挡扫描
```

## 文档

| 文件 | 内容 |
|---|---|
| `docs/STYLE.md` | 美术、手感、HUD、Mizzou 布置（§11）、多语言（§12）、音效（§13）、多端适配（§14） |
| `docs/CHANGELOG.md` | 各版本修改与验收记录 |
| `docs/DESIGN.md` | 游戏设计方案 |
| `docs/style-refs/` | 定调截图 |

## 数据署名

地图数据 © OpenStreetMap contributors（ODbL），经 Overture Maps 2026-12-16 版提取。游戏内每种语言均保留此署名。
