# DualGridTiles

离线双网格地图与像素瓦片编辑器。直接用现代浏览器打开 [index.html](index.html)，无需安装依赖。复制工具时保留同级的 `src/` 目录。工程文件和图片在本机处理。

## 本地网页服务

可单独克隆仓库。

```bash
git clone https://github.com/raywang3543/DualGridTiles.git
cd DualGridTiles
```

在项目根目录运行 `./start-service.sh`（macOS、Linux）、`start-service.bat`（Windows）或 `npm start`，打开 [http://127.0.0.1:7011/](http://127.0.0.1:7011/)。网页服务使用 Node.js 24 或更高版本的内置模块，无需安装依赖或构建。直接打开 `index.html` 仍可离线编辑。

重复启动会显示已有服务地址，其他服务占用端口时会报错。可指定端口，例如 `./start-service.sh 17011` 或 `start-service.bat 17011`。按 Ctrl+C 停止。

## 桌面客户端

桌面端和 MCP 需要 Node.js 24 或更高版本及 npm。以下命令在项目根目录运行。浏览器版仍可直接打开 `index.html`。

| 平台 | 启动方式 |
| --- | --- |
| macOS、Linux | `./start-client.sh` |
| Windows | 双击 `start-client.bat` |
| 已安装依赖 | `npm run client` |

启动脚本首次运行会执行 `npm ci --include=dev` 安装依赖。Electron 直接从项目目录加载页面，无需构建或启动网页服务。桌面端点「保存」会打开系统对话框，取消时保留未保存标记。再次启动会激活已有窗口。

## MCP 服务

在本目录执行一次 `npm ci`，或使用已安装依赖的桌面客户端目录。只使用 MCP 时可执行 `npm ci --omit=dev`。将 [mcp/mcp.json](mcp/mcp.json) 的 `dualgridtiles` 条目加入客户端配置，把脚本路径改成本机绝对路径。如果客户端找不到 `node`，可将 `command` 换成 Node.js 的绝对路径。

```json
{
  "mcpServers": {
    "dualgridtiles": {
      "command": "node",
      "args": ["/path/to/DualGridTiles/mcp/server.mjs"]
    }
  }
}
```

服务由 MCP 客户端通过 stdio 启动，无需预先打开编辑器。手动调试可用 `npm run --silent mcp`。每次调用独立，工程来源在 `example`、本地 JSON 文件 `path` 和 JSON 文本 `project` 中任选一项。调用结果不会自动同步到已打开的窗口。优先使用绝对路径。

| 工具 | 用途 |
| --- | --- |
| `get_example` | 列表示例，指定 `id` 为 `desert` 或 `islands` 取得完整工程 |
| `validate_project` | 校验工程结构、PNG 内容和尺寸、角点及装饰素材引用 |
| `project_info` | 查看尺寸、笔刷和装饰层。指定 `grid` 查询某笔刷的角点和瓦片编号，指定 `layer`、`offset`、`limit` 分页列出对象 |
| `create_project` | 传入 `name`、`width`、`height` 和 `atlasPath`，从 4 × 4 PNG 创建工程。可选 `includeBuiltins` 控制是否添加内置装饰素材 |
| `list_operations` | 查看可用编辑操作、必填字段和坐标规则 |
| `apply_operations` | 批量修改角点、地形笔刷、装饰素材、对象和图层。锁定层要先解锁 |
| `preview_map` | 返回合成 PNG 预览。最长边默认 1024 像素，可用 `maxSide` 调整 |
| `export_map` | `format` 可选 `package`、`project`、`map`、`decor`、`atlas`、`tiles`、`data`，与下方保存和导出功能对应 |
| `create_editor_link` | 默认生成桌面链接，`target` 为 `browser` 时生成当前机器的本地网页链接 |

用 `apply_operations` 在沙漠地图上画一块台地并另存工程，参数示例如下。

```json
{
  "example": "desert",
  "operations": [
    { "type": "rectangle", "brush": 0, "x": 5, "y": 3, "x2": 9, "y2": 6, "value": 1 },
    { "type": "rename", "name": "峡谷试验场" }
  ],
  "outputPath": "/path/to/canyon.json"
}
```

接着用 `preview_map` 读取新文件的 `path` 查看效果，再用 `export_map` 传入同一个 `path`、`format: "package"` 和新的 `outputPath` 导出 ZIP。创建、编辑和导出只写入显式指定的新文件，已有路径会报错。省略输出路径时直接返回最多 1 MiB 的内容，工程使用 `project` 字段，二进制用 `base64`，CSV 和装饰 JSON 用 `text`。

**继续手动编辑**。复制 `create_editor_link` 返回的桌面链接，在「文件 → 打开剪贴板中的地图链接」载入，也可以将完整链接作为启动脚本的参数。浏览器链接复制到本机地址栏打开。链接包含压缩后的完整工程，分享链接会同时分享图片和地图数据。超过 150 万个编码字符的地图请使用工程 JSON。

## 快速开始

每次打开或新建都是空工程。选择以下一种方式开始。

- **体验完整示例**。点「打开」，选择 [examples/islands.json](examples/islands.json)。试着隐藏「林间小径」，再到「场景装饰」拖动小屋。示例包含两套地形笔刷和三个装饰层，不会自动载入。
- **从图集开始**。可先点「新建」设置名称和地图宽高，默认 22 × 13。选择 PNG 图集或直接拖入，例如 [examples/islands.png](examples/islands.png)。导入后自动识别瓦片边长，开放绘制、保存和导出。
- **继续编辑**。打开或拖入此前保存的工程 JSON，内含全部图集和素材。星号表示有未保存的修改。刷新或关闭前请点「保存」，浏览器会下载新的文件。

## 地形笔刷

每支地形笔刷拥有独立的 16 块瓦片、数据网格和画笔尺寸。在「地图编辑」或「瓦片绘制」中用右侧列表切换当前笔刷。

1. 点击「新增」导入另一张 PNG 图集。所有图集按编号 0–15 逐行排成 4 × 4，无边距或间距。每格为 8–128 像素的正方形，同一工程使用相同的格子尺寸。
2. 点名称选中笔刷，眼睛控制显示，箭头调整顺序，铅笔重命名，垃圾桶删除。删除也会移除这一层的绘制数据，可撤销。删掉最后一支会回到等待导入的页面，可撤销或重新导入。
3. 列表上方覆盖下方。最底部的可见层用 0 号瓦片铺底。其余层跳过 0 号，其他编号按 PNG 的透明度绘制。制作小路、积雪等覆盖层时，请把边缘图块中要露出下层的部分画成透明。
4. 选择「绘制」或「擦除」修改当前层的数据点，右键使用反向地形。顶部可输入 1–31 的画笔边长。勾选底部两张网格可查看半格偏移。按 I 选取渲染瓦片，点击观察器的四角或图集编号，可同时改变共享这些点的相邻瓦片。
5. 「瓦片绘制」修改当前笔刷中同编号的所有格子，支持复制、粘贴、旋转、翻转和透明擦除。「替换」只更换当前笔刷图集，保留地图数据。地图和瓦片模式中拖入 PNG 等同于替换。

## 场景装饰

- **素材库**。内置 12 种树木、房屋、花草、岩石、水波和船等素材。点击「导入 PNG」或在装饰模式拖入一张或多张 PNG。每张图作为一支笔刷。名称旁的按钮可排序、改名和删除。删除前会显示关联对象数量，锁定图层使用中的笔刷须先解锁才能删除。「补全内置素材」可恢复缺少的内置笔刷。
- **放置与散布**。点选素材后单击放置，拖动连续绘制。按 S 可设置散布半径、密度以及随机缩放与翻转。每支笔刷分别保存设置。右键移除当前层的对象，E 按半径擦除。一次拖动或散布算一次撤销。
- **编辑对象**。按 V 选择或拖动，点击透明处可选中后方对象。方向键微调，也可以输入 X、Y，调整缩放，水平翻转、复制、置于本层最前或最后、删除。改变对象属性不会修改同素材的其他对象。
- **图层**。点「新增」创建装饰层，支持重命名、上移、下移、显隐、锁定和删除。锁定层参与合成，但不会被选中或擦除。「显示装饰」控制所有装饰是否显示和合成到地图 PNG。「自动铺设」根据当前地形的 0 / 1 分布和素材库中剩余的内置素材，生成一层可编辑对象。适合示例的水域和草地。继续画地形不会自动改变装饰位置。

## 保存与导出

地图宽高各 1–128 块瓦片，成图每边最多 4096 像素。最多 32 支地形笔刷、64 个装饰层、128 种装饰素材、10 万个装饰对象。单张导入 PNG 不超过 5 MiB，装饰图每边不超过 512 像素，素材总像素上限 8,388,608。工程 JSON 不超过 96 MiB。

| 操作 | 文件内容 |
| --- | --- |
| 保存工程 JSON | v2 完整工程，包括所有地形笔刷、数据网格、素材、笔刷参数、图层和对象 |
| 游戏资源包 ZIP | 供 engine2d 直接加载，内含地图清单和独立 PNG，保留隐藏层和所有素材 |
| 地图 PNG | 合成可见地形与装饰，排除网格、选框和缩放 |
| 装饰数据 JSON | `DualGridDecorations` v1，包含全部装饰层、对象变换和嵌入的素材 PNG，供游戏读取 |
| 当前图集 PNG | 当前地形笔刷的 4 × 4 图集，保留透明通道 |
| 当前瓦片编号 CSV | 当前笔刷每格的 0–15 编号，W 列、H 行，无表头 |
| 当前数据网格 CSV | 当前笔刷每个数据点的 0 或 1，W+1 列、H+1 行，无表头 |

工程里的 `brushes` 和 `layers` 数组均从底到顶排列。每支地形笔刷的 `atlas` 是 PNG 数据 URL，`data` 是二维数组，`diameter` 为笔刷边长。`size` 是每格的像素边长。

装饰导出与工程使用相同的 `assets`、`layers` 和总开关 `decor`。每层的 `items` 按绘制顺序排列。用 `assetId` 对应 `assets[].id` 并解码 `png`。从地图左上角起，`x`、`y` 以原始地图像素表示图片中心，向右和向下为正。`scale` 是相对原图的倍数，`flip` 表示水平翻转。导出会保留隐藏层，渲染时检查 `decor` 和层的 `visible`。单独导出的装饰 JSON 不包含地形，继续编辑请打开完整工程。

可以读取 v1 工程。旧图集转成第一支地形笔刷。旧版只保存了自动装饰开关，开启时会根据地形生成可编辑对象，细节可能与旧画面不同。再次保存会生成 v2，旧版编辑器无法读取 v2。

## 导出到 engine2d

1. 打开 [赤砂峡谷](examples/desert.json) 或 [松风群岛](examples/islands.json)，编辑后选择「导出 → 游戏资源包 ZIP」。也可以直接使用示例 [desert.zip](examples/desert.zip) 或 [islands.zip](examples/islands.zip)。
2. 把 ZIP 复制到 Flutter 应用的 `assets/maps/`，在应用的 `pubspec.yaml` 中将该文件加入 `flutter.assets`。无需解压。
3. 导入 `package:kinetic_engine_2d/dual_grid.dart`，用 `DualGridAsset.load('assets/maps/desert.zip')` 加载，再将 `DualGridComponent(asset: asset)` 添加到世界。完整示例见 [engine2d 接入说明](https://github.com/raywang3543/SakuraGame/blob/main/Books/packages/engine2d.md#dualgrid-双网格地图)。

ZIP 根目录的 `map.json` 使用 `DualGridMap` v1。每支地形笔刷的 `atlas` 指向 `tilesets/001.png` 等文件，每种装饰的 `png` 指向 `decorations/001.png` 等文件。编号按各自的导出顺序生成，素材身份以 `id` 为准。无装饰素材时省略该目录。可以解压后替换同尺寸 PNG，保留清单中的相对路径。

资源包省略笔刷参数和编辑锁。导出不会标记工程已保存，继续编辑请点「保存」保留工程 JSON。

## 双网格规则

四角按左上、右上、左下、右下分配权重 1、2、4、8。渲染单层时可按以下方式取图，其中 S 是瓦片边长。

```js
const id = data[y][x] + 2 * data[y][x+1] + 4 * data[y+1][x] + 8 * data[y+1][x+1];
ctx.drawImage(atlas, (id % 4) * S, Math.floor(id / 4) * S, S, S, x * S, y * S, S, S);
```

## 快捷键

| 操作 | 快捷键 |
| --- | --- |
| 画笔、橡皮擦、油漆桶、填充矩形 | B、E、F、R |
| 地形 1、地形 0、观察、吸管 | G、W、I、P |
| 装饰选择、放置、散布、擦除 | V、B、S、E |
| 微调、删除所选装饰 | 方向键、Delete 或退格键 |
| 缩放、适应窗口 | 滚轮或 + / −、0 |
| 平移 | H、中键拖动或按住空格拖动 |
| 复制、粘贴整块瓦片 | Ctrl / ⌘ + C、V |
| 撤销、重做 | Ctrl / ⌘ + Z、Ctrl / ⌘ + Shift + Z |
| 保存工程、操作指南 | Ctrl / ⌘ + S、? |

最多撤销 100 次，新建或打开工程会清空历史。撤销记录和视图设置只在当前会话保留。

## 开发检查

安装开发依赖后运行 `npm test`，单独验证 MCP 可用 `npm run mcp:test`。在有图形界面的环境中运行 `npm run client:test` 检查桌面启动、地图链接、保存和 ZIP 导出。测试覆盖双网格编辑、工程校验、图层顺序、透明像素选取、散布和装饰数据导出。手动检查时可打开分层示例，修改两层地形、锁定一个装饰层、移动小屋，再对比保存前与重新打开后导出的地图 PNG。

双网格权重、地形距离场和部分像素图案沿用并改编自用户提供的 Pixel Lab 示例。
