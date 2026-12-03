import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { AlertCircle, MapPin, RefreshCw } from 'lucide-react';

const CATEGORY_HEX = {
  sightseeing: '#f59e0b',
  food: '#f97316',
  transport: '#3b82f6',
  hotel: '#8b5cf6',
  flight: '#0ea5e9',
  activity: '#10b981',
  shopping: '#f43f5e',
  other: '#64748b'
};

export default function BudgetTracker({
  budgetData,
  loading,
  error,
  onRetry,
  categoryIcons
}) {
  if (loading && !budgetData) {
    return (
      <div className="card-aesthetic p-8 bg-white text-center space-y-2">
        <div className="w-8 h-8 border-2 border-indigo-200 border-t-indigo-600 rounded-full animate-spin mx-auto" />
        <p className="text-xs text-slate-500">Loading budget breakdown...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="card-aesthetic p-6 bg-white border border-rose-200 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-rose-700">
          <AlertCircle className="w-4 h-4 text-rose-500 flex-shrink-0" />
          <span>{error}</span>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  if (!budgetData) return null;

  const {
    currency,
    budget,
    total,
    remaining,
    overBudget,
    percentUsed,
    byCategory = [],
    categories = []
  } = budgetData;

  const formatAmount = (val) => `${currency} ${Number(val || 0).toLocaleString()}`;
  const chartData = byCategory.map((item) => ({
    ...item,
    label: item.category.charAt(0).toUpperCase() + item.category.slice(1),
    fill: CATEGORY_HEX[item.category] || CATEGORY_HEX.other
  }));

  return (
    <div className="card-aesthetic p-6 bg-white space-y-6">
      <div className="flex items-center justify-between pb-3 border-b border-stone-100">
        <div>
          <h3 className="font-heading text-lg font-bold text-stone-900">
            Trip Budget & Category Breakdown
          </h3>
          <p className="text-xs text-stone-500">
            Server-aggregated planned expenses compared against your trip budget target.
          </p>
        </div>
        <button
          type="button"
          onClick={onRetry}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-xl bg-stone-50 border border-stone-200">
          <p className="text-[11px] font-medium text-stone-500">Target Budget</p>
          <p className="mt-1 text-xl font-extrabold text-stone-900">{formatAmount(budget)}</p>
        </div>
        <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-100">
          <p className="text-[11px] font-medium text-indigo-700">Planned Total</p>
          <p className="mt-1 text-xl font-extrabold text-indigo-900">{formatAmount(total)}</p>
        </div>
        <div
          className={`p-4 rounded-xl border ${
            overBudget > 0
              ? 'bg-rose-50 border-rose-200'
              : 'bg-emerald-50/70 border-emerald-200'
          }`}
        >
          <p
            className={`text-[11px] font-medium ${
              overBudget > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {overBudget > 0 ? 'Over Budget' : 'Remaining'}
          </p>
          <p
            className={`mt-1 text-xl font-extrabold ${
              overBudget > 0 ? 'text-rose-900' : 'text-emerald-900'
            }`}
          >
            {formatAmount(overBudget > 0 ? overBudget : remaining)}
          </p>
        </div>
      </div>

      {/* Progress Overview Bar */}
      <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-stone-700">Budget Utilization</span>
          <span className="font-bold text-stone-900">
            {formatAmount(total)} / {formatAmount(budget)} ({percentUsed}%)
          </span>
        </div>

        <div className="w-full h-3 rounded-full bg-stone-200 overflow-hidden">
          <div
            className={`h-full transition-all duration-500 ${
              percentUsed > 100
                ? 'bg-rose-500'
                : percentUsed > 80
                ? 'bg-amber-500'
                : 'bg-emerald-600'
            }`}
            style={{ width: `${Math.min(100, percentUsed)}%` }}
          />
        </div>
      </div>

      {/* Recharts Breakdown */}
      {chartData.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="p-4 rounded-xl border border-stone-200 bg-white">
            <h4 className="text-xs font-bold uppercase tracking-wider text-stone-600 mb-3">
              Share by Category
            </h4>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={chartData}
                    dataKey="total"
                    nameKey="label"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={86}
                    paddingAngle={3}
                  >
                    {chartData.map((entry) => (
                      <Cell key={entry.category} fill={entry.fill} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value) => formatAmount(value)} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="p-4 rounded-xl border border-stone-200 bg-white">
            <h4 className="text-xs font-bold uppercase tracking-wider text-stone-600 mb-3">
              Planned Cost per Category ({currency})
            </h4>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(value) => formatAmount(value)} />
                  <Bar dataKey="total" radius={[6, 6, 0, 0]}>
                    {chartData.map((entry) => (
                      <Cell key={entry.category} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      ) : (
        <div className="py-8 text-center border border-dashed border-stone-200 rounded-xl text-xs text-stone-500">
          No planned activity costs yet. Add activities with estimated costs to see category charts.
        </div>
      )}

      {/* Category Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {categories.map((catRow) => {
          const Icon = categoryIcons[catRow.category] || MapPin;
          return (
            <div key={catRow.category} className="p-3.5 rounded-xl border border-stone-200 bg-white shadow-sm">
              <div className="flex items-center gap-2 mb-1">
                <Icon className="w-4 h-4 text-stone-600" />
                <span className="text-xs font-bold capitalize text-stone-800">
                  {catRow.category}
                </span>
              </div>
              <p className="text-base font-extrabold text-stone-900">
                {formatAmount(catRow.total)}
              </p>
              <p className="text-[11px] text-stone-500">
                {catRow.percentage}% of planned • {catRow.count} {catRow.count === 1 ? 'item' : 'items'}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
