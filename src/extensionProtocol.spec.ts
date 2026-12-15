import { expect, it } from "vitest";
import { inspectResources, parseManifest, validateHello, validateCapabilityList } from "./extensionProtocol";

const manifest = parseManifest({
    id: "example.tools", version: "1.0.0", apiVersion: 1, name: "Test",
    engine: { runtime: "sidecar", protocol: "jsonrpc-stdio@1", command: "bin/start.js" },
    contributions: [{ type: "capability", id: "demo", description: "Declared" }],
});

it("拒绝不兼容的版本、重复声明和跨平台绝对路径", () => {
    for (const apiVersion of [0, -1, 1.5, "1", 2]) expect(() => parseManifest({ ...manifest, apiVersion })).toThrow();
    expect(() => parseManifest({ ...manifest, contributions: [...manifest.contributions, ...manifest.contributions] })).toThrow();
    for (const command of ["/bin/node", "C:/temp/start", "../other"]) {
        expect(() => parseManifest({ ...manifest, engine: { ...manifest.engine, command } })).toThrow();
    }
});

it("兼容存量握手，拒绝显式失败和身份冲突", () => {
    for (const reply of [{}, { ok: true, packId: manifest.id }, { api: 1, pack: manifest.id }]) validateHello(manifest, reply);
    for (const reply of [null, { ok: false }, { packId: manifest.id, pack: "other" }, { apiVersion: 2 }]) {
        expect(() => validateHello(manifest, reply)).toThrow();
    }
});

it("只允许发布声明过的工具，优先采用清单描述", () => {
    const tool = { name: "demo", description: "Other" };
    expect(validateCapabilityList(manifest, { capabilities: [tool] })[0].description).toBe("Declared");
    for (const capabilities of [[], [tool, tool], [{ name: "self_read" }], [{ ...tool, parameters: [] }], null]) {
        expect(() => validateCapabilityList(manifest, { capabilities })).toThrow();
    }
});

it("资源按包隔离，缺失和循环依赖不借用其他包的资源", () => {
    const item = (id: string, requires: string[] = []) => ({ type: "resource", id, kind: "persona", file: "resources/demo.md", requires });
    const pack = parseManifest({ ...manifest, contributions: [item("demo"), item("a", ["b"]), item("b", ["a"]), item("c", ["external"])] });
    const rows = inspectResources(pack, false, () => true);
    expect(rows.map(r => r.reason)).toEqual(["", "循环依赖", "循环依赖", "缺少包内依赖"]);
    expect(inspectResources({ ...pack, id: "other" }, false, () => true)[0].key).not.toBe(rows[0].key);
    expect(inspectResources(pack, true, () => true)[0].reason).toContain("重复");
    for (const file of ["resources/../config.json", "resources/C:/data", "resources//test", "/etc/test"]) {
        expect(() => parseManifest({ ...manifest, contributions: [{ ...item("bad"), file }] })).toThrow();
    }
});
