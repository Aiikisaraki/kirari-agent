/** 宿主支持的扩展包 API 版本。破坏性变更时 +1。 */
export declare const EXTENSION_API_VERSION = 1;
/**
 * 权限声明。装包时必须原样展示给用户 —— 一个"语音包"要不要联网、要不要读麦克风，
 * 用户有权在装之前就知道。
 */
export type ExtensionPermission = "network" | "filesystem:models" | "filesystem:data" | "microphone" | "camera" | "channel:message";
/** 引擎启动方式。第一版只有 stdio 上的 JSON-RPC。 */
export interface ExtensionEngineSpec {
    runtime: "sidecar";
    /** 通信协议标识，宿主按这个派发 client 实现 */
    protocol: "jsonrpc-stdio@1";
    /**
     * 用什么进程跑 command：
     *  - "host-node"（推荐）：用宿主自带的 Node（Electron 的 ELECTRON_RUN_AS_NODE 模式）
     *    直接跑 command 指向的 JS 入口。扩展包不必自带运行时，安装包可以只有几百 KB。
     *  - "binary"：command 指向包内自带的可执行文件（需要原生依赖、或非 Node 实现时用）。
     * 不填默认 "binary"（向后兼容最早期的契约）。
     */
    launch?: "host-node" | "binary";
    /** 相对扩展包根目录的可执行文件/脚本；禁止绝对路径与 .. 逃逸 */
    command: string;
    args?: string[];
    /**
     * 附加环境变量。宿主会过滤掉 PATH / NODE_OPTIONS 这类会影响进程自身的键，
     * 只允许扩展包注入自己的配置。
     */
    env?: Record<string, string>;
    /** 普通请求的默认超时（毫秒） */
    requestTimeoutMs?: number;
    /** 空闲超时（毫秒）：这么久没请求就回收进程，下次用到再拉起 */
    idleTimeoutMs?: number;
}
/**
 * 扩展包向宿主申报的一项贡献。
 * 宿主不会因为不认识某个 type 就拒绝加载整包 —— 未知贡献忽略即可，
 * 这样新包可以用上老宿主还不支持的贡献，而不至于完全不可用。
 */
export declare const RESOURCE_KINDS: readonly ["skill", "mcp", "persona", "memory", "event", "behavior"];
export type ResourceKind = typeof RESOURCE_KINDS[number];
export type Contribution = {
    type: "resource";
    id: string;
    kind: ResourceKind;
    title: string;
    file: string;
    requires: string[];
}
/** 服务：宿主里某个消费方按 id 去取。例：speech.tts / speech.stt / translate */
 | {
    type: "service";
    id: string;
    title: string;
    description?: string;
}
/** 能力：直接变成模型可调用的工具（注册进 capabilities/registry） */
 | {
    type: "capability";
    id: string;
    title: string;
    description?: string;
    /** JSON Schema，决定模型怎么填参数 */
    parameters?: Record<string, unknown>;
}
/** 设置：扩展包自己的配置项，由设置界面统一渲染 */
 | {
    type: "settings";
    id: string;
    title: string;
    description?: string;
    schema?: Record<string, unknown>;
}
/** 通道：新的对端接入方式（协议端/传输），由 adapter 层消费 */
 | {
    type: "channel";
    id: string;
    title: string;
    description?: string;
};
/** 扩展包清单（manifest.json）。 */
export interface ExtensionManifest {
    /** 反向域名风格，如 com.example.local-tts */
    id: string;
    name: string;
    version: string;
    /** 目标宿主 API 版本 */
    apiVersion: number;
    description?: string;
    engine: ExtensionEngineSpec;
    contributions: Contribution[];
    permissions?: ExtensionPermission[];
    resources?: {
        minRamMb?: number;
        gpuRecommended?: boolean;
    };
}
/** 宿主在握手里回给扩展包的上下文。 */
export interface HostHello {
    apiVersion: number;
    hostName: "kirari-desktop" | "kirari-core";
    hostVersion: string | null;
    /** 数据目录（可写），扩展包放模型缓存用它；程序目录是只读的 */
    userDataDir?: string;
    /** 宿主语言，扩展包可据此挑默认音色/默认语言 */
    locale?: string;
    /** 已保存的插件设置（按 settings 贡献 id 分组；默认值已补齐，仅含通过校验的值） */
    settings?: Record<string, Record<string, unknown>>;
}
/**
 * JSON-RPC 方法名（写死，便于文档、测试与向后兼容判断）。
 *
 * 注意这里**没有**任何业务方法：宿主只调下面这些通用动词，
 * 具体能力通过 serviceId / capabilityName 参数表达。
 */
