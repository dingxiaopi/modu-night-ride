# 宣传片

用游戏画面逐帧渲染的 1 分钟宣传片（1080p、60 帧），成片在 `film-out/`，不进 git。

```bash
node scripts/film/server.mjs /tmp/film                 # 接收画面
npx vite --config scripts/film/vite.config.mjs         # 录片专用预览，端口 5179
```
浏览器打开 `http://localhost:5179/?play`，等画面出来后在控制台运行：
```js
const f = await import('/scripts/film/film.js');
for (const n of Object.keys(f.SHOTS)) await f.render(n);   // 只看样张用 f.stills(n)
```
最后合成：`sh scripts/film/join.sh /tmp/film film-out/我在魔都送外卖.mp4`

- `film.js`：分镜、机位、字幕。每个镜头长度按小节算，一小节 2.4 秒，改长度要同步改配乐。
- `music.mjs`：配乐和音效，全部由代码合成，没有外部素材。
- 骑手沿预设路线行驶，警车追逐是摆拍；画面、界面和送达结算来自游戏本身。
