import { describe, expect, it, vi } from "vitest";
import { createWebMcpTools } from "./webmcp";

const validAppeal = {
  communityId: "RIV-204",
  authorDisplayName: "Alex",
  reason: "Please review the restriction and explain the guideline.",
  evidenceIds: ["EV-1001"],
};

describe("WebMCP tool contracts", () => {
  it("registers the three tools with strict schemas and correct read-only hints", () => {
    const tools = createWebMcpTools(async () => true);
    expect(tools.map((tool) => tool.name)).toEqual([
      "queryEvidenceTelemetry",
      "compareBanTimeline",
      "draftCommunityAppeal",
    ]);
    expect(tools.map((tool) => tool.annotations.readOnlyHint)).toEqual([true, true, false]);
    expect(tools.every((tool) => tool.inputSchema.additionalProperties === false)).toBe(true);
    expect(tools[0].inputSchema.properties.days).toMatchObject({ minimum: 1, maximum: 90 });
    expect(tools[2].inputSchema.properties.evidenceIds).toMatchObject({ minItems: 1, maxItems: 8 });
  });

  it("validates tool arguments before running and gates draft creation on consent", async () => {
    const requestConsent = vi.fn(async () => false);
    const [query, compare, draft] = createWebMcpTools(requestConsent);

    expect(() => query.execute({ communityId: "RIV-204", days: 30, unexpected: true })).toThrow();
    expect(requestConsent).not.toHaveBeenCalled();
    await expect(draft.execute({ ...validAppeal, evidenceIds: ["EV-2001"] })).rejects.toThrow(/do not belong/);
    expect(requestConsent).not.toHaveBeenCalled();
    expect(query.execute({ communityId: "RIV-204", days: 30 })).toMatchObject({
      communityId: "RIV-204",
      totalEvents: 4,
    });
    expect(compare.execute({ communityId: "RIV-204" })).toMatchObject({
      communityId: "RIV-204",
      daysFromReportToBan: 1,
    });
    await expect(draft.execute(validAppeal)).resolves.toMatchObject({ status: "cancelled" });
    expect(requestConsent).toHaveBeenCalledOnce();

    const approvedDraft = createWebMcpTools(async () => true)[2];
    await expect(approvedDraft.execute(validAppeal)).resolves.toMatchObject({
      status: "drafted",
      draft: { communityId: "RIV-204", evidenceIds: ["EV-1001"] },
    });
  });
});
