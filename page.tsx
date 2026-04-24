"use client";

import { useEffect, useState, useCallback } from "react";
import styles from "./page.module.css";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Draft {
  id: number;
  created_at: string;
  status: "pending" | "approved" | "rejected";
  email_subject: string;
  email_body: string;
  sender: string;
  draft_body: string;
  file_ids: string[];
  reasoning: string;
  nylas_thread_id: string | null;
}

interface Stats {
  pending: number;
  approved: number;
  rejected: number;
  total: number;
}

interface SimulateForm {
  subject: string;
  body: string;
  sender: string;
}

// ─── Simulate Panel ───────────────────────────────────────────────────────────

const PRESETS = [
  {
    label: "File request",
    subject: "Q3 Financial Report",
    body: "Hi,\n\nHope you're well. Could you please share the Q3 financial report we discussed last week? I need it for the board meeting tomorrow morning.\n\nThanks,\nSarah",
    sender: "sarah@acmecorp.com",
  },
  {
    label: "Project proposal",
    subject: "Partnership Proposal Review",
    body: "Hello,\n\nI wanted to follow up on the partnership proposal I sent over last Thursday. Could you share the updated version with the revised pricing section?\n\nBest,\nMarcus",
    sender: "marcus@ventures.io",
  },
  {
    label: "Meeting follow-up",
    subject: "Following up from yesterday's call",
    body: "Hi team,\n\nGreat call yesterday. Could you send over the product roadmap deck and the customer research findings we reviewed? I'd like to share with my team.\n\nCheers,\nPriya",
    sender: "priya@startup.ai",
  },
];

