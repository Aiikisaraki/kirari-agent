import { describe, expect, it } from "vitest";
import { conversationHistory, conversationSummary, createConversationContext, type ConversationContext } from "./conversation";

const valid: ConversationContext = {
    version: 1,
    sessionId: "chat-1",
    parentSessionId: "chat-1",
    turnId: "turn-1",
    actor: { id: "owner", role: "owner" },
    scene: { kind: "local", isOwner: true },
    trigger: { kind: "user_message", occurredAt: 123 },
    request: "把视频发给我",
    recentTurns: [
        { role: "assistant", content: "我看到一个视频", at: 100 },
        { role: "user", content: "把视频发给我", at: 123 },
    ],
    references: [{ id: "BV1abc", kind: "video", title: "示例视频", content: "实际内容摘要", uri: "https://example.test/video" }],
};

describe("standard conversation context", () => {
    it("preserves the current request, prior turns and explicit references", () => {
        const ctx = createConversationContext(valid);
        expect(ctx.request).toBe("把视频发给我");
        expect(ctx.recentTurns).toHaveLength(2);
        expect(ctx.references?.[0]).toMatchObject({ id: "BV1abc", uri: "https://example.test/video" });
    });

    it("returns independent collection arrays", () => {
        const ctx = createConversationContext(valid);
        expect(ctx.recentTurns).not.toBe(valid.recentTurns);
        expect(ctx.references).not.toBe(valid.references);
    });

    it("sorts history chronologically and keeps a bounded summary", () => {
        const ctx = createConversationContext({ ...valid, recentTurns: [
            { role: "assistant", content: "later", at: 200 },
            { role: "user", content: "earlier", at: 100 },
        ] });
        expect(conversationHistory(ctx).map((turn) => turn.content)).toEqual(["earlier", "later"]);
        expect(conversationSummary(ctx, 18).length).toBeLessThanOrEqual(18);
        expect(conversationSummary(ctx)).toContain("当前请求：把视频发给我");
    });

    it("keeps the current request when a small budget forces history trimming", () => {
        const ctx = createConversationContext({
            ...valid,
            request: "发刚才那条视频",
            recentTurns: [
                { role: "user", content: "很多旧聊天内容不重要", at: 1 },
                { role: "assistant", content: "旧回答", at: 2 },
            ],
        });
        const summary = conversationSummary(ctx, 30);
        expect(summary).toContain("当前请求：发刚才那条视频");
        expect(summary).not.toContain("很多旧聊天内容不重要");
    });

    it("preserves the beginning of an oversized request rather than its suffix", () => {
        const ctx = createConversationContext({ ...valid, request: "请把这条视频的完整链接发给我" });
        const summary = conversationSummary(ctx, 8);
        expect(summary).toHaveLength(8);
        expect(summary.startsWith("当前请求")).toBe(true);
    });

    it("rejects missing session/scene/trigger rather than guessing identity", () => {
        expect(() => createConversationContext({ ...valid, sessionId: " " })).toThrow("sessionId");
        expect(() => createConversationContext({ ...valid, scene: null as never })).toThrow("scene.kind");
        expect(() => createConversationContext({ ...valid, trigger: { kind: "scheduled", occurredAt: Number.NaN } })).toThrow("occurredAt");
    });
});

