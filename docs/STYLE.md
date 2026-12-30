# Tiger Rush 美术与手感规范（STYLE.md）

> 风格名：**Campus Diorama · Golden Afternoon（校园微缩模型 · 金色午后）**
> 一句话：像一个被精心涂装的校园沙盘，阳光从西南斜照，红砖、石灰岩、修剪整齐的草坪，黑金两色只用在"属于比赛的东西"上。
>
> 参考截图在 `docs/style-refs/`。实现代码在 `src/style.js`（调色板、材质、贴图、天空灯光）与 `src/props.js`（道具）。**新增任何视觉元素都从这两个文件取颜色和材质，不要在别处写死颜色。**

---

## 1. 核心原则

1. **低多边形 + 程序化贴图。** 不用外部模型和照片贴图。Canvas 生成小贴图（≤256px），平面着色（`flatShading`）用于树冠与车，建筑墙面用立面贴图。
2. **黑金只属于比赛。** Mizzou 金 `#F1B82D` 与黑色只用于：赛车、路缘、检查点旗、起点龙门、HUD。建筑、地面、自然物不用金色。这样玩家一眼分得清"赛道"与"校园"。
3. **真实布局，夸张比例。** 建筑轮廓与位置来自 OSM，不改；但地标做"放大的细节"（Jesse Hall 穹顶、The Columns 六柱、电厂双烟囱）作为方向感的锚点。
4. **永远是午后。** 不做夜景/雨天，除非另有关卡需求。光照温暖、阴影清晰、北立面也不能发黑。
5. **可读性优先于真实。** 赛道表面颜色必须和周边草坪、人行道、街道明显不同；路缘不间断；检查点从 150 m 外就能看见。

---

## 2. 调色板（`PALETTE`，src/style.js）

| 用途 | 名称 | 色值 |
|---|---|---|
| 品牌 | gold / goldBright / black | `#F1B82D` / `#FFD45C` / `#111111` |
| 天空（午后） | skyTop → skyHorizon | `#4F8FD6` → `#F3E7CF`（竖向渐变穹顶） |
| 天空（黄昏） | duskSkyTop → duskSkyHorizon / duskSun / duskHemi | `#2E3F73` → `#F2A35E` / `#FFB070` / `#D9A88C` + `#4F433A` |
| 天空（夜间） | nightSkyTop → nightSkyHorizon / nightFog / nightMoon / windowLit | `#0B1430` → `#2B2F4A` / `#1A1F33` / `#9DB4FF` / `#FFD58A` |
| 天空与雪景（冬雪） | winterSkyTop → winterSkyHorizon / winterFog / snowBase / snowShadow / snowRoof / winterLeaves | `#6B94C4` → `#E6EFF7` / `#E2ECF5` / `#E6EEF5` / `#C8D8E6` / `#E1EAF2` / `#2F5A46 #3B6852 #C9D9E6 #DCE7F1` |
| 阳光 | sun | `#FFF0D2`，强度 2.3，方向 (-0.55, 0.75, 0.37)（从西南上方照来） |
| 环境 | hemiSky / hemiGround | `#D6E6FF` / `#8A7B62`，强度 1.35 |
| 雾 | fog | 颜色 = skyHorizon，220 m → 900 m |
| 默认地面 | groundGrass | `#8FA862`（未标注区域，低饱和、无条纹） |
| 草坪 | lawnLight / lawnDark | `#8DBB5C` / `#729F48`（**只有** Francis Quad 与 Peace Park 有割草条纹） |
| 广场 | plaza | `#CDB8A0` |
| 人行道 | footpath | `#D9CFBF`，宽 2.6 m |
| 街道 | street | `#5B5A5A`，宽 8 m |
| 赛道·红砖 | brickPaver / Alt / Warm / mortar | `#A14D36` / `#8F412D` / `#B0583E` / `#CBB8A4` |
| 赛道·柏油 | asphalt | `#4A4A4D`（仅真实为街道的路段） |
| 赛道·球场草皮 | turfLight / turfDark / turfLine | `#5C9A3E` / `#4D8A34` / `#F0ECE0` |
| 路缘 | curb | `#E9B322` 配 `#111111` 黑色斜纹，高 0.18 m（夜间加 0.3 自发光） |
| 弯道护栏 | barrierRed / barrierWhite | `#C84B31` / `#EEE8DC`（城市急弯缓冲区与减速提示） |
| 红砖楼 | redBrick | `#A5492F` |
| 石灰岩楼 | limestone | `#D8CAA8` |
| 白色线脚/柱子 | whiteTrim / columnsStone / stepsStone / waterTowerWhite | `#F4EFE6` / `#ECE3CF` / `#D9D2C4` / `#EAE6DC` |
| 穹顶/烟囱/玻璃 | domeDark / smokestackBand / skybridgeGlass | `#3C4048` / `#B64B3A` / `#5C7C94` |
| 坡屋顶 | slateRoof | `#484B53` |
| 地标绿色金属屋顶 | greenMetalRoof | `#4E7A6A`（只用于 MizzouRec、Memorial Union 等石灰岩地标） |
| 平屋顶 | flatRoof | `#77726B` |
| 体育场 | stadium / stadiumDark | `#8A877D` / `#5E5C56` |
| 夜间招牌 | neonWarm / neonCyan | `#FF8C42` / `#5CC8F0`（仅用于 Downtown 夜间自拟招牌） |
| 树叶（春夏） | leaves | `#4F8A3C` `#5E9A45` `#6FAA4E` `#3F7A35` 随机 |
| 树叶（秋季） | autumnLeaves | `#C8742C` `#D9A441` `#A8432B` `#6F8A3A` 随机 |
| 紫荆花（春季） | redbud | `#D77AA9`，约 18% 的树 |
| 铁艺（路灯/链栏） | ironBlack | `#1B1B1D` |
| 卡丁车与特效 | kartBody / kartMetal / kartTire / kartDriver / kartVisor / spark* / flame* | `#17181B` / `#6A6D73` / `#111214` / `#22252B` / `#1D2A36` / `#38BDF8` `#FFD62E` `#B34DFF` / `#FF6E1A` |

