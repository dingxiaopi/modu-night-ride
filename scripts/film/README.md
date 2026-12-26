# 宣传片

用游戏画面逐帧渲染的纯画面宣传片，约 1 分钟（1080p、60 帧），成片在 `film-out/`，不进 git。

```bash
node scripts/film/server.mjs /tmp/film                 # 接收画面
npx vite --config scripts/film/vite.config.mjs         # 录片专用预览，端口 5179
```
浏览器打开 `http://localhost:5179/?play`，等画面出来后在控制台运行：
```js
const f = await import('/scripts/film/film.js');
for (const n of Object.keys(f.SHOTS)) await f.render(n);   // 只看样张用 f.stills(n)
```
最后合成：`sh scripts/film/join.sh /tmp/film film-out/我在魔都送外卖-纯画面.mp4`

- `acting.js`：骑手的表演动作（比耶、微笑、上车），叠加在游戏自带动作之上。
- `film.js`：分镜和运镜，按剪辑顺序排列，`secs` 是秒数。每帧由 5 个瞬间叠成，形成动态模糊。
- 成片只有画面：没有声音、字幕和界面。发布时请在简介里保留素材署名（见 `THIRD_PARTY.md`）。
- 骑手沿预设路线行驶；画面来自游戏本身。

## 45 秒版《上海一夜》
分镜在 `shanghai.js`，分石库门、南京路、外滩、陆家嘴四段。`CUT` 是剪辑顺序和秒数，`convoy()` 安排车流和外卖骑手，`people()` 安排行人；片中车辆的 `driver` 设为 `film`，位置逐帧指定，不会抖。渲染前先让页面停 25 秒，等公交乘客加载完。邮轮会一直往前开，要刷新页面后最先渲染：
```js
const f = await import('/scripts/film/film.js'), s = await import('/scripts/film/shanghai.js'), l = s.CUT.map((c) => c[0]);
for (const n of ['liner', ...l.filter((n) => n !== 'liner')]) await f.render(n);
```
合成：`sh scripts/film/join.sh /tmp/film film-out/我在魔都送外卖-上海一夜.mp4 washing chess arch nanjing crowd over traffic trolley belfry bridge liner avenue canyon summit finale`

5199 端口被占用时，两个服务都加上 `FILM_PORT=5189`。
