你是这个项目的主程序。项目是 **Tiger Rush**：以密苏里大学（Mizzou）真实校园为地图的网页街机赛车游戏，技术栈 Vite + Three.js 0.170，纯程序化美术（不用外部模型、不用照片贴图）。

这个压缩包是在你上一版 Quad Loop 原型基础上**审核并修改过的版本**。请在它的基础上继续开发，**不要推倒重写，不要回退到旧版代码**。

## 第一步：先读这些文件，再动手

1. `docs/REVIEW.md`：上一版的问题清单、改了什么、验证数据。
2. `docs/STYLE.md`：**美术与手感规范，所有视觉决定以它为准**（调色板、建筑立面、赛道、道具、车、HUD、时段变体、性能预算）。
3. `docs/style-refs/*.png`：定调截图，新做的东西要和它们放在一起不违和。
4. `docs/DESIGN.md`：游戏设计（6 条赛道、编号桥段、地标清单）。
5. 代码：`src/style.js`（调色板、材质、天空灯光，**唯一的颜色来源**）、`src/props.js`（树、路灯、链栏、Columns、Jesse 穹顶、烟囱）、`src/track.js`（数据驱动的赛道）、`src/world.js`（校园场景）、`src/car.js`、`src/hud.js`、`src/main.js`。
6. 数据：`public/data/tracks.json`。每条赛道新增了这些字段，**一律优先使用**：
   - `game_centerline`：已平滑、已避开建筑的游戏中心线，3 m 一个点，第一个点就是起终点。
   - `surface_labels`：和 `game_centerline` 逐点对应，取值 `brick` / `asphalt` / `turf`。
   - `highlights[].game_pos`：检查点吸附到游戏中心线上的位置。
   - `game_length_m`、`season`。
   - `game_lead_in`（quad、downtown 有）：第一圈的引道，终点切向并入主线；`lead_merge_gap_m` 是并入处断开路缘的长度。

运行：`npm install && npm run dev`；验收脚本：`npx playwright install chromium`，然后 `node tools/autodrive.cjs <trackId> http://localhost:5173/`。

## 本轮目标：6 条赛道全部可玩，风格统一

### P0：必须完成

1. **赛道通用化。** 现在的比赛逻辑默认"有 Tiger Walk 引道、检查点 0 是发车点"，只适用于 Quad。改成通用的：
   - 有 `game_lead_in` 的赛道（quad、downtown）：沿用现在的逻辑，`highlights[0]` 是引道起点（只在第一圈有效），`highlights[1]` 是起终点。已经通过验收脚本。
   - 没有引道的环形赛道（rec、lowry、stadium）：在 `game_centerline[0]` 的起跑格发车，`highlights[0]` 就是起终点龙门，按顺序过完所有检查点、回到起终点算一圈。
   - `grand` 是单程点对点（`type: "point_to_point"`）：不闭合，不算圈，过最后一个检查点就冲线；路缘、路面网格、最近帧查找、逆行判断都要支持非闭合线。
   - 圈数用每条赛道自己的 `laps`。
   - `main.js` 里的横幅文字（"TIGER WALK"、"Jesse Hall"）目前写死为 Quad 的，改为从 `highlights[].title` 取。
   - `track.js` 里不能出现任何针对某条赛道的坐标特判，问题一律通过改数据解决。
2. **选赛道界面。** 开场显示 6 张赛道卡片：名称、长度（用 `game_length_m`）、难度点、片区、一句话简介、缩略小地图。风格按 STYLE.md §7（黑金记分牌：Saira Condensed 斜体、4 px 圆角、金色粗边）。选中后加载对应赛道（保留 `?track=<id>` 直达，方便测试）；完赛界面加"返回选赛道"按钮；记住每条赛道的最佳圈速（localStorage）。
3. **已知的数据难点：**
   - **lowry**：在 (429, 539) 附近（Memorial Union / A.P. Green Chapel），游戏线有约 30 个点穿过建筑、最小半径 3.8 m。这里是设计里的"**Memorial Union 拱门**"：把 MU 两翼之间做成一个可以穿过的拱门通道（拱门模型 + 去掉这段的建筑碰撞），弯道内侧加防撞墙。不要把赛道改到别处。
   - **downtown**：(125, 1388) 和 (302, 1384) 是两个约 9 m 半径的城市直角弯，保留直角弯，但要在弯外侧加缓冲区（路面加宽 3 m，外侧做防护栏）。原路线在 8th St 上是往返重叠的，已经改成：第一圈从 The Columns 沿 8th St 北上（`game_lead_in`），在 Elm St 路口并入环线；起终点在 8th St / Elm St 路口北侧。
   - **stadium**：游戏线没有穿楼和急弯（最小半径 16 m）。原路线去 Mizzou Arena 方向和北侧的两段是往返死胡同，已删除，全长 1.52 km（2 圈）。最后一段从北端 Rock M（约 (-275, -300)）沿球场中线冲到南端区（`surface_labels` 为 `turf`）：做成 Rock M 山坡飞跃进场，看台在这段不做碰撞（参考 `world.js` 里的 `NO_COLLIDE`）。
   - **grand**（单程 2.26 km）：开头已经换成和 Quad 一样的曲线 Tiger Walk。其余三处要在场景里处理，不要改路线：
     - (429, 538)：Memorial Union 拱门，同 lowry；
     - (405, -155)：从 CH-HSMB 天桥下面穿过，天桥做成架空模型，不做碰撞；
     - (-275, -302)：Rock M 飞跃进场，入场弯半径约 7 m，在坡顶前放减速提示。
   - 每条赛道做完后用验收脚本确认（见验收标准）。验收脚本 `tools/autodrive.cjs` 目前假设闭合赛道（前瞻点用 `% n` 回绕），做 grand 时要一并改成支持单程。
