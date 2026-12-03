import "server-only";
import type { ContentBlock } from "@/features/studio-content/blocks";
import type { GatewayReply } from "@/features/ai-gateway/contracts";
import type { BrandNavigation, Presentation, SiteInput } from "@/features/brand/contracts";
import type { KnowledgeCitation, KnowledgeScope } from "@/features/knowledge/contracts";
import type { TextChunk } from "./knowledge/parse";

export type StudioCapability = "admin:access" | "content:read" | "content:write" | "content:publish" | "content:delete" |
  "assets:manage" | "knowledge:manage" | "ai:configure" | "site:manage" | "leads:read" | "audit:read";

export interface StudioActor { userId: string; requestId: string }
export interface AuthService {
  requireCapability(request: Request, capability: StudioCapability): Promise<StudioActor>;
}

export interface PublicProject {
  id: string;
  slug: string;
  title: string;
  summary: string;
  englishTitle: string;
  customerName: string | null;
  productionDate: string | null;
  tools: string[];
  projectRole: string;
  tags: string[];
  featured: boolean;
  categories: { slug: string; name: string }[];
  coverAssetId: string | null;
  blocks: ContentBlock[];
}

export interface ContentService {
  getPublishedProject(slug: string): Promise<PublicProject | null>;
  createProject(request: Request, input: unknown): Promise<{ id: string; version: number }>;
  updateProject(request: Request, id: string, input: unknown): Promise<{ version: number }>;
  publishProject(request: Request, id: string, expectedVersion: number): Promise<{ version: number }>;
  hideProject(request: Request, id: string, expectedVersion: number): Promise<{ version: number }>;
  withdrawProject(request: Request, id: string, expectedVersion: number): Promise<{ version: number }>;
  deleteProject(request: Request, id: string, expectedVersion: number): Promise<void>;
}

export interface ChatTurn { role: "user" | "assistant"; text: string }
export type AIStreamEvent =
  | { type: "text"; text: string }
  | { type: "usage"; inputTokens: number; outputTokens: number };
export interface ProviderAdapter {
  testConnection(signal: AbortSignal): Promise<string>;
  stream(input: { modelKey: string; systemPrompt: string; messages: readonly ChatTurn[]; signal: AbortSignal; userId?: string }): AsyncIterable<AIStreamEvent>;
  embed?(input: { modelKey: string; texts: readonly string[]; signal: AbortSignal }): Promise<number[][]>;
}
export interface AIGateway {
  beginChat(actor: StudioActor, input: unknown): Promise<{
    meta: Pick<GatewayReply, "requestId" | "sessionId" | "model">;
    streaming: boolean;
    generate(signal: AbortSignal, onText: (text: string) => void): Promise<GatewayReply>;
  }>;
  readSession(actor: StudioActor, sessionId: string): Promise<{ id: string; expiresAt: Date; messages: ChatTurn[] }>;
  stopChat(actor: StudioActor, requestId: string): Promise<{ stopped: boolean }>;
  testConnection(actor: StudioActor, config: unknown, signal: AbortSignal,
    credentials?: { apiKey?: string; providerId?: string }): Promise<{ proof: string; reply: string }>;
}

export interface KnowledgeAdapter {
  index(input: { documentId: string; documentVersion: number; signal: AbortSignal; onParsedSource: () => Promise<void> }):
    Promise<{ chunks: TextChunk[]; remoteDocumentId: string | null }>;
  search(input: { query: string; scope: KnowledgeScope; baseId?: string; profileVersionId?: string; preview?: boolean; limit: number; signal: AbortSignal }):
    Promise<KnowledgeCitation[]>;
}

export interface SiteConfigService {
  getPublicConfig(preview?: SiteInput): Promise<{
    siteTitle: string;
    defaultDescription: string;
    logoAssetId: string | null;
    ogAssetId: string | null;
    faviconAssetId: string | null;
    heroTitle: string;
    hero: { id: string; kind: "image" | "video" | "model"; mime: string } | null;
    showreelAssetId: string | null;
    showreelUrl: string;
    email: string | null;
    socialLinks: { label: string; href: string }[];
    navigation: readonly BrandNavigation[];
    presentation: Presentation & { focusIcons: Record<string, string> };
  } | null>;
}