**禁止：** 纯白 `#FFFFFF` 大面积、纯黑地面、霓虹色（漂移火花的蓝/粉除外，只出现在车尾特效上）。

---

## 3. 建筑

- **体块：** `ExtrudeGeometry`，高度来自数据 `height_m`，缺失时用 `DEFAULT_HEIGHT`（待办：缺高度时按 `num_floors × 3.8 m` 估算）。材质数组 `[roofMaterial(kind), wallMaterial(kind)]`。
- **立面贴图：** 一个贴图单元 = 一个开间 × 一层：**BAY = 3.4 m，FLOOR = 3.8 m**。侧面 UV 以米为单位，所以贴图 `repeat(1/BAY, 1/FLOOR)`、`offset.y = -1/FLOOR`、`flipY = false`。新立面只需在 `FACADES` 加一项。
- **立面种类：** `red_brick`、`limestone`、`stadium`，以及无名建筑按 id 哈希从 `filler_brick / filler_stone / filler_grey` 中选，比例约 55 : 30 : 15，保证校园整体偏红砖。
- **地标加料（props.js）：**
  - Jesse Hall：白色鼓座 + 深色穹顶 + 12 道肋 + 北面山花门廊。
  - The Columns：6 根白色石灰岩柱，单排，站在 Quad 草坪中轴上，带碰撞体。
  - 电厂双烟囱：作为远景地标，顶部红白环。
  - 新增地标规则：在原体块上"加一个最能认出来的部件"，不要重建整栋楼；部件尺寸可以夸张 1.2–1.5 倍。
- **不能碰撞的大体块**（体育场看台、MU 钟楼区域）写入 `NO_COLLIDE`，由专门的模型/碰撞体处理。
- **禁止：** 学校 logo、吉祥物 Truman the Tiger、赞助商标志、任何真实招牌文字。照片只作造型参考，不能当贴图。

## 4. 地面与赛道

