# 接手指南

写给接手本项目的 AI 和开发者。先读本文，再看 [docs/FEATURES.md](docs/FEATURES.md)（已完成）和 [docs/ROADMAP.md](docs/ROADMAP.md)（待做）。

## 与项目所有者协作
- 用中文交流。对方不是图形技术背景，解释要通俗，少用术语。
- 最看重画面还原度和精致程度。改完视觉内容必须自己截图检查，不能只看编译通过。

## 命令
```bash
npm install
npx vite --port 5178 --strictPort   # 开发
npx tsc --noEmit                    # 类型检查
npm run build                       # 类型检查加打包
npm run map                         # 重新生成 public/map.json
```
线上地址是 `https://modu.aibibi.app`，用 `npm run deploy` 发布，配置在 `wrangler.jsonc`。`aibibi.app` 主域名是另一个网站，不要改动。发布前先征得所有者同意。

车辆和外滩石构件用 Blender 建模：改 `scripts/vehicles/build-*.py` 或 `scripts/bund/build-bund.py`，再运行 `scripts/pack-vehicles.sh [bus|trolley|dingding|scooter|bike|bund|lilong|washing|liner|barge]`，成品在 `public/vehicles`、`public/city`。

重新转换人物需要 Blender：`Blender -b -P scripts/build-people.py -- <Rocketbox 素材目录> data/people`，再运行 `scripts/pack-people.sh` 压缩到 `public/people`。

贴图原件在 `data/tex`，用 `scripts/pack-textures.html` 压缩到 `public/tex`；店铺客人图 `public/tex/folk.webp` 由 `scripts/folk.html` 生成。不要直接改 `public/` 里的压缩版。

开局贴图按 `src/surfaces.ts` 中的顺序打包。在开发服务器打开 `/scripts/pack-textures.html`，执行 `await window.pack('surfaces-v1')`，将返回的数据 URL 解码保存为 `public/tex/surfaces-v1.webp`。改排列或格子大小时更新 `SURFACE_SHEET` 文件名，避免旧缓存错位。