4. **每条赛道的地标**（按 DESIGN.md §5 和 STYLE.md §3 的规则：在 OSM 体块上加最能认出来的部件，不重建整栋楼，尺寸可夸张 1.2–1.5 倍，写进 `props.js`，颜色只从 `PALETTE` 取）：
   - Rec：MizzouRec 浅色山墙 + 绿色金属屋顶 + 拱形玻璃入口。
   - Lowry：Ellis Library 的高拱窗与三角楣门廊、多球形灯柱；Memorial Union 哥特钟楼、尖顶与拱门通道；Speakers Circle 圆形广场。
   - Stadium：南端区大楼 + 金色大记分牌（不写真实赞助商）；北端白色 Rock M 山坡；灯塔；黑金端区。
   - Downtown：Boone County Courthouse 前的柱子；Tiger Hotel 段的霓虹招牌（文字自拟，不用真实商标）。
   - 远景：白色水塔（电厂双烟囱和 Jesse 穹顶已经有了）。
5. **时段与季节变体。** 按 STYLE.md §10 给 `setupAtmosphere` 加 `preset` 参数：`afternoon`、`autumn_afternoon`、`dusk`、`night`。赛道对应关系：rec = afternoon，quad = afternoon（春季），lowry = autumn_afternoon，stadium = afternoon，downtown = night，grand = dusk。夜间要有窗户灯光贴图、路灯点光（数量上限按 §10），赛道路缘和检查点加自发光。

### P1：P0 全部通过后再做

6. **性能。** 建筑按材质合并成少数几个 Mesh（`BufferGeometryUtils.mergeGeometries`），碰撞仍用原多边形数据；目标是 draw call ≤ 400、集显笔记本 1080p 稳定 60 FPS。在 DEV 模式的 FPS 旁边显示 `renderer.info.render.calls`。
7. **小细节。** 路缘加黑色斜纹；缺高度的建筑按 `num_floors × 3.8 m` 估算；路缘碰撞给一个轻微的反弹，不要让车卡在墙上。

### 不在本轮范围（不要做）

道具系统、AI 对手、联机、手机触屏、音乐音效。等本轮验收后再开。

## 硬性规则

- 颜色只从 `src/style.js` 的 `PALETTE` 取。需要新颜色时，先加进 `PALETTE`，并同步更新 `docs/STYLE.md` 的调色板表。
- 不要使用学校 logo、Truman the Tiger 吉祥物、真实赞助商/商家标志；照片只作造型参考，不能当贴图。
- 小地图下方的署名必须保留：**© OpenStreetMap contributors（ODbL），经 Overture Maps 2026-12-16 版提取**。
- 自己生成的网格，三角形从上方看要逆时针（法线朝 +Y），否则会被背面剔除而看不见。
- 保留 DEV 调试钩子 `window.__tr = { track, car, race, world, camera, scene, input, atmos, renderer }`，验收脚本依赖它。
- 手感基线（最高速 110 km/h、氮气 +31 km/h、草地减半）不要改。如果某条赛道确实需要调整，写进 STYLE.md §8 并说明理由。

## 验收标准（每条都要给出证据）

对 `rec`、`quad`、`lowry`、`stadium`、`downtown`、`grand` 逐一运行 `node tools/autodrive.cjs <id>`，**全部输出 PASS**：
- 跑完全程，控制台 0 错误；
- 最高速 ≤ 145 km/h；
- 出界采样 < 8%（自动驾驶切弯造成的少量出界属正常）；
- 逆行时间 < 0.8 s。

另外：
- 选赛道界面能进入全部 6 条赛道，完赛后能返回菜单，最佳圈速刷新页面后仍然在。
- 每条赛道交一张截图（发车位置的第三人称视角），放在 `docs/style-refs/track_<id>.png`，风格要和现有截图一致。
- 写 `docs/CHANGELOG.md`：每条赛道改了什么、自动驾驶的圈速、剩余已知问题。

完成后把整个项目（不含 `node_modules`）打包给我。
