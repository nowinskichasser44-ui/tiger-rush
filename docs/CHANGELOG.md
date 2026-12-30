# Tiger Rush 开发与验收记录（CHANGELOG）

---

## v0.6.11 白色水塔移至 Downtown 夜间远景山丘天际线

> 基线：v0.6.10（commit `fb89668`）。修正远景白色水塔地理位置，使其不再误出现在 Lowry Mall / Memorial Union 校园旁：

### 修改清单
- **远景白色水塔重定位**（`src/world.js`）：
  - 移除原先固定放置于校园内 `(470, -640)`（紧邻 Memorial Union 东北侧）的水塔；
  - 改为仅在 `downtown`（Downtown Columbia Nights 夜间赛道）生成，放置于城市街道与建筑群之外的东北方向远景山丘树林带 `(410, -1610)`（距最近建筑 > 120 m、距最近赛道约 250 m，位于夜间雾效范围内），既消除校园地图违和感，又保留哥伦比亚市真实远景水塔剪影。

### 回归验收
- 视觉对比确认：Lowry Mall 拱门视角水塔已完全消失；Downtown 东北天际线水塔清晰立于城外远景山丘处、无遮挡无穿模；
- `npm run test:i18n`：**PASS**（8 语言 · 178 键 + 6 赛道）
- `npm run test:corridor -- all`：**6/6 PASS**（0 阻挡）
- `npm run test:drive -- all`：**6/6 PASS**（0% 偏离路面）
- `npm run test:walls -- all`：**6/6 PASS**（0 穿透、0 卡死）
- `node tools/playthrough.cjs`（桌面 + 手机横屏）：**desktop PASS · phone PASS**
- 生产构建 `npm run build` 与单文件部署包 `npm run build:deploy` 均通过，已同步推送至 `main` 与 `gh-pages`。

---

## v0.6.10 修复赛道两侧护栏与路缘实线未渲染/断线 Bug

> 基线：v0.6.9（commit `2fc203c`）。针对实机游玩中赛道两侧护栏实线与路缘在远景/弯道出现未渲染、断成虚线或悬空缺口的问题完成全面根治：

### 根因与修复清单
1. **铁艺护栏远景与掠射角消失/断线根治**（`src/walls.js`）：
   - **根因**：原有 `railingTexture()` 仅 `256×64` 且未开启各向异性过滤（`anisotropy = 1`），竖栏仅占 25% 像素宽、上下横栏仅 5 px 高，配合 `alphaTest: 0.5` 在 15–35 m 距离和掠射角下经 Mipmap 混合后 Alpha 跌破 `0.5`，导致 5 条赛道（`quad`、`lowry`、`rec`、`downtown`、`grand`）的引道及地标段铁艺护栏先丢失底栏与竖栏，只剩悬空细线，进而断成虚线乃至完全消失；
   - **修复**：为每段铁艺护栏直接生成**实心 3D 不透明铁艺底栏、3D 铁艺顶栏、金色顶条（与广告板顶边无缝衔接且夜间自发光）以及约每 4 m 一根的 3D 铁艺立柱与金顶帽**（直接合入现有 `backMat`/`capMat` 静态网格，**几乎零新增 draw call**）；同时将铁艺竖栏贴图升级为 `512×128` + `anisotropy = 8` 抗锯齿平滑混合面板（`transparent: true, alphaTest: 0.03, depthWrite: false`），确保从 0 m 到地平线均连续清晰、不突兀消失。
2. **急弯与引道并入处黄黑路缘缺口修复**（`src/track.js`）：
   - **根因**：原有 `curb()` 逐段调用 `distToAnyFrame` 检测全部赛道帧（含紧邻弯道弦中点），在 Memorial Union 连续急弯误删外弯与内弯路缘（`lowry` 缺失 22 段、`grand` 缺失 17 段、`quad` 缺失 1 段）；此外 `quad` 与 `downtown` 第 1 圈引道并入处 32 m 路缘缺口在第 2–3 圈闭闸后仍永久缺失；
   - **修复**：将 `curb()` 重构为连续斜接多段线生成，改用面向弯道侧的邻接豁免清障检测（彻底消除外弯误删与内弯 X 形穿插尖刺）；并为 `quad`、`downtown` 补充与 `TrackWallsGate` 同步显隐的 `TrackCurbGate`，第 1 圈开放引道，第 2–3 圈无缝闭合。
3. **沥青赛道两侧白实线增强与切图贴图释放完善**（`src/style.js`、`src/game/stage.js`）：
   - `asphaltTexture()` 两侧白实线宽度由 `5 px` 加粗至 `7 px`，提升移动端/远景清晰度；
   - 在 `stage.clear()` 中补齐调用 `disposeWallTextures()`，防止跨赛道切换时复用已释放的 `CanvasTexture`（12 次切图零贴图泄漏）。

### 回归验收
- `npm run test:i18n`：**PASS**（8 语言 · 178 键 + 6 赛道）
- `npm run test:corridor -- all`：**6/6 PASS**（0 阻挡）
- `npm run test:drive -- all`：**6/6 PASS**（6 条赛道均 0% 偏离路面）
- `npm run test:walls -- all`：**6/6 PASS**（每条 4 分钟墙体防穿透压力测试，0 穿透、0 卡死）
- `node tools/playthrough.cjs`（桌面 + iPhone 13 横屏）：**desktop PASS · phone PASS**
- 12 次切图贴图泄漏验证：首次 `quad` 48 张 → 连续切图 12 次回到 `quad` 50 张（`diff = 2 ≤ 2`，控制台 0 错误）；生产构建与单文件部署包均通过。

---

## v0.6.9 雪景弗朗西斯草坪与 3 处场景地标精修

> 基线：v0.6.8（commit `be089d3`）。根据真机 iPad 实测反馈完成四项视觉与场景打磨：

### 修改清单
1. **Francis Quad Loop 升级为冬日雪景主题（`winter` 预设）**（`src/style.js`、`src/world.js`、`src/props.js`、`src/buildings.js`、`src/site.js`、`src/hud.js`、`src/style.css`、`src/i18n/*.js`、`docs/STYLE.md`）：
   - 新增 `winter` 大气与调色板（冷晴冬日蓝天 `#6B94C4 → #E6EFF7`、薄雪雾、雪地肌理 `winterGroundTexture()` / `winterLawnTexture()`）；
   - 全区草坪与远景山丘覆雪、建筑屋顶覆雪、树冠切换为常青林 + 白雪帽冠（1 个新增实例化 draw call）、草丛切换为雪堆、花坛与 Lafferre Hall 屋顶平台同步覆雪、小地图草坪轮廓切为冰蓝雪色；
   - 新增 1 draw call GPU 轻量飘雪粒子 `buildSnowfall(850)`（随镜头无缝环绕、响应画质分级与「减少动态效果」开关）；
   - 红砖赛道、黑金路缘与金色 Tiger Walk 引道保持高对比可读性；8 种语言补齐 `preset.winter`（冬雪 / Winter）标签。
2. **Lowry Mall 老虎广场喷泉雕塑朝向修正**（`src/props.js`）：`buildTigerPlazaFountain` 顺时针旋转 90°（`rotation.y: 1.12 → -0.25`），使蓝色 D 形水池、"OLD MISSOURI" 水幕与青铜猛虎正面向外朝向 Rollins St 灰色街道。
3. **Lowry Mall 西广场双雕塑放大**（`src/props.js`）：`buildLowryMallSculptures` 中 "LOWRY MALL" 水墙碑放大至 `1.75×`、倾斜青铜日晷针与球体雕塑放大至 `1.70×`，同步微调位置确保与赛道走廊留足净距（`corridor_scan` 0 阻挡）。
4. **Memorial Stadium 橄榄球场中场虎头 Logo 顺时针旋转 90°**（`src/props.js`）：`centerLogo.rotation.z` 由 `Math.PI` 调整为 `Math.PI / 2`（顺时针 90°）。