## 结构
| 文件 | 职责 |
| --- | --- |
| `src/main.ts` | 主循环、渲染设置、玩家、车流、行人、警察、任务、HUD、音效、调试接口 |
| `src/city.ts` | 建筑几何、地标、地面层、江面倒影、天空；`buildCity()` 汇总全城 |
| `src/facade.glsl.ts` | 建筑立面和屋顶着色器 |
| `src/light.ts` | 街道光照：路灯图（启动时烘焙）、车灯图（每帧重画）、路灯投影 |
| `src/screen.ts` | 输出到屏幕：锐利放大、按帧率升降精细度 |
| `src/mirror.ts` | 江面和湿地的倒影 |
| `src/helmet.ts` | 骑手头盔 |
| `src/pearl.ts` | 东方明珠、会议中心球体、楼顶大字 |
| `src/river.ts` | 船和尾迹，`buildRiver()` 返回每帧更新函数 |
| `src/street.ts` | 街道设施、信号灯、近远细节切换、可撞飞物件 |
| `src/cars.ts` | 车身形状 `SHAPES`、车漆着色器、车轮 |
| `src/vehicles.ts` | 读取 Blender 模型，`vehiclePart('文件/部件')` 取几何体 |
| `src/stonework.ts` | 外滩老楼的立体窗套、阳台、檐口托架；海关钟楼、浦发穹顶、门廊石柱 |
| `src/kerb.ts` | 路沿石 |
| `src/trolley.ts` | 无轨电车的环线、架空线、线杆、车顶辫子 |
| `src/lilong.ts` | 石库门弄堂"和安里"：把地图里真实的里弄房换成 Blender 模型（`scripts/bund/build-lilong.py`），晾晒衣物和空调外机在 `build-washing.py`（衣服用布料模拟），含晾衣竿、电线、路灯、象棋摊 |
| `src/nanjing.ts` | 南京东路：霓虹招牌、灯串、题字石、铛铛车（店名均为虚构，在 `UPRIGHT`、`WIDE`） |
| `src/bund.ts` | 外滩江边步道的人群（散步、靠栏杆看江）；`bundEdge()` 取江岸线，`city.ts` 的步道铺地也用它 |
| `src/liner.ts` | 国际邮轮的舱房灯光和船名（模型见 `scripts/ships/build-liner.py`） |
| `src/phone.ts` | 路人手里的手机和三种屏幕画面 |
| `src/models.ts` | 车辆参数 `SPECS`、骑手配色 `LIVERIES`、人物加载和动作 |
| `src/scooter.ts` | 外卖电瓶车：装配模型、保温箱和印刷图案 |
| `src/sound.ts` | 全部合成音效，`createSound()` 返回每帧更新函数和各种提示音 |
| `src/waibaidu.ts` | 外白渡桥 |
| `src/orders.ts` | 订单种类、计费、口碑、配件、顾客评价 |
| `src/touch.ts` | 手机触屏操作 |
| `src/rain.ts` | 雨丝、雨伞；`rain` 是全局雨量，地面涟漪在 `city.ts` 的 `wet()` |
| `src/tunnel.ts` | 过江隧道，建在城市之外（x 3000 起），进隧道时城市隐藏、城市车流暂停 |
| `src/bus.ts`、`src/stalls.ts` | 公交车；夜市小吃摊 |
| `src/load.ts` | 下载、重试、进度条、贴图；先下载开局必需的，其余后台补 |
| `src/figures.ts` | 把人物摆好姿势并合并成静态人群（公交乘客、小吃摊食客） |
| `src/guide.ts` | 路段定位、剩余距离和转向提示 |
| `src/visits.ts` | 探索地点、高架曲线和室内场景 |
| `src/shopfronts.ts` | 南京东路沿街小店和招牌 |
| `src/promenade.ts` | 南京东路的灯柱、灯箱、长椅，以及人群的活动范围 |
| `src/throng.ts` | 南京东路人群：走路动作预先存进贴图，由显卡播放 |
| `src/veil.ts` | 挡在镜头和骑手之间的灯杆、树干淡出，新增立杆用 `seeThrough()` |
| `src/nav.ts` | 地图类型、路网 `Graph`、2D 碰撞 `Walls` |
| `scripts/film/` | 宣传片：分镜、运镜、合成，用法见其中的 `README.md` |
| `scripts/build-map.mjs` | OSM 转游戏地图：去重、补楼高、分类 |

数据流：`data/osm-raw.json` → `npm run map` → `public/map.json` → `buildCity()` / `Graph`。不要手改 `public/map.json`。

## 约定
- 单位为米，+x 向东，+z 向南，原点 31.238N 121.497E，范围 x ±1430、z ±890。投影公式见 `scripts/build-map.mjs`。
- 建筑样式由顶点属性传给着色器，编号在 `src/city.ts` 的 `STYLE`；新增样式须同时改 `src/facade.glsl.ts`。
- 陆家嘴高楼的灯光方案、灯光颜色和楼形在 `src/city.ts` 的 `TOWERS` 按楼指定，没列出的按编号自动分配。粉紫色只留给东方明珠。
- 街道设施用 `src/street.ts` 的 `place()` 摆放：按 120 m 分块实例化，`far`/`d0`/`d1` 控制近远模型和消失距离，`loose` 表示可撞飞，`dry` 表示不进倒影。它的矩阵已冻结，会动的物体不要放进去。
- 贴地的面都放在 `GROUND_LAYER`，不写深度，靠 `renderOrder` 排序，以避免闪烁。
- 斑马线数据在 `street.crossings`，行人用 `walkLeft()` 判断还剩几秒可过街。
- 红绿灯画面、行人和车流共用 `city.ts` 的 `time`，不要另设时钟。
- 场景里不放跟随镜头的真实光源。会受光的新物体用 `lampLit()` 接入光照图；新的移动光源加到 `main.ts` 的 `carLamps()`。
- 店铺内景的类别由 `facade.glsl.ts` 的 `shop()` 按 `city.ts` 里 `SHOPS` 的序号判断，调整店名顺序时两处同改。
- 新增第三方素材必须登记到 `THIRD_PARTY.md`。

