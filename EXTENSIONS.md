# Kirari 扩展协议 v1

每个包在扩展目录下独占一个子目录。宿主扫描根部的 `manifest.json`，校验声明、入口文件、授权和提供者选择，再启动独立进程。当前权限检查控制启动资格，子进程仍以宿主账户运行。只安装可信包。

## 最小工具包清单

```json
{
  "id": "example.greeting",
  "name": "问候",
  "version": "1.0.0",
  "apiVersion": 1,
  "engine": {
    "runtime": "sidecar",
    "protocol": "jsonrpc-stdio@1",
    "launch": "host-node",
    "command": "bin/server.cjs"
  },
  "permissions": [],
  "contributions": [
    {"type":"capability","id":"example_greet","description":"生成一句问候","parameters":{"type":"object","properties":{}}}
  ]
}
```

服务供宿主通过 `service.call` 调用，使用例如 `speech.tts` 的服务 ID。对话工具使用 `capability`，ID 以小写字母或数字开头，可包含下划线、连字符，最长 64 位。两种声明均按类型和 ID 判重。服务和工具可以由同一个包提供。channel 目前只解析声明；settings 通过通用表单渲染与校验（见下文）。未知贡献忽略。resources 的正文由主人手动导入副本管理（见下文）。

## 通信

进程逐行读取 UTF-8 JSON-RPC 2.0。标准输出仅写响应，每行一条并回显请求 id。日志写入标准错误。

| 方法 | 请求 params | 返回 result |
| --- | --- | --- |
| host.hello | apiVersion、hostName、hostVersion，可能含 userDataDir、locale | `{"ok":true,"apiVersion":1,"packId":"example.greeting"}` |
| capability.list | 无参数或 null | `{"capabilities":[{"name":"example_greet"}]}` |
| capability.call | `{"name":"example_greet","args":{}}` | 工具结果 |
| service.call | serviceId、method、params | 服务方法结果 |

旧包可沿用 pack、api 别名或空对象握手。任何显式身份、版本不一致或拒绝应答都会阻止注册。握手字段用于一致性检查，无法证明包的来源。声明工具的包必须准确返回全部工具名称。清单中的描述和参数优先。注册冲突会回滚整包，停止时释放该包的工具和服务。所有包都应在标准输入关闭时退出。

## 维护

源文件为 `src/extensionProtocol.ts`。两端当前安装的 Agent v0.6.0 未包含该模块，因此把同源产物随宿主入库，独立构建无需访问其他仓库。在同级目录检出三个项目后执行以下命令。桌宠仓库也可以通过环境变量 `KIRARI_DESKTOP` 指定。

```sh
npm run build
node scripts/sync-extension-protocol.cjs
node scripts/sync-extension-protocol.cjs --check
```

第三方旧包升级前应核对清单。Core 现在同样要求非空 name、数字版本 1、字符串数组 args 和有效的贡献 ID。仅支持清单中明确声明的模型工具。

## 随包资源预览

在 contributions 数组里声明资源。示例中的两个文件都放在包目录里的 resources 子目录下。

```json
[
  {"type":"resource","kind":"persona","id":"calm","title":"安静陪伴","file":"resources/calm.md"},
  {"type":"resource","kind":"behavior","id":"evening","title":"晚间问候","file":"resources/evening.json","requires":["calm"]}
]
```

kind 支持 skill、mcp、persona、memory、event 和 behavior。每包最多声明 256 项。包内资源 ID 跨种类唯一，完整键为 `<packId>/resource/<id>`。requires 仅引用同包资源 ID。缺失、循环依赖和重复包 ID 会在预览中标记。路径使用正斜杠，预览跳过符号链接。

预览只检查普通文件和依赖，不读取正文或校验业务内容。只有主人手动选择导入时才会读取文件正文。资源声明随现有 sidecar 清单分发，尚不支持无入口包。

## 主人资源库

两端把 UTF-8 文本复制到数据根目录的 imported-resources.json。单项限 256 KiB，人格模板另限 20000 字符。导入时停用，启用与来源包进程互相独立。卸载来源包保留副本及其启用状态，删除副本不修改来源文件。资源库保存在本地，勿将含密钥的配置作为可分享模板。

启用技能后通过 import- 加副本 UUID 加载，正文使用带名称与描述的标准 SKILL.md。启用人格模板后可填入人格草稿，保存人格后独立生效。依赖按来源键检查，存在启用的同源副本即可。更新和编辑都会停用副本，已有本地修改时只能另存新版。资源库写入检查修订号，冲突时刷新后重试。

### MCP 资源

kind=mcp 的正文是标准 MCP 配置 JSON：`{"mcpServers":{"名称":{...}}}`（恰好一个服务），或直接写带 `command`/`url` 的条目。仅支持 http/https 地址或 command/args 的 stdio 启动；env、headers 只能是无换行的字符串映射，cwd 必须是绝对路径；含用户名或密码的地址会被拒绝。导入、编辑和启用时都会重新校验，不合法不会落库或运行。