### 回归验收
- `npm run test:i18n`：**PASS**（8 语言 · 178 键 + 6 赛道）
- `npm run test:corridor -- all`：**6/6 PASS**（0 阻挡）
- `npm run test:drive -- all`：**6/6 PASS**（0% 偏离路面，物理手感零变动）
- `node tools/playthrough.cjs`（桌面 + iPhone 13 横屏）：**desktop PASS · phone PASS**
- 生产构建 `npm run build` 与单文件部署包 `npm run build:deploy` 均通过，已同步推送至 `main` 与 `gh-pages`。

---

## v0.6.8 Lafferre Hall 重建、5 名 AI 对手、真实分档漂移策略与暂停弹窗修复

> 基线：v0.6.7（commit `6bc989c`）。本轮集中完成四项核心升级：重建 Francis Quad 西侧 **Lafferre Hall（Engineering East）** 历史立面、修复暂停菜单子弹窗遮挡与无障碍开关状态、将比赛对手由 2 辆扩充至 5 辆（共 6 车同场），并基于真实漂移阈值与氮气规则构建差异化的 Easy / Normal / Hard 驾驶与尾焰反馈策略。

### 一、重建 Francis Quad 历史建筑：Lafferre Hall（Engineering East）
- **位置与边界核对**（`src/world.js`、`src/architecture.js`）：核对 `public/data/buildings.geojson` 中 `Lafferre Hall` 的 58 顶点原始轮廓，仅通过 `polygonClipping.difference` 裁出朝向 Francis Quad 的 1893 历史东翼主体 `[37.2..58.5, 671.0..718.0]`，完整保留后方工程裙楼（`height: 11.2 m` 平顶深色屋面，无共面闪烁）及南翼，周边 The Columns、Jesse Hall、Switzler Hall、Swallow Hall、赛道与护栏零改动。
- **纯程序化三维建筑**（`src/props.js`、`src/style.js`）：新增缓存无窗红砖材质 `plainRedBrickMaterial()` 与按材质合并的 `buildLafferreHall(track, isNight)`（仅 **9 个 Mesh / draw calls**，9,658 三角面）：
  - 中央红砖方形钟楼自地面连续向上贯穿两翼屋顶，配深灰陡峭四坡尖顶、东/西立面白色镶边红砖三角山花与圆形采光窗（oculus）、白色挑檐、四面三联拱顶钟楼窗与双联三层拱窗；
  - 底部浅色石灰岩半圆拱门门廊、玻璃扇形气窗、双开大门、五级石阶与侧墙，其上方竖向三联窗；
  - 对称南北两翼配石灰岩基座、横向石材腰线、规则排列的细长六格矩形白框窗、深灰坡屋顶与内凹浅色平顶屋面，以及**左右屋顶各 3 处白色镶边尖顶老虎窗（dormer windows）**；
  - 精确对齐东立面朝向（`yaw = -0.034`）并注册独立碰撞体 `addBoxCollider('Lafferre Hall', 45.7, -694.2, 21.8, 9.2, -0.034)`，距西侧红砖赛道护栏留足安全净距，`corridor_scan` 0 阻挡。

### 二、修复暂停菜单子弹窗遮挡与无障碍开关（`src/ui.js`、`src/main.js`、`index.html`、`src/style.css`）
- **单顶层弹窗栈**：`modalStack` 改为仅保持栈顶弹窗可见；从暂停菜单打开「设置」或「玩法说明」时自动隐藏并停用 `#modal-pause`（同时设置 `#modal-howto/#modal-settings` `z-index: 70 > 65` 作为兜底），关闭子弹窗后恢复显示 `#modal-pause` 并将焦点准确还给触发按钮，期间比赛始终保持暂停（计时器与 5 辆 AI 静止不动）。
- **键鼠与触屏防串扰**：阻止遮罩 `pointerdown` 默认事件防止手机端透点；为 `P` 键（`onPause`）增加顶层子弹窗优先关闭逻辑，防止在设置页内误恢复比赛。
- **无障碍属性**：为设置面板全部开关（静音、**减少动态效果**、自动油门）补齐 `role="switch"`、`aria-checked` 与 `aria-labelledby`，为画质/按键尺寸分段按钮补齐 `aria-pressed`，为弹窗补齐 `aria-labelledby`。

### 三、AI 对手由 2 辆扩展至 5 辆（共 6 辆赛车同场）
- **6 车交错发车格与专属涂装**（`src/game/race.js`、`src/car.js`、`src/difficulty.js`）：
  - 在 Easy / Normal / Hard 下启用 **1 玩家 + 5 AI = 6 车**，计时赛（Time Trial）保持 0 AI；
  - 6 车按两列三排交错发车格排布（横向 `±2.4 m`、纵向错位 `3.5–4.0 m`，6 条赛道实测最小车距均 `≥ 5.19 m`，起跑无碰撞穿模，倒计时结束前 AI 严禁移动）；
  - 扩展 6 套 Mizzou 猛虎涂装与编号：`#01` 玩家金虎、`#02` 白虎（`white`）、`#03` 影虎（`shadow`）、`#04` 琥珀虎（`amber`）、`#05` 钢蓝虎（`steel`）、`#06` 红砖虎（`brick`），小地图圆点色与排行榜逐一对应；
  - 复用 `kartRearTexture()` 与 `contactShadowTexture()` 缓存贴图并将轮辐合并进轮胎材质（6 车减少 24 draw calls）；手机横屏（`max-height: 560px`）完赛 6 行排行榜自动切换为紧凑双列三行布局不溢出；
  - 全部 **8 种语言**同步更新标题副文案、玩法说明及 3 名新对手名称（`test:i18n` 177 键全通过）。
- **多车编队避让与超车**（`src/ai.js`）：新增 `choosePackLane()` 全局扫描前方与并排车辆，在直道通过个体车道偏好（`laneBias`）自然展开队形、多车拥堵时择优变道或跟车避撞，并列时柔和横向分离，216 局全赛道模拟 **0 DNF、0 卡死重生**。

### 四、真实分档漂移蓄力与氮气策略（`src/ai.js`、`src/difficulty.js`、`src/car.js`、`src/fx.js`、`src/style.js`、`docs/STYLE.md`）
- **颜色严格绑定真实游戏状态**：新增调色板色值 `flameYellow`（`#FFD62E`）、`flamePurple`（`#B34DFF`）、`flameNitro`（`#FF6E1A`）并同步写入 `STYLE.md`。卡丁车尾焰与粒子严格绑定真实 `miniTurboTier`（1 档蓝 `#38BDF8`、2 档金黄 `#FFD62E`、3 档紫 `#B34DFF`）及主动氮气（烈橙 `#FF6E1A`），AI 与玩家共用完全一致的物理参数与漂移阈值（`DRIFT_T1 = 0.55 s`、`DRIFT_T2 = 1.25 s`、`DRIFT_T3 = 2.10 s`），不伪装颜色、不超越玩家极速（全部 AI `speedMul < 1.0`）。
- **三档策略差异**（实测 Francis Quad 3 圈 5 AI 合计遥测）：
  - **Easy（简单）**：提前减速、偶尔漂移并在 1 档后尽早释放（9 次漂移 **100% 蓝焰 T1**，`tier2 = 0`、`tier3 = 0`，最大蓄力 `0.74 s`，氮气消耗 `46.5`，均完赛 `98.82 s`）。
  - **Normal（普通）**：按弯道弧长与进弯速主动起漂，在中长弯稳定蓄至 2 档释放**金黄尾焰**（57 次漂移含 **23 次真实 T2 金黄焰**、`tier3 = 0`，最大蓄力 `1.61 s`），出弯直道与超车窗口积极释放氮气（消耗 `741.8`，均完赛 `88.95 s`）。
  - **Hard（困难）**：提前预判进弯与走线，在合适长弯持续蓄力至最高档释放**紫焰**（65 次漂移含 **6 次真实 T3 紫焰**，最大蓄力 `2.11 s ≥ 2.10 s`），并在迷你涡轮结束后无缝衔接直道氮气（消耗 `1061.9`，均完赛 `82.69 s`），同时保留 ~4% 真实失误率。