function SimulatePanel({ onNewDraft }: { onNewDraft: () => void }) {
  const [form, setForm] = useState<SimulateForm>({
    subject: PRESETS[0].subject,
    body: PRESETS[0].body,
    sender: PRESETS[0].sender,
  });
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const loadPreset = (idx: number) => {
    const p = PRESETS[idx];
    setForm({ subject: p.subject, body: p.body, sender: p.sender });
    setResult(null);
  };

  const submit = async () => {
    if (!form.subject.trim() || !form.body.trim()) return;
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch(`${API}/simulate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (res.ok) {
        setResult("success");
        onNewDraft();
      } else {
        setResult("error");
      }
    } catch {
      setResult("error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.simulatePanel}>
      <div className={styles.panelHeader}>
        <div className={styles.panelDot} style={{ background: "var(--blue)" }} />
        <span className={styles.panelTitle}>Simulate incoming email</span>
      </div>

      <div className={styles.presetRow}>
        {PRESETS.map((p, i) => (
          <button key={i} className={styles.presetBtn} onClick={() => loadPreset(i)}>
            {p.label}
          </button>
        ))}
      </div>

      <div className={styles.fieldGroup}>
        <label className={styles.label}>From</label>
        <input
          className={styles.input}
          value={form.sender}
          onChange={e => setForm(f => ({ ...f, sender: e.target.value }))}
          placeholder="sender@example.com"
        />
      </div>
      <div className={styles.fieldGroup}>
        <label className={styles.label}>Subject</label>
        <input
          className={styles.input}
          value={form.subject}
          onChange={e => setForm(f => ({ ...f, subject: e.target.value }))}
          placeholder="Email subject"
        />
      </div>
      <div className={styles.fieldGroup}>
        <label className={styles.label}>Body</label>
        <textarea
          className={styles.textarea}
          value={form.body}
          onChange={e => setForm(f => ({ ...f, body: e.target.value }))}
          rows={5}
          placeholder="Email body..."
        />
      </div>

      <button className={styles.sendBtn} onClick={submit} disabled={loading}>
        {loading ? (
          <span className={styles.spinner} />
        ) : (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
        )}
        {loading ? "Processing…" : "Run agent"}
      </button>

      {result === "success" && (
        <div className={styles.resultSuccess}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M20 6L9 17l-5-5"/></svg>
          Agent ran — draft staged for review
        </div>
      )}
      {result === "error" && (
        <div className={styles.resultError}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          Failed — is the backend running?
        </div>
      )}
    </div>
  );
}

// ─── Draft Card ───────────────────────────────────────────────────────────────

function DraftCard({
  draft,
  onAction,
  onDelete,
}: {
  draft: Draft;
  onAction: (id: number, action: "approved" | "rejected") => Promise<void>;
  onDelete: (id: number) => void;
}) {
  const [actioning, setActioning] = useState(false);
  const [expanded, setExpanded] = useState(true);

  const handle = async (action: "approved" | "rejected") => {
    setActioning(true);
    await onAction(draft.id, action);
    setActioning(false);
  };

  const statusColor =
    draft.status === "approved" ? "var(--accent)" :
    draft.status === "rejected" ? "var(--red)" : "var(--amber)";

  const ts = new Date(draft.created_at);
  const timeStr = ts.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const dateStr = ts.toLocaleDateString([], { month: "short", day: "numeric" });

  return (
    <div className={`${styles.card} ${!expanded ? styles.cardCollapsed : ""}`}>
      {/* Card header */}
      <div className={styles.cardHeader} onClick={() => setExpanded(e => !e)}>
        <div className={styles.cardMeta}>
          <span className={styles.cardStatus} style={{ background: `${statusColor}22`, color: statusColor, borderColor: `${statusColor}44` }}>
            {draft.status}
          </span>
          <span className={styles.cardSubject}>{draft.email_subject}</span>
        </div>
        <div className={styles.cardHeaderRight}>
          <span className={styles.cardTime}>{dateStr} · {timeStr}</span>
          {draft.sender && <span className={styles.cardSender}>{draft.sender}</span>}
          <svg
            className={`${styles.chevron} ${expanded ? styles.chevronOpen : ""}`}
            width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          ><path d="M6 9l6 6 6-6"/></svg>
        </div>
      </div>

      {expanded && (
        <div className={styles.cardBody}>
          {/* Reasoning pill */}
          <div className={styles.reasoningRow}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--blue)" strokeWidth="2.5"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>
            <span className={styles.reasoningText}>{draft.reasoning}</span>
          </div>

          {/* Two panels */}
          <div className={styles.panels}>
            <div className={styles.panel}>
              <div className={styles.panelLabel}>Original email</div>
              <div className={styles.panelContent}>{draft.email_body}</div>
            </div>
            <div className={`${styles.panel} ${styles.panelRight}`}>
              <div className={styles.panelLabel} style={{ color: "var(--accent)" }}>AI drafted reply</div>
              <div className={styles.panelContent}>{draft.draft_body}</div>

              {draft.file_ids.length > 0 && (
                <div className={styles.fileChips}>
                  <span className={styles.fileChipLabel}>Retrieved from Drive:</span>
                  {draft.file_ids.map(fid => (
                    <a
                      key={fid}
                      href={`https://drive.google.com/file/d/${fid}/view`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.fileChip}
                    >
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                      {fid.slice(0, 14)}…
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Actions */}
          {draft.status === "pending" ? (
            <div className={styles.actions}>
              <button className={styles.rejectBtn} onClick={() => handle("rejected")} disabled={actioning}>
                Reject
              </button>
              <button className={styles.approveBtn} onClick={() => handle("approved")} disabled={actioning}>
                {actioning ? <span className={styles.spinner} /> : (
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
                )}
                Approve &amp; send
              </button>
            </div>
          ) : (
            <div className={styles.actions}>
              <button className={styles.deleteBtn} onClick={() => onDelete(draft.id)}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>
                Delete
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

type TabFilter = "pending" | "approved" | "rejected";

export default function Home() {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [filter, setFilter] = useState<TabFilter>("pending");
  const [loading, setLoading] = useState(true);
  const [showSimulate, setShowSimulate] = useState(true);

  const fetchDrafts = useCallback(async (status: string) => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/drafts?status=${status}`);
      const data = await res.json();
      setDrafts(data);
    } catch { /* silently fail */ }
    setLoading(false);
  }, []);

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch(`${API}/stats`);
      setStats(await res.json());
    } catch { /* silently fail */ }
  }, []);

  useEffect(() => {
    fetchDrafts(filter);
    fetchStats();
  }, [filter, fetchDrafts, fetchStats]);

  // Auto-poll for new drafts every 8s
  useEffect(() => {
    const interval = setInterval(() => {
      fetchDrafts(filter);
      fetchStats();
    }, 8000);
    return () => clearInterval(interval);
  }, [filter, fetchDrafts, fetchStats]);

  const handleAction = async (id: number, action: "approved" | "rejected") => {
    await fetch(`${API}/drafts/${id}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ draft_id: id, action }),
    });
    setDrafts(prev => prev.filter(d => d.id !== id));
    fetchStats();
  };

  const handleDelete = async (id: number) => {
    await fetch(`${API}/drafts/${id}`, { method: "DELETE" });
    setDrafts(prev => prev.filter(d => d.id !== id));
    fetchStats();
  };

  const tabs: TabFilter[] = ["pending", "approved", "rejected"];

  return (
    <div className={styles.root}>
      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.logo}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>
          </div>
          <div>
            <h1 className={styles.appName}>Bionic Inbox</h1>
            <p className={styles.appTagline}>Execution-first AI · Human-in-the-loop</p>
          </div>
        </div>

        <div className={styles.headerStats}>
          {stats && (
            <>
              <div className={styles.stat}>
                <span className={styles.statNum} style={{ color: "var(--amber)" }}>{stats.pending}</span>
                <span className={styles.statLabel}>pending</span>
              </div>
              <div className={styles.stat}>
                <span className={styles.statNum} style={{ color: "var(--accent)" }}>{stats.approved}</span>
                <span className={styles.statLabel}>approved</span>
              </div>
              <div className={styles.stat}>
                <span className={styles.statNum} style={{ color: "var(--muted)" }}>{stats.total}</span>
                <span className={styles.statLabel}>total</span>
              </div>
            </>
          )}
          <button className={styles.iconBtn} onClick={() => { fetchDrafts(filter); fetchStats(); }} title="Refresh">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/></svg>
          </button>
          <button
            className={`${styles.iconBtn} ${showSimulate ? styles.iconBtnActive : ""}`}
            onClick={() => setShowSimulate(s => !s)}
            title="Toggle simulator"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>
          </button>
        </div>
      </header>

      <div className={styles.layout}>
        {/* Sidebar simulator */}
        {showSimulate && (
          <aside className={styles.sidebar}>
            <SimulatePanel onNewDraft={() => { fetchDrafts(filter); fetchStats(); }} />
          </aside>
        )}

        {/* Main content */}
        <main className={styles.main}>
          {/* Tabs */}
          <div className={styles.tabs}>
            {tabs.map(t => (
              <button
                key={t}
                className={`${styles.tab} ${filter === t ? styles.tabActive : ""}`}
                onClick={() => setFilter(t)}
              >
                {t}
                {stats && (
                  <span className={styles.tabCount}>
                    {t === "pending" ? stats.pending : t === "approved" ? stats.approved : stats.rejected}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Draft list */}
          {loading ? (
            <div className={styles.empty}>
              <span className={styles.spinner} style={{ width: 24, height: 24 }} />
            </div>
          ) : drafts.length === 0 ? (
            <div className={styles.empty}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--border2)" strokeWidth="1.5"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>
              <p className={styles.emptyText}>No {filter} drafts</p>
              {filter === "pending" && (
                <p className={styles.emptyHint}>Simulate an email to see the agent in action →</p>
              )}
            </div>
          ) : (
            <div className={styles.draftList}>
              {drafts.map(d => (
                <DraftCard
                  key={d.id}
                  draft={d}
                  onAction={handleAction}
                  onDelete={handleDelete}
                />
              ))}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
