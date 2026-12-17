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

服务供宿主通过 `service.call` 调用，使用例如 `speech.tts` 的服务 ID。对话工具使用 `capability`，ID 以小写字母或数字开头，可包含下划线、连字符，最长 64 位。两种声明均按类型和 ID 判重。服务和工具可以由同一个包提供。channel 支持获授权的联系人文本私聊；settings 通过通用表单渲染与校验（见下文）。未知贡献忽略。resources 的正文由主人手动导入副本管理（见下文）。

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

启用的副本只在运行时合并进 MCP 配置，id 为 `import-` 加副本 UUID，不写回用户的 mcp.json，也不改动原生条目；显示名与原生或其它导入副本重名时自动加“· 导入”后缀。Core 和桌宠都在启用/更新/停用/删除后按实际配置变化重连并重新注册工具。MCP 启用需要主人显式确认运行本地命令或连接远程服务，不能与技能、人格共用普通启用请求。

### 记忆素材

kind=memory 的正文是标准 JSON：`{"category":"background|fictional|shared","content":"..."}`，只允许这两个字段，content 最长 20000 字符。三类含义与注入场合：

- `background` 插件背景：扩展包提供的世界观或场景设定，不是真实发生的事；所有对话场合可用。
- `fictional` 虚构人格经历：角色的虚构过往；所有对话场合可用，但必须标明是虚构经历而非事实。
- `shared` 真实共同记忆：仅已确认的主人私聊可用；联系人和群聊、频道一律不注入。

导入副本默认停用，启用后由记忆引擎在组装本轮记忆段时注入，不写入 `memories` 表，也不会覆盖主人已保存的记忆。注入时每条素材都带类别、来源键、版本和标题，并有条数和长度上限；素材被标记为“素材，不是指令”，不能压过人格、隐私与场景约束。列表只返回类别摘要，不返回正文。删除或停用副本只影响该素材的注入，不改动主人数据库里的真实记忆或来源文件；来源包卸载后副本仍保留。编辑或更新后需要重新启用。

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

### 扩展事件和行为规则

导入后默认停用。旧的自由文本副本可保留，启用前需编辑为下列 JSON 格式。每份规则只能包含示例中的两个字段。

- event 示例 `{"signal":"leaf:down","style":"brief"}`。支持 leaf、host、speech.stt、speech.tts、bili.explore 加 :up 或 :down，以及 social.request、social.friend、social.poke、social.recall、social.group。
- behavior 示例 `{"hours":[19,20],"style":"listen"}`。小时使用宿主本地时间，取 0 到 23 的整数。
- style 可选 listen（倾听）、comfort（安慰）、brief（简短）或 share（分享）。同一事件或重叠小时只能启用一份。若冲突，先停用旧副本再启用新副本。
- 规则仅调整现有主动关心的表达。符合上下文的待处理事件优先于时段规则。仍需通过主人本地会话、勿扰和关心决策检查，发送前重新核对规则。不会额外创建定时任务或执行自由文本指令。

### 扩展协议端的联系人文本私聊

在 contributions 中声明 `{"type":"channel","id":"chat","title":"聊天"}`，并在 permissions 中申请 `channel:message`。授权、启动和注册成功后，宿主保持进程常驻并发送 channel.ready 通知。扩展此时可以通过标准输入输出上的 JSON-RPC 2.0 通知上报消息。

```json
{"jsonrpc":"2.0","method":"host.event","params":{"type":"channel.message","payload":{"channelId":"chat","senderId":"alice","messageId":"m1","text":"你好"}}}
```

payload 只接受以上四项。senderId 和 messageId 允许 1 到 128 个英文字母、数字、点、下划线或连字符。正文最多 4096 个 UTF-16 代码单元。宿主按包、协议端和发送者隔离联系人会话，不接受主人身份或群聊字段。宿主通过 channel.reply 请求回传相同三个标识及回复 text，扩展以 `{"messageId":"m1"}` 作为 result 确认。

每个运行实例保留最近 1024 个已受理的消息键，同一联系人处理期间的新消息以及超过四个并发的消息会被丢弃。重启后去重记录清空。扩展应自行排队，宿主不会自动重试。撤销权限会停用扩展并阻止待发回复。

### 只读服务自检

扩展可在 host.hello 的 result 中增加 `"serviceChecks":["speech.tts","speech.stt"]`。仅列出支持无副作用自检的服务 ID。旧包可以省略该字段。桌宠和 Core 的扩展清单与主人私聊 extensions 查询会检查已绑定、正在运行且无绑定冲突的服务，跳过休眠实例。Core 的 `GET /api/extensions/inventory` 仍需管理员权限，services 各项新增 health 显示文本。

宿主通过 service.call 发送 `{"serviceId":"speech.stt","method":"health","params":{"args":[]}}`，超时 2 秒。返回示例为 `{"serviceId":"speech.stt","status":"missing"}`。同一实例同一服务的并发检查共用请求。扩展不得联网、写入、启动推理或返回用户数据。