### 五、回归验收结果
测试环境：无头 Chromium（ANGLE SwiftShader 软件渲染，帧率不代表真机 GPU 表现）。
- `npm run test:i18n`：**PASS**（8 语言 · 177 键 + 6 赛道）
- `npm run test:corridor -- all`：**6/6 PASS**（全部 0 阻挡）
- `npm run test:drive -- all`：**6/6 PASS**（全部赛道 0% 偏离路面、最高速 140 km/h、物理手感基线零变动）
- `npm run test:walls`（6 赛道 × 5 分钟随机猛撞，60 Hz & 20 Hz）：**6/6 PASS**（0 穿墙、0 卡死）
- `node tools/playthrough.cjs`（桌面 + iPhone 13 横屏）：**desktop PASS · phone PASS**（5 名 AI 与 6 行完赛排行榜全通过）
- 暂停弹窗与无障碍验证（`quad` & `rec`）：**PASS**（打开设置/玩法说明时暂停页隐藏、减少动态效果开关 `role="switch"` + 名称与 `aria-checked` 正常切换、关闭返回暂停页并恢复焦点、计时与 AI 全程冻结）
- 6 车性能与贴图回收：iPhone 13 横屏 Quad 仅 **136 DC · 25 张贴图**；连续 12 次切换赛道贴图增量 `+2`（符合 `±2` 预算）
- 多轮 `ai_sim` 胜率统计（6 赛道 × 3 难度 × 6 局 × 2 玩家画像 = **216 局，0 DNF，0 重生**）：
  - `easy / crowd`：**100%**（均领先 +6.6 ~ +15.8 s）｜ `easy / skilled`：**100%**
  - `normal / crowd`：**19%**（6 车公平均势为 16.7%，高强度缠斗）｜ `normal / skilled`：**100%**
  - `hard / crowd`：**3%** ｜ `hard / skilled`：**50%**（各赛道均在 ±1 s 级别贴身胜负）

---

## v0.6.7 全赛道巡检与 3D 建模专项修复

> 基线：v0.6.6（commit `e00b8f2`）。通过自动驾驶完整跑遍 6 条赛道、采集 59 张第三人称巡检截图并结合程序化几何重叠/穿墙扫描，集中定位并修复以下 8 类建模与场景穿模问题：

### 修复清单
1. **建筑与商铺切穿赛道挡板墙**（`src/track.js`、`src/architecture.js`）：将走廊建筑退距 `CORRIDOR_MARGIN` 由 `1.55 m` 扩宽至 `2.25 m`（引道退距扩至 `LEAD_HALF + 2.2 m`），同步收紧立面凸起检测 `Face.clear` 至 `2.2 m`（商铺遮阳篷 `2.3 m`），修复 `Rothwell Gym`、`MU Student Center`、`Swallow Hall`、`Memorial Union South`、`Downtown` 街区商铺切入赛道挡板的问题。
2. **裁切立面悬浮 `[` 窗框残影**（`src/architecture.js`）：为 `Face.window()` 增加立面两端安全边距校验（超出 `[0.35, len - 0.35]` 时跳过）并微调窗框与玻璃外移深度，彻底消除 `Rothwell Gym`（Rec 东侧）等走廊裁切斜面上残留的半截悬浮黑窗框与深度闪烁。
3. **医院区刺眼独立白色玻璃塔林**（`src/architecture.js`）：重构 `KITS.modern`，将每面墙伸出 2 m 且在黄昏过亮发光的独立玻璃楼梯塔收敛为每栋大型建筑至多 1 处克制的浅进深蓝灰玻璃中庭（`d = 0.92 m`、`emissiveIntensity = 0.14`），显著改善 Grand Tour 医院路沿线建筑一致性。
4. **Lowry Hall 空白无窗方盒**（`src/architecture.js`）：为 `KITS.lowryAuditorium` 补齐古典石灰岩壁柱、水平腰线与上层多格暗色窗，消除 `lowry` 与 `grand` 中心视角的大块空白米色体块感。
5. **Rock M 山坡埋入咖啡桌伞 & 空白黄色方块门柱**（`src/site.js`、`src/props.js`）：将 Memorial Stadium 与 Rock M 北坡范围纳入 `inReservedZone` 禁放区，消除埋入绿色山坡的露天咖啡桌伞；将 Rock M 起跳口两根单色黄方柱升级为黑金条纹底座 + 发光菱形信标顶冠的起跳门柱。
6. **Francis Quad 铁链矮栏跨缝直连与引道长斜线**（`src/props.js`、`src/world.js`、`src/track.js`）：`buildChainFence` 改为按连续有效边分段生成且自动避让主赛道、Tiger Walk 引道与石柱台基，不再跨缺口直连拉线；引道末端合龙阈值由 `14 m` 收紧至 `6.5 m`。
7. **重叠建筑屋顶共面 Z-fighting**（`src/architecture.js`）：为存在局部轮廓重叠的建筑赋予差异化真实标高（`Agriculture Science` 12.8 m / `Agriculture Laboratory` 10.2 m / `Anheuser-Busch` 13.8 m；`Journalism Tower` 18.6 m / `Walter Williams Hall` 13.2 m），消除屋顶共面闪烁。
8. **树木与看台贴墙退距**（`src/world.js`、`src/brand.js`）：增大 Francis Quad 树列与看台相对赛道边缘的退距（看台 `edge + 4.8 m`），防止树干或看台背板压入赛道挡板。

### 回归验收
- 6 赛道重跑复拍 59 张截图并逐一对比确认全部修复点达标，控制台 0 错误。
- `npm run test:i18n`：PASS（8 语言 · 174 键 + 6 赛道）
- `npm run test:corridor -- all`：6/6 PASS（0 阻挡）
- `npm run test:drive -- all`：6/6 PASS（圈速与 v0.6.6 完全一致，零手感变动）
- `npm run test:walls -- all 3`：6/6 PASS（0 穿墙、0 卡死）
- `node tools/playthrough.cjs`：desktop PASS · phone PASS

---

## v0.6.6 动画表现、开场镜头与校园视觉升级

> 基线：v0.6.5（commit `5f3c5fa`）。目标：在完全保留既有物理手感、碰撞体、检查点、赛道宽度、AI 平衡、6 条赛道、8 国语言与移动端适配的前提下，系统性提升开场镜头仪式感、赛车/老虎车手动态、漂移氮气视觉反馈与校园场景生命力。

### 一、六赛道专属开场镜头（`src/game/intro.js`、`src/main.js`、`src/hud.js`、`src/game/presenter.js`、`src/game/keyboard.js`）
- 为 6 条赛道各自定制 2.5–3.0 s 的 C2 `smootherstep` 缓入缓出校园开场运镜，终点与追车视角（`car.syncCamera()`）零跳变衔接：
  - **健身中心练习场（`rec`，2.5 s）**：从 MizzouRec 石灰岩山墙与绿色屋顶沿 Rollins St 红砖赛道平缓掠向起跑线。
  - **弗朗西斯草坪环线（`quad`，3.0 s · 标志性镜头）**：从 Jesse Hall 白色穹顶与北柱廊低空起飞，贴近六根 Ionic 石柱群滑过 Francis Quad 草坪，平稳绕至玩家卡丁车后方。
  - **洛瑞步行街（`lowry`，2.7 s）**：串联 Memorial Union 哥特钟楼拱门、Lowry Mall 红砖步行轴与 Ellis Library 古典立面，滑入 Speakers Circle 起点。
  - **纪念体育场（`stadium`，2.8 s）**：自北端 Rock M 白色石坡上空俯瞰 Faurot Field、中场虎头与金色记分牌，经东侧碗口安全滑降至南端区发车格。
  - **哥伦比亚市区夜赛（`downtown`，2.7 s）**：沿灯火通明的第八街亮窗、霓虹商铺与金色路线回拉至起跑线车灯后方。
  - **全校大奖赛（`grand`，3.0 s）**：黄昏高空校园全景俯瞰全校地标，流畅俯冲落至石柱群大奖赛发车点。
