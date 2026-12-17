import { expect, it, vi } from "vitest";
import { monitorExtension, ExtensionRecovery, serviceProbe, checkBindings } from "./extensionProtocol";

it("skips legacy and idle services, coalesces probes and rejects stale replies", async () => {
    const request = vi.fn(async () => ({serviceId:"demo",status:"external"}));
    const probe = serviceProbe({serviceChecks:["demo"]}, request);
    const row = {key:"service/demo", state:"running", provider:"test", reasons:[]};
    expect(await serviceProbe({},request)("demo")).toContain("未声明");
    expect((await checkBindings([{...row,state:"idle"}], () => probe))[0].health).toBe("未检查");
    expect(request).not.toHaveBeenCalled();
    let current: typeof probe | undefined = probe;
    const result = checkBindings([row], () => current);
    const second = probe("demo");
    current = undefined;
    expect((await result)[0].health).toContain("已变更");
    expect(await second).toContain("外部连接");
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("service.call", {serviceId:"demo",method:"health",params:{args:[]}}, 2000);
});

it("never forwards arbitrary extension diagnostics", async () => {
    const hello = {serviceChecks:["demo"]};
    for (const raw of [null, {serviceId:"other",status:"local"}, {serviceId:"demo",status:"private"}])
        expect(await serviceProbe(hello, async () => raw)("demo")).toBe("自检响应无效");
    expect(await serviceProbe(hello, async () => { throw Error("private"); })("demo")).toBe("自检失败或超时");
});

it("limits both failed starts and short-lived restarts, and cancels pending recovery", async () => {
    vi.useFakeTimers();
    try {
        const recovery = new ExtensionRecovery();
        const retry = vi.fn(async () => { throw Error("failed"); });
        recovery.failed();
        expect(recovery.status).toBe("");
        recovery.enable(retry);
        recovery.failed();
        recovery.failed();
        for (const delay of [1000, 3000, 10000]) {
            const n = retry.mock.calls.length;
            await vi.advanceTimersByTimeAsync(delay - 1);
            expect(retry).toHaveBeenCalledTimes(n);
            await vi.advanceTimersByTimeAsync(1);
            expect(retry).toHaveBeenCalledTimes(n + 1);
        }
        expect(recovery.status).toContain("手动重启");
        await vi.advanceTimersByTimeAsync(100000);
        expect(retry).toHaveBeenCalledTimes(3);
        const flapping = new ExtensionRecovery();
        const start = vi.fn(async () => {});
        flapping.enable(start);
        flapping.failed();
        await vi.advanceTimersByTimeAsync(1000);
        flapping.failed();
        expect(flapping.status).toContain("2/3");
        await vi.advanceTimersByTimeAsync(63000);
        flapping.failed();
        expect(flapping.status).toContain("1/3");
        flapping.cancel();
        await vi.advanceTimersByTimeAsync(30000);
        expect(start).toHaveBeenCalledTimes(2);
    } finally { vi.useRealTimers(); }
});

it("requires opt-in and two consecutive missed heartbeats outside business calls", async () => {
    vi.useFakeTimers();
    try {
        const ping = vi.fn(async () => ({ok:false}));
        const hung = vi.fn();
        let busy = true;
        monitorExtension({}, () => false, ping, hung);
        const stop = monitorExtension({heartbeat:true}, () => busy, ping, hung);
        await vi.advanceTimersByTimeAsync(45000);
        expect(ping).not.toHaveBeenCalled();
        busy = false;
        await vi.advanceTimersByTimeAsync(15000);
        ping.mockResolvedValueOnce({ok:true});
        await vi.advanceTimersByTimeAsync(30000);
        expect(hung).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(15000);
        expect(hung).toHaveBeenCalledTimes(1);
        stop();
        const cancel = monitorExtension({heartbeat:true}, () => false, ping, hung);
        cancel();
        await vi.advanceTimersByTimeAsync(60000);
        expect(hung).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
});