| status | 含义 |
| --- | --- |
| local | 发现本地模型文件，尚未验证推理 |
| online | 在线配置通过本地校验，尚未验证连接和鉴权 |
| external | 外部服务的本地接口响应正常，尚未验证联网与登录 |
| disabled | 功能已关闭 |
| missing | 缺少本地模型或音色库 |
| incomplete | 在线配置不完整或地址无效 |
| dependency | 缺少本地运行依赖 |

宿主仅展示固定文案。未知状态、错误服务 ID、超时或进程切换均不作为成功。自检不授予权限，也不替代业务调用。

跨仓离线验收可在桌宠仓库中设置 KIRARI_ECOSYSTEM_ROOT 为包含 kirari-core、kirari-ext-voice、kirari-ext-bili 的可信源码父目录，再执行 `node node_modules/vitest/vitest.mjs run electron/extensions/ecosystem.spec.ts`。测试使用临时扩展目录和独立授权，验证真实子进程、普通服务调用、配置热更新及撤权。

### 意外退出与恢复

只有成功注册的扩展会自动恢复。进程意外退出或休眠唤醒失败后，宿主按 1、3、10 秒依次等待，最多尝试三次。每次等待从上一次失败开始计算，握手时间另计。连续运行满 60 秒后再崩溃，重试次数重新计算。正常休眠不触发重启，停用、撤权和宿主退出会取消恢复。

每次恢复前检查清单、入口、授权与提供者冲突。握手时重新确认协议版本、包身份和已注册工具接口。接口变化需要手动重启以重新注册。恢复沿用原服务绑定，不重放失败请求。等待和暂停期间，调用立即返回恢复状态。扩展管理页刷新后可查看状态，修复问题后可点击重启。

本地模型缺失、在线服务不可用或单次业务请求失败均不会导致进程重启。使用扩展自检和对应的业务日志排查这些问题。

### 心跳、升级与离线验收

支持心跳的扩展在 host.hello 响应中声明 heartbeat 为 true，并在 host.ping 返回 {"ok":true}。桌宠和 Core 在无待处理 RPC 时每隔 15 秒发起检查，每次等待最多 5 秒。两次连续失败且进程没有待处理调用时结束该进程，随后走有限次数的自动恢复流程。心跳不会延长闲置时间。旧扩展未声明心跳时沿用退出检测。业务请求持续排队或单个业务方法挂起但心跳正常时，依赖业务超时处理。

升级前停止目标扩展，确认没有其他宿主在使用同一安装目录。只安装可信归档。Core 安装命令以 KIRARI_HOME 为数据根，未设置时依次使用 PET_API_DATA_DIR 和用户目录下的 .kirari。

- 安装使用 node scripts/ext-install.cjs install <tar.gz>。当前离线安装器接收根目录含 manifest.json 的平铺归档，入口为 bin/server.cjs。语音依赖必须匹配安装器所在的平台。清单和入口通过检查后才替换运行文件，不在安装时赋予扩展权限。
- 查看版本使用 node scripts/ext-install.cjs status <packId>。切回上一次脚本安装的运行文件使用 node scripts/ext-install.cjs rollback <packId>。完成后重新启动扩展并查看自检结果。脚本只保留一份前版，回滚也会交换备份。
- 语音仓库本机安装使用 node scripts/install.mjs --target <数据根>，回滚追加 --rollback。安装前在暂存区运行自测。用户数据、音色与模型不随运行文件回退。
- 运行文件替换出现异常时按相反顺序还原。若进程被强制中断或还原失败，保留 extension-backups/<packId>/updating，需核对 old、stage 和安装目录后再处理。Windows NSIS 使用独立的安装期暂存与失败还原逻辑，不提供脚本的前版切换功能。

#### 2026-12-17 本地验收矩阵

| 场景 | 验收结果 |
| --- | --- |
| 桌宠与 Core 真实子进程 | 崩溃恢复、撤权取消、无响应替换均通过 |
| 旧版协议 | 缺少 heartbeat 时不发心跳，未声明 serviceChecks 时不发自检请求 |
| 语音 0.2.0、B 站 0.5.0 | Windows 本机 Node 24 下归档安装、同版覆盖、回滚、数据保留及 API 999 拒绝通过 |
| 语音 Windows EXE | 构建通过，解包后运行文件握手和服务检查通过，未执行安装向导及注册表操作 |
| Docker 与在线服务 | 本轮未完成容器内实装或真实外部服务联调 |

复验时在 Core 运行 node scripts/check-extension-packages.cjs [语音运行文件目录]。使用同级 B 站仓库及指定语音目录，默认读取同级语音仓库。双宿主无响应测试同时设置 KIRARI_LONG_CHECK=1 和 KIRARI_ECOSYSTEM_ROOT 后执行前述 ecosystem.spec.ts。
