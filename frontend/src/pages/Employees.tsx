import React, { useEffect, useState } from 'react';
import { Edit2, Plus, Search, Trash2, Upload, UserCheck, UserX } from 'lucide-react';
import { api, getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { ConfirmDialog, ErrorAlert, LoadingSpinner, Modal } from '../components/UI';
import type { Department, Employee } from '../types';

const emptyForm = {
  employee_id: '',
  name: '',
  department: '',
  designation: '',
  biometric_user_id: '',
  joining_date: new Date().toISOString().slice(0, 10),
  email: '',
  phone: '',
};

export const EmployeesPage: React.FC = () => {
  const { isHROrAdmin } = useAuth();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [activeFilter, setActiveFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importResult, setImportResult] = useState<string>('');
  const [toggleTarget, setToggleTarget] = useState<Employee | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (deptFilter) params.set('department', deptFilter);
      if (activeFilter) params.set('is_active', activeFilter);
      const [empRes, deptRes] = await Promise.all([
        api.get(`/employees/?${params.toString()}`),
        api.get('/employees/departments/'),
      ]);
      setEmployees(empRes.data.results ?? empRes.data);
      setDepartments(deptRes.data.results ?? deptRes.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [deptFilter, activeFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...emptyForm, department: departments[0] ? String(departments[0].id) : '' });
    setModalOpen(true);
  };

  const openEdit = (emp: Employee) => {
    setEditing(emp);
    setForm({
      employee_id: emp.employee_id,
      name: emp.name,
      department: String(emp.department),
      designation: emp.designation,
      biometric_user_id: emp.biometric_user_id || '',
      joining_date: emp.joining_date,
      email: emp.email || '',
      phone: emp.phone || '',
    });
    setModalOpen(true);
  };

  const saveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        ...form,
        department: Number(form.department),
        biometric_user_id: form.biometric_user_id.trim() || null,
      };
      if (editing) {
        await api.put(`/employees/${editing.id}/`, payload);
      } else {
        await api.post('/employees/', payload);
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFile) return;
    setError('');
    setImportResult('');
    try {
      const fd = new FormData();
      fd.append('file', importFile);
      const res = await api.post('/employees/bulk-import/', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setImportResult(`Imported: ${res.data.created} created, ${res.data.updated} updated, ${res.data.errors.length} errors.`);
      loadData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleToggleActive = async () => {
    if (!toggleTarget) return;
    try {
      const endpoint = toggleTarget.is_active ? 'deactivate' : 'activate';
      await api.post(`/employees/${toggleTarget.id}/${endpoint}/`);
      setToggleTarget(null);
      loadData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setError('');
    try {
      await api.delete(`/employees/${deleteTarget.id}/`);
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Employees</h1>
          <p className="text-sm text-slate-500">Manage staff profiles, departments, and biometric ID mappings</p>
        </div>
        {isHROrAdmin && (
          <div className="flex items-center gap-2">
            <button onClick={() => { setImportResult(''); setImportFile(null); setImportOpen(true); }} className="btn-secondary">
              <Upload className="w-4 h-4" /> Bulk Import
            </button>
            <button onClick={openCreate} className="btn-primary">
              <Plus className="w-4 h-4" /> Add Employee
            </button>
          </div>
        )}
      </div>

      {error && <ErrorAlert message={error} onDismiss={() => setError('')} />}

      <div className="card p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            className="input !pl-9"
            placeholder="Search by ID, name, biometric ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadData()}
          />
        </div>
        <select className="input w-auto" value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
          <option value="">All Departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select className="input w-auto" value={activeFilter} onChange={(e) => setActiveFilter(e.target.value)}>
          <option value="">All Statuses</option>
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </select>
        <button onClick={loadData} className="btn-secondary">Filter</button>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <LoadingSpinner />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 text-left">Employee ID</th>
                  <th className="px-4 py-3 text-left">Name</th>
                  <th className="px-4 py-3 text-left">Department</th>
                  <th className="px-4 py-3 text-left">Designation</th>
                  <th className="px-4 py-3 text-left">Biometric ID</th>
                  <th className="px-4 py-3 text-left">Joining Date</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  {isHROrAdmin && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.length === 0 ? (
                  <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-500">No employees found.</td></tr>
                ) : (
                  employees.map((emp) => (
                    <tr key={emp.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-sky-700">{emp.employee_id}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{emp.name}</td>
                      <td className="px-4 py-3 text-slate-600">{emp.department_name}</td>
                      <td className="px-4 py-3 text-slate-600">{emp.designation || '-'}</td>
                      <td className="px-4 py-3">
                        {emp.biometric_user_id ? (
                          <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-xs font-mono">
                            {emp.biometric_user_id}
                          </span>
                        ) : (
                          <span className="text-xs text-amber-600">Unmapped</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{emp.joining_date}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${emp.is_active ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-200'}`}>
                          {emp.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      {isHROrAdmin && (
                        <td className="px-4 py-3 text-right space-x-2">
                          <button onClick={() => openEdit(emp)} className="text-sky-600 hover:text-sky-800" title="Edit">
                            <Edit2 className="w-4 h-4 inline" />
                          </button>
                          <button
                            onClick={() => setToggleTarget(emp)}
                            className={emp.is_active ? 'text-amber-500 hover:text-amber-700' : 'text-emerald-600 hover:text-emerald-800'}
                            title={emp.is_active ? 'Deactivate' : 'Activate'}
                          >
                            {emp.is_active ? <UserX className="w-4 h-4 inline" /> : <UserCheck className="w-4 h-4 inline" />}
                          </button>
                          <button
                            onClick={() => setDeleteTarget(emp)}
                            className="text-rose-500 hover:text-rose-700"
                            title="Delete Employee"
                          >
                            <Trash2 className="w-4 h-4 inline" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Employee Modal */}
      <Modal open={modalOpen} title={editing ? 'Edit Employee' : 'Add Employee'} onClose={() => setModalOpen(false)}>
        <form onSubmit={saveEmployee} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Employee ID *</label>
            <input required className="input" value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value })} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
            <input required className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Department *</label>
            <select required className="input" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })}>
              <option value="">Select department</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Designation</label>
            <input className="input" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Biometric User ID</label>
            <input className="input" placeholder="e.g. 101" value={form.biometric_user_id} onChange={(e) => setForm({ ...form, biometric_user_id: e.target.value })} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Joining Date *</label>
            <input required type="date" className="input" value={form.joining_date} onChange={(e) => setForm({ ...form, joining_date: e.target.value })} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
            <input type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
            <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">{editing ? 'Save Changes' : 'Create Employee'}</button>
          </div>
        </form>
      </Modal>

      {/* Bulk Import Modal */}
      <Modal open={importOpen} title="Bulk Import Employees (CSV / Excel)" onClose={() => setImportOpen(false)}>
        <form onSubmit={handleBulkImport} className="space-y-4">
          <p className="text-xs text-slate-600">
            Required columns: <code>employee_id</code>, <code>name</code>. Optional: <code>department</code>, <code>designation</code>, <code>biometric_user_id</code>, <code>joining_date</code>, <code>email</code>, <code>phone</code>.
          </p>
          <input
            type="file"
            accept=".csv,.xlsx,.xlsm"
            required
            onChange={(e) => setImportFile(e.target.files?.[0] || null)}
            className="block w-full text-sm text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-sky-50 file:text-sky-700 hover:file:bg-sky-100"
          />
          {importResult && <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm text-emerald-700">{importResult}</div>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setImportOpen(false)} className="btn-secondary">Close</button>
            <button type="submit" className="btn-primary">Upload & Import</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.is_active ? 'Deactivate Employee' : 'Activate Employee'}
        message={`Are you sure you want to ${toggleTarget?.is_active ? 'deactivate' : 'activate'} ${toggleTarget?.name} (${toggleTarget?.employee_id})?`}
        confirmText={toggleTarget?.is_active ? 'Deactivate' : 'Activate'}
        danger={toggleTarget?.is_active}
        onConfirm={handleToggleActive}
        onCancel={() => setToggleTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Employee"
        message={`Permanently delete ${deleteTarget?.name} (${deleteTarget?.employee_id})? This will also remove their attendance and leave records.`}
        confirmText="Delete"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
