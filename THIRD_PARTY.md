# 第三方数据和素材

根目录的 MIT 许可（`LICENSE`）只覆盖本项目自己写的代码和文档。下列内容沿用各自的许可。

| 内容 | 文件 | 来源 | 许可 |
| --- | --- | --- | --- |
| 地图数据 | `data/osm-raw.json`、`public/map.json` | © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| 人物和动作 | `public/people/*.glb`（由 `scripts/build-people.py` 转换，并换头、改色、加配饰） | [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox)，Copyright (c) Microsoft Corporation | MIT（条款全文同 `LICENSE`，版权方为 Microsoft） |
| 材质和环境光 | `public/tex/*` | [Poly Haven](https://polyhaven.com) | CC0 |
| 3D 引擎 | npm 依赖 `three` | [three.js](https://github.com/mrdoob/three.js) | MIT |

- 游戏画面右下角的 OpenStreetMap 署名必须保留；修改后的地图数据库对外发布时仍须采用 ODbL。
- 画面中出现的车型、楼宇和地点名称归各自权利人所有，本项目与它们没有关联，也未获其认可。商业发布前应替换为虚构名称。
