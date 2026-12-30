import React, { useEffect, useState } from 'react';
import { Lock, Search } from 'lucide-react';
import { api, getErrorMessage } from '../api/client';
import { ErrorAlert, LoadingSpinner } from '../components/UI';
import type { RawPunchLog } from '../types';

export const PunchRecordsPage: React.FC = () => {
  const [punches, setPunches] = useState<RawPunchLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (dateFrom) params.set('date_from', dateFrom);
      if (dateTo) params.set('date_to', dateTo);
      const res = await api.get(`/devices/punch-logs/?${params.toString()}`);
      setPunches(res.data.results ?? res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Punch Records</h1>
          <p className="text-sm text-slate-500 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-sky-600" />
            Immutable raw biometric punch logs preserved without modification
          </p>
        </div>
      </div>

      {error && <ErrorAlert message={error} onDismiss={() => setError('')} />}

      <div className="card p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            className="input !pl-9"
            placeholder="Search employee, biometric ID, device SN..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
          />
        </div>
        <input type="date" className="input w-auto" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        <input type="date" className="input w-auto" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        <button onClick={load} className="btn-secondary">Filter</button>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <LoadingSpinner />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 text-left">Timestamp (IST)</th>
                  <th className="px-4 py-3 text-left">Employee</th>
                  <th className="px-4 py-3 text-left">Biometric ID</th>
                  <th className="px-4 py-3 text-left">Direction</th>
                  <th className="px-4 py-3 text-left">Received At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {punches.length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">No punch records found.</td></tr>
                ) : (
                  punches.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">{p.punch_timestamp}</td>
                      <td className="px-4 py-3">
                        {p.employee_name ? (
                          <span>{p.employee_name} <span className="text-xs text-slate-400">({p.employee_id_code})</span></span>
                        ) : (
                          <span className="text-amber-600 text-xs font-medium">Unmapped</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">{p.biometric_user_id}</td>
                      <td className="px-4 py-3 text-slate-600">{p.direction_display}</td>
                      <td className="px-4 py-3 text-xs text-slate-400">{p.received_at}</td>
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
