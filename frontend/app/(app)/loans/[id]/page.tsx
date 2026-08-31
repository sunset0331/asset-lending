"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { loansApi } from "@/lib/api";
import { useAuth, isLibrarian } from "@/lib/auth-context";

interface LoanEvent {
  id: string;
  event_type: string;
  actor_name: string;
  note: string | null;
  created_at: string;
}

interface LoanDetail {
  id: string;
  item_id: string;
  item_title: string;
  item_code: string;
  borrower_name: string;
  borrower_email: string;
  issued_by_name: string | null;
  status: string;
  requested_at: string;
  issued_at: string | null;
  due_date: string | null;
  returned_at: string | null;
  events: LoanEvent[];
}

function StatusBadge({ status }: { status: string }) {
  const cls = {
    requested: "badge-requested",
    issued: "badge-issued",
    overdue: "badge-overdue",
    returned: "badge-returned",
    lost: "badge-lost",
  }[status] ?? "badge-available";
  return <span className={cls}>{status}</span>;
}

const fmt = (d: string | null) =>
  d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

const EVENT_ICONS: Record<string, string> = {
  requested: "📝",
  issued: "✅",
  returned: "📥",
  lost: "❌",
  note_added: "💬",
};

export default function LoanDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const lib = isLibrarian(user);
  const router = useRouter();

  const [loan, setLoan] = useState<LoanDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const load = () => {
    loansApi.get(id).then((r) => setLoan(r.data)).catch(console.error).finally(() => setLoading(false));
  };
  useEffect(load, [id]);

  const doAction = async (fn: () => Promise<unknown>) => {
    setActionLoading(true);
    setError("");
    try {
      await fn();
      load();
    } catch (err: unknown) {
      setError((err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ?? "Action failed");
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) return <div className="flex items-center justify-center h-48"><div className="w-8 h-8 border-4 border-violet-500 border-t-transparent rounded-full animate-spin" /></div>;
  if (!loan) return <p className="text-red-400">Loan not found.</p>;

  const canIssue = lib && loan.status === "requested";
  const canReturn = lib && loan.status === "issued";
  const canLost = lib && loan.status === "issued";

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <Link href="/loans" className="text-sm text-slate-400 hover:text-slate-200">← Loans</Link>
        <h1 className="mt-2 text-3xl font-bold text-white">{loan.item_title}</h1>
        <div className="mt-2 flex items-center gap-3">
          <span className="font-mono text-sm text-slate-400">{loan.item_code}</span>
          <StatusBadge status={loan.status} />
        </div>
      </div>

      {/* Details card */}
      <div className="card grid sm:grid-cols-2 gap-4">
        <div>
          <p className="label">Borrower</p>
          <p className="text-slate-200">{loan.borrower_name}</p>
          <p className="text-xs text-slate-500">{loan.borrower_email}</p>
        </div>
        <div>
          <p className="label">Issued by</p>
          <p className="text-slate-200">{loan.issued_by_name ?? "—"}</p>
        </div>
        <div>
          <p className="label">Requested</p>
          <p className="text-slate-200">{fmt(loan.requested_at)}</p>
        </div>
        <div>
          <p className="label">Issued at</p>
          <p className="text-slate-200">{fmt(loan.issued_at)}</p>
        </div>
        <div>
          <p className="label">Due date</p>
          <p className={`text-slate-200 ${loan.status === "overdue" ? "text-red-400" : ""}`}>{fmt(loan.due_date)}</p>
        </div>
        <div>
          <p className="label">Returned at</p>
          <p className="text-slate-200">{fmt(loan.returned_at)}</p>
        </div>
      </div>

      {/* Librarian actions */}
      {lib && (canIssue || canReturn || canLost) && (
        <div className="card border-violet-500/30 space-y-4">
          <h2 className="text-base font-semibold text-white">Actions</h2>
          {error && <p className="text-sm text-red-400 bg-red-900/20 border border-red-700/30 rounded-lg px-3 py-2">{error}</p>}

          {canIssue && (
            <div className="space-y-3">
              <div>
                <label className="label">Due Date *</label>
                <input type="datetime-local" className="input max-w-xs" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required />
              </div>
              <div>
                <label className="label">Note (optional)</label>
                <input className="input" placeholder="e.g. Condition checked" value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
              <button
                id="issue-btn"
                className="btn-primary"
                disabled={!dueDate || actionLoading}
                onClick={() => doAction(() => loansApi.issue(id, { due_date: new Date(dueDate).toISOString(), note: note || undefined }))}
              >
                {actionLoading ? "Processing…" : "✅ Issue Loan"}
              </button>
            </div>
          )}

          {(canReturn || canLost) && (
            <div className="space-y-3">
              <div>
                <label className="label">Note (optional)</label>
                <input className="input" placeholder="Add a note…" value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
              <div className="flex gap-2">
                {canReturn && (
                  <button
                    id="return-btn"
                    className="btn-success"
                    disabled={actionLoading}
                    onClick={() => doAction(() => loansApi.return(id, { note: note || undefined }))}
                  >
                    {actionLoading ? "Processing…" : "📥 Process Return"}
                  </button>
                )}
                {canLost && (
                  <button
                    id="lost-btn"
                    className="btn-danger"
                    disabled={actionLoading}
                    onClick={() => { if (confirm("Mark this item as lost?")) doAction(() => loansApi.lost(id, { note: note || undefined })); }}
                  >
                    Mark Lost
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Immutable timeline */}
      <div className="card">
        <h2 className="mb-4 text-base font-semibold text-white">Timeline</h2>
        {loan.events.length === 0 ? (
          <p className="text-slate-500 text-sm">No events recorded.</p>
        ) : (
          <ol className="relative space-y-4 border-l border-[#2d2d4e] pl-6">
            {loan.events.map((e) => (
              <li key={e.id} className="relative">
                <span className="absolute -left-[1.6rem] flex h-6 w-6 items-center justify-center rounded-full bg-[#1a1a2e] border border-[#2d2d4e] text-xs">
                  {EVENT_ICONS[e.event_type] ?? "•"}
                </span>
                <div>
                  <p className="text-sm font-semibold text-slate-200 capitalize">{e.event_type.replace("_", " ")}</p>
                  <p className="text-xs text-slate-500">by {e.actor_name} · {fmt(e.created_at)}</p>
                  {e.note && <p className="mt-1 text-sm text-slate-400 italic">"{e.note}"</p>}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