- **跳过、重赛与公平性**：支持 `Space`/`Enter`/`Escape`、右下角跳过按钮及点击/轻触画布平滑 0.22 s 跳过；重复比赛缩短至 0.65 s；开场期间暂停 60 Hz 物理步进，倒计时保持 `3`、比赛计时保持 `0`、AI 与玩家均静止不可抢跑，开场结束才进入 `3-2-1-GO`；允许玩家在开场尾声预按加速键平滑起跑。

### 二、赛车与老虎车手动画升级（`src/car.js`、`src/style.js`）
- **四轮转向与滚动同步**：四轮拆分为外层转向枢轴与内层滚动轮毂，新增金色轮毂交叉黑辐条；前轮随实际转向角旋转，四轮滚动角速度与真实车速同步（漂移/氮气时后轮含轻微打滑加速感）。
- **车身动态姿态与碰撞反馈**：帧率无关指数插值实现加速抬头、刹车点头、过弯向外侧倾、漂移分级摆尾张力与防穿地高度补偿；撞墙/对撞触发短促阻尼车身震动并在 0.28 s 内快速复位，同步修复航向角跨 `±π` 插值回绕隐患。
- **老虎车手骨架动画**：保留既有老虎角色造型，拆分髋部 `driverRig`（内部静态零件合并控制 draw call）与左右肩部 `armRigs`，实现身体重心随转弯/漂移/加速/刹车/碰撞平滑倾仰、双臂跟随方向盘转动、头部看向弯心、围巾与虎尾随速摆动。
- **接地阴影**：新增缓存径向渐变贴片 `contactShadowTexture()`，挂接于车底并随 Rock M 腾空高度自然扩散淡化，保证低画质关闭实时阴影时车辆依然扎实贴地。

### 三、漂移、氮气、草地与校园环境动态（`src/fx.js`、`src/props.js`、`src/track.js`、`src/brand.js`、`src/world.js`、`src/game/attract.js`）
- **分层驾驶反馈（维持 3 draw calls、零每帧对象分配）**：漂移火花随 0→1→2→3 档逐步增强尺寸与外轮甩射速度并配合适量胎烟；氮气升级为双层尾焰（内白芯+外金/蓝焰）+ 双排气管粒子 + 平滑 FOV 扩展/拉远，仅加速与超速时出现速度线且普通行驶不残留；新增草地/越野泥草飞溅粒子与撞墙橙金火花+边缘微闪，各类反馈清晰可辨。
- **GPU 风动（0 新增 draw calls）**：通过共享 Uniform 着色器 `applyWindSway()` 为近处树冠（≤92 m）、路灯横幅（≤82 m）与合并后的检查点三角旗（≤86 m）添加柔和风动，远处自动静态化。
- **异步欢呼看台**：为每位观众赋予独立跳动振幅、摇摆相位、欢呼浪涌与助威球方向，消除齐步同步；低画质下关闭矩阵上传。
- **动态喷泉水面**：为 `TigerPlazaFountain`（泳池波纹 + `OLD MISSOURI` 瀑布水幕）及 `LowryMallSculptures` 水流带添加轻量 UV 滚动，仅存在喷泉的赛道激活，不增加多余贴图。

### 四、画质分级与「减少动态效果」（`src/settings.js`、`src/game/stage.js`、`index.html`、`src/style.css`、`src/i18n/*.js`）
- 扩展画质配置 `ambientAnim` / `windAmp` / `fountainAnim` / `crowdRate` / `particleScale`：低画质关闭远处环境动画、风动、喷泉滚动与看台上传并削减粒子，保留车轮转向滚动、漂移火花、氮气尾焰与接地接触阴影；高画质启用完整效果。
- 新增「减少动态效果（Reduced Motion）」设置开关（默认响应系统 `prefers-reduced-motion`，覆盖全部 8 种语言，共 174 键通过 `test:i18n`），大幅抑制镜头摇晃、限制 FOV 增幅 ≤ 2°、弱化速度线与闪光并缩短开场镜头。

### 五、回归验收与性能对比
测试环境：无头 Chromium（ANGLE SwiftShader 软件渲染，1280×720，**不代表真机 GPU 帧率**）。

- `npm run test:i18n`：**PASS**（8 语言 · 174 键 + 6 赛道）
- `npm run test:corridor -- all`：**6/6 PASS**（全部 0 阻挡）
- `npm run test:drive -- all`：**6/6 PASS**（圈速与 v0.6.5 完全一致，物理手感零回归）
- `npm run test:walls -- all 5`：**6/6 PASS**（60 Hz / 20 Hz 下 0 穿墙、0 卡死）
- `npm run test:ai`（6 赛道 Normal × 4 局抽检）：**24 局 0 DNF、0 卡死重生**，普通玩家综合胜率 42%（与原校准一致）
- `node tools/playthrough.cjs`：**desktop PASS · phone PASS**
- 6 赛道全流程（开场/跳过/发车/转向滚轮/车手姿态/漂移/氮气与消退/R复位/暂停恢复/缩短重赛/完赛）：**6/6 PASS**
- 12 次连续切换赛道贴图泄漏检查：**PASS**（首轮 vs 次轮最大差值仅 1 张，符合 ±2 标准）
- 移动端横屏（iPhone SE 667×375、iPhone 13 844×390、Android 740×360）HUD 与开场条防重叠与边界检查：**3/3 PASS**，0 控制台错误
- 建筑回归检查：MizzouRec / Brewer Field House 绿屋顶与山墙接缝完好，无穿模与悬空。

| 画质 | 赛道 | v0.6.5 DC | v0.6.6 DC | v0.6.5 帧时(ms)* | v0.6.6 帧时(ms)* | v0.6.5 Tex | v0.6.6 Tex |
|---|---|---|---|---|---|---|---|
| high | rec | 274 | 276 (+2) | 135.4 | 130.5 | 33 | 36 |
| high | quad | 369 | 374 (+5) | 168.0 | 170.1 | 38 | 40 |
| high | lowry | 313 | 317 (+4) | 159.0 | 170.1 | 35 | 40 |
| high | stadium | 297 | 300 (+3) | 163.2 | 182.6 | 31 | 42 |
| high | downtown | 373 | 376 (+3) | 335.4 | 344.4 | 46 | 47 |
| high | grand | 485 | 484 (-1) | 277.1 | 287.5 | 49 | 52 |
| low | rec | 306 | 302 (-4) | 59.0 | 59.7 | 32 | 35 |
| low | quad | 372 | 375 (+3) | 77.1 | 77.8 | 37 | 39 |
| low | lowry | 318 | 319 (+1) | 72.9 | 74.3 | 33 | 39 |
| low | stadium | 305 | 254 (-51) | 75.0 | 82.6 | 30 | 41 |
| low | downtown | 374 | 376 (+2) | 149.3 | 162.5 | 44 | 45 |
| low | grand | 484 | 484 (0) | 131.2 | 139.6 | 48 | 51 |

> \* 注：以上帧时来自无头 Chromium SwiftShader CPU 软件光栅化，仅作前后相对回归参考，不代表真机 GPU 实际 FPS。

---

## v0.5.1 手机性能、真机兼容与部署包

> 基线：v0.5。目标：在没有真机的情况下，先把手机上最可能出问题的三件事做掉：帧率、系统行为、部署方式。