- 层级高度（防 z-fighting）：地面 -0.05 → 街道 0.04 → 人行道 0.045 → 草坪/广场 0.02–0.06 → 赛道 0.08 → Tiger Walk 0.09 → 路缘 0–0.18。
- **赛道宽 11 m**，中心线用 `tracks.json` 的 `game_centerline`（已平滑、已避开建筑、每 3 m 一个点），**不要再在代码里做坐标特判**。
- **表面分段：** 每个中心线点有 `surface_labels`（brick / asphalt / turf），按连续段生成路面网格，材质对应红砖铺装 / 柏油 / 草皮。
- **路缘：** 黄色，两侧连续；只在引道并入处（距并入点 16 m 内）的那一侧断开。
- **第一圈引道（Tiger Walk）：** 半透明米白色条带 + 向前流动的白色 V 形箭头，宽 9 m，**曲线切向并入主线**（不能直角撞进赛道）。
- **检查点：** 起终点 = 黑白格龙门；其余 = 一对金色三角旗杆；当前目标点上方有一个浮动的金色菱形信标。
- 网格三角形必须**从上方看逆时针**（法线朝 +Y），否则会被背面剔除而"看不见路"。

## 5. 植被与道具

- 树：实例化渲染（`InstancedMesh`），树冠是扰动过的二十面体，平面着色；树干深棕；同一棵树尺寸随机 0.8–1.3。不种在赛道 7 m 范围内、不种在建筑里。
- 路灯：黑色铁艺，约 26 m 一根，左右交替，距路中心 `半宽 + 1.8 m`。
- 链栏：Francis Quad 草坪四周内缩 1 m 的黑色矮链栏；赛道 7 m 内不放。
- 季节：`season: "spring"` 时约 18% 的树是粉色紫荆；夏季全绿；秋季（以后）用 `#C8742C / #D9A441`。

## 6. 车辆

- **低多边形卡丁车**，黑底盘 + 金色前整流罩与侧箱，金色头盔带黑色中线，深色面罩。尺寸约 1.9 m × 4 m。
- 前轮可转向，车身随转向/加速轻微倾斜。
- 氮气：车尾橙色锥形火焰；漂移：后轮蓝色火花（档位越高颜色越暖：蓝 → 橙 → 粉）。
- 对手车（以后）：同一模型换配色，**不要用其他学校的真实配色组合**。

## 7. HUD 与界面（"黑金记分牌"）

- 字体：数字与英文用 **Saira Condensed**（700/800，斜体，已通过 `@fontsource` 本地打包），中文回退 PingFang SC / Noto Sans SC / 微软雅黑。
- 面板：近黑半透明 `rgba(17,18,21,0.78)`，圆角 **4 px**，一侧 4 px 金色粗边；不要毛玻璃大圆角、不要渐变文字、不要 emoji。
- 布局：左上计时板（圈数大号斜体数字），左下速度表（大号斜体）+ 斜切氮气条，右下小地图（金色赛道线、白色虚线引道、金色箭头代表玩家），顶部中间横幅为平行四边形黑底金字。
- 倒计时：屏幕中上 3-2-1-GO，金色大字黑描边，计时从 GO 开始；倒计时期间锁定操作。
- 逆行：橙红底白字 "WRONG WAY"，逆行超过 0.8 s 出现。
- FPS 只在开发模式显示。
- 小地图下方必须保留数据署名：**© OpenStreetMap contributors（ODbL），经 Overture Maps 2026-12-16 版提取**。

## 8. 手感基线（car.js）

| 参数 | 值 |
|---|---|
| 最高速 | 30.5 m/s（110 km/h），氮气 +8.5 m/s |
| 加速 | 越接近极速越弱（`0.35 + 0.65 × 余量`），**超过上限时不再加速**（原型的无限加速 bug 已修复） |
| 草地 | 极速 ×0.5，加速 ×0.65，不能漂移 |
| 复位 | R：回到最近中心线帧、朝比赛方向；Shift+R：重开 |
| 参考圈速 | Quad Loop 824 m：自动驾驶 27–31 s/圈 |

## 9. 性能预算

- 目标 60 FPS：集显笔记本 1080p；近三年中端手机横屏（画质“自动”）。
- **Draw call ≤ 200**（含阴影 pass）。手段按优先级：
  1. 重复物体用 `InstancedMesh`（树、路灯、观众、礼花）。
  2. 其余静态物体交给 `mergeStaticMeshes()`（`src/merge.js`）：场景建好后自动按“材质 + 阴影 + 140 m 地图格”合并，**新加道具不用自己合并**。
  3. 会动 / 会隐藏的物体必须设 `obj.userData.noMerge = true`，否则会被烤进静态网格。
