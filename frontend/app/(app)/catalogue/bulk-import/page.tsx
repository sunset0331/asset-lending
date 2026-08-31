"use client";
import { useState } from "react";
import Link from "next/link";
import { bulkApi } from "@/lib/api";

interface RowResult {
  row: number;
  success: boolean;
  code: string | null;
  message: string;
}

export default function BulkImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [results, setResults] = useState<RowResult[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setLoading(true);
    setError("");
    setResults(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await bulkApi.import(formData);
      setResults(res.data);
    } catch (err: unknown) {
      setError((err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ?? "Import failed");
    } finally {
      setLoading(false);
    }
  };

  const successCount = results?.filter((r) => r.success).length ?? 0;
  const failCount = results?.filter((r) => !r.success).length ?? 0;

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <Link href="/catalogue" className="text-sm text-slate-400 hover:text-slate-200">← Catalogue</Link>
        <h1 className="mt-2 text-3xl font-bold text-white">Bulk Import</h1>
        <p className="mt-1 text-slate-400">Import catalogue items from a CSV file</p>
      </div>

      {/* Format guide */}
      <div className="card bg-[#1a1a2e] border-slate-700/30">
        <p className="text-sm font-semibold text-slate-300 mb-2">Expected CSV format</p>
        <pre className="text-xs text-slate-400 font-mono bg-black/30 rounded-lg p-3 overflow-x-auto">
{`title,category,code
Canon EOS R50,Photography,CAM-004
Standing Desk,Furniture,DSK-001`}
        </pre>
        <p className="text-xs text-slate-500 mt-2">
          Required columns: <code className="text-violet-400">title</code>, <code className="text-violet-400">category</code>, <code className="text-violet-400">code</code>
          {" · "}Valid rows are imported even if other rows fail.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="card space-y-4">
        <div>
          <label className="label">CSV File</label>
          <input
            id="csv-file-input"
            type="file"
            accept=".csv"
            required
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-violet-600/20 file:text-violet-300 file:text-sm file:font-semibold hover:file:bg-violet-600/30 cursor-pointer"
          />
        </div>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button id="import-btn" type="submit" className="btn-primary" disabled={!file || loading}>
          {loading ? "Importing…" : "📥 Import Items"}
        </button>
      </form>

      {results && (
        <div className="card space-y-4">
          <div className="flex items-center gap-4">
            <h2 className="text-base font-semibold text-white">Import Results</h2>
            <span className="badge bg-emerald-900/60 text-emerald-300 border border-emerald-700/50">{successCount} imported</span>
            {failCount > 0 && <span className="badge-overdue">{failCount} failed</span>}
          </div>
          <div className="space-y-1 max-h-80 overflow-y-auto">
            {results.map((r) => (
              <div key={r.row} className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${r.success ? "bg-emerald-900/10" : "bg-red-900/10"}`}>
                <span>{r.success ? "✅" : "❌"}</span>
                <span className="text-slate-400 w-12 shrink-0">Row {r.row}</span>
                {r.code && <span className="font-mono text-xs text-slate-500">{r.code}</span>}
                <span className={r.success ? "text-emerald-400" : "text-red-400"}>{r.message}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