### 一、性能（`src/merge.js`、`src/perf.js`）
- **静态网格合并**：赛道、校园、Mizzou 布置、赛车车身里不会动的零件，在场景建好后、第一帧渲染前，按“材质 + 阴影设置 + 140 m 地图格”合并成一个网格。按地图格分组是为了保留视锥裁剪。会动的物体（信标、引道、虎爪印、礼花、观众、车轮、尾焰）用 `userData.noMerge` 排除，所有 InstancedMesh 本来就不动。
- 渲染调用（1280×720，比赛开始 1.5 s，含阴影）：

| 赛道 | v0.5 | v0.5.1 |
|---|---|---|
| rec | 174 | 96 |
| quad | 252 | 107 |
| lowry | 322 | 117 |
| stadium | 203 | 92 |
| downtown | 293 | 132 |
| grand | 376 | 185 |

- **动态分辨率**（仅“画质：自动”）：每 1.5 s 统计一次帧时间；低于约 48 FPS 就把像素比降 15 %（最低到预设的 60 %），连续 3 个窗口稳定在 57 FPS 以上再升 10 %。手动选高 / 中 / 低时不改动。自动化测试（`navigator.webdriver`）时关闭，保证截图和验收结果可重复。

### 二、手机真机行为（`src/main.js`、`src/audio.js`、`index.html`、`src/style.css`）
- 切到后台 / 锁屏：音频整体挂起（安卓 Chrome 默认会在后台继续播放），回来时恢复；iOS 来电后的 `interrupted` 状态在下一次触摸时恢复。
- 音频解锁同时监听 pointerdown / touchstart / touchend / click / keydown（兼容老版 iOS）。
- 安卓 Chrome：点选赛道时自动全屏并锁定横屏。iPhone Safari 没有网页全屏，改用“添加到主屏幕”：新增 `manifest.webmanifest`（全屏、横屏）和 `brand/icon-192.png`、`icon-512.png`、`apple-touch-icon.png`（金色虎爪）。
- iOS 双指缩放屏蔽（`gesturestart`）。
- WebGL 上下文丢失（手机内存紧张时会发生）：暂停比赛并提示，GPU 恢复后自动重新加载；提示文案 8 种语言（`ui.gfxReset`）。
- 小屏适配：高度 ≤ 420 px 时小地图缩小；高度 ≤ 340 px（iPhone SE 一代、小屏安卓）时按钮、速度表、计时面板整体缩小。iPhone SE / iPhone 13 / Galaxy S9+ 横屏、按钮 L 档逐一检测，按钮与 HUD 零重叠。
- 横幅文字 `text-wrap: balance`，中文长提示不再单字成行。

### 三、部署（`vite.config.js`、`tools/build_single.mjs`）
- 所有资源改为相对路径（`base: './'`），放在网站根目录、子目录、或直接双击打开都能用。
- `npm run build:deploy` 生成 `deploy/tiger-rush/`，格式与之前的部署包一致：`index.html`（游戏全部内联：JS、CSS、字体、地图数据，约 1.7 MB）+ `source/`；旁边附 `manifest.webmanifest`、`brand/`、`audio/`（可选，放官方 Logo / 音乐的槽位）。
- 已验证：本地双击打开、只上传一个 `index.html`、放在子目录 `/tr/` 下三种方式，iPhone 13 横屏完整流程（封面 → 选赛道 → 比赛）无页面错误。控制台只有 3 条 404：官方 Logo 和两首音乐槽位还空着，属预期。

### 四、验收
最终代码，无头 Chromium（SwiftShader，约 20 FPS，不代表真机）：

| 赛道 | 自动驾驶 | 总时间 | 出界 | 逆行 | 控制台错误 | 走廊扫描 |
|---|---|---|---|---|---|---|
| rec | PASS | 65.25 s | 0 % | 0 s | 0 | PASS（0 阻挡） |
| quad | PASS | 93.45 s | 0 % | 0 s | 0 | PASS（0 阻挡） |
| lowry | PASS | 114.45 s | 0 % | 0 s | 0 | PASS（0 阻挡） |
| stadium | PASS | 118.65 s | 0 % | 0 s | 0 | PASS（0 阻挡） |
| downtown | PASS | 143.35 s | 0 % | 0 s | 0 | PASS（0 阻挡） |
| grand | PASS | 85.05 s | 0 % | 0 s | 0 | PASS（0 阻挡） |

圈速与 v0.5 相差 ≤ 0.7 s（合并网格不改变物理与碰撞）。`npm run test:i18n` PASS（156 键）。合并前后 quad / lowry / grand 截图逐一对比，画面一致。

**仍需真机确认**：实际帧率与动态分辨率的降档点、iOS 音频解锁、安卓全屏与横屏锁定、“添加到主屏幕”后的启动效果。

---

## v0.5 产品化：Mizzou 身份、玩法说明、多语言、音效、多端适配

> 基线：v0.4。依据试玩反馈：封面不知道玩什么、看不出 Mizzou、没有规则说明、中英混排、没有音效。已获官方授权。

### 一、封面与流程（`index.html`、`src/ui.js`、`src/main.js`、`src/style.css`）
- 新封面：MIZZOU 字标（官方 Logo 槽位 `public/brand/mizzou-logo.png`）+ TIGER RUSH 游戏标题 + 一句话说明玩法；背景是校园实时飞越镜头（小车沿 Quad Loop 自动行驶，三组机位轮换：Quad 环绕、侧面跟拍、从石柱群推向 Jesse Hall）。
- 按钮：开始 / 玩法说明 / 设置；右下角轮播 6 条 Mizzou 校园小知识（1839 建校、石柱群、Tiger Walk、1911 首届返校节、1927 Rock M、M-I-Z / Z-O-U 口号）。
- 流程：加载 → 封面 → 选赛道（可返回）→ 比赛；比赛中可暂停（继续 / 重开 / 玩法 / 设置 / 换赛道 / 回封面），失焦与切后台自动暂停。
- 选赛道卡片：赛道标签、所在校区、时段标签（午后 / 秋日 / 黄昏 / 夜晚）、简介、圈数或单程、最佳成绩。

### 二、玩法说明（四页，可在封面和暂停中打开）
1. 目标：计时赛，跟着旋转的金色信标按顺序通过检查点；环形赛 2–3 圈，Grand Tour 从石柱群单程跑到 Faurot Field；最佳成绩存在本机。
2. 操作：键盘表 + 触屏示意图（手机上只显示触屏页）。
3. 漂移攒氮：三档（蓝 / 橙 / 粉）及对应加速；**提示：不必早松手，压住一个长弯漂移把氮气攒满，到下一段直道一次放完**。首次比赛 GO 后 2 秒也会弹出一次该提示。
4. 校园规则：草地极速减半、撞楼会停；R / ↺ 复位与逆行提示；Quad 和 Downtown 第一圈的引道；Stadium 与 Grand Tour 的 Rock M 飞跃。

### 三、多语言（`src/i18n/`、`tools/i18n_check.mjs`）
- 8 种语言：English（默认）、简体中文、繁體中文、Español、Français、Deutsch、日本語、한국어；右上角语言菜单 + 设置页下拉。
- 所有界面、HUD、横幅、完赛面板、赛道名 / 简介 / 检查点名都走 `t()`，同屏不再中英混排；切换语言即时生效（含比赛中的 HUD）。
- `npm run test:i18n`：155 个键 × 8 种语言 + 6 条赛道检查点数量校验，PASS。

### 四、音效（`src/audio.js`，全部实时合成）
- 引擎（随速度与油门变化）、漂移轮胎声、氮气、草地颠簸、风声五个持续层。
- 事件音：倒计时、GO、检查点、圈数、最后一圈（铜管 + M-I-Z / Z-O-U 呼喊）、完赛号角 + 观众、刷新纪录、漂移升档、漂移释放加速、氮气点火、起跳 / 落地、撞墙（按撞击力度）、复位、逆行、按钮点击。
- 原创行进鼓乐风格音乐（菜单带旋律、比赛精简、暂停压低）；按时段的环境声。
- 设置：总音量 / 音乐 / 音效 / 环境四条滑杆 + 静音；正版音乐槽位 `public/audio/menu-theme.mp3`、`race-theme.mp3`。

