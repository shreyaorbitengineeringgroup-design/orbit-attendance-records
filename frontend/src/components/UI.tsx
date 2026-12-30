import React from 'react';
import { AlertCircle, Loader2, X } from 'lucide-react';
import type { AttendanceStatus } from '../types';

export const StatusBadge: React.FC<{ status: AttendanceStatus | string; label?: string }> = ({ status, label }) => {
  const styles: Record<string, string> = {
    FULL_DAY: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    HALF_DAY: 'bg-amber-50 text-amber-700 border-amber-200',
    ABSENT: 'bg-rose-50 text-rose-700 border-rose-200',
    INCOMPLETE: 'bg-orange-50 text-orange-700 border-orange-200',
    LEAVE: 'bg-sky-50 text-sky-700 border-sky-200',
    WEEKLY_OFF: 'bg-slate-100 text-slate-600 border-slate-200',
    HOLIDAY: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    NO_PUNCH: 'bg-slate-50 text-slate-500 border-slate-200',
    APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    CANCELLED: 'bg-slate-100 text-slate-500 border-slate-200',
    PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
    MAPPED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    IGNORED: 'bg-slate-100 text-slate-500 border-slate-200',
  };
  const labels: Record<string, string> = {
    FULL_DAY: 'Full Day',
    HALF_DAY: 'Half Day',
    ABSENT: 'Absent',
    INCOMPLETE: 'Incomplete Punch',
    LEAVE: 'On Leave',
    WEEKLY_OFF: 'Weekly Off',
    HOLIDAY: 'Holiday',
    NO_PUNCH: 'No Punch',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${styles[status] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
      {label || labels[status] || status}
    </span>
  );
};

export const LoadingSpinner: React.FC<{ text?: string }> = ({ text = 'Loading data...' }) => (
  <div className="flex items-center justify-center gap-2 py-12 text-slate-500 text-sm">
    <Loader2 className="w-5 h-5 animate-spin text-sky-600" />
    <span>{text}</span>
  </div>
);

export const ErrorAlert: React.FC<{ message: string; onDismiss?: () => void }> = ({ message, onDismiss }) => (
  <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 mb-4">
    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600" />
    <span className="flex-1">{message}</span>
    {onDismiss && (
      <button onClick={onDismiss} className="text-rose-500 hover:text-rose-700">
        <X className="w-4 h-4" />
      </button>
    )}
  </div>
);

export const Modal: React.FC<{
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}> = ({ open, title, onClose, children, maxWidth = 'max-w-lg' }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4">
      <div className={`w-full ${maxWidth} rounded-xl bg-white shadow-xl border border-slate-200 max-h-[90vh] flex flex-col`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 rounded-md p-1">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmText?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ open, title, message, confirmText = 'Confirm', danger = false, onConfirm, onCancel }) => (
  <Modal open={open} title={title} onClose={onCancel} maxWidth="max-w-md">
    <p className="text-sm text-slate-600 mb-6">{message}</p>
    <div className="flex justify-end gap-2">
      <button onClick={onCancel} className="btn-secondary">Cancel</button>
      <button
        onClick={onConfirm}
        className={
          danger
            ? 'inline-flex items-center justify-center rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700'
            : 'btn-primary'
        }
      >
        {confirmText}
      </button>
    </div>
  </Modal>
);
