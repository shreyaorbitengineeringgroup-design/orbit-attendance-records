import React, { useEffect, useState } from 'react';
import { CalendarPlus, XCircle } from 'lucide-react';
import { api, getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { ConfirmDialog, ErrorAlert, LoadingSpinner, Modal, StatusBadge } from '../components/UI';
import type { Employee, LeaveRecord, LeaveType } from '../types';

export const LeavesPage: React.FC = () => {
  const { isHROrAdmin } = useAuth();
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [noPunch, setNoPunch] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    employee: '',
    leave_type: '',
    start_date: date,
    end_date: date,
    reason: '',
    remarks: '',
  });
  const [cancelTarget, setCancelTarget] = useState<LeaveRecord | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [npRes, lRes, ltRes, eRes] = await Promise.all([
        api.get(`/leaves/no-punch-employees/?date=${date}`),
        api.get('/leaves/'),
        api.get('/leaves/types/'),
        api.get('/employees/?is_active=true'),
      ]);
      setNoPunch(npRes.data.employees ?? []);
      setLeaves(lRes.data.results ?? lRes.data);
      const types = ltRes.data.results ?? ltRes.data;
      setLeaveTypes(types);
      setEmployees(eRes.data.results ?? eRes.data);
      if (types[0] && !form.leave_type) {
        setForm((f) => ({ ...f, leave_type: String(types[0].id) }));
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [date]);

  const openLeaveModal = (empId?: number) => {
    setForm({
      employee: empId ? String(empId) : '',
      leave_type: leaveTypes[0] ? String(leaveTypes[0].id) : '',
      start_date: date,
      end_date: date,
      reason: '',
      remarks: '',
    });
    setModalOpen(true);
  };

  const submitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/leaves/', {
        ...form,
        employee: Number(form.employee),
        leave_type: Number(form.leave_type),
      });
      setModalOpen(false);
      load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    try {
      await api.post(`/leaves/${cancelTarget.id}/cancel/`);
      setCancelTarget(null);
      load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Leaves</h1>
          <p className="text-sm text-slate-500">Employees without punches and authorized leave declarations</p>
        </div>
        <div className="flex items-center gap-2">
          <input type="date" className="input w-auto" value={date} onChange={(e) => setDate(e.target.value)} />
          {isHROrAdmin && (
            <button onClick={() => openLeaveModal()} className="btn-primary">
              <CalendarPlus className="w-4 h-4" /> Declare Leave
            </button>
          )}
        </div>
      </div>

      {error && <ErrorAlert message={error} onDismiss={() => setError('')} />}

      {loading ? (
        <LoadingSpinner />
      ) : (
        <>
          <div className="card overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Employees Without Punch Records ({noPunch.length})</h2>
              <span className="text-xs text-slate-500">Date: {date}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 text-left">Employee ID</th>
                    <th className="px-4 py-3 text-left">Name</th>
                    <th className="px-4 py-3 text-left">Department</th>
                    <th className="px-4 py-3 text-center">Leave Status</th>
                    {isHROrAdmin && <th className="px-4 py-3 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {noPunch.length === 0 ? (
                    <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">All active employees have punch records on {date}.</td></tr>
                  ) : (
                    noPunch.map((emp) => (
                      <tr key={emp.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-medium text-sky-700">{emp.employee_id}</td>
                        <td className="px-4 py-3 font-medium text-slate-900">{emp.name}</td>
                        <td className="px-4 py-3 text-slate-600">{emp.department_name}</td>
                        <td className="px-4 py-3 text-center">
                          {emp.has_approved_leave ? <StatusBadge status="LEAVE" /> : <StatusBadge status="NO_PUNCH" />}
                        </td>
                        {isHROrAdmin && (
                          <td className="px-4 py-3 text-right">
                            {!emp.has_approved_leave && (
                              <button onClick={() => openLeaveModal(emp.id)} className="text-xs font-medium text-sky-700 hover:underline">
                                Mark Leave
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">Approved Leave History</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 text-left">Employee</th>
                    <th className="px-3 py-3 text-left">Leave Type</th>
                    <th className="px-3 py-3 text-left">Dates</th>
                    <th className="px-3 py-3 text-center">Days</th>
                    <th className="px-3 py-3 text-left">Reason</th>
                    <th className="px-3 py-3 text-center">Status</th>
                    {isHROrAdmin && <th className="px-3 py-3 text-right">Cancel</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {leaves.length === 0 ? (
                    <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-500">No leave records yet.</td></tr>
                  ) : (
                    leaves.map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">{l.employee_name}</div>
                          <div className="text-xs text-sky-700">{l.employee_id_code} · {l.department_name}</div>
                        </td>
                        <td className="px-3 py-3 text-slate-700">{l.leave_type_name}</td>
                        <td className="px-3 py-3 text-slate-600">{l.start_date} to {l.end_date}</td>
                        <td className="px-3 py-3 text-center font-medium">{l.total_days}</td>
                        <td className="px-3 py-3 text-slate-600 max-w-[200px] truncate">{l.reason}</td>
                        <td className="px-3 py-3 text-center"><StatusBadge status={l.status} /></td>
                        {isHROrAdmin && (
                          <td className="px-3 py-3 text-right">
                            {l.status === 'APPROVED' && (
                              <button onClick={() => setCancelTarget(l)} className="text-rose-500 hover:text-rose-700" title="Cancel Leave">
                                <XCircle className="w-4 h-4 inline" />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <Modal open={modalOpen} title="Declare Employee Leave" onClose={() => setModalOpen(false)}>
        <form onSubmit={submitLeave} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Employee *</label>
            <select required className="input" value={form.employee} onChange={(e) => setForm({ ...form, employee: e.target.value })}>
              <option value="">Select Employee...</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.employee_id} — {e.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Leave Type *</label>
            <select required className="input" value={form.leave_type} onChange={(e) => setForm({ ...form, leave_type: e.target.value })}>
              {leaveTypes.map((lt) => <option key={lt.id} value={lt.id}>{lt.name} ({lt.code})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Date *</label>
              <input required type="date" className="input" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">End Date *</label>
              <input required type="date" className="input" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Reason *</label>
            <textarea required className="input" rows={2} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Remarks</label>
            <input className="input" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Approve & Update Attendance</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Approved Leave"
        message={`Cancel leave for ${cancelTarget?.employee_name} (${cancelTarget?.start_date} to ${cancelTarget?.end_date})? Attendance will be recalculated automatically.`}
        confirmText="Cancel Leave"
        danger
        onConfirm={confirmCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
};