### 五、赛道里的 Mizzou（`src/brand.js`、`src/car.js`、`src/world.js`）
- 路灯旗（M / 虎爪 / 竖排 MIZZOU / 黑金条纹）、直道广告牌（MIZZOU、M-I-Z! Z-O-U!、GO TIGERS）、起终点拱门横幅与黑金气球柱、路面喷涂 MIZZOU。
- 起终点及两个检查点的小看台，黑金白三色观众，靠近时挥手；铜虎雕像；第一圈引道金色虎爪印；完赛礼花。
- 赛车：虎纹车头与侧箱、尾翼 MIZZOU 字样、车手头盔虎耳。
- 所有布置经走廊、建筑、引道距离校验；看台和雕像有碰撞（`world.addBoxCollider`）。
- Memorial Stadium 南端：原来一整块 74×18 m 灰色水泥盒子正对 Stadium Run 起点，改为 5 级阶梯看台（金黑座椅栏）+ 黑底金字 “MIZZOU · FAUROT FIELD · M-I-Z Z-O-U” 围板，记分牌移到顶层后排并提高贴图分辨率；占地范围不变。

### 六、电脑与手机适配（`src/touch.js`、`src/settings.js`、`src/style.css`）
- 触屏：多点触控，左右转向可滑动切换；油门 / 刹车 / 漂移 / 氮气（圆环显示存量）；默认自动油门；按钮 S / M / L 三档。
- 横屏游玩，竖屏显示旋转提示；安全区（刘海屏）适配；矮屏（≤ 560 px 高）紧凑布局。
- 画质：自动 / 高 / 中 / 低（像素比、阴影、抗锯齿），即时生效。
- 已截图验证：1280×720 桌面；iPhone 13、Pixel 7 横屏（英 / 简中 / 日）；竖屏（韩）。

### 七、验收
无头 Chromium（SwiftShader 软件渲染，约 20 FPS，帧率不代表真机）：

| 赛道 | 自动驾驶 | 总时间 | 出界 | 逆行 | 控制台错误 | 走廊扫描 |
|---|---|---|---|---|---|---|
| rec | PASS | 65.10 s（22.20 / 21.55 / 21.35） | 0 % | 0 s | 0 | PASS（0 阻挡） |
| quad | PASS | 93.85 s（33.80 / 29.95 / 30.10，第一圈含引道） | 0 % | 0 s | 0 | PASS（0 阻挡） |
| lowry | PASS | 114.35 s | 0 % | 0 s | 0 | PASS（0 阻挡） |
| stadium | PASS | 118.30 s | 0.2 % | 0 s | 0 | PASS（0 阻挡） |
| downtown | PASS | 142.90 s | 0 % | 0 s | 0 | PASS（0 阻挡） |
| grand | PASS | 85.05 s（单程 8 个检查点） | 0.1 % | 0 s | 0 | PASS（0 阻挡） |

其它：`npm run test:i18n` PASS；`vite build` 通过，生产包预览（德语）封面正常、无页面错误；桌面 1280×720 与 iPhone 13 / Pixel 7 横屏（英 / 简中 / 日 / 法）全流程截图无页面错误。

---

## v0.4 修复轮与验收记录

> 基线：v0.3（6 赛道可玩版）及 `REVIEW_v0.3.md` 审核清单
> 目标：根治建筑穿路与走廊穿模、重构 Memorial Union 哥特拱门与 Rock M 飞跃、优化地标观感并消除切换赛道时的 GPU 贴图泄漏。

### 一、修复内容（P0 / P1 / P2）

#### P0：必须修
1. **通用赛道走廊多边形挖空与无墙校验（`src/world.js`、`src/track.js`、`src/props.js`、`tools/corridor_scan.cjs`、`package.json`）**
   - 接入 `polygon-clipping` 多边形布尔减法：对所有与赛道走廊重叠的建筑底面多边形，先按逐帧实际宽度（`半宽 + 路缘 + 0.5 m`，弯道加宽处自动取加宽后宽度）挖掉赛道走廊，再拉伸生成建筑并**恢复剩余体块的正常碰撞**（移除了 `A.P. Green Chapel` 的跳过特例，彻底修复 `(404, 552)` 与 `(425, 528)` 穿墙）。
   - 在 `src/track.js` 新增通用 `isBoxClearOfCorridor()` 走廊碰撞检测接口；所有地标道具（体育场东西看台、灯塔、记分牌、天桥桥墩、拱门墩、警示牌）均依据建筑数据或赛道帧推导位置并逐一校验，杜绝越界侵占路面（彻底修复体育场东侧 `(-166, -559)` 看台压路）。
   - 仅保留离地 `≥ 5 m` 的架空结构跨过路面（MU 尖拱顶 `9.2 m`、CH-HSMB 天桥底面 `7.2 m`）。
   - 将 `tools/corridor_scan.cjs` 纳入项目 `tools/` 目录，并在 `package.json` 新增脚本 `"test:corridor": "node tools/corridor_scan.cjs"`。
2. **MU 弯道防撞墙数据化生成 & 消除 X 形交叉路缘（`src/track.js`、`src/props.js`）**
   - 删除 `src/props.js` 中写死的 `barrierPts` 数组；在 `src/track.js` 的 `applyCornerTreatments()` / `buildTrackBarriers()` 中由 `track.frames` 曲率自动识别校园砖路急弯，沿弯道内侧偏移生成白金矮墙防撞栏。
   - 在 `src/track.js` 的 `curb()` 中加入全帧走廊距离检测与二维线段自相交裁切（`segmentsIntersect2D`），彻底消除急弯处路缘折返形成的 X 形横跨路面现象。
3. **Memorial Union 哥特式钟楼拱门重塑（`src/props.js`）**
   - 依据建筑数据与赛道帧自动对齐，使用 `ExtrudeGeometry` 打造带尖拱门洞的哥特石拱通道（门洞净宽 `13.8 m`，双侧石墙完全位于走廊外，拱顶净高 `9.2 m ≥ 6 m`），门洞口配白石拱券线脚，上方接方形钟楼塔身、哥特柳叶窗、四面圆钟、城垛女儿墙与四角尖顶，删除原有脱离路面的绿色尖顶模型。
4. **最佳成绩向下截断一致化（`src/hud.js`）**
   - `saveBestRecord()` 改为向下截断至毫秒（`Math.floor(timeSec * 1000) / 1000`），`formatTime()` 同步按百分秒向下截断，确保 `localStorage` 存储值与 HUD/菜单显示值完全一致。

#### P1：观感打磨
5. **Rock M 南向草坡飞跃（`public/data/tracks.json`、`src/props.js`、`src/track.js`、`src/car.js`）**
   - 在 Faurot Field 北端新建约 `8.5 m` 高、朝南面向球场的草坡，坡面平铺巨型白色石块正立大写 **"M"**（从球场与看台方向清晰可读）；赛道从坡顶中槽冲下进场，地面绘制白色起跳导引箭头，保留 `grand` 入场弯前减速警示牌。
   - 在 `public/data/tracks.json` 仅新增 `jumps` 字段：`stadium`（`at_m: 1265, length_m: 48, height_m: 5.5`）与 `grand`（`at_m: 2033, length_m: 48, height_m: 5.5`），原有字段零改动。
   - `src/car.js` 实现纯视觉抛物线腾空（车身 `y` 偏移、抬头/低头俯仰、落地轻微压缩、追尾镜头垂直跟随、腾空期间锁定转向，2D 平面物理与手感常量零改动）。
6. **Ellis Library 门廊与高拱窗细化（`src/props.js`）**
   - 6 根古典立柱与檐部、三角山花改用 `PALETTE.whiteTrim`，与石灰岩主墙形成清晰色差；按精确高度计算使檐部与山花底面严密压在柱头上（零缝隙）；高拱窗加装白色窗框、拱券眉饰、双竖向窗棂与横向格条。
