# Tiger Rush：Mizzou 校园赛车游戏设计方案

> 本项目内的路径：数据在 `public/data/`，照片在 `docs/reference/photos/`，交互布局图在 `docs/layout/track-layout.html`。美术细则以 `docs/STYLE.md` 为准（与本文件冲突时以 STYLE.md 为准）。

> 版本 v0.2 · 2026-12-21 · 工作名暂定
> 状态：概念设计已完成，赛道布局已按真实地理定稿第一版，尚未进入开发。

---

## 1. 一句话定位

一款**街机风格的卡丁车赛车游戏**，赛道设在 University of Missouri（Mizzou）校园和 Columbia 市区的真实街道上。玩家开着卡丁车、高尔夫球车、校园巴士，在 Jesse Hall 穹顶下漂移，钻过 Memorial Union 的钟楼拱门，再从 Rock M 山坡飞进 Faurot Field 冲线。

| 项目 | 决定 |
|---|---|
| 类型 | 街机赛车（漂移、氮气、道具、捷径），不做拟真 |
| 平台 | **暂定网页（Three.js）**，先出可玩原型，之后再决定要不要迁到 Unity 或 Unreal |
| 画风 | **暂定低多边形卡通风**，配色为黑金 |
| 规模 | 6 条赛道（1 个教学关 + 4 条主赛道 + 1 个大奖赛） |
| 模式 | 单人锦标赛、计时赛、本地分屏；在线多人放到后期 |

> 平台和画风还没有最终确认，上面两项都是"暂定"。

---

## 2. 核心玩法

### 2.1 驾驶
- **漂移**：漂移时间越长，攒的氮气越多（三档火花）。
- **氮气加速**：漂移攒满后释放，或者吃道具获得。
- **场地外减速**：草坪、花坛都算场地外，开上去会明显减速。校园草坪本来就"不许踩"，正好契合这个设定。

### 2.2 车辆（占位，数值待定）
| 车辆 | 特点 |
|---|---|
| 卡丁车 | 均衡型 |
| 校园高尔夫球车 | 转向灵活，极速低 |
| 校园巴士 | 车身重，不怕撞，加速慢 |
| 电动滑板车 | 极速高，容易被撞飞 |

### 2.3 道具（第一批）
| 道具 | 效果 |
|---|---|
| Tiger Roar | 震退身边的对手 |
| Gold Rush | 短时间加速 |
| Exam Week | 让领先者的屏幕变模糊几秒 |

### 2.4 校园传统玩法（本作特色）
| 机制 | 来源 | 玩法 |
|---|---|---|
| **Tiger Walk 开局** | 新生入学时穿过 Columns 走向 Jesse Hall | 只在第一圈，起跑后允许横穿 Quad 草坪冲向 Jesse Hall |
| **拱门致敬** | 经过 Memorial Union 拱门时脱帽致敬的传统 | 穿过拱门时自动减速并播放小动画，换来一个奖励（道具或氮气） |
| **图书馆静音区** | Ellis Library | 这一段禁用喇叭和加速类道具，制造节奏变化 |
| **升降栏杆机关** | Hitt St 上的 "Closed Campus Street" 栏杆 | 栏杆定时开合，时机抓准就能抄近路 |
| **记分牌实时名次** | Memorial Stadium 的巨型记分牌 | 场景里的记分牌直接显示名次和圈速 |

---

## 3. 美术规范

### 3.1 三种建筑风格（全部来自照片）
| 风格 | 代表建筑 | 主色 | 用在哪里 |
|---|---|---|---|
| **红砖配白边** | Jesse Hall、Switzler、Pickard、Swallow、Cornell Hall | 砖红 `#A5492F`，白边 `#F2EEE6`，深灰屋顶 `#3A3D44` | 赛道 1（北区老校区） |
| **米白石灰岩** | Ellis Library、Memorial Union、MU Student Center、MizzouRec | 石灰岩 `#D2C4A3`，绿色金属屋顶 `#4E7A6A` | 赛道 2、教学关（中区） |
| **混凝土配黑金** | Memorial Stadium | 混凝土 `#8A877D`，Mizzou 金 `#F1B82D`，黑 `#111111` | 赛道 3（南区） |

### 3.2 全局通用元素
- 红砖铺地（广场和步道）
- **黄色路缘**：每张街景照片里都有，直接用作赛道边界的视觉语言
- 黑色复古路灯（Ellis 前是多球形灯柱）
- 草坪四周的铁链矮栏，在 Quad 赛道里充当护栏
- 成片的大树

### 3.3 远景地标（玩家的"指南针"）
从任何一条赛道都能看见这三样，玩家靠它们判断自己在校园的哪个位置：
1. **Jesse Hall 的白色穹顶**
2. **电厂的两根烟囱**（MU Combined Heat and Power Plant）
3. **白色水塔**

