"use client";
import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { loansApi, bulkApi } from "@/lib/api";
import { useAuth, isLibrarian } from "@/lib/auth-context";

interface Loan {
  id: string;
  item_title: string;
  item_code: string;
  borrower_name: string;
  status: string;
  requested_at: string;
  due_date: string | null;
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
  d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";

export default function LoansPage() {
  const { user } = useAuth();
  const lib = isLibrarian(user);

  const [loans, setLoans] = useState<Loan[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 20;

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [sortBy, setSortBy] = useState("requested_at");
  const [sortDir, setSortDir] = useState("desc");
  const [loading, setLoading] = useState(true);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkResult, setBulkResult] = useState<Array<{ loan_id: string; success: boolean; message: string }> | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    loansApi
      .list({
        search: search || undefined,
        status: status || undefined,
        sort_by: sortBy,
        sort_dir: sortDir,
        page,
        page_size: PAGE_SIZE,
      })
      .then((r) => {
        setLoans(r.data.items);
        setTotal(r.data.total);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [search, status, sortBy, sortDir, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [search, status, sortBy, sortDir]);

  const toggleSelect = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  };

  const handleBulkReturn = async () => {
    if (selected.size === 0) return;
    setBulkLoading(true);
    try {
      const res = await bulkApi.bulkReturn([...selected]);
      setBulkResult(res.data);
      setSelected(new Set());
      load();
    } catch (err) {
      console.error(err);
    } finally {
      setBulkLoading(false);
    }
  };

  const handleExport = async () => {
    try {
      const res = await bulkApi.export();
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "open_loans.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
    }
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold text-white">Loans</h1>
          <p className="mt-1 text-slate-400">{total} total match{total !== 1 ? "es" : ""}</p>
        </div>
        {lib && (
          <button id="export-btn" onClick={handleExport} className="btn-secondary">
            📤 Export Open Loans
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap items-center">
        <input
          className="input max-w-xs"
          placeholder="Search item or borrower…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className="input max-w-40" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          <option value="requested">Requested</option>
          <option value="issued">Issued</option>
          <option value="overdue">Overdue</option>
          <option value="returned">Returned</option>
          <option value="lost">Lost</option>
        </select>
        <select className="input max-w-44" value={`${sortBy}_${sortDir}`} onChange={(e) => {
          const [col, dir] = e.target.value.split("_");
          setSortBy(col); setSortDir(dir);
        }}>
          <option value="requested_at_desc">Newest first</option>
          <option value="requested_at_asc">Oldest first</option>
          <option value="due_date_asc">Due date ↑</option>
          <option value="due_date_desc">Due date ↓</option>
        </select>
        {lib && selected.size > 0 && (
          <button
            id="bulk-return-btn"
            onClick={handleBulkReturn}
            disabled={bulkLoading}
            className="btn-success"
          >
            ✅ Return {selected.size} selected
          </button>
        )}
      </div>

      {/* Bulk result */}
      {bulkResult && (
        <div className="card border-emerald-500/30 space-y-1">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Bulk Return Results</h3>
            <button onClick={() => setBulkResult(null)} className="btn-ghost text-xs py-1">Dismiss</button>
          </div>
          {bulkResult.map((r) => (
            <p key={r.loan_id} className={`text-xs ${r.success ? "text-emerald-400" : "text-red-400"}`}>
              {r.success ? "✅" : "❌"} {r.message}
            </p>
          ))}
        </div>
      )}

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center h-48">
          <div className="w-8 h-8 border-4 border-violet-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : loans.length === 0 ? (
        <div className="card text-center py-16 text-slate-400">
          <p className="text-4xl mb-3">🔖</p>
          <p>No loans found.</p>
        </div>
      ) : (
        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                {lib && <th className="w-8"><input type="checkbox" className="accent-violet-500" onChange={(e) => {
                  if (e.target.checked) setSelected(new Set(loans.filter(l => l.status === "issued").map(l => l.id)));
                  else setSelected(new Set());
                }} /></th>}
                <th>Item</th>
                {lib && <th>Borrower</th>}
                <th>Status</th>
                <th>Requested</th>
                <th>Due</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {loans.map((loan) => (
                <tr key={loan.id}>
                  {lib && (
                    <td>
                      {loan.status === "issued" && (
                        <input
                          type="checkbox"
                          className="accent-violet-500"
                          checked={selected.has(loan.id)}
                          onChange={() => toggleSelect(loan.id)}
                        />
                      )}
                    </td>
                  )}
                  <td>
                    <div className="font-medium text-slate-200">{loan.item_title}</div>
                    <div className="font-mono text-xs text-slate-500">{loan.item_code}</div>
                  </td>
                  {lib && <td className="text-slate-300">{loan.borrower_name}</td>}
                  <td><StatusBadge status={loan.status} /></td>
                  <td className="text-slate-400">{fmt(loan.requested_at)}</td>
                  <td className="text-slate-400">{fmt(loan.due_date)}</td>
                  <td>
                    <Link href={`/loans/${loan.id}`} className="btn-ghost text-xs py-1 px-2">View</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-slate-400">
            Page {page} of {totalPages} · {total} results
          </p>
          <div className="flex gap-2">
            <button className="btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              ← Prev
            </button>
            <button className="btn-secondary" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
              Next →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
