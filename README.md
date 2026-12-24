# 我在魔都送外卖

以上海外滩和陆家嘴为舞台的 3D 开放世界网页游戏原型。你是一名外卖骑手：送餐、抢车、躲警察，在夜里的黄浦江两岸跑单。

**在线试玩：https://modu.aibibi.app** （建议用电脑，手机可触屏操作；首次加载约 25 MB）

用 Three.js + TypeScript 写成，打开浏览器就能玩。街道和建筑布局来自 OpenStreetMap 真实数据，楼、车、船、树都由代码生成。

![从外滩看陆家嘴](docs/images/bund.jpg)

| 东方明珠 | 浦江游船 |
| --- | --- |
| ![东方明珠](docs/images/pearl.jpg) | ![浦江游船](docs/images/river.jpg) |

## 运行

需要较新的 Node.js（开发时用的是 v26）和支持 WebGL 2 的桌面浏览器。

```bash
npm install
npm run dev      # 开发，按终端提示打开网址
npm run build    # 类型检查并打包到 dist/
npm run map      # 由 data/osm-raw.json 重新生成 public/map.json
npm run deploy   # 打包并发布到 Cloudflare（需要域名所有者的账号）
```

## 操作

| 按键 | 作用 |
| --- | --- |
| W A S D / 方向键 | 移动、驾驶 |
| 鼠标 | 转视角（点击画面锁定） |
| E 或 F | 上下车、抢车 |
| Shift | 奔跑 |
| 空格 | 刹车、漂移 |
| 1 2 3 | 取餐前选单 |
| U | 改装电瓶车 |
| H | 喇叭；在隧道口按下可过江 |
| R | 下雨 / 放晴 |
| L | 灯光秀 |
| P | 拍照模式 |
| N | 静音 |
| M | 大地图 |

## 文档

- [已完成的功能](docs/FEATURES.md)
- [待做和规划](docs/ROADMAP.md)
- [AI / 开发者接手指南](AGENTS.md)：架构、约定、踩过的坑、怎么验证
- [第三方数据和素材授权](THIRD_PARTY.md)

## 许可

代码采用 [MIT](LICENSE)。地图数据采用 ODbL，人物和材质另有许可，见 [THIRD_PARTY.md](THIRD_PARTY.md)。

本项目是非官方的学习性原型，与画面中出现的任何品牌、楼宇或机构无关。
