"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { loansApi } from "@/lib/api";

interface Loan {
  id: string;
  item_title: string;
  item_code: string;
  status: string;
  requested_at: string;
  due_date: string | null;
  returned_at: string | null;
}

function StatusBadge({ status }: { status: string }) {
  const cls: Record<string, string> = {
    requested: "badge-requested",
    issued: "badge-issued",
    overdue: "badge-overdue",
    returned: "badge-returned",
    lost: "badge-lost",
  };
  return <span className={cls[status] ?? "badge-available"}>{status}</span>;
}

const fmt = (d: string | null) =>
  d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";

export default function MyLoansPage() {
  const [loans, setLoans] = useState<Loan[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loansApi.list({ page_size: 100 }).then((r) => setLoans(r.data.items)).catch(console.error).finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-white">My Loans</h1>
        <p className="mt-1 text-slate-400">{loans.length} loan{loans.length !== 1 ? "s" : ""}</p>
      </div>
      <div>
        <Link href="/catalogue" className="btn-primary">Browse Catalogue →</Link>
      </div>
      {loading ? (
        <div className="flex items-center justify-center h-48"><div className="w-8 h-8 border-4 border-violet-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : loans.length === 0 ? (
        <div className="card text-center py-16 text-slate-400">
          <p className="text-4xl mb-3">📋</p>
          <p>You have no loans yet. Browse the catalogue to request an item.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {loans.map((loan) => (
            <Link key={loan.id} href={`/loans/${loan.id}`} className="card-hover block">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="font-semibold text-white">{loan.item_title}</p>
                  <p className="font-mono text-xs text-slate-500">{loan.item_code}</p>
                </div>
                <div className="text-right">
                  <StatusBadge status={loan.status} />
                  <p className="text-xs text-slate-500 mt-1">
                    {loan.due_date ? `Due ${fmt(loan.due_date)}` : `Requested ${fmt(loan.requested_at)}`}
                  </p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
