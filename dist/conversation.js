"use strict";
// src/conversation.ts
// Endpoint-neutral contract for assembling and sharing conversational context.
//
// kirari-agent deliberately does not read history or decide privacy. Each host owns
// storage and policy, then passes the resulting immutable snapshot to models and
// extensions through this contract. Capability packages must not depend on a
// particular host, database, or product feature.
Object.defineProperty(exports, "__esModule", { value: true });
exports.conversationHistory = conversationHistory;
exports.conversationSummary = conversationSummary;
exports.createConversationContext = createConversationContext;
/** Convert a context snapshot into canonical chronological model messages. */
function conversationHistory(context) {
    const turns = Array.isArray(context?.recentTurns) ? [...context.recentTurns] : [];
    return turns.sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0));
}
/** Safe plain-text view for surfaces (e.g. summaries) that cannot carry image parts. */
function conversationSummary(context, maxChars = 3000) {
    const limit = Number.isFinite(maxChars) ? Math.max(0, Math.floor(maxChars)) : 3000;
    const lines = [];
    if (context.request)
        lines.push(`当前请求：${context.request}`);
    for (const turn of conversationHistory(context)) {
        const text = typeof turn.content === "string"
            ? turn.content
            : turn.content.filter((p) => p.type === "text").map((p) => p.text || "").join(" ");
        const trimmed = text.trim();
        if (trimmed)
            lines.push(`${turn.role}: ${trimmed}`);
    }
    if (!lines.length || limit === 0)
        return "";
    // The current request is the reason this summary exists: never let old
    // history truncation cut it off. Trim oldest history lines first, keeping
    // the request prefix and the most recent context whenever the budget allows.
    const requestLine = context.request ? lines[0] : null;
    const historyLines = requestLine ? lines.slice(1) : lines.slice();
    const joined = () => (requestLine ? [requestLine, ...historyLines] : historyLines).join("\n");
    while (historyLines.length && joined().length > limit)
        historyLines.shift();
    if (joined().length <= limit)
        return joined();
    // If the request alone exceeds the budget, preserve its beginning rather
    // than returning only a suffix that may omit the actual ask.
    return requestLine ? requestLine.slice(0, limit) : historyLines.join("\n").slice(0, limit);
}
/**
 * Build a canonical context snapshot from host-selected data. This is a pure
 * structural normalizer, not an authorization layer: privacy filtering and token
 * budgeting remain the host's responsibility.
 */
function createConversationContext(input) {
    if (!input || input.version !== 1)
        throw new Error("[conversation-context] version must be 1");
    const sessionId = String(input.sessionId || "").trim();
    if (!sessionId)
        throw new Error("[conversation-context] sessionId must be non-empty");
    if (!input.scene || typeof input.scene.kind !== "string") {
        throw new Error("[conversation-context] scene.kind is required");
    }
    if (!input.trigger || typeof input.trigger.kind !== "string" || !Number.isFinite(input.trigger.occurredAt)) {
        throw new Error("[conversation-context] trigger kind and occurredAt are required");
    }
    return {
        ...input,
        sessionId,
        request: typeof input.request === "string" ? input.request : undefined,
        recentTurns: Array.isArray(input.recentTurns) ? input.recentTurns.slice() : [],
        references: Array.isArray(input.references) ? input.references.slice() : undefined,
    };
}
//# sourceMappingURL=conversation.js.map