- 建筑墙面 / 屋顶已按材质合并（每种墙一个网格）。
- 阴影：一盏方向光，高画质 2048、中 1024、低关闭，覆盖 ±120 m，跟随玩家。
- 动态分辨率（`src/perf.js`）：仅“自动”画质；低于约 48 FPS 降像素比，最低到预设的 60 %。
- 贴图：全部程序化生成并缓存（`cached()`），同一种贴图只生成一次。
- 每次提交前跑一次 profile：`window.__tr.renderer.info.render.calls`（开发模式 HUD 右上也显示 `FPS · DC`）。

## 10. 时段与季节变体（同一风格的"调色版本"）

默认是 **金色午后**。各赛道按 DESIGN.md §3.4 使用变体，但**只换天空、灯光、雾和少量自发光**，建筑/赛道/HUD 的造型和配色不变。实现方式：`setupAtmosphere(scene, renderer, preset)`，preset 取值如下。

| preset | 用在 | skyTop → skyHorizon | 太阳（颜色/强度/高度） | 半球光 | 雾 | 额外 |
|---|---|---|---|---|---|---|
| `afternoon`（默认） | Quad、Rec 教学关 | `#4F8FD6` → `#F3E7CF` | `#FFF0D2` / 2.3 / 约 48° | 1.35 | 220–900 m | — |
| `autumn_afternoon` | Lowry Mall、Rec | 同上 | 同上 | 1.35 | 同上 | 树叶换 `#C8742C` `#D9A441` `#A8432B` `#6F8A3A`，紫荆关闭 |
| `dusk` | Grand Tour | `#2E3F73` → `#F2A35E` | `#FFB070` / 1.8 / 约 12°，从西边低角度 | 0.9 | 160–700 m | 路灯开灯（`lampGlow` 自发光 + 每 3 盏一个 PointLight，最多 12 个） |
| `night` | Downtown Nights、Stadium 夜场 | `#0B1430` → `#2B2F4A` | 月光 `#9DB4FF` / 0.5 | 0.35 | 120–520 m，颜色 `#1A1F33` | 路灯全开；窗户贴图用夜间版本（约 40% 窗亮成 `#FFD58A`）；Tiger Hotel 等招牌用霓虹自发光（文字自拟，不用真实商标） |
| `winter` | Francis Quad Loop | `#6B94C4` → `#E6EFF7` | 冬日阳光 `#F4F8FF` / 2.15 | 1.48 | 185–780 m，颜色 `#E2ECF5` | 雪地地面与草坪（`#E6EEF5`）、建筑屋顶积雪、常青树配白雪帽冠、轻量飘雪粒子（1 draw call）；红砖赛道与黑金路缘保持高对比度 |

夜间的金色路缘与检查点保持同样颜色，但加 0.3 的自发光，保证赛道可读性。

## 11. Mizzou 识别度（v0.5 起，已获官方授权）

原则：**校园建筑负责“像这所学校”，品牌布置负责“像在办一场 Mizzou 的比赛”**。布置全部集中在 `src/brand.js`（`buildMizzouDressing()`），不要散落到 props.js。

| 元素 | 规则 |
|---|---|
| 字标 | 文字 **MIZZOU**（Saira Condensed 800，金底黑字或黑底金字）。官方 Logo 文件放 `public/brand/mizzou-logo.png` 后自动替换封面字标；赛道内仍用文字字标，保证所有分辨率清晰。 |
| 颜色 | 只用 PALETTE 里的 `gold #F1B82D`、`black #111215`、白。不要引入其它学校配色。 |
| 吉祥物 | 只用原创虎纹、虎爪印、车手头盔虎耳；**不做 Truman 吉祥物形象**，除非拿到官方模型。 |
| 路灯旗 | 沿路灯点实例化，朝向车流（yaw = 帧方向），M / 虎爪 / 竖排 MIZZOU / 黑金条纹四种交替。 |
| 广告牌 | 只放直道（曲率小），面向路面，内容：MIZZOU、M-I-Z! Z-O-U!、TIGER RUSH、GO TIGERS。 |
| 起终点 | 拱门挂 “TIGER RUSH / MIZZOU · CAMPUS GRAND PRIX” 横幅 + 黑金气球柱；线前 9 帧路面喷涂 MIZZOU。 |
| 看台 | 起终点 + 2 个检查点各一组 3 排小看台，观众黑/金/白三色实例化，玩家接近时挥手；看台有碰撞。 |
| 雕像 | 起点附近一座低多边形铜虎 + 石灰岩基座（原创造型）。 |
| 引道 | 第一圈引道路面金色虎爪印（Tiger Walk），引道结束后隐藏。 |
| 礼花 | 完赛 / 刷新纪录时 260 片黑金礼花。 |

