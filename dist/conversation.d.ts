import type { MessageContent, MessageExtras } from "./types";
export type ConversationActor = {
    /** Stable, host-defined identifier. Omit when unavailable; never infer from content. */
    id?: string;
    role?: string;
    displayName?: string;
};
export type ConversationScene = {
    kind: "local" | "private" | "group" | "channel" | "background" | "unknown";
    id?: string;
    name?: string;
    /** Explicit host decision; extension code must not infer ownership from sessionId. */
    isOwner?: boolean;
};
export type ConversationTrigger = {
    kind: "user_message" | "scheduled" | "proactive" | "extension" | "resume";
    source?: string;
    occurredAt: number;
};
export type ConversationTurn = {
    role: "user" | "assistant" | "tool";
    content: MessageContent;
    at?: number;
    source?: string;
    extras?: MessageExtras;
};
/** Provenance-bearing material the host explicitly selected for this turn. */
export type ConversationReference = {
    id: string;
    kind: string;
    title?: string;
    content: string;
    uri?: string;
    occurredAt?: number;
};
/** Read-only snapshot prepared by a host for a single model/tool turn. */
export type ConversationContext = {
    version: 1;
    sessionId: string;
    /** Original user session for background work; not a synthetic transcript. */
    parentSessionId?: string;
    turnId?: string;
    actor?: ConversationActor;
    scene: ConversationScene;
    trigger: ConversationTrigger;
    /** The current explicit user request. Background turns may omit it. */
    request?: string;
    /** Completed, policy-filtered turns, chronological and bounded by the host. */
    recentTurns: readonly ConversationTurn[];
    /** Current model request messages when tools are in flight; host controls disclosure. */
    messages?: readonly unknown[];
    /** Explicitly selected supporting materials, not an unfiltered memory dump. */
    references?: readonly ConversationReference[];
};
export type ConversationContextQuery = {
    sessionId: string;
    before?: number;
    limit?: number;
    scene: ConversationScene;
    actor?: ConversationActor;
};
/** Storage/policy adapter implemented by each host, never by extension packages. */
export interface ConversationContextProvider {
    loadRecentTurns(query: ConversationContextQuery): Promise<readonly ConversationTurn[]>;
}
/** Convert a context snapshot into canonical chronological model messages. */
export declare function conversationHistory(context: ConversationContext): ConversationTurn[];
/** Safe plain-text view for surfaces (e.g. summaries) that cannot carry image parts. */
export declare function conversationSummary(context: ConversationContext, maxChars?: number): string;
/**
 * Build a canonical context snapshot from host-selected data. This is a pure
 * structural normalizer, not an authorization layer: privacy filtering and token
 * budgeting remain the host's responsibility.
 */
export declare function createConversationContext(input: ConversationContext): ConversationContext;
