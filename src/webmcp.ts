import {
  CompareBanTimelineSchema,
  DraftCommunityAppealSchema,
  QueryEvidenceTelemetrySchema,
  createAppealDraft,
  getBanTimeline,
  getEvidenceTelemetry,
  validateEvidenceReferences,
  type DraftCommunityAppealInput,
} from "./evidence";

export type JsonSchemaProperty = {
  type: "string" | "integer" | "array";
  description?: string;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  items?: { type: "string"; pattern?: string };
};

export type JsonSchema = {
  type: "object";
  properties: Record<string, JsonSchemaProperty>;
  required: string[];
  additionalProperties: false;
};

export type WebMCPTool = {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  annotations: { readOnlyHint: boolean };
  execute: (input: unknown) => Promise<unknown> | unknown;
};

export type ModelContext = {
  registerTool: (tool: WebMCPTool) => void;
  unregisterTool: (name: string) => void;
};

declare global {
  interface Navigator {
    modelContext?: ModelContext;
  }
}

const queryInputSchema: JsonSchema = {
  type: "object",
  properties: {
    communityId: {
      type: "string",
      description: "Community identifier such as RIV-204.",
      pattern: "^[A-Z]{3}-\\d{3}$",
    },
    days: { type: "integer", description: "Lookback window from 1 to 90 days.", minimum: 1, maximum: 90 },
  },
  required: ["communityId", "days"],
  additionalProperties: false,
};

const communityInputSchema: JsonSchema = {
  type: "object",
  properties: {
    communityId: {
      type: "string",
      description: "Community identifier such as RIV-204.",
      pattern: "^[A-Z]{3}-\\d{3}$",
    },
  },
  required: ["communityId"],
  additionalProperties: false,
};

const appealInputSchema: JsonSchema = {
  type: "object",
  properties: {
    communityId: {
      type: "string",
      description: "Community identifier such as RIV-204.",
      pattern: "^[A-Z]{3}-\\d{3}$",
    },
    authorDisplayName: { type: "string", description: "Name to use in the draft.", minLength: 1, maxLength: 80 },
    reason: { type: "string", description: "At least 20 characters explaining the review request.", minLength: 20, maxLength: 1200 },
    evidenceIds: {
      type: "array",
      description: "Evidence record IDs from this community.",
      minItems: 1,
      maxItems: 8,
      items: { type: "string", pattern: "^EV-\\d{4}$" },
    },
  },
  required: ["communityId", "authorDisplayName", "reason", "evidenceIds"],
  additionalProperties: false,
};

export type DraftConsent = (input: DraftCommunityAppealInput) => Promise<boolean>;

export function createWebMcpTools(requestConsent: DraftConsent): WebMCPTool[] {
  return [
    {
      name: "queryEvidenceTelemetry",
      description: "Read mock report, moderation, and appeal counts and records for one community.",
      inputSchema: queryInputSchema,
      annotations: { readOnlyHint: true },
      execute: (input) => getEvidenceTelemetry(QueryEvidenceTelemetrySchema.parse(input)),
    },
    {
      name: "compareBanTimeline",
      description: "Read the chronological mock report, restriction, and appeal timeline for one community.",
      inputSchema: communityInputSchema,
      annotations: { readOnlyHint: true },
      execute: (input) => getBanTimeline(CompareBanTimelineSchema.parse(input)),
    },
    {
      name: "draftCommunityAppeal",
      description: "Prepare a local appeal draft after explicit human approval. Does not submit or send it.",
      inputSchema: appealInputSchema,
      annotations: { readOnlyHint: false },
      execute: async (input) => {
        const parsed = DraftCommunityAppealSchema.parse(input);
        validateEvidenceReferences(parsed.communityId, parsed.evidenceIds);
        const approved = await requestConsent(parsed);
        if (!approved) return { status: "cancelled", message: "The user declined to create this local draft." };
        return { status: "drafted", draft: createAppealDraft(parsed) };
      },
    },
  ];
}
