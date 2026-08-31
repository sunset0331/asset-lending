"use client";
import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { catalogueApi } from "@/lib/api";
import { useAuth, isLibrarian } from "@/lib/auth-context";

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
  const cls = {
    requested: "badge-requested",
    issued: "badge-issued",
    overdue: "badge-overdue",
  }[status] ?? "badge-issued";
  return <span className={cls}>{status}</span>;
}

export default function CataloguePage() {
  const { user } = useAuth();
  const lib = isLibrarian(user);
  const [items, setItems] = useState<CatalogueItem[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ title: "", category: "", code: "" });
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    catalogueApi
      .list({ search: search || undefined, category: category || undefined, include_archived: includeArchived })
      .then((r) => setItems(r.data))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [search, category, includeArchived]);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError("");
    try {
      await catalogueApi.create(form);
      setForm({ title: "", category: "", code: "" });
      setShowCreate(false);
      load();
    } catch (err: unknown) {
      setError((err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ?? "Failed to create item");
    } finally {
      setCreating(false);
    }
  };

  const handleArchive = async (id: string, archived: boolean) => {
    try {
      if (archived) await catalogueApi.restore(id);
      else await catalogueApi.archive(id);
      load();
    } catch (err: unknown) {
      alert((err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ?? "Action failed");
    }
  };

  const categories = [...new Set(items.map((i) => i.category))].sort();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold text-white">Catalogue</h1>
          <p className="mt-1 text-slate-400">{items.length} item{items.length !== 1 ? "s" : ""} shown</p>
        </div>
        {lib && (
          <div className="flex gap-2 flex-wrap">
            <Link href="/catalogue/bulk-import" className="btn-secondary">
              📥 Import CSV
            </Link>
            <button id="create-item-btn" onClick={() => setShowCreate(true)} className="btn-primary">
              + New Item
            </button>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <input
          className="input max-w-xs"
          placeholder="Search by title…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input max-w-40"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">All categories</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        {lib && (
          <label className="flex items-center gap-2 text-sm text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="rounded accent-violet-500"
            />
            Show archived
          </label>
        )}
      </div>

      {/* Create form */}
      {showCreate && (
        <div className="card border-violet-500/30">
          <h2 className="text-base font-semibold text-white mb-4">New Catalogue Item</h2>
          <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label">Title</label>
              <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required placeholder="e.g. Canon EOS R50" />
            </div>
            <div>
              <label className="label">Category</label>
              <input className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} required placeholder="e.g. Photography" />
            </div>
            <div>
              <label className="label">Code</label>
              <input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required placeholder="e.g. CAM-003" />
            </div>
            {error && <p className="sm:col-span-3 text-sm text-red-400">{error}</p>}
            <div className="sm:col-span-3 flex gap-2">
              <button type="submit" className="btn-primary" disabled={creating}>{creating ? "Creating…" : "Create Item"}</button>
              <button type="button" className="btn-ghost" onClick={() => { setShowCreate(false); setError(""); }}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center h-48">
          <div className="w-8 h-8 border-4 border-violet-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : items.length === 0 ? (
        <div className="card text-center py-16 text-slate-400">
          <p className="text-4xl mb-3">📦</p>
          <p>No items found.</p>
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
                {lib && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className={item.archived ? "opacity-50" : ""}>
                  <td>
                    <Link href={`/catalogue/${item.id}`} className="font-medium text-white hover:text-violet-400 transition-colors">
                      {item.title}
                      {item.archived && <span className="ml-2 text-xs text-slate-500">(archived)</span>}
                    </Link>
                  </td>
                  <td className="font-mono text-slate-400">{item.code}</td>
                  <td>{item.category}</td>
                  <td><StatusBadge status={item.open_loan} /></td>
                  {lib && (
                    <td>
                      <div className="flex gap-1">
                        <Link href={`/catalogue/${item.id}/edit`} className="btn-ghost text-xs py-1 px-2">Edit</Link>
                        <button
                          onClick={() => handleArchive(item.id, item.archived)}
                          className="btn-ghost text-xs py-1 px-2"
                        >
                          {item.archived ? "Restore" : "Archive"}
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