export declare const EXTENSION_METHODS: {
    /** host → sidecar：握手 */
    readonly hello: "host.hello";
    /** host → sidecar：存活探测 */
    readonly ping: "host.ping";
    /** host → sidecar：优雅退出 */
    readonly dispose: "host.dispose";
    /** host → sidecar：调用某个服务的方法 { serviceId, method, params } */
    readonly serviceCall: "service.call";
    /** host → sidecar：调用某个能力 { name, args } */
    readonly capabilityCall: "capability.call";
    /** host → sidecar：拉取能力清单（含参数 schema） */
    readonly capabilityList: "capability.list";
    /** sidecar → host：事件通知 { type, payload } */
    readonly event: "host.event";
    readonly channelReady: "channel.ready";
    readonly channelReply: "channel.reply";
    /** host → sidecar：某项设置已更新 { settingsId, values }（无需应答） */
    readonly settingsChanged: "settings.changed";
};
/** sidecar 主动抛给宿主的事件。 */
export interface ExtensionEvent {
    /** 命名空间化的事件名，如 speech.tts.progress */
    type: string;
    payload?: unknown;
}
export declare const ALLOWED_PERMISSIONS: ExtensionPermission[];
/** 校验失败时抛这个，调用方据此给用户一句人话。 */
export declare class ExtensionManifestError extends Error {
    constructor(message: string);
}
/**
 * 把任意 JSON 校验成 ExtensionManifest。
 * 不因未知字段报错（向前兼容：新包可以带宿主还不认识的提示字段）。
 */
export declare function parseManifest(raw: unknown): ExtensionManifest;
/** v1 兼容早期空应答与 pack/api 别名。已声明的身份和版本必须一致。 */
export declare function validateHello(manifest: ExtensionManifest, result: unknown): void;
export interface ExtensionTool {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
}
/** 运行时只可发布清单中同名的工具，清单中的说明和参数优先。 */
export declare function validateCapabilityList(manifest: ExtensionManifest, result: unknown): ExtensionTool[];
/** 只返回声明元数据。依赖按包解析，绝不从主人配置或其他包隐式补齐。 */
export declare function inspectResources(manifest: ExtensionManifest, duplicate: boolean, exists: (file: string) => boolean): {
    key: string;
    title: string;
    kind: "skill" | "mcp" | "persona" | "memory" | "event" | "behavior";
    requires: string[];
    reason: string;
}[];
export interface ChannelContact {
    adapterId: string;
    senderId: string;
    text: string;
}
export declare function hasChannel(manifest: ExtensionManifest): boolean;
export declare class ChannelBridge {
    private readonly seen;
    private readonly busy;
    private readonly manifest;
    constructor(manifest: ExtensionManifest);
    receive(payload: unknown, respond: (contact: ChannelContact) => Promise<string | undefined>, reply: (message: Record<string, string>) => Promise<unknown>): Promise<boolean>;
}
export declare function serviceProbe(hello: unknown, request: (method: string, params: unknown, timeout: number) => Promise<unknown>): (serviceId: string) => Promise<string>;
export declare function checkBindings<T extends {
    key: string;
    provider: string | null;
    state: string;
    reasons: string[];
}>(services: T[], resolve: (packId: string) => ((id: string) => Promise<string>) | undefined): Promise<Awaited<T & {
    health: string;
}>[]>;
export declare class ExtensionRecovery {
    private retry?;
    private timer?;
    private attempts;
    private stableSince?;
    private phase;
    private readonly delays;
    enable(retry: () => Promise<void>): void;
    get status(): string;
    started(): void;
    sleep(): void;
    failed(): void;
    cancel(): void;
}
export declare function capabilitySignature(tools: ExtensionTool[]): string;
export declare function monitorExtension(hello: unknown, busy: () => boolean, ping: () => Promise<unknown>, hung: () => void): () => void;
