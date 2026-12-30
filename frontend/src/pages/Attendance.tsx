import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckSquare, Edit3, Lock, RefreshCw, Search } from 'lucide-react';
import { api, getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { ConfirmDialog, ErrorAlert, LoadingSpinner, Modal, StatusBadge } from '../components/UI';
import type { AttendanceStatus, DailyAttendance, Department } from '../types';

const STATUS_OPTIONS: Array<{ value: AttendanceStatus; label: string }> = [
  { value: 'FULL_DAY', label: 'Full Day' },
  { value: 'HALF_DAY', label: 'Half Day' },
  { value: 'ABSENT', label: 'Absent' },
  { value: 'INCOMPLETE', label: 'Incomplete Punch' },
  { value: 'LEAVE', label: 'On Leave' },
  { value: 'WEEKLY_OFF', label: 'Weekly Off' },
  { value: 'HOLIDAY', label: 'Holiday' },
];

export const AttendancePage: React.FC = () => {
  const { isAdmin, isHROrAdmin } = useAuth();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<'daily' | 'monthly'>('daily');
  const [date, setDate] = useState(() => searchParams.get('date') || new Date().toISOString().slice(0, 10));
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('status') || '');
  const [search, setSearch] = useState('');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [records, setRecords] = useState<DailyAttendance[]>([]);
  const [monthly, setMonthly] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [correctTarget, setCorrectTarget] = useState<DailyAttendance | null>(null);
  const [corrForm, setCorrForm] = useState({ status: 'FULL_DAY' as AttendanceStatus, remarks: '', reason: '' });
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkForm, setBulkForm] = useState({ status: 'FULL_DAY' as AttendanceStatus, remarks: '', reason: '' });
  const [finalizeConfirm, setFinalizeConfirm] = useState(false);

  const loadDepartments = async () => {
    const res = await api.get('/employees/departments/');
    setDepartments(res.data.results ?? res.data);
  };

  const loadDaily = async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ date });
      if (deptFilter) params.set('employee__department', deptFilter);
      if (statusFilter) params.set('status', statusFilter);
      if (search) params.set('search', search);
      const res = await api.get(`/attendance/records/?${params.toString()}`);
      setRecords(res.data.results ?? res.data);
      setSelectedIds([]);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const loadMonthly = async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ year: String(year), month: String(month) });
      if (deptFilter) params.set('department', deptFilter);
      if (search) params.set('search', search);
      const res = await api.get(`/attendance/records/monthly-register/?${params.toString()}`);
      setMonthly(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDepartments().catch(() => {});
  }, []);

  useEffect(() => {
    if (tab === 'daily') loadDaily();
    else loadMonthly();
  }, [tab, date, year, month, deptFilter, statusFilter]);

  const handleRecalculate = async () => {
    setError('');
    setInfo('');
    try {
      const res = await api.post('/attendance/records/recalculate/', { date });
      setInfo(`Recalculated attendance for ${res.data.processed} employee(s). Manual corrections were preserved.`);
      loadDaily();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleFinalize = async () => {
    setError('');
    setInfo('');
    try {
      await api.post('/attendance/records/finalize/', { date, remarks: 'Finalized via Orbit UI' });
      setFinalizeConfirm(false);
      setInfo(`Attendance finalized for ${date}. Remaining no-punch records marked Absent.`);
      loadDaily();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const submitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctTarget) return;
    setError('');
    try {
      await api.post(`/attendance/records/${correctTarget.id}/correct/`, corrForm);
      setCorrectTarget(null);
      loadDaily();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const submitBulk = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/attendance/records/bulk-update/', { record_ids: selectedIds, ...bulkForm });
      setBulkOpen(false);
      setBulkForm({ status: 'FULL_DAY', remarks: '', reason: '' });
      loadDaily();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const shortMap: Record<string, { t: string; c: string }> = {
    FULL_DAY: { t: 'P', c: 'bg-emerald-50 text-emerald-700' },
    HALF_DAY: { t: 'HD', c: 'bg-amber-50 text-amber-700' },
    ABSENT: { t: 'A', c: 'bg-rose-50 text-rose-700' },
    INCOMPLETE: { t: 'INC', c: 'bg-orange-50 text-orange-700' },
    LEAVE: { t: 'L', c: 'bg-sky-50 text-sky-700' },
    WEEKLY_OFF: { t: 'WO', c: 'bg-slate-100 text-slate-500' },
    HOLIDAY: { t: 'H', c: 'bg-indigo-50 text-indigo-700' },
    NO_PUNCH: { t: '-', c: 'text-slate-300' },
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Attendance</h1>
          <p className="text-sm text-slate-500">Daily and monthly register with manual corrections and finalization</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button onClick={() => setTab('daily')} className={`px-3 py-1.5 rounded-md text-sm font-medium ${tab === 'daily' ? 'bg-sky-600 text-white' : 'text-slate-600'}`}>Daily</button>
            <button onClick={() => setTab('monthly')} className={`px-3 py-1.5 rounded-md text-sm font-medium ${tab === 'monthly' ? 'bg-sky-600 text-white' : 'text-slate-600'}`}>Monthly</button>
          </div>
          {tab === 'daily' && isHROrAdmin && (
            <button onClick={handleRecalculate} className="btn-secondary"><RefreshCw className="w-4 h-4" /> Recalculate</button>
          )}
          {tab === 'daily' && isAdmin && (
            <button onClick={() => setFinalizeConfirm(true)} className="btn-primary"><Lock className="w-4 h-4" /> Finalize Day</button>
          )}
        </div>
      </div>

      {error && <ErrorAlert message={error} onDismiss={() => setError('')} />}
      {info && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{info}</div>}

      <div className="card p-4 flex flex-wrap items-center gap-3">
        {tab === 'daily' ? (
          <input type="date" className="input w-auto" value={date} onChange={(e) => setDate(e.target.value)} />
        ) : (
          <div className="flex items-center gap-2">
            <select className="input w-auto" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>{new Date(2000, i, 1).toLocaleString('en', { month: 'long' })}</option>
              ))}
            </select>
            <input type="number" className="input w-24" value={year} onChange={(e) => setYear(Number(e.target.value))} />
          </div>
        )}
        <select className="input w-auto" value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
          <option value="">All Departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        {tab === 'daily' && (
          <select className="input w-auto" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            {STATUS_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        )}
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            className="input !pl-9"
            placeholder="Search employee..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (tab === 'daily' ? loadDaily() : loadMonthly())}
          />
        </div>
        {tab === 'daily' && isHROrAdmin && selectedIds.length > 0 && (
          <button onClick={() => setBulkOpen(true)} className="btn-primary">
            <CheckSquare className="w-4 h-4" /> Bulk Update ({selectedIds.length})
          </button>
        )}
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <LoadingSpinner />
        ) : tab === 'daily' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                <tr>
                  {isHROrAdmin && (
                    <th className="px-3 py-3 w-8">
                      <input
                        type="checkbox"
                        checked={records.length > 0 && selectedIds.length === records.length}
                        onChange={(e) => setSelectedIds(e.target.checked ? records.map((r) => r.id) : [])}
                      />
                    </th>
                  )}
                  <th className="px-4 py-3 text-left">Employee</th>
                  <th className="px-3 py-3 text-left">Department</th>
                  <th className="px-3 py-3 text-left">Check-In</th>
                  <th className="px-3 py-3 text-left">Check-Out</th>
                  <th className="px-3 py-3 text-left">Duration</th>
                  <th className="px-3 py-3 text-center">Status</th>
                  <th className="px-3 py-3 text-left">Remarks</th>
                  {isHROrAdmin && <th className="px-3 py-3 text-right">Edit</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.length === 0 ? (
                  <tr><td colSpan={9} className="px-4 py-8 text-center text-slate-500">No attendance records for this date. Click Recalculate to generate records.</td></tr>
                ) : (
                  records.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      {isHROrAdmin && (
                        <td className="px-3 py-3">
                          <input type="checkbox" checked={selectedIds.includes(r.id)} onChange={() => toggleSelect(r.id)} />
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{r.employee_name}</div>
                        <div className="text-xs text-sky-700">{r.employee_id_code}</div>
                      </td>
                      <td className="px-3 py-3 text-slate-600">{r.department_name}</td>
                      <td className="px-3 py-3 text-slate-700">{r.check_in ? r.check_in.slice(11, 16) : '-'}</td>
                      <td className="px-3 py-3 text-slate-700">{r.check_out ? r.check_out.slice(11, 16) : '-'}</td>
                      <td className="px-3 py-3 text-slate-600">{r.working_duration}</td>
                      <td className="px-3 py-3 text-center">
                        <StatusBadge status={r.status} />
                        {r.is_manual_override && <span className="block text-[10px] text-sky-600 mt-0.5">Manual</span>}
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-500 max-w-[180px] truncate" title={r.correction_reason || r.remarks}>
                        {r.correction_reason || r.remarks || '-'}
                      </td>
                      {isHROrAdmin && (
                        <td className="px-3 py-3 text-right">
                          <button
                            onClick={() => {
                              setCorrectTarget(r);
                              setCorrForm({ status: r.status, remarks: r.remarks || '', reason: '' });
                            }}
                            className="text-sky-600 hover:text-sky-800"
                            title="Manual Correction"
                          >
                            <Edit3 className="w-4 h-4 inline" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          monthly && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5 text-left sticky left-0 bg-slate-50 min-w-[160px]">Employee</th>
                    {Array.from({ length: monthly.days_in_month }, (_, i) => (
                      <th key={i + 1} className="px-1.5 py-2.5 text-center min-w-[28px]">{i + 1}</th>
                    ))}
                    <th className="px-2 py-2.5 text-center">P</th>
                    <th className="px-2 py-2.5 text-center">HD</th>
                    <th className="px-2 py-2.5 text-center">A</th>
                    <th className="px-2 py-2.5 text-center">L</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthly.employees.map((emp: any) => (
                    <tr key={emp.employee_id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 sticky left-0 bg-white border-r border-slate-100">
                        <div className="font-medium text-slate-800">{emp.employee_name}</div>
                        <div className="text-[10px] text-sky-700">{emp.employee_id_code}</div>
                      </td>
                      {Array.from({ length: monthly.days_in_month }, (_, i) => {
                        const cell = emp.days[String(i + 1)];
                        const m = cell ? shortMap[cell.status] : null;
                        return (
                          <td key={i + 1} className={`px-1 py-2 text-center font-semibold ${m?.c || 'text-slate-300'}`}>
                            {m?.t || '·'}
                          </td>
                        );
                      })}
                      <td className="px-2 py-2 text-center font-bold text-emerald-700">{emp.summary.FULL_DAY}</td>
                      <td className="px-2 py-2 text-center font-bold text-amber-700">{emp.summary.HALF_DAY}</td>
                      <td className="px-2 py-2 text-center font-bold text-rose-700">{emp.summary.ABSENT}</td>
                      <td className="px-2 py-2 text-center font-bold text-sky-700">{emp.summary.LEAVE}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>

      {/* Manual Correction Modal */}
      <Modal open={Boolean(correctTarget)} title={`Manual Correction — ${correctTarget?.employee_name}`} onClose={() => setCorrectTarget(null)}>
        <form onSubmit={submitCorrection} className="space-y-4">
          <p className="text-xs text-slate-500">Date: <strong>{correctTarget?.date}</strong>. Manual corrections are preserved during automatic recalculation.</p>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Attendance Status *</label>
            <select className="input" value={corrForm.status} onChange={(e) => setCorrForm({ ...corrForm, status: e.target.value as AttendanceStatus })}>
              {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Reason for Correction * (Required)</label>
            <textarea required minLength={3} className="input" rows={2} value={corrForm.reason} onChange={(e) => setCorrForm({ ...corrForm, reason: e.target.value })} placeholder="Explain why this attendance record is being corrected..." />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Remarks</label>
            <input className="input" value={corrForm.remarks} onChange={(e) => setCorrForm({ ...corrForm, remarks: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCorrectTarget(null)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Save Correction</button>
          </div>
        </form>
      </Modal>

      {/* Bulk Update Modal */}
      <Modal open={bulkOpen} title={`Bulk Update ${selectedIds.length} Record(s)`} onClose={() => setBulkOpen(false)}>
        <form onSubmit={submitBulk} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">New Status *</label>
            <select className="input" value={bulkForm.status} onChange={(e) => setBulkForm({ ...bulkForm, status: e.target.value as AttendanceStatus })}>
              {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Reason *</label>
            <textarea required minLength={3} className="input" rows={2} value={bulkForm.reason} onChange={(e) => setBulkForm({ ...bulkForm, reason: e.target.value })} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Remarks</label>
            <input className="input" value={bulkForm.remarks} onChange={(e) => setBulkForm({ ...bulkForm, remarks: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setBulkOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Apply Bulk Update</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={finalizeConfirm}
        title="Finalize Attendance"
        message={`Finalize attendance for ${date}? Employees with no punch records on this working day will be marked Absent. Subsequent edits will require a correction reason.`}
        confirmText="Finalize"
        onConfirm={handleFinalize}
        onCancel={() => setFinalizeConfirm(false)}
      />
    </div>
  );
};
