"use client";
import { useEffect, useState } from "react";
import { alertsApi } from "@/lib/api";

interface Alert {
  loan_id: string;
  item_id: string;
  item_title: string;
  item_code: string;
  borrower_name: string;
  due_date: string;
  days_overdue: number;
}

export default function AlertsPage() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);
  const [dismissing, setDismissing] = useState<Set<string>>(new Set());

  const load = () => {
    alertsApi.list().then((r) => setAlerts(r.data)).catch(console.error).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const dismiss = async (loanId: string) => {
    setDismissing((prev) => new Set(prev).add(loanId));
    try {
      await alertsApi.dismiss(loanId);
      setAlerts((prev) => prev.filter((a) => a.loan_id !== loanId));
    } catch (err) {
      console.error(err);
    } finally {
      setDismissing((prev) => { const n = new Set(prev); n.delete(loanId); return n; });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-white">Overdue Alerts</h1>
        <p className="mt-1 text-slate-400">
          {alerts.length} active alert{alerts.length !== 1 ? "s" : ""}
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-48">
          <div className="w-8 h-8 border-4 border-violet-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : alerts.length === 0 ? (
        <div className="card text-center py-16">
          <p className="text-4xl mb-3">🎉</p>
          <p className="text-slate-300 font-semibold">No overdue alerts</p>
          <p className="text-slate-500 text-sm mt-1">All loans are within their due dates.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {alerts.map((alert) => (
            <div key={alert.loan_id} className="card border-red-700/30 flex items-center gap-4">
              <div className="flex-1 min-w-0 grid sm:grid-cols-3 gap-2">
                <div>
                  <p className="font-semibold text-white truncate">{alert.item_title}</p>
                  <p className="font-mono text-xs text-slate-500">{alert.item_code}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Borrower</p>
                  <p className="text-slate-200">{alert.borrower_name}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Overdue by</p>
                  <p className="text-red-400 font-semibold">{alert.days_overdue} day{alert.days_overdue !== 1 ? "s" : ""}</p>
                </div>
              </div>
              <button
                id={`dismiss-${alert.loan_id}`}
                onClick={() => dismiss(alert.loan_id)}
                disabled={dismissing.has(alert.loan_id)}
                className="btn-ghost text-xs py-1.5 shrink-0"
              >
                {dismissing.has(alert.loan_id) ? "…" : "Dismiss"}
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="card bg-[#1a1a2e] border-slate-700/30">
        <p className="text-xs text-slate-500">
          <strong className="text-slate-400">Note:</strong> Dismissing an alert only hides it for this loan.
          If this item is later issued again on a new loan that also becomes overdue, the alert will reappear automatically.
        </p>
      </div>
    </div>
  );
}
