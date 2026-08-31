"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { custodiansApi } from "@/lib/api";

interface CatalogueItem {
  id: string;
  title: string;
  category: string;
  code: string;
  archived: boolean;
  open_loan: string | null;
}

function StatusBadge({ status }: { status: string | null }) {
  if (!status) return <span className="badge-available">Available</span>;
  const cls: Record<string, string> = { requested: "badge-requested", issued: "badge-issued", overdue: "badge-overdue" };
  return <span className={cls[status] ?? "badge-issued"}>{status}</span>;
}

export default function MyItemsPage() {
  const [items, setItems] = useState<CatalogueItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    custodiansApi.mine().then((r) => setItems(r.data)).catch(console.error).finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-white">My Items</h1>
        <p className="mt-1 text-slate-400">Items you are a custodian for ({items.length})</p>
      </div>
      {loading ? (
        <div className="flex items-center justify-center h-48"><div className="w-8 h-8 border-4 border-violet-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : items.length === 0 ? (
        <div className="card text-center py-16 text-slate-400">
          <p className="text-4xl mb-3">🔑</p>
          <p>You are not assigned as a custodian for any items yet.</p>
        </div>
      ) : (
        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Code</th>
                <th>Category</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="font-medium text-slate-200">{item.title}</td>
                  <td className="font-mono text-slate-400">{item.code}</td>
                  <td>{item.category}</td>
                  <td><StatusBadge status={item.open_loan} /></td>
                  <td>
                    <Link href={`/catalogue/${item.id}`} className="btn-ghost text-xs py-1 px-2">View</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