7. **Downtown 复古酒店夜间表现（`src/props.js`）**
   - 酒店塔楼改用与周边建筑一致的 `wallMaterial('red_brick', isNight)` 亮窗贴图（配合世界坐标 UV，杜绝拉伸）；楼顶女儿墙前沿加装暖橙霓虹 `"GRAND HOTEL"` 招牌，东立面贴墙加装青色竖向霓虹灯箱。

#### P2：小问题修复
8. **修复切换赛道贴图泄漏（`src/style.js`、`src/track.js`、`src/props.js`、`src/main.js`）**
   - 将 `leadInTexture` 与 `lampPoolTexture` 纳入 `src/style.js` 纹理缓存，`atmos.dispose()` 补充释放太阳阴影贴图（`sun.shadow.map` / `mapPass`），卸载赛道时统一释放场景材质/贴图并调用 `clearCachedResources()`。
9. **菜单卡片标题字体修复（`src/style.css`）**
   - 为 `<button>` 补充 `font-family: inherit`，并在 `.card-name` 显式指定 `'Saira Condensed'` 优先字体栈，确保菜单卡片英文标题正确渲染为 Saira Condensed。
10. **版本号升级**：`package.json` 版本号更新为 `0.4.0`。

---

### 二、v0.4 验收证据

#### 1. 走廊扫描验收（`node tools/corridor_scan.cjs all http://localhost:5173/`）
退出码：`0`（6/6 全部 `PASS`，阻塞采样数均为 `0`）：
```text
rec       PASS  blocked samples: 0
quad      PASS  blocked samples: 0
lowry     PASS  blocked samples: 0
stadium   PASS  blocked samples: 0
downtown  PASS  blocked samples: 0
grand     PASS  blocked samples: 0
```

#### 2. 6 条赛道自动驾驶验收（`node tools/autodrive.cjs <id> http://localhost:5173/`，未修改刹车逻辑）

| 赛道 | 圈数 | 自动驾驶圈速（s） | 总时间（s） | 最高速（km/h） | 出界占比 | 逆行（s） | 控制台报错 | Draw Calls | 结果 |
|---|---:|---|---:|---:|---:|---:|---:|---:|---|
| `rec` | 3 | 22.20 / 21.45 / 21.35 | 65.00 | 110 | 0.0% | 0 | 0 | 74 | **PASS** |
| `quad` | 3 | 33.75 / 29.85 / 29.90 | 93.50 | 110 | 0.0% | 0 | 0 | 127 | **PASS** |
| `lowry` | 3 | 38.65 / 37.90 / 37.95 | 114.50 | 110 | 0.0% | 0 | 0 | 222 | **PASS** |
| `stadium` | 2 | 59.15 / 59.20 | 118.35 | 110 | 0.0% | 0 | 0 | 108 | **PASS** |
| `downtown` | 3 | 51.45 / 46.25 / 45.90 | 143.60 | 110 | 0.0% | 0 | 0 | 167 | **PASS** |
| `grand` | 1 | 85.25 | 85.25 | 110 | 1.5% | 0 | 0 | 231 | **PASS** |

#### 3. 最佳成绩截断验证（`85.0996 s`）
- `saveBestRecord('grand', 85.0996)` 写入 `localStorage`：`85.099`
- `formatTime(85.0996)` 显示：`01:25.09`
- `formatTime(85.099)` 与刷新页面后菜单卡片显示：`01:25.09`（完全一致）

#### 4. 12 次连续切换赛道贴图泄漏检查（`renderer.info.memory.textures`）
- 首次加载 `quad`：`textures = 12`，`geometries = 104`
- 连续切换 12 次（`rec → lowry → stadium → downtown → grand → quad` 循环两轮）：
  - 第 1–6 次：`rec (9)` → `lowry (11)` → `stadium (11)` → `downtown (17)` → `grand (16)` → `quad (12)`
  - 第 7–12 次：`rec (9)` → `lowry (11)` → `stadium (11)` → `downtown (17)` → `grand (16)` → `quad (12)`
- 第 12 次切回 `quad`：`textures = 12`（**差值 `0`**，满足 ±2 要求），`geometries = 104`（差值 `0`）。

#### 5. Rock M 抛物线腾空与菜单字体检查
- Rock M 飞跃中点检测：`isAirborne = true`，`jumpY = 5.03 m`，腾空期间转向角变化 `headingDeltaWhileAirborne = 0`。
- 菜单 `.card-name` 计算样式：`fontFamily = "Saira Condensed", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif`。

#### 6. 6 张修复点驾驶视角截图（`docs/style-refs/`）
- `docs/style-refs/fix_mu_arch.png`：Lowry 驶入 Memorial Union 哥特尖拱门洞（无穿墙、拱顶净空充足）
- `docs/style-refs/fix_mu_turn.png`：MU 拱门后右急弯（建筑挖空、由赛道生成的白金内侧防撞墙、无 X 形路缘）
- `docs/style-refs/fix_stadium_stand.png`：Stadium 东侧弯道（看台与路缘完全分离、无压路）
- `docs/style-refs/fix_rock_m.png`：Rock M 起跳坡道槽口、金色起跳标柱与 Faurot Field 记分牌
- `docs/style-refs/fix_ellis.png`：Ellis Library 白色门廊柱列、零缝隙三角山花与带白框窗棂的高拱窗
- `docs/style-refs/fix_hotel_night.png`：Downtown 夜间酒店亮窗砖楼、楼顶 `"GRAND HOTEL"` 招牌与东立面青色竖向灯箱

---

## v0.3 开发与验收记录

> 基线：v0.2（Quad Loop 风格定调与数据版）
> 目标：6 条赛道全部可玩、风格统一、通过 Playwright 自动驾驶验收与性能预算检查。

### 一、核心架构与系统改动

### 1. 赛道与比赛逻辑通用化（`src/track.js`、`src/main.js`、`tools/autodrive.cjs`）
- **三种赛道模式全自动驱动（零硬编码赛道坐标特判）**：
  - **带第一圈引道的环形赛**（`quad`、`downtown`）：`game_lead_in` 生成引道条带，按 `lead_merge_gap_m` 自动判定并入方向断开对应侧路缘与护栏；`highlights[0]` 为引道起点（仅第一圈生效），`highlights[1]` 为起终点龙门。
  - **标准环形赛**（`rec`、`lowry`、`stadium`）：从 `game_centerline[0]` 起跑格发车，`highlights[0]` 为起终点龙门，按顺序过完所有检查点回到起终点计一圈。
  - **单程点对点赛**（`grand`，`type: "point_to_point"`）：非闭合曲线与路面、路缘、最近帧查找及逆行检测全面支持开放线段；不计圈，过最后一个检查点冲线完赛。
- **动态文案**：顶部横幅（发车提示、进入主赛道、检查点名）全部由每条赛道的 `highlights[].title` 与 `laps` 驱动，去除写死的 Quad 文案。
- **城市急弯缓冲带**：按局部曲率自动识别柏油路急弯（转弯半径约 9–11 m），弯外侧平滑加宽 **+3.0 m** 并加装红白防护栏与碰撞边界（避开引道汇入区）。
- **验收脚本升级**：`tools/autodrive.cjs` 改为支持非闭合点对点赛道（前瞻索引按 `isClosed` 决定回绕或截断），并增强连续急弯前瞻减速逻辑，维持原有全部 PASS 判定门槛不变。

