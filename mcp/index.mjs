import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import pkg from '../package.json' with { type: 'json' };
import { examples, create, projectOf, validate, info, edit, render, output, link, formats } from './core.mjs';

const name = z.string().min(1).max(60);
const path = z.string().min(1).max(4096);
const index = z.int().nonnegative();
const example = z.enum(Object.keys(examples));
const source = {
  example: example.optional().describe('示例名，和 path、project 三选一'),
  path: path.optional().describe('本地 DualGridTiles 工程 JSON 文件路径'),
  project: z.string().min(1).optional().describe('工程 JSON 文本，可直接使用编辑工具返回的 project 字段'),
};
const outputPath = path
  .optional()
  .describe('新文件路径，建议绝对路径。不会覆盖已有文件。省略时返回最多 1 MiB 的文件内容');
const xy = { x: index, y: index };
const terrain = { ...xy, brush: index.optional(), value: z.union([z.literal(0), z.literal(1)]) };
const range = { ...terrain, x2: index, y2: index };
const visible = z.boolean();
const common = {
  index,
  name: name.optional(),
  visible: visible.optional(),
  to: index.optional(),
  remove: z.boolean().optional(),
};
const layer = index.optional();
const scale = z.number().min(0.05).max(16).optional();
const flip = z.boolean().optional();
const pixel = z.number().nonnegative();
const ops = {
  rename: { name },
  point: terrain,
  line: range,
  rectangle: range,
  fill: terrain,
  tile: { ...xy, brush: index.optional(), id: z.int().min(0).max(15) },
  addBrush: { name, path },
  replaceAtlas: { brush: index, path },
  brush: { ...common, diameter: z.int().min(1).max(31).optional() },
  decor: { visible },
  addLayer: { name },
  layer: { ...common, locked: z.boolean().optional() },
  addAsset: { id: name, name, path },
  removeAsset: { id: name },
  place: { layer, assetId: name, x: pixel, y: pixel, scale, flip },
  updateItem: {
    layer,
    index,
    assetId: name.optional(),
    x: pixel.optional(),
    y: pixel.optional(),
    scale,
    flip,
  },
  removeItem: { layer, index },
};
const operation = z.discriminatedUnion(
  'type',
  Object.entries(ops).map(([type, fields]) => z.strictObject({ type: z.literal(type), ...fields })),
);
const operations = z
  .array(operation)
  .max(4096)
  .describe('按顺序执行，索引从 0 起。用 list_operations 查看操作和坐标规则');
const text = (value) => ({ type: 'text', text: JSON.stringify(value) });
const rules =
  '笔刷和装饰层自底向上，索引从 0 起。point、line、rectangle、fill 使用含边界的角点坐标和值 0/1，矩形含两端。tile 用格子坐标和 0–15 编号。brush、layer 用 index 选择，用 to 排序或 remove 删除。装饰坐标是原图像素中心。brush、layer 省略时默认 0。';

export function createMcpServer() {
  const server = new McpServer(
    { name: pkg.name, title: pkg.productName, version: pkg.version },
    {
      instructions:
        '本地双网格编辑器。工程来源 example、path、project 三选一。调用 project_info 检查图层和素材，用 apply_operations 编辑，preview_map 预览，export_map 导出游戏 ZIP。服务无状态，后续调用请传入结果中的 project 文本或新文件 path。',
    },
  );
  function tool(id, title, description, shape, handler, writes = false) {
    server.registerTool(
      id,
      {
        title,
        description,
        inputSchema: z.strictObject(shape),
        annotations: {
          title,
          readOnlyHint: !writes,
          destructiveHint: false,
          idempotentHint: !writes,
          openWorldHint: false,
        },
      },
      async (input) => {
        try {
          const result = await handler(input);
          return { content: Array.isArray(result) ? result : [text(result)] };
        } catch (error) {
          return { isError: true, content: [{ type: 'text', text: error.message }] };
        }
      },
    );
  }
  async function save(p, input) {
    await edit(p, input.operations ?? []);
    const images = await validate(p);
    return { ...(await output(p, images, { outputPath: input.outputPath })), info: info(p) };
  }

  tool(
    'get_example',
    '示例地图',
    '不传 id 列出示例，指定 id 返回可编辑工程 JSON。',
    { id: example.optional() },
    async ({ id }) => {
      if (!id) return { examples };
      const p = await projectOf({ example: id });
      return { project: JSON.stringify(p), info: info(p) };
    },
  );
  tool('list_operations', '编辑操作', '列出编辑操作、必填字段、坐标规则和输出格式。', {}, () => ({
    rules,
    formats,
    operations: Object.entries(ops).map(([type, fields]) => ({
      type,
      fields: Object.keys(fields),
      required: Object.keys(fields).filter((k) => !fields[k].isOptional()),
    })),
  }));
  tool('validate_project', '校验地图', '检查工程、图片尺寸、角点和装饰引用。', source, async (input) => {
    const p = await projectOf(input);
    await validate(p);
    return { valid: true, info: info(p) };
  });
  tool(
    'project_info',
    '查询地图',
    '返回尺寸、地形、装饰图层和素材。指定 grid 读某笔刷的角点与瓦片编号，指定 layer 分页查询对象。',
    {
      ...source,
      grid: index.optional(),
      layer,
      offset: index.optional(),
      limit: z.int().min(1).max(500).optional(),
    },
    async (input) => info(await projectOf(input), input),
  );
  tool(
    'create_project',
    '创建地图',
    '从本地 4 × 4 PNG 图集创建地图，可追加绘制操作。返回工程或另存新 JSON。',
    {
      name,
      atlasPath: path,
      width: z.int().min(1).max(128),
      height: z.int().min(1).max(128),
      brushName: name.default('地形 1'),
      includeBuiltins: z.boolean().default(true),
      operations: operations.optional(),
      outputPath,
    },
    async (input) => save(await create(input), input),
    true,
  );
  tool(
    'apply_operations',
    '编辑地图',
    '批量编辑工程，原文件不变。' + rules,
    { ...source, operations: operations.min(1), outputPath },
    async (input) => save(await projectOf(input), input),
    true,
  );
  tool(
    'preview_map',
    '地图预览',
    '以 PNG 展示可见地形和装饰。',
    { ...source, maxSide: z.int().min(32).max(2048).default(1024) },
    async (input) => {
      const p = await projectOf(input);
      const data = render(p, await validate(p), input.maxSide);
      return [
        text({ name: p.name, width: data.readUInt32BE(16), height: data.readUInt32BE(20) }),
        { type: 'image', mimeType: 'image/png', data: data.toString('base64') },
      ];
    },
  );
  tool(
    'export_map',
    '导出地图',
    'package 是 engine2d 游戏 ZIP，project 是工程 JSON，map 是合成 PNG，decor 是装饰 JSON。atlas、tiles、data 分别为指定笔刷的图集 PNG、瓦片 CSV 和角点 CSV。',
    {
      ...source,
      format: z.enum(Object.keys(formats)),
      brush: index.optional(),
      outputPath,
    },
    async (input) => {
      const p = await projectOf(input);
      return output(p, await validate(p), input);
    },
    true,
  );
  tool(
    'create_editor_link',
    '在编辑器中继续',
    '生成本机地图链接。桌面端通过文件菜单粘贴，浏览器端在本机地址栏打开。链接含工程内容。',
    {
      ...source,
      target: z.enum(['desktop', 'browser']).optional(),
    },
    async (input) => {
      const p = await projectOf(input);
      await validate(p);
      return link(p, input.target);
    },
  );
  return server;
}
