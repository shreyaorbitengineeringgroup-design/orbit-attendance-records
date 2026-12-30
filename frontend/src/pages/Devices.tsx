import React, { useEffect, useState } from 'react';
import { Cpu, Link2, Plus, RefreshCw } from 'lucide-react';
import { api, getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { ErrorAlert, LoadingSpinner, Modal, StatusBadge } from '../components/UI';
import type { BiometricDevice, Employee, UnmappedPunch } from '../types';

export const DevicesPage: React.FC = () => {
  const { isAdmin, isHROrAdmin } = useAuth();
  const [devices, setDevices] = useState<BiometricDevice[]>([]);
  const [unmapped, setUnmapped] = useState<UnmappedPunch[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [devModal, setDevModal] = useState(false);
  const [devForm, setDevForm] = useState({ serial_number: '', name: '', location: '', model_name: 'ZKTeco/eSSL ADMS', api_token: '' });

  const [mapTarget, setMapTarget] = useState<UnmappedPunch | null>(null);
  const [selectedEmpId, setSelectedEmpId] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [dRes, uRes, eRes] = await Promise.all([
        api.get('/devices/'),
        api.get('/devices/unmapped/?status=PENDING'),
        api.get('/employees/?is_active=true'),
      ]);
      setDevices(dRes.data.results ?? dRes.data);
      setUnmapped(uRes.data.results ?? uRes.data);
      setEmployees(eRes.data.results ?? eRes.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const addDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/devices/', devForm);
      setDevModal(false);
      setDevForm({ serial_number: '', name: '', location: '', model_name: 'ZKTeco/eSSL ADMS', api_token: '' });
      load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleMap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mapTarget || !selectedEmpId) return;
    setError('');
    try {
      await api.post(`/devices/unmapped/${mapTarget.id}/map_to_employee/`, { employee_id: Number(selectedEmpId) });
      setMapTarget(null);
      setSelectedEmpId('');
      load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleIgnore = async (id: number) => {
    try {
      await api.post(`/devices/unmapped/${id}/ignore/`);
      load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Biometric Devices</h1>
          <p className="text-sm text-slate-500">ADMS Cloud Push terminals (<code>/iclock/cdata</code>) and unmapped punch queue</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={load} className="btn-secondary"><RefreshCw className="w-4 h-4" /> Refresh</button>
          {isAdmin && (
            <button onClick={() => setDevModal(true)} className="btn-primary"><Plus className="w-4 h-4" /> Register Device</button>
          )}
        </div>
      </div>

      {error && <ErrorAlert message={error} onDismiss={() => setError('')} />}

      {loading ? (
        <LoadingSpinner />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {devices.length === 0 ? (
              <div className="card p-6 text-center text-slate-500 md:col-span-3">No devices registered yet.</div>
            ) : (
              devices.map((dev) => (
                <div key={dev.id} className="card p-5 space-y-3">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-lg bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-700">
                        <Cpu className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="font-semibold text-slate-900">{dev.name}</div>
                        <div className="text-xs text-slate-500 font-mono">{dev.serial_number}</div>
                      </div>
                    </div>
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${dev.is_online ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${dev.is_online ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                      {dev.is_online ? 'Online' : 'Offline'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 space-y-1 border-t border-slate-100 pt-3">
                    <div><span className="text-slate-400">Location:</span> {dev.location || '-'}</div>
                    <div><span className="text-slate-400">Model:</span> {dev.model_name}</div>
                    <div><span className="text-slate-400">Last Seen:</span> {dev.last_seen || 'Never'}</div>
                    <div><span className="text-slate-400">Last Sync:</span> {dev.last_sync_at || 'Never'}</div>
                    <div><span className="text-slate-400">Total Punches:</span> <strong>{dev.total_punches_received}</strong></div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="card overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Unmapped Employee Punch Queue ({unmapped.length})</h2>
              <span className="text-xs text-slate-500">Unknown biometric user IDs received from terminals</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 text-left">Biometric User ID</th>
                    <th className="px-4 py-3 text-left">Device SN</th>
                    <th className="px-4 py-3 text-left">Punch Timestamp (IST)</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    {isHROrAdmin && <th className="px-4 py-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {unmapped.length === 0 ? (
                    <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">No pending unmapped punches.</td></tr>
                  ) : (
                    unmapped.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono font-medium text-amber-700">{u.biometric_user_id}</td>
                        <td className="px-4 py-3 text-slate-600">{u.device_serial_number}</td>
                        <td className="px-4 py-3 text-slate-600">{u.punch_timestamp}</td>
                        <td className="px-4 py-3 text-center"><StatusBadge status={u.status} /></td>
                        {isHROrAdmin && (
                          <td className="px-4 py-3 text-right space-x-2">
                            <button onClick={() => setMapTarget(u)} className="text-xs font-medium text-sky-700 hover:underline inline-flex items-center gap-1">
                              <Link2 className="w-3.5 h-3.5" /> Map
                            </button>
                            <button onClick={() => handleIgnore(u.id)} className="text-xs font-medium text-slate-500 hover:text-rose-600">
                              Ignore
                            </button>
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

      <Modal open={devModal} title="Register Biometric Device" onClose={() => setDevModal(false)}>
        <form onSubmit={addDevice} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Serial Number *</label>
            <input required className="input" value={devForm.serial_number} onChange={(e) => setDevForm({ ...devForm, serial_number: e.target.value })} placeholder="e.g. CQI9230123456" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Device Name *</label>
            <input required className="input" value={devForm.name} onChange={(e) => setDevForm({ ...devForm, name: e.target.value })} placeholder="e.g. Main Gate Terminal" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
            <input className="input" value={devForm.location} onChange={(e) => setDevForm({ ...devForm, location: e.target.value })} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Optional API Token</label>
            <input className="input" value={devForm.api_token} onChange={(e) => setDevForm({ ...devForm, api_token: e.target.value })} placeholder="Leave blank if device doesn't send token" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setDevModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Register Device</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(mapTarget)} title={`Map Biometric ID: ${mapTarget?.biometric_user_id}`} onClose={() => setMapTarget(null)}>
        <form onSubmit={handleMap} className="space-y-4">
          <p className="text-sm text-slate-600">Select the employee to link with biometric user ID <strong>{mapTarget?.biometric_user_id}</strong>. All pending punches with this ID will be attached and attendance recalculated.</p>
          <select required className="input" value={selectedEmpId} onChange={(e) => setSelectedEmpId(e.target.value)}>
            <option value="">Select Employee...</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>{e.employee_id} — {e.name} ({e.department_name})</option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setMapTarget(null)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Map & Recalculate</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
