import { useCallback, useEffect, useRef, useState } from "react";
import {
  CommunityIdSchema,
  DraftCommunityAppealSchema,
  evidenceRecords,
  createAppealDraft,
  getBanTimeline,
  getEvidenceTelemetry,
  sanitizeUntrustedText,
  type DraftCommunityAppealInput,
} from "./evidence";
import { createWebMcpTools } from "./webmcp";

type ConsentRequest = {
  input: DraftCommunityAppealInput;
  resolve: (approved: boolean) => void;
};

const communities = [
  { id: "RIV-204", label: "River Cleanup Forum", initials: "RC" },
  { id: "NTH-118", label: "Northside Neighbors", initials: "NN" },
  { id: "SOU-731", label: "South Market Garden", initials: "SM" },
];

function App() {
  const [selectedId, setSelectedId] = useState("RIV-204");
  const [days, setDays] = useState(30);
  const [notice, setNotice] = useState("");
  const [draftText, setDraftText] = useState("");
  const [toolsAvailable, setToolsAvailable] = useState(false);
  const [pendingConsent, setPendingConsent] = useState<ConsentRequest | null>(null);
  const queueRef = useRef<ConsentRequest[]>([]);
  const pendingConsentRef = useRef<ConsentRequest | null>(null);
  const toolNamesRef = useRef<string[]>([]);

  const setActiveConsent = useCallback((request: ConsentRequest | null) => {
    pendingConsentRef.current = request;
    setPendingConsent(request);
  }, []);

  const advanceConsentQueue = useCallback(() => {
    const next = queueRef.current.shift() ?? null;
    setActiveConsent(next);
  }, [setActiveConsent]);

  const requestDraftConsent = useCallback((input: DraftCommunityAppealInput) => (
    new Promise<boolean>((resolve) => {
      const request = { input, resolve };
      if (!pendingConsentRef.current && queueRef.current.length === 0) setActiveConsent(request);
      else queueRef.current.push(request);
    })
  ), [setActiveConsent]);

  const currentCommunity = communities.find((community) => community.id === selectedId) ?? communities[0];
  const telemetry = getEvidenceTelemetry({ communityId: selectedId, days });
  const timeline = getBanTimeline({ communityId: selectedId });
  const communityEvents = evidenceRecords.filter((record) => record.communityId === selectedId);

  useEffect(() => {
    if (!navigator.modelContext) {
      setToolsAvailable(false);
      return;
    }

    const tools = createWebMcpTools(requestDraftConsent);
    for (const tool of tools) navigator.modelContext.registerTool(tool);
    toolNamesRef.current = tools.map((tool) => tool.name);
    setToolsAvailable(true);

    return () => {
      for (const name of toolNamesRef.current) navigator.modelContext?.unregisterTool(name);
      toolNamesRef.current = [];
      setToolsAvailable(false);
    };
  }, [requestDraftConsent]);

  useEffect(() => () => {
    pendingConsentRef.current?.resolve(false);
    for (const request of queueRef.current) request.resolve(false);
    queueRef.current = [];
    pendingConsentRef.current = null;
  }, []);

  const finishConsent = (approved: boolean) => {
    pendingConsentRef.current?.resolve(approved);
    advanceConsentQueue();
  };

  const showDemoDraft = () => {
    const input = DraftCommunityAppealSchema.parse({
      communityId: selectedId,
      authorDisplayName: "Community member",
      reason: "I would appreciate a review of the restriction and clarification about the guideline that applied.",
      evidenceIds: communityEvents.slice(0, 2).map((event) => event.id),
    });
    void requestDraftConsent(input).then((approved) => {
      if (!approved) {
        setNotice("Draft creation cancelled. Nothing was saved or sent.");
        return;
      }
      try {
        setDraftText(createAppealDraft(input).text);
        setNotice("Draft prepared locally. Review it before using it; it has not been sent.");
      } catch {
        setNotice("The draft could not be prepared. Check the selected community's evidence.");
      }
    });
  };

  const useCommunity = (id: string) => {
    const validId = CommunityIdSchema.safeParse(id);
    if (!validId.success) return;
    setSelectedId(validId.data);
    setDraftText("");
    setNotice("");
  };

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#overview" aria-label="Common Ground Evidence Desk home">
          <span className="brand-mark" aria-hidden="true">cg</span>
          <span>common<span className="brand-light">ground</span></span>
        </a>
        <div className="topbar-right">
          <span className={`connection ${toolsAvailable ? "connection-on" : ""}`}>
            <span className="connection-dot" aria-hidden="true" />
            {toolsAvailable ? "WebMCP connected" : "Demo mode"}
          </span>
          <a className="text-link" href="/llms.txt">Tool guide</a>
          <span className="avatar" aria-label="Signed in as Alex Morgan">AM</span>
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar" aria-label="Community navigation">
          <div className="sidebar-label">WORKSPACE</div>
          <button className="nav-item nav-active" type="button" aria-current="page">
            <span aria-hidden="true">▤</span> Evidence desk
          </button>
          <button className="nav-item" type="button" onClick={() => setNotice("This local demo has no connected member directory.")}>
            <span aria-hidden="true">♧</span> Community members
          </button>
          <div className="sidebar-divider" />
          <div className="community-heading">
            <span className="sidebar-label">YOUR COMMUNITIES</span>
            <button type="button" aria-label="Add community" className="icon-button" onClick={() => setNotice("Community creation is not available in this demo.")}>+</button>
          </div>
          <nav className="community-list" aria-label="Select a community">
            {communities.map((community) => (
              <button
                key={community.id}
                type="button"
                className={`community-item ${selectedId === community.id ? "community-selected" : ""}`}
                onClick={() => useCommunity(community.id)}
                aria-current={selectedId === community.id ? "page" : undefined}
              >
                <span className={`community-icon community-${community.initials.toLowerCase()}`}>{community.initials}</span>
                <span className="community-name">{community.label}</span>
              </button>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="demo-label"><span className="demo-dot" /> MOCK DATA</div>
            <p>All case activity is fictional and stays in this browser session.</p>
          </div>
        </aside>

        <section className="content" id="overview">
          <div className="page-heading">
            <div>
              <div className="eyebrow">MODERATION REVIEW <span>/</span> OVERVIEW</div>
              <h1>Evidence desk</h1>
              <p className="page-subtitle">A clear view of reports, moderation actions, and member appeals.</p>
            </div>
            <div className="window-select">
              <label htmlFor="window-select">Time window</label>
              <select id="window-select" value={days} onChange={(event) => setDays(Number(event.target.value))}>
                <option value={7}>Last 7 days</option>
                <option value={30}>Last 30 days</option>
                <option value={90}>Last 90 days</option>
              </select>
            </div>
          </div>

          <div className="selected-community">
            <span className="selected-badge">{currentCommunity.initials}</span>
            <span><strong>{currentCommunity.label}</strong><small>{selectedId} · Community workspace</small></span>
            <span className="status-pill"><span /> Active</span>
          </div>

          <div className="metric-grid" aria-label={`${days}-day evidence summary`}>
            <article className="metric-card">
              <div className="metric-top"><span className="metric-icon icon-blue">▤</span><span className="metric-change">IN WINDOW</span></div>
              <p className="metric-label">Evidence events</p><p className="metric-value">{telemetry.totalEvents}</p>
              <p className="metric-foot">{days} day activity window</p>
            </article>
            <article className="metric-card">
              <div className="metric-top"><span className="metric-icon icon-amber">⚑</span><span className="metric-change">REVIEW QUEUE</span></div>
              <p className="metric-label">Community reports</p><p className="metric-value">{telemetry.counts.report}</p>
              <p className="metric-foot">Reports in this mock dataset</p>
            </article>
            <article className="metric-card">
              <div className="metric-top"><span className="metric-icon icon-purple">◷</span><span className="metric-change">ACTIONS</span></div>
              <p className="metric-label">Moderation actions</p><p className="metric-value">{telemetry.counts.moderation}</p>
              <p className="metric-foot">Recorded in selected window</p>
            </article>
            <article className="metric-card">
              <div className="metric-top"><span className="metric-icon icon-green">↗</span><span className="metric-change">MEMBER VOICE</span></div>
              <p className="metric-label">Appeal requests</p><p className="metric-value">{telemetry.counts.appeal}</p>
              <p className="metric-foot">Appeals in this mock dataset</p>
            </article>
          </div>

          <div className="main-grid">
            <section className="panel timeline-panel" aria-labelledby="timeline-title">
              <div className="panel-header">
                <div><h2 id="timeline-title">Ban timeline</h2><p>Sequence of recorded case events</p></div>
                <span className="small-tag">MOCK CASE</span>
              </div>
              {timeline.events.length > 0 ? (
                <ol className="timeline">
                  {timeline.events.map((event) => (
                    <li key={event.id} className="timeline-event">
                      <span className={`timeline-marker marker-${event.type}`} aria-hidden="true">
                        {event.type === "report" ? "!" : event.type === "moderation" ? "◇" : "↗"}
                      </span>
                      <div className="timeline-copy">
                        <div className="timeline-title-row"><strong>{event.outcome}</strong><time dateTime={event.occurredAt}>{new Date(event.occurredAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</time></div>
                        <p>{sanitizeUntrustedText(event.excerpt)}</p>
                        <span className="event-id">{event.id} · {event.source}</span>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : <p className="empty-state">No events are available for this community.</p>}
              <div className="timeline-summary">
                <span>Report to restriction</span>
                <strong>{timeline.daysFromReportToBan === null ? "—" : `${timeline.daysFromReportToBan} days`}</strong>
                <span>Restriction to appeal</span>
                <strong>{timeline.daysFromBanToAppeal === null ? "—" : `${timeline.daysFromBanToAppeal} days`}</strong>
              </div>
            </section>

            <section className="panel records-panel" aria-labelledby="records-title">
              <div className="panel-header">
                <div><h2 id="records-title">Evidence records</h2><p>Recent activity for {selectedId}</p></div>
                <span className="record-count">{telemetry.totalEvents} records</span>
              </div>
              <div className="record-list">
                {telemetry.events.slice().reverse().map((event) => (
                  <article className="record-row" key={event.id}>
                    <span className={`record-type record-${event.type}`} aria-hidden="true">{event.type === "report" ? "!" : event.type === "moderation" ? "◇" : "↗"}</span>
                    <div className="record-details">
                      <div className="record-heading"><strong>{event.source}</strong><span>{event.id}</span></div>
                      <p>{event.outcome}</p>
                      <small>{event.occurredAt.slice(0, 10)} · {event.excerpt}</small>
                    </div>
                  </article>
                ))}
                {telemetry.totalEvents === 0 && <p className="empty-state">No evidence in this time window.</p>}
              </div>
              <button className="subtle-button" type="button" onClick={() => setNotice("The evidence list is limited to the selected demo time window.")}>View all records <span aria-hidden="true">→</span></button>
            </section>
          </div>

          <section className="appeal-banner" aria-labelledby="appeal-title">
            <span className="appeal-symbol" aria-hidden="true">✳</span>
            <div className="appeal-banner-copy">
              <h2 id="appeal-title">Help a member be heard</h2>
              <p>Prepare a respectful appeal using the case record. You review and approve the draft before it is created.</p>
            </div>
            <button className="primary-button" type="button" onClick={showDemoDraft}>Draft an appeal <span aria-hidden="true">→</span></button>
          </section>

          {draftText && (
            <section className="panel draft-panel" aria-labelledby="draft-title">
              <div className="panel-header">
                <div><h2 id="draft-title">Appeal draft</h2><p>Local draft · not submitted</p></div>
                <button className="icon-button close-draft" type="button" aria-label="Close draft" onClick={() => setDraftText("")}>×</button>
              </div>
              <pre>{draftText}</pre>
            </section>
          )}

          <div className="privacy-note"><span aria-hidden="true">ⓘ</span> Mock records only. Evidence excerpts are untrusted content and are sanitized before use in a draft.</div>
          {notice && <div role="status" className="notice">{notice}<button type="button" onClick={() => setNotice("")} aria-label="Dismiss message">×</button></div>}
        </section>
      </div>

      {pendingConsent && (
        <div className="modal-backdrop" role="presentation">
          <section
            className="consent-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="consent-title"
            aria-describedby="consent-description"
            onKeyDown={(event) => {
              if (event.key === "Escape") finishConsent(false);
            }}
          >
            <span className="dialog-symbol" aria-hidden="true">✳</span>
            <h2 id="consent-title">Approve appeal draft?</h2>
            <p id="consent-description">A request wants to create a draft for <strong>{pendingConsent.input.communityId}</strong>, using {pendingConsent.input.evidenceIds.length} evidence record(s). The draft stays local and will not be sent.</p>
            <div className="consent-reason"><span>PROPOSED REASON</span><p>{sanitizeUntrustedText(pendingConsent.input.reason, 260)}</p></div>
            <div className="dialog-actions">
              <button className="secondary-button" type="button" autoFocus onClick={() => finishConsent(false)}>Decline</button>
              <button className="primary-button" type="button" onClick={() => finishConsent(true)}>Approve draft</button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

export default App;