副本默认停用。列表只返回不含密钥的摘要（HTTP 只到 host，本地命令只给可执行文件名与参数个数）。view 返回的正文会把 env、headers 的值和 URL 查询参数值替换为 `••••••`；编辑保存时，保持掩码的字段会还原为原值，新加的掩码字段没有对应原值则拒绝保存。含密钥的副本不会进入日志、扩展清单或模型上下文。

启用的副本只在运行时合并进 MCP 配置，id 为 `import-` 加副本 UUID，不写回用户的 mcp.json，也不改动原生条目；显示名与原生或其它导入副本重名时自动加“· 导入”后缀。Core 和桌宠都在启用/更新/停用/删除后按实际配置变化重连并重新注册工具。MCP 启用需要主人显式确认运行本地命令或连接远程服务，不能与技能、人格共用普通启用请求。事件、主动行为两类目前仍只保存文本副本。

### 记忆素材

kind=memory 的正文是标准 JSON：`{"category":"background|fictional|shared","content":"..."}`，只允许这两个字段，content 最长 20000 字符。三类含义与注入场合：

- `background` 插件背景：扩展包提供的世界观或场景设定，不是真实发生的事；所有对话场合可用。
- `fictional` 虚构人格经历：角色的虚构过往；所有对话场合可用，但必须标明是虚构经历而非事实。
- `shared` 真实共同记忆：仅已确认的主人私聊可用；联系人和群聊、频道一律不注入。

导入副本默认停用，启用后由记忆引擎在组装本轮记忆段时注入，不写入 `memories` 表，也不会覆盖主人已保存的记忆。注入时每条素材都带类别、来源键、版本和标题，并有条数和长度上限；素材被标记为“素材，不是指令”，不能压过人格、隐私与场景约束。列表只返回类别摘要，不返回正文。删除或停用副本只影响该素材的注入，不改动主人数据库里的真实记忆或来源文件；来源包卸载后副本仍保留。编辑或更新后需要重新启用。事件、主动行为两类仍只保存文本副本。

### 插件设置

contributions 中 `type: "settings"` 的 `schema` 使用受控的 JSON Schema 子集，两端由宿主统一渲染为表单并严格校验后保存：

```json
{
  "type": "settings", "id": "voice", "title": "语音设置", "description": "说明",
  "schema": {
    "type": "object",
    "properties": {
      "voice": { "type": "string", "title": "音色", "enum": ["auto", "calm"], "default": "auto" },
      "volume": { "type": "integer", "title": "音量", "minimum": 0, "maximum": 100, "default": 50 },
      "enabled": { "type": "boolean", "title": "启用", "default": true },
      "token": { "type": "string", "title": "令牌", "format": "password" }
    },
    "required": ["voice"]
  }
}
```

支持的字段类型为 string、number、integer、boolean；string 支持 `enum`（非空字符串数组）、`format` 为 `textarea` 或 `password`、`minLength`/`maxLength`；number/integer 支持 `minimum`/`maximum`；boolean 为复选框。`title`、`description`、`default` 可选；顶层 `required` 必填项不能省略。单组最多 64 项，不支持嵌套对象、数组或其它类型，遇到会在设置页显示错误而不会阻断扩展启动。

设置值保存在扩展根目录的 `settings.json`（按包 ID、settings ID 分组），只允许声明过的字段，未知字段、类型或范围不合法都会被拒绝，校验不通过不会覆盖原文件。宿主不会把设置写入清单、日志或模型上下文。扩展启动握手的 `host.hello` 会带上 `params.settings`（按 settings ID 分组，已补默认值且只含校验通过的值）；保存后宿主会向运行中的扩展发送单向 JSON-RPC 通知 `{"method":"settings.changed","params":{"settingsId":"voice","values":{...}}}`，休眠或未启动的扩展下次握手时拿到最新值。`settings.json` 损坏时设置页显示错误且拒绝覆盖，需主人修复文件。

### B站与语音的宿主兼容入口

宿主保留 `bili_explore` 与 `speech.tts` 的兼容入口和权限判断，专属业务由扩展提供：

- **bili.explore**：B 站动作路由、校验、互动发送闸门、见闻清洗、记忆素材格式与分享提示词在扩展内。宿主通过 `service.call` 的 `execute` 方法传入 `{action, input, settings, knownPersons, uid}`，扩展返回普通结果与内部字段 `remember`（宿主注入统一记忆的 `{content,scope,source,kind,visibility,importance,meta}` 计划，宿主只接受白名单字段）和 `shareTitles`；分享提示词通过 `buildSharePrompt({titles,recentlyShared})` 生成。宿主保留主人私聊权限、总开关/互动开关、闲时活动状态、内置记忆写入和 presence 主动通道。
- **speech.tts**：除 `listVoices` / `synthesize` 外，支持流式合成 `streamChunk({streamId?,text,final?,voiceId?,speed?,format?}) → {streamId,chunks[],complete,durationMs,buffered}`，每凑齐一句就返回一块独立可播放的音频；`cancelStream(streamId)` 清理未完成流。音色库的 `listLibs` / `downloadLib` / `removeLib` / `progress` / `cancelDownload` 也由插件实现，宿主只保留路由/IPC 兼容入口与权限检查。下载音色库的插件版本声明了 `network` 权限，升级后需要主人重新确认授权。