### 3.4 季节和时段变体（照片里都有）
| 变体 | 推荐给哪条赛道 |
|---|---|
| 春天（紫荆花开） | Quad Loop |
| 秋天（红叶） | Lowry Mall、MizzouRec |
| 黄昏 | Grand Tour |
| 夜晚 | Downtown Nights，以及 Stadium 夜场 |

---

## 4. 赛道

完整的中心线坐标、编号桥段坐标都在 `data/tracks.json` 里，交互地图在 `layout/track-layout.html`。

| 赛道 | 形式 | 长度 | 难度 | 片区 | 一句话 |
|---|---|---|---|---|---|
| 教学关 · MizzouRec 练习场 | 3 圈 | 0.70 km | ●○○○ | 石灰岩区 | 绕学生体育中心一圈，学加速、刹车点和漂移 |
| 赛道 1 · Quad Loop | 3 圈 | 1.02 km | ●●○○ | 红砖区 | Columns 发车，绕 Francis Quad 草坪，经 Peace Park 回来 |
| 赛道 2 · Lowry Mall | 3 圈 | 1.24 km | ●●●○ | 石灰岩区 | 图书馆静音区，钻 Memorial Union 拱门，跑 Hitt St |
| 赛道 3 · Stadium Run | 2 圈 | 2.25 km | ●●●○ | 体育场区 | 高速赛道，从 Rock M 山坡飞进 Faurot Field |
| 赛道 4 · Downtown Nights | 3 圈 | 1.57 km | ●●○○ | 市区 | 夜间城市赛，沿 8th St 开到 Courthouse，再从 10th St 绕回来 |
| 大奖赛 · Grand Tour | 单程 | 2.63 km | ●●●● | 全校 | 从 Columns 一路南下，到 Faurot Field 端区冲线 |

预估圈速按街机平均速度 90 km/h 换算（例如 1 km 约 40 秒），以后要按车辆手感调整。

### 4.1 教学关 · MizzouRec 练习场
1. **Rollins St 发车直道**：教学提示从这里开始
2. **Hitt St 直角弯**：教玩家找刹车点
3. **南侧直道**：最长的直线，教放氮气
4. **9th St 步行道**：路面变窄，练贴内线

### 4.2 赛道 1 · Quad Loop
1. **The Columns 发车**：起跑格排在六根石柱前，第一圈允许横穿草坪（Tiger Walk）
2. **Jesse Hall 前横道**：穹顶正下方的急弯，是最上镜的镜头位
3. **东侧红砖直道**：沿 Pickard、Swallow Hall，铁链矮栏当护栏
4. **Columns 环岛**：8th St 尽头的小环岛
5. **Elm St 柏油段**：全圈唯一的柏油路，放氮气的地方
6. **Peace Park 林间弯**：树多弯多，藏捷径和道具
7. **西侧回程**：沿 Switzler、Lafferre Hall 回到 Jesse Hall 前

### 4.3 赛道 2 · Lowry Mall
1. **Speakers Circle 发车**：圆形广场，一出发就是连续弯
2. **Ellis 静音区**：禁用喇叭和加速道具
3. **Memorial Union 拱门**：横过 Hitt St 后钻进钟楼拱门，拱门内的台阶做成小坡
4. **Hitt St 街道段**：有黄色路缘的真实街道，路宽，适合超车
5. **Student Center 升降栏杆**：定时开合（位置待确认）
6. **Rollins St 回头弯**
7. **9th St 步行轴**：穿过 Student Center 旁的小环岛
- **捷径：Kuhlman Court**，草坪上的 X 形小路，从 Hitt St 斜切回 9th St

### 4.4 赛道 3 · Stadium Run
1. **南端区发车**：正对巨型记分牌
2. **Champions Dr 长直道**：经过 Mizzou Arena 北侧，全图极速段
3. **Hearnes 东侧 S 弯**
4. **Stadium Blvd 环岛**：内道外道自选
5. **Rock M 飞跃**：从北端白石 M 山坡冲下，飞进球场
6. **Faurot Field 冲线**：压着码线冲向南端区

### 4.5 赛道 4 · Downtown Nights
1. **Avenue of the Columns**：8th St 是连接 Columns 和法院的轴线
2. **Elm St 路口**：路面从红砖换成柏油
3. **Tiger Hotel 段**：霓虹招牌是夜间的视觉焦点
4. **Broadway 路口**：可以加 AI 车流
5. **Courthouse 弯**：在 Boone County Courthouse 前转进 Walnut St
6. **10th St 回程**：南下长直道
7. **Elm St 回校**

### 4.6 大奖赛 · Grand Tour（点对点）
Columns → Jesse Hall → Lowry Mall → Memorial Union 拱门 → Hitt St 南下（经过 Student Center、MizzouRec）→ Hospital Dr → Stadium Blvd 环岛 → Rock M 飞跃 → 南端区终点。

