"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { catalogueApi, loansApi } from "@/lib/api";
import { useAuth, isLibrarian } from "@/lib/auth-context";

interface Loan {
  id: string;
  borrower_name: string;
  status: string;
  requested_at: string;
  issued_at: string | null;
  due_date: string | null;
  returned_at: string | null;
}

interface Item {
  id: string;
  title: string;
  category: string;
  code: string;
  archived: boolean;
  open_loan: string | null;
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

export default function ItemDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const lib = isLibrarian(user);

  const [item, setItem] = useState<Item | null>(null);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      catalogueApi.get(id),
      loansApi.byItem(id),
    ])
      .then(([itemRes, loansRes]) => {
        setItem(itemRes.data);
        setLoans(loansRes.data);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [id]);

  const handleRequest = async () => {
    try {
      await loansApi.create({ item_id: id });
      router.push("/my-loans");
    } catch (err: unknown) {
      alert((err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ?? "Failed");
    }
  };

  if (loading)
    return (
      <div className="flex items-center justify-center h-48">
        <div className="w-8 h-8 border-4 border-violet-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );

  if (!item) return <p className="text-red-400">Item not found.</p>;

  const canRequest = !lib && !item.archived && !item.open_loan;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <Link href="/catalogue" className="text-sm text-slate-400 hover:text-slate-200">← Catalogue</Link>
          <h1 className="mt-2 text-3xl font-bold text-white">{item.title}</h1>
          <div className="mt-2 flex items-center gap-3">
            <span className="font-mono text-sm text-slate-400">{item.code}</span>
            <span className="text-slate-600">·</span>
            <span className="text-sm text-slate-400">{item.category}</span>
            {item.archived && <span className="badge bg-slate-700 text-slate-400">Archived</span>}
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          {lib && (
            <Link href={`/catalogue/${id}/edit`} className="btn-secondary">Edit Item</Link>
          )}
          {canRequest && (
            <button id="request-btn" onClick={handleRequest} className="btn-primary">
              Request Item
            </button>
          )}
          {item.open_loan && !lib && (
            <span className="badge-issued">Currently {item.open_loan}</span>
          )}
        </div>
      </div>

      {/* Loan history */}
      <div className="card">
        <h2 className="mb-4 text-base font-semibold text-white">
          Loan History <span className="text-slate-500 text-sm">({loans.length})</span>
        </h2>
        {loans.length === 0 ? (
          <p className="text-slate-500 text-sm">No loans yet.</p>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Borrower</th>
                  <th>Status</th>
                  <th>Requested</th>
                  <th>Due</th>
                  <th>Returned</th>
                  {lib && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {loans.map((loan) => (
                  <tr key={loan.id}>
                    <td className="font-medium text-slate-200">{loan.borrower_name}</td>
                    <td><StatusBadge status={loan.status} /></td>
                    <td className="text-slate-400">{fmt(loan.requested_at)}</td>
                    <td className="text-slate-400">{fmt(loan.due_date)}</td>
                    <td className="text-slate-400">{fmt(loan.returned_at)}</td>
                    {lib && (
                      <td>
                        <Link href={`/loans/${loan.id}`} className="btn-ghost text-xs py-1 px-2">
                          View
                        </Link>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