### 2. 6 赛道选关界面与本地成绩持久化（`index.html`、`src/style.css`、`src/hud.js`）
- 开场展示 6 张黑金记分牌风格赛道卡片（`Saira Condensed` 斜体、4 px 圆角、金色粗顶边），含中文名、片区、时段标签、长度（`game_length_m`）、圈数/单程、难度点、简介、Canvas 实时绘制的赛道缩略图，以及 `localStorage`（`tiger_rush_best_v2`）保存的历史最佳圈速/单程成绩。
- 保留 `?track=<id>` URL 直达参数；完赛界面新增“返回选赛道”按钮，赛中左上角也提供“选赛道”按钮（及 `Esc` 快捷键）；切换赛道时完整释放旧场景几何体与光源。

### 3. 时段与季节氛围变体（`src/style.js`、`src/props.js`、`docs/STYLE.md`）
- `setupAtmosphere(scene, renderer, preset)` 支持 4 套预设：
  - `afternoon`（`rec`、`quad`、`stadium`）：金色午后默认预设（`quad`/`rec` 春季含粉色紫荆）。
  - `autumn_afternoon`（`lowry`）：秋日午后，树冠切换为 `PALETTE.autumnLeaves`（`#C8742C` / `#D9A441` / `#A8432B` / `#6F8A3A`），关闭紫荆。
  - `dusk`（`grand`）：低角度西方夕阳（12°）、蓝橙黄昏天空与雾效、路灯亮起。
  - `night`（`downtown`）：夜空与月光、4×4 夜间立面贴图（约 40% 窗户亮暖黄自发光）、路缘与检查点加 0.3 自发光、车头灯与自拟霓虹招牌（`GRAND HOTEL`）。
- **夜间/黄昏性能优化**：路灯采用 **4 盏动态池化 `PointLight`** 实时跟随玩家周围最近的 4 盏路灯 + 1 个 `InstancedMesh` 地面暖色光晕层，在保证夜间光照氛围的同时大幅降低片元着色开销。
- 所有新增颜色均已登记至 `src/style.js` 的 `PALETTE` 并同步更新 `docs/STYLE.md` §2 调色板表。

### 4. 地标建筑与特殊路段（`src/props.js`、`src/world.js`）
- **教学关 · MizzouRec（`rec`）**：MizzouRec 浅色石灰岩山墙 + 绿色金属坡屋顶 + 北面拱形玻璃入口与雨棚。
- **赛道 1 · Quad Loop（`quad`）**：沿用并保留 Jesse Hall 穹顶与门廊、The Columns 六柱、Quad 链栏与紫荆树。
- **赛道 2 · Lowry Mall（`lowry`）**：
  - **Memorial Union 拱门**：将 `Memorial Union Tower` 与 `A.P. Green Chapel` 移出静态实体碰撞并替换为可穿过的哥特式钟楼拱门与庭院拱肋，内侧急弯加装平滑防撞墙，不改变原有赛道线。
  - **Ellis Library**：北立面高拱窗、三角楣柱廊门廊、石阶与多球形校园路灯。
  - **Speakers Circle**：起跑处的圆形石质广场。
- **赛道 3 · Stadium Run（`stadium`）**：移除体育场看台实体阻挡，重建开放式东西看台、Faurot Field 球场码线与黑金端区、北端白色石块 **Rock M** 山坡与坡顶标柱、南端区大楼与巨型黑金记分牌（虚构赛事文字，无真实赞助商）、4 座高耸球场灯塔。
- **赛道 4 · Downtown Nights（`downtown`）**：
  - 保留 `(125, 1388)` 与 `(302, 1384)` 两处约 9 m 半径直角弯，自动加宽弯外侧 +3 m 并配防护栏。
  - **Boone County Courthouse**：门前经典石柱排与屋顶钟楼穹顶。
  - **Hotel 夜间段**：复古砖楼塔体 + 自拟文字发光招牌（`GRAND HOTEL`）与垂直灯箱。
- **大奖赛 · Grand Tour（`grand`）**：沿途自动加载全部校园地标；`CH-HSMB Skybridge` 改为 7.2 m 架空玻璃天桥（无碰撞，车从桥下穿过）；Rock M 入场 7 m 急弯坡顶前放置红白减速警示牌。
- **远景地标**：保留电厂双烟囱与 Jesse Hall 穹顶，新增校园东侧**白色水塔**。

### 5. P1 性能优化与细节打磨
- **建筑按材质合并**：使用 `BufferGeometryUtils.mergeGeometries` 将建筑屋顶与立面按材质分桶合并，246–256 栋建筑仅占约 9 个 draw call；全部 6 条赛道 draw call 均控制在 **74–230**（远低于 400 预算）。DEV 模式左上角 FPS 旁实时显示 `renderer.info.render.calls`（`DC`）。
- **路缘斜纹**：`curbTexture()` 生成黄黑斜纹路缘，夜间带金色自发光。
- **楼高估算**：缺失 `height_m` 时优先按 `floors × 3.8 m` 估算（覆盖 21 栋建筑），再回退 10 m。
- **碰撞防卡墙**：建筑与护栏碰撞增加温和弹性回弹（1.25× 法向抵消 + 最小推出速度），避免车辆贴墙卡死。

---

## 二、6 条赛道验收结果（Playwright 自动驾驶 + 菜单/截图验证）

全部 6 条赛道均使用 `node tools/autodrive.cjs <id> http://localhost:5173/` 逐一跑完全程，**6/6 全部输出 PASS**：

| 赛道 | 模式 / 时段 | 圈数 | 自动驾驶圈速（s） | 总时间（s） | 最高速（km/h） | 出界占比 | 逆行（s） | 报错 | Draw Calls | 结果 |
|---|---|---:|---|---:|---:|---:|---:|---:|---:|---|
| `rec` | 环形 / 午后 | 3 | 22.15 / 21.50 / 21.45 | 65.10 | 110 | 0.0% | 0 | 0 | 74 | **PASS** |
| `quad` | 环形+引道 / 春日午后 | 3 | 34.15 / 29.75 / 29.85 | 93.75 | 110 | 0.8% | 0 | 0 | 117 | **PASS** |
| `lowry` | 环形 / 秋日午后 | 3 | 38.65 / 38.05 / 38.15 | 114.85 | 110 | 0.0% | 0 | 0 | 167 | **PASS** |
| `stadium` | 环形 / 午后 | 2 | 58.73 / 59.21 | 117.94 | 110 | 0.0% | 0 | 0 | 108 | **PASS** |
| `downtown` | 环形+引道 / 夜间 | 3 | 51.60 / 46.25 / 46.15 | 144.00 | 110 | 0.0% | 0 | 0 | 159 | **PASS** |
| `grand` | 单程 / 黄昏 | 1 | 85.40 | 85.40 | 110 | 1.2% | 0 | 0 | 230 | **PASS** |

**菜单、持久化与截图验收**：
- 选赛道菜单成功渲染全部 6 张卡片，支持进入赛道与返回菜单，刷新页面后 `localStorage` 最佳成绩保持正确，控制台 0 报错。
- 6 张发车视角截图已保存至 `docs/style-refs/track_<id>.png`（`track_rec.png`、`track_quad.png`、`track_lowry.png`、`track_stadium.png`、`track_downtown.png`、`track_grand.png`）。
- 生产构建 `npm run build` 0 报错通过。

---

## 三、剩余已知问题与后续建议

1. **Rock M 坡道为视觉坡面与平地物理**：当前车辆物理为 2D 平面（`y = 0`），Rock M 两侧山坡与白石 M 为 3D 景观表现，尚未加入真正的 3D 高度起伏与腾空抛物线物理（可留待后续物理升级阶段实现）。
2. **校园传统特色机制尚未接入**：如 Lowry 的 Ellis 图书馆静音区、Student Center 定时升降栏杆、Memorial Union 拱门致敬奖励及记分牌实时名次刷新属于下一阶段玩法/道具与 AI 系统范畴。
3. **无头软件渲染帧率说明**：Playwright 无头模式使用 SwiftShader CPU 渲染，帧率约 15–55 FPS（夜间点光场景较重），不代表真实 GPU 性能；已通过建筑材质合并与 4 点光动态池化将全部赛道 draw call 压至 ≤ 230。