- `city.ts` 的 `fuse()` 会合并静态小网格。会动、会隐藏的网格要起名字，否则可能被并掉；实例化网格已排除。
- 玩家在隧道里时 `me()` 是隧道坐标，凡是要在城市地图上定位的地方用 `onMap()`。
- 无轨电车（`trolley`）只在 `circuit` 环线上跑，`car.leg` 记录走到第几段；它借用公交车的车厢和车轮，判断大车用 `main.ts` 的 `big()`，不要只写 `'bus'`。
- 大邮轮占航道正中，其他船的 `off` 至少留 55 米；轮渡在 `river.ts` 里会等它过去再开。
- 公交车的座位、方向盘和车头曲线在 `src/bus.ts` 与 `scripts/vehicles/build-bus.py` 各有一份，改动时两边同步。
- `src/stonework.ts` 的窗格尺寸必须与 `facade.glsl.ts` 的样式 3 一致，否则窗套和窗户对不上。
- 江水边界用 `sunk(x, z)` 判断（桥面不算水里）；任何会移动玩家、车或行人的新代码之后都由 `main.ts` 的 `ashore()` 兜底。
- 长度超过轿车的车辆：间距用 `long()`，碰撞圆用 `hubs()`。

- 远处隐藏或简化模型时按镜头距离 `camDist()` 判断，不要用玩家距离 `distMe()`：拍照模式的镜头会飞离玩家。
- 结伴的行人由 `leads` 的一方带路，另一方跟随；挪动或打散时用 `placePed()`、`join()`，不要只改其中一人。

- 开局必需的文件在 `models.ts` 的 `loadPeople()`，其余放 `LATER`：没到货前 `vehiclePart()` 给一个空形状，到货后原地填充；公交、无轨电车、铛铛车在此期间停在地图外（`main.ts` 的 `OFF_MAP`）。这类几何体不要克隆或合并，否则填不进去。
- 构建时 `vite.config.js` 把每个 `.glb` 另存一份压缩的 `.glz`，并给所有下载地址加内容版本号，浏览器会长期缓存。新的下载一律走 `load.ts` 的 `grab()`，不要手写地址。
- `?play` 和 `?cam` 会一次下完全部模型，测不到后补逻辑；改加载代码后要从根路径进一次游戏。

## 踩过的坑
- Blender 烘焙光照只认面的正面：开口的薄片要自己保证朝外，封闭的部件由 `kit.py` 的 `object(fix=True)` 翻正，否则烘出来是黑的。
- 人的手贴住物体用 `models.ts` 的 `clasp()`（握杆）和 `lay()`（摆手形），不要只用 `reach()`，它不管手掌朝向。
- 渲染器用反向深度（`reversedDepthBuffer`），远处的面才不会互相闪烁。three 自带的 `Reflector` 与它不兼容，倒影用 `src/mirror.ts`；相机不能用裸的 `THREE.Camera`。
- 后期处理会关掉自动清屏，自己往贴图里渲染前要先 `renderer.clear()`。
- 画面缓冲的宽高必须是整数，否则每帧都会重新分配，明显变慢。
- 骑手的位置用 `mount()` 按车身当前姿态计算，不要另写偏移，否则转弯时人车分离。
- 着色器里不要用按像素变化的随机数做模糊，画面一动就成噪点；倒影的模糊读取贴图的缩小层。
- 倒影相机必须关闭 `GROUND_LAYER`：地面材质会采样倒影贴图，否则形成反馈循环（WebGL 错误 1282）。
- 主路网从 `PORTALS[0].to` 出发计算，换起点可能落在孤立路段；距离场使用 `Float64Array`。
- 按路中线偏移放人或物时，要检查是否落进江里（`main.ts` 的 `wet()`）。
- 车流里被抢车的司机从非 `tourist` 行人中选取，否则会被放到江边站位。
- 浏览器窗口失去焦点时会限制帧率，页面上的 fps 不可靠，测性能用 `checks.perf()`。
- 用 `replace` 注入 three.js 着色器时，目标字符串不匹配不会报错。升级 three 后须检查效果。

- 贴在地面的叠加光斑，材质要设 `transparent: false`（仍用叠加混合），否则会排到不透明物体之后，画到车和人身上。

- 写在一行里的着色器代码不能用 `//` 注释，后半行会被吞掉；用 `/* */`。

