"use client";
import { useEffect, useState } from "react";
import { dashboardApi } from "@/lib/api";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";

interface DashboardData {
  items_out: number;
  items_overdue: number;
  returned_this_week: number;
  total_catalogue: number;
  status_breakdown: {
    requested: number;
    issued: number;
    overdue: number;
    returned: number;
    lost: number;
  };
  custodian_stats: Array<{
    librarian_id: string;
    librarian_name: string;
    items_count: number;
    open_loans: number;
    overdue_loans: number;
  }>;
  weekly_returns: Array<{ week_start: string; count: number }>;
}

const StatCard = ({
  label,
  value,
  icon,
  color,
}: {
  label: string;
  value: number;
  icon: string;
  color: string;
}) => (
  <div className="card-hover">
    <div className="flex items-start justify-between">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{label}</p>
        <p className={`mt-2 text-4xl font-bold ${color}`}>{value}</p>
      </div>
      <span className="text-3xl">{icon}</span>
    </div>
  </div>
);

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    dashboardApi
      .get()
      .then((r) => setData(r.data))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading)
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-violet-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );

  if (!data) return <p className="text-red-400">Failed to load dashboard.</p>;

  const statusBreakdownData = [
    { name: "Requested", value: data.status_breakdown.requested, fill: "#3b82f6" },
    { name: "Issued", value: data.status_breakdown.issued, fill: "#06b6d4" },
    { name: "Overdue", value: data.status_breakdown.overdue, fill: "#ef4444" },
    { name: "Returned", value: data.status_breakdown.returned, fill: "#10b981" },
    { name: "Lost", value: data.status_breakdown.lost, fill: "#f97316" },
  ];

  const weeklyChartData = data.weekly_returns.map((w) => ({
    week: w.week_start.slice(5), // "MM-DD"
    returns: w.count,
  }));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-white">Dashboard</h1>
        <p className="mt-1 text-slate-400">Library overview at a glance</p>
      </div>

      {/* Headline stats */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Items Out" value={data.items_out} icon="📤" color="text-cyan-400" />
        <StatCard label="Overdue" value={data.items_overdue} icon="⚠️" color="text-red-400" />
        <StatCard
          label="Returned This Week"
          value={data.returned_this_week}
          icon="✅"
          color="text-emerald-400"
        />
        <StatCard
          label="Catalogue Items"
          value={data.total_catalogue}
          icon="📦"
          color="text-violet-400"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Status breakdown bar chart */}
        <div className="card">
          <h2 className="mb-4 text-base font-semibold text-white">Loans by Status</h2>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={statusBreakdownData} barSize={36}>
              <CartesianGrid strokeDasharray="3 3" stroke="#2d2d4e" />
              <XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 11 }} />
              <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} allowDecimals={false} />
              <Tooltip
                contentStyle={{ background: "#16213e", border: "1px solid #2d2d4e", borderRadius: 12 }}
                labelStyle={{ color: "#f1f5f9" }}
                cursor={{ fill: "#2d2d4e50" }}
              />
              <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                {statusBreakdownData.map((entry, i) => (
                  <rect key={i} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Weekly returns chart */}
        <div className="card">
          <h2 className="mb-4 text-base font-semibold text-white">
            Returns per Week <span className="text-slate-500 text-xs">(last 8 weeks)</span>
          </h2>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={weeklyChartData} barSize={28}>
              <CartesianGrid strokeDasharray="3 3" stroke="#2d2d4e" />
              <XAxis dataKey="week" tick={{ fill: "#94a3b8", fontSize: 11 }} />
              <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} allowDecimals={false} />
              <Tooltip
                contentStyle={{ background: "#16213e", border: "1px solid #2d2d4e", borderRadius: 12 }}
                labelStyle={{ color: "#f1f5f9" }}
                cursor={{ fill: "#2d2d4e50" }}
              />
              <Bar dataKey="returns" fill="#7c3aed" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Custodian breakdown */}
      {data.custodian_stats.length > 0 && (
        <div className="card">
          <h2 className="mb-4 text-base font-semibold text-white">By Custodian</h2>
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Custodian</th>
                  <th>Items Managed</th>
                  <th>Open Loans</th>
                  <th>Overdue</th>
                </tr>
              </thead>
              <tbody>
                {data.custodian_stats.map((c) => (
                  <tr key={c.librarian_id}>
                    <td className="font-medium text-slate-200">{c.librarian_name}</td>
                    <td>{c.items_count}</td>
                    <td>{c.open_loans}</td>
                    <td>
                      {c.overdue_loans > 0 ? (
                        <span className="badge-overdue">{c.overdue_loans}</span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