---

## 5. 地标建模清单

照片在 `reference/photos/`，文件名就是建筑名。

| 地标 | 参考照片 | 必须做出来的特征 |
|---|---|---|
| Jesse Hall | 06, 12, 17, 21 | 红砖立面、白色门廊、**白色鼓座加深色肋拱穹顶** |
| The Columns | 06, 12 | 六根 Ionic 石柱，立在草坪中央 |
| Francis Quad | 06, 12, 21 | 大草坪、外圈步道、铁链矮栏 |
| Jefferson 坐像 | 02 | 坐在石凳上的铜像，红砖地面（位置待确认） |
| Ellis Library | 03, 11, 20 | 石灰岩新古典立面、一排高拱窗、三角楣门廊、前广场和台阶、多球形灯柱 |
| Memorial Union | 05, 16, 18, 19 | 哥特式钟楼、尖顶、拱门通道、大钟，门前街道有斑马线和黄色路缘 |
| MU Student Center 和 Bookstore | 08, 10 | 石灰岩方块体量、深色金属凸窗、"Closed Campus Street" 栏杆、户外遮阳伞桌椅 |
| Cornell Hall | 09, 14 | 红砖加石灰岩横带，石板尖顶塔楼 |
| MizzouRec | 04, 15 | 浅色石灰岩山墙、绿色金属屋顶、拱形玻璃入口、弧形广场 |
| Memorial Stadium | 01, 07, 13 | 南端区大楼和巨型金色记分牌、黑金端区、北端白石 Rock M 山坡、灯塔 |
| 远景地标 | 15 | 电厂烟囱、白色水塔、Jesse Hall 穹顶 |

---

## 6. 技术方案（网页原型）

- **引擎**：Three.js（Vite 项目）
- **坐标系**：`data/` 里的所有数据都是本地米制坐标，x 朝东、y 朝北，原点在经度 -92.33、纬度 38.94。导入 Three.js 时用 `(x, 0, -y)`。
- **灰盒场景**：用 `data/buildings.geojson` 把建筑轮廓按 `height_m` 拉伸；没有高度的建筑默认 10 m。`style` 字段标出了红砖、石灰岩、体育场三类地标，可以直接上对应颜色。
- **地面**：`data/landuse.geojson` 提供草坪和广场，`data/roads_and_paths.geojson` 提供道路和步道。
- **赛道**：用 `tracks.json` 里的 `centerline` 做平滑曲线（Catmull-Rom），再生成路面网格。
  - **路宽按游戏需要放大**，不照搬真实路宽。校园步道实际只有 3 到 5 m，建议做成 10 到 12 m；街道 12 到 14 m。
- **检查点**：放在每条赛道的 `highlights` 坐标上，用来算圈数和名次。
- **手绘段**：Stadium Run 和 Grand Tour 进入 Faurot Field 的那一段（Rock M → 南端区）是直线，不在真实路网上，需要单独做坡道和跳台。

---

## 7. 版权与授权

- "Mizzou" 名称、校徽、吉祥物 Truman the Tiger 都是 University of Missouri 的注册商标。个人或课程项目可以用，**公开发行或商用需要学校授权**，否则换成原创的老虎形象。
- 体育场照片里的赞助商广告（Regions、Centene 等）在游戏里要**换成虚构品牌**。
- `reference/photos/` 里的照片**只作建模参考**，不能直接用作游戏贴图。
- 地图数据：© OpenStreetMap contributors，ODbL 协议，经 Overture Maps（2026-12-16 版）提取。用到游戏里时，要在致谢中保留这一条署名。

---

## 8. 待确认事项

1. **平台和画风**：网页还是 PC，卡通还是写实？
2. **Jefferson 坐像的位置**：开放地图里没有这座雕像。
3. **Student Center 升降栏杆的位置**：目前暂时放在 Hitt St 段。
4. **Ellis Library 的正门朝向**：决定"静音区"放在 Lowry Mall 一侧，还是南边广场一侧。
5. **Rock M 山坡的坡度和体育场北端入口**：还缺北端看台的照片。
6. **赛道方向**：要不要做反向版本？做的话赛道数翻倍。

---

## 9. 开发路线

| 阶段 | 内容 | 完成标准 |
|---|---|---|
| M1 灰盒 | 用真实数据搭出 Quad Loop 的灰盒场景和赛道 | 能开完 3 圈，有计时 |
| M2 手感 | 漂移、氮气、碰撞、追尾镜头 | 跑起来手感顺 |
| M3 全赛道 | 其余 5 条赛道，加入 AI 对手和道具 | 锦标赛能完整跑通 |
| M4 美术 | 地标精模、材质、季节和昼夜变体 | 截图能认出是 Mizzou |