- 全城空调外机由 `stonework.ts` 的 `aircons()` 分组摆放，矩阵已冻结，摆好后不能再移动。
- `game.step()` 只推进车辆和行人，不更新南京路人群；测人群要用 `game.tick()`。
- “春江茶室”“永宁百货”的摊位与 `src/visits.ts` 的打卡坐标对应，挪动摊位要同步改，并跑 `checks.entrances()`。

## 调试
- `/?play`：跳过开始页。
- `/?cam=x,y,z,tx,ty,tz`：固定机位，适合截图；加 `&show` 看灯光秀。等 `document.body.dataset.fps` 有值后再截。
- `/showroom.html?p=相机&t=目标`：单独看车；`?bike=1` 看单车；等 `dataset.ready`。
- 开发模式有 `window.game`：`step(dt)`、`toggleCar()`、`crime()`、`view(yaw, pitch)`、`state`、`cars`、`peds`、`scene`、`graph`、`street`、`renderer` 等。

常用机位：

| 位置 | `cam` 参数 |
| --- | --- |
| 东方明珠正面 | `-150,3,-330,-166,40,-431` |
| 会议中心 | `-590,20,-470,-480,16,-380` |
| 外滩街道 | `-1079.3,1.8,-194.3,-1068.7,5,-155.3` |
| 浦东街道 | `168.3,1.8,-210.8,129.3,5,-221.2` |
| 江边步道 | `-1000,2.2,-120,-985,1.5,-200` |
| 游船 | `-893,6,-355,-840,5,-385` |
| 轮渡码头 | `-850,5,330,-805,5,318` |
| 外滩看陆家嘴 | `-985,4,-150,-100,190,-60` |
| 北外滩 | `-985,4,-150,-300,120,-1500` |
| 外白渡桥 | `-1020,4,-740,-1072,5,-812` |
| 石库门弄堂口、弄内 | `-1337,2,-635.5,-1353,4.2,-635.6`、`-1376,1.7,-654.8,-1400,3.2,-654.9` |
| 南京路步行街 | `-1118,2.2,-320,-1200,7,-303` |
| 陆家嘴俯瞰 | `-60,120,60,50,40,-200` |

## 验证改动

- 运行 `node --test tests/*.test.mjs` 核对导航、道路和水岸。
- 测首屏时运行 `npm run build` 和 `npx vite preview`。用全新浏览器上下文访问根路径，从导航开始计时到“开始接单”可以点击。不要带 `?play` 或 `?cam`，这两种模式会等全部开场贴图和人物。限速参数见 [首次进场记录](docs/ROADMAP.md#首次进场)。
- 在开发服务器拦截 8 张地面、墙面和树皮原图，检查仍可开局骑车。放行后可在控制台执行下面的代码，宽度应从 384 变为 1024。另测轻量图损坏时能回退到原图，地图请求失败时重试按钮不会被其他下载覆盖。

```js
const { SURFACES } = await import('/src/surfaces.ts');
const { tex } = await import('/src/load.ts');
SURFACES.map(name => [name, tex(name).image.width]);
```
1. `npm run build` 通过。
2. 用上表机位截图检查相关区域。
3. 打开 `/?play`，在浏览器控制台运行：
```js
const c = await import('/tests/checks.js');
c.shaders();        // 应为 []
await c.peds();     // wet 应为 0
c.traffic();        // nan 应为 0，longStuck 一般 0–3
c.posts();          // 应全部挡住
c.crossings();      // late、nan 应为 0，maxWait 不超过 26；againstLight 含擦过斑马线边缘的路人，不必为 0
c.river();         // off、run、sail 应全为 0
await c.perf();     // 只用于同机新旧对比
await c.entrances(); // 探索路径不应穿墙、撞杆或入水，返回 []
c.ridePerf('bund', false); // 三次移动镜头采样，可选 bund / pudong / lane，第二个参数控制雨天
await c.laneDelivery(); // 外滩出发，南京东路口取餐，送到和安里 9 号
c.deliveries(6);    // 会移除行人；done 应全部为 true
```
在独立测试浏览器的 `/?play` 中运行，避免覆盖日常存档。每项检查后刷新页面再跑下一项。骑行性能检查沿固定位置采样画面，不能用来判断实际驾驶能否走通。配送测试保留车流，移除行人。
