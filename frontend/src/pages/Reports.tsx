import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { api, getErrorMessage } from '../api/client';
import { ErrorAlert, LoadingSpinner } from '../components/UI';

const REPORT_TYPES = [
  { key: 'daily', label: 'Daily Attendance' },
  { key: 'monthly', label: 'Monthly Register' },
  { key: 'employee', label: 'Employee-Wise' },
  { key: 'department', label: 'Department-Wise' },
  { key: 'late-arrival', label: 'Late Arrival' },
  { key: 'early-departure', label: 'Early Departure' },
  { key: 'leave', label: 'Leave Report' },
  { key: 'missing-punch', label: 'Missing Punch' },
];

export const ReportsPage: React.FC = () => {
  const [reportType, setReportType] = useState('daily');
  const today = new Date().toISOString().slice(0, 10);
  const [dateFrom, setDateFrom] = useState(today);
  const [dateTo, setDateTo] = useState(today);
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<any[][]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const buildParams = () => {
    const p = new URLSearchParams();
    if (reportType === 'monthly') {
      p.set('year', String(year));
      p.set('month', String(month));
    } else {
      p.set('date_from', dateFrom);
      p.set('date_to', dateTo);
    }
    return p;
  };

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/reports/${reportType}/?${buildParams().toString()}`);
      setHeaders(res.data.headers ?? []);
      setRows(res.data.rows ?? []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [reportType]);

  const downloadExport = async (fmt: 'csv' | 'xlsx') => {
    try {
      const params = buildParams();
      params.set('export', fmt);
      const res = await api.get(`/reports/${reportType}/?${params.toString()}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `orbit_${reportType}_${dateFrom}.${fmt}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to export report.'));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reports</h1>
          <p className="text-sm text-slate-500">Generate operational attendance reports and export to Excel or CSV</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => downloadExport('csv')} className="btn-secondary">
            <Download className="w-4 h-4" /> Export CSV
          </button>
          <button onClick={() => downloadExport('xlsx')} className="btn-primary">
            <FileSpreadsheet className="w-4 h-4" /> Export Excel
          </button>
        </div>
      </div>

      {error && <ErrorAlert message={error} onDismiss={() => setError('')} />}

      <div className="flex flex-wrap gap-2">
        {REPORT_TYPES.map((rt) => (
          <button
            key={rt.key}
            onClick={() => setReportType(rt.key)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition ${
              reportType === rt.key
                ? 'bg-sky-600 text-white border-sky-600'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {rt.label}
          </button>
        ))}
      </div>

      <div className="card p-4 flex flex-wrap items-center gap-3">
        {reportType === 'monthly' ? (
          <>
            <select className="input w-auto" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>{new Date(2000, i, 1).toLocaleString('en', { month: 'long' })}</option>
              ))}
            </select>
            <input type="number" className="input w-24" value={year} onChange={(e) => setYear(Number(e.target.value))} />
          </>
        ) : (
          <>
            <input type="date" className="input w-auto" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            {reportType !== 'daily' && (
              <>
                <span className="text-slate-400 text-sm">to</span>
                <input type="date" className="input w-auto" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
              </>
            )}
          </>
        )}
        <button onClick={load} className="btn-secondary">Generate</button>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <LoadingSpinner />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                <tr>
                  {headers.map((h) => <th key={h} className="px-4 py-3 text-left whitespace-nowrap">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.length === 0 ? (
                  <tr><td colSpan={headers.length || 1} className="px-4 py-8 text-center text-slate-500">No data matches the selected filter.</td></tr>
                ) : (
                  rows.map((r, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      {r.map((val, j) => <td key={j} className="px-4 py-2.5 text-slate-700 whitespace-nowrap">{String(val ?? '')}</td>)}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
