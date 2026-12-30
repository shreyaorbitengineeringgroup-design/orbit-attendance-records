import React, { useEffect, useState } from 'react';
import { Calendar, Save, Shield, Trash2 } from 'lucide-react';
import { api, getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { ErrorAlert, LoadingSpinner } from '../components/UI';
import type { AttendancePolicy, AuditLog, Holiday } from '../types';

const DAYS = [
  { id: 0, label: 'Mon' },
  { id: 1, label: 'Tue' },
  { id: 2, label: 'Wed' },
  { id: 3, label: 'Thu' },
  { id: 4, label: 'Fri' },
  { id: 5, label: 'Sat' },
  { id: 6, label: 'Sun' },
];

export const SettingsPage: React.FC = () => {
  const { isAdmin, isHROrAdmin } = useAuth();
  const [policy, setPolicy] = useState<AttendancePolicy | null>(null);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [newHoliday, setNewHoliday] = useState({ name: '', date: '', description: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [pRes, hRes] = await Promise.all([
        api.get('/attendance/policy/'),
        api.get('/attendance/holidays/'),
      ]);
      setPolicy(pRes.data);
      setHolidays(hRes.data.results ?? hRes.data);
      if (isHROrAdmin) {
        const lRes = await api.get('/auth/audit-logs/');
        setLogs(lRes.data.results ?? lRes.data);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggleDay = (dayId: number) => {
    if (!policy) return;
    const exists = policy.working_days.includes(dayId);
    const updated = exists
      ? policy.working_days.filter((d) => d !== dayId)
      : [...policy.working_days, dayId].sort();
    setPolicy({ ...policy, working_days: updated });
  };

  const savePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policy) return;
    setError('');
    setSavedMsg('');
    try {
      const res = await api.put('/attendance/policy/', {
        checkin_cutoff: policy.checkin_cutoff,
        checkout_cutoff: policy.checkout_cutoff,
        finalization_time: policy.finalization_time,
        working_days: policy.working_days,
      });
      setPolicy(res.data);
      setSavedMsg('Attendance policy updated successfully.');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const addHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/attendance/holidays/', newHoliday);
      setNewHoliday({ name: '', date: '', description: '' });
      load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const deleteHoliday = async (id: number) => {
    try {
      await api.delete(`/attendance/holidays/${id}/`);
      load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Settings</h1>
        <p className="text-sm text-slate-500">Configure attendance rules, company holidays, and review audit logs</p>
      </div>

      {error && <ErrorAlert message={error} onDismiss={() => setError('')} />}
      {savedMsg && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{savedMsg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Attendance Policy */}
        {policy && (
          <form onSubmit={savePolicy} className="card p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Attendance Policy (Asia/Kolkata)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Check-In Cutoff</label>
                <input type="time" disabled={!isAdmin} className="input" value={policy.checkin_cutoff.slice(0, 5)} onChange={(e) => setPolicy({ ...policy, checkin_cutoff: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Check-Out Cutoff</label>
                <input type="time" disabled={!isAdmin} className="input" value={policy.checkout_cutoff.slice(0, 5)} onChange={(e) => setPolicy({ ...policy, checkout_cutoff: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Finalization Time</label>
                <input type="time" disabled={!isAdmin} className="input" value={policy.finalization_time.slice(0, 5)} onChange={(e) => setPolicy({ ...policy, finalization_time: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">Working Days (unchecked = Weekly Off)</label>
              <div className="flex flex-wrap gap-2">
                {DAYS.map((d) => {
                  const active = policy.working_days.includes(d.id);
                  return (
                    <button
                      type="button"
                      key={d.id}
                      disabled={!isAdmin}
                      onClick={() => toggleDay(d.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                        active ? 'bg-[#eef2ff] text-indigo-900 border-indigo-200' : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>
            {isAdmin && (
              <div className="pt-2">
                <button type="submit" className="btn-primary"><Save className="w-4 h-4" /> Save Policy</button>
              </div>
            )}
          </form>
        )}

        {/* Holidays */}
        <div className="card p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-sky-600" /> Company Holidays
          </h2>
          {isAdmin && (
            <form onSubmit={addHoliday} className="flex flex-wrap gap-2">
              <input required className="input flex-1 min-w-[140px]" placeholder="Holiday name" value={newHoliday.name} onChange={(e) => setNewHoliday({ ...newHoliday, name: e.target.value })} />
              <input required type="date" className="input w-auto" value={newHoliday.date} onChange={(e) => setNewHoliday({ ...newHoliday, date: e.target.value })} />
              <button type="submit" className="btn-primary">Add</button>
            </form>
          )}
          <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
            {holidays.length === 0 ? (
              <p className="text-sm text-slate-500 py-4 text-center">No holidays configured.</p>
            ) : (
              holidays.map((h) => (
                <div key={h.id} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <div className="font-medium text-slate-800">{h.name}</div>
                    <div className="text-xs text-slate-500">{h.date}</div>
                  </div>
                  {isAdmin && (
                    <button onClick={() => deleteHoliday(h.id)} className="text-rose-500 hover:text-rose-700">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Audit History */}
      {isHROrAdmin && (
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
            <Shield className="w-4 h-4 text-sky-600" />
            <h2 className="text-base font-semibold text-slate-900">Audit History</h2>
          </div>
          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase sticky top-0 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 text-left">Timestamp</th>
                  <th className="px-3 py-2.5 text-left">User</th>
                  <th className="px-3 py-2.5 text-left">Action</th>
                  <th className="px-3 py-2.5 text-left">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2 text-xs text-slate-500 whitespace-nowrap">{l.created_at}</td>
                    <td className="px-3 py-2 font-medium text-slate-700">{l.username}</td>
                    <td className="px-3 py-2"><span className="px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-xs">{l.action}</span></td>
                    <td className="px-3 py-2 text-slate-600">{l.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