放置规则：所有布置必须通过 `footprintClear()`（走廊 + 建筑 + 引道距离 ≥ 7 m）校验；新增带碰撞的布置必须跑 `npm run test:corridor`，保证 6 条赛道走廊零阻挡。

## 12. 界面与多语言

- **默认英文**；首次进入一律英文，之后记住玩家选择（`localStorage: tiger_rush_lang`），也可用 `?lang=zh-Hans` 等直接指定。
- 支持 8 种：English、简体中文、繁體中文、Español、Français、Deutsch、日本語、한국어。右上角语言菜单 + 设置页下拉，两处同步。
- **同一屏不允许中英混排**：所有可见文字都走 `t(key)`；HUD 里的 LAP / NITRO 等标签同样翻译。中日韩完整翻译地名（如 杰西楼 / 石柱群），西法德保留英文专有名词。
- 唯一例外：游戏名 **TIGER RUSH**、**MIZZOU** 字标与 “M-I-Z / Z-O-U” 口号保持原文（品牌）。
- 新增文案：先加到 `src/i18n/en.js`，再补 7 种语言，然后跑 `npm run test:i18n`（键缺失、占位符不一致、检查点数量不符都会 FAIL）。
- 数据署名在每种语言里都要保留 “© OpenStreetMap contributors (ODbL)…”。
- 流程：封面（Mizzou 字标 + 校园飞越镜头 + 校园小知识）→ 选赛道 → 比赛；封面、暂停都能打开“玩法说明”（目标 / 操作 / 漂移攒氮 / 校园规则四页）和“设置”。

## 13. 音效

- 全部 WebAudio 实时合成（`src/audio.js`），无外部素材；三条总线：音乐 / 音效 / 环境，设置里分别调。
- 音乐：原创行进鼓乐风格（132 bpm，降 B 调），菜单带旋律，比赛只留鼓和铜管短句，暂停时压低。
- 关键音效：倒计时、GO、检查点、圈数、最后一圈（铜管 + M-I-Z / Z-O-U 呼喊）、完赛号角 + 观众、刷新纪录、漂移档位提示、漂移释放加速、氮气点火、起跳/落地、撞墙、逆行提示。
- 环境声随时段：午后鸟鸣、秋风、黄昏蟋蟀、夜间城市、体育场人群。
- 正版音乐槽位：`public/audio/menu-theme.mp3`、`race-theme.mp3`，存在即自动替换合成音乐。

## 14. 电脑与手机适配

- 输入：键盘（WASD/方向键、Space、Shift、R、Esc/P）+ 触屏（左右转向可滑动切换，右侧 油门 / 刹车 / 漂移 / 氮气）。触屏默认自动油门，可在设置里关闭；按钮尺寸 S/M/L。
- 横屏游玩，竖屏显示旋转提示。
- 触屏 HUD：速度表居中底部，小地图缩到右上 100×114，不与按钮重叠；全部尊重 `safe-area-inset`。
- 画质：自动（手机/小屏 = 中，桌面 = 高）/ 高 / 中 / 低，切换即时生效（像素比、阴影贴图尺寸、抗锯齿）。
- 切到后台或失焦时比赛自动暂停。
- 切到后台时音频挂起；WebGL 上下文丢失时暂停并在恢复后重新加载。
- 安卓进比赛自动全屏 + 锁横屏；iPhone 用“添加到主屏幕”（manifest：fullscreen + landscape）。
- 屏幕高度 ≤ 420 px 缩小小地图；≤ 340 px 时按钮、速度表、计时面板整体缩小。改 HUD / 按钮布局后，用 iPhone SE、iPhone 13、Galaxy S9+ 横屏 + 按钮 L 档检查重叠。
- 资源一律用相对路径（`import.meta.env.BASE_URL + 'data/...'`），不要写 `/data/...` 这种根路径，否则放到子目录会失效。
