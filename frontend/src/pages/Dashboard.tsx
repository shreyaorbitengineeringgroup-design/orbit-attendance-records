import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart2,
  Calendar,
  CalendarCheck,
  Clock,
  Coffee,
  Sparkles,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import { api, getErrorMessage } from '../api/client';
import { ErrorAlert, LoadingSpinner } from '../components/UI';
import { HolidayArt } from '../components/HolidayArt';
import type { Department } from '../types';

interface DashboardData {
  date: string;
  day_info?: {
    is_holiday: boolean;
    holiday_name: string | null;
    holiday_description: string;
    is_weekly_off: boolean;
    weekday_name: string;
    upcoming_holiday?: { name: string; date: string } | null;
  };
  summary: {
    total_employees: number;
    full_day: number;
    half_day: number;
    absent: number;
  };
  trends: Array<{
    date: string;
    label: string;
    full_day: number;
    half_day: number;
    absent: number;
  }>;
}

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [departments, setDepartments] = useState<Department[]>([]);
  const [deptFilter, setDeptFilter] = useState('');
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async (targetDate: string) => {
    setLoading(true);
    setError('');
    try {
      const [dashRes, deptRes] = await Promise.all([
        api.get(`/reports/dashboard/?date=${targetDate}`),
        api.get('/employees/departments/'),
      ]);
      setData(dashRes.data);
      setDepartments(deptRes.data.results ?? deptRes.data);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load dashboard data.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(date);
  }, [date]);

  const total = data?.summary.total_employees || 0;
  const full = data?.summary.full_day || 0;
  const half = data?.summary.half_day || 0;
  const absent = data?.summary.absent || 0;

  const fullPct = total ? Math.round((full / total) * 100) : 0;
  const halfPct = total ? Math.round((half / total) * 100) : 0;
  const absPct = total ? Math.round((absent / total) * 100) : 0;

  const deptParam = deptFilter ? `&employee__department=${deptFilter}` : '';
  const weekly = (data?.trends || []).slice(-7);
  const maxTrend = Math.max(1, ...weekly.map((t) => t.full_day + t.half_day + t.absent));

  return (
    <div className="space-y-6">
      {/* Soft Lavender-Blue Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-[#eef2ff] border border-indigo-200/70 p-6 sm:p-7 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4 relative z-10">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">
                Orbit Engineering Solutions
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/90 border border-sky-200 text-[11px] font-semibold text-sky-700">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-600" />
                Live Today
              </span>
            </div>
            <h1
              className="text-3xl sm:text-4xl font-bold text-slate-900 mt-2 tracking-tight italic"
              style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
            >
              Workforce Dashboard
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Monitor and manage your team&apos;s attendance with ease.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 bg-white px-3.5 py-2 rounded-xl border border-slate-200/80 shadow-sm">
              <Calendar className="w-4 h-4 text-slate-500" />
              <span className="text-xs font-medium text-slate-500">Date:</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="text-xs font-semibold text-slate-800 bg-transparent focus:outline-none"
              />
            </div>

            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="bg-white px-3.5 py-2 rounded-xl border border-slate-200/80 shadow-sm text-xs font-semibold text-slate-700 focus:outline-none"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {error && <ErrorAlert message={error} onDismiss={() => setError('')} />}
      {loading && !data ? (
        <LoadingSpinner text="Loading dashboard..." />
      ) : (
        data && (
          <>
            {/* Holiday / Weekly Off Exciting Showcase Banner */}
            {data.day_info?.is_holiday ? (
              <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-amber-50 via-orange-50/70 to-rose-50/80 border border-amber-200/80 p-6 sm:p-8 shadow-sm flex flex-col md:flex-row items-center gap-6">
                <div className="w-36 h-36 sm:w-40 sm:h-40 shrink-0 rounded-2xl overflow-hidden border border-amber-200/80 shadow-sm bg-white p-1">
                  <HolidayArt holidayName={data.day_info.holiday_name || ''} />
                </div>
                <div className="flex-1 text-center md:text-left space-y-2.5">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 border border-amber-200 text-amber-700 text-[11px] font-bold uppercase tracking-wider shadow-sm">
                    <Sparkles className="w-3.5 h-3.5" />
                    Company Holiday · {data.date}
                  </div>
                  <h2
                    className="text-3xl sm:text-4xl font-bold text-slate-900 italic"
                    style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
                  >
                    {data.day_info.holiday_name} 🎉
                  </h2>
                  <p className="text-sm text-slate-600 max-w-xl">
                    {data.day_info.holiday_description || 'Office is closed today for this holiday. Wishing everyone a joyful and restful day!'}
                  </p>
                  <div className="flex flex-wrap justify-center md:justify-start gap-3 pt-2">
                    <div className="flex items-center gap-2.5 bg-white/90 border border-slate-200/80 rounded-xl px-3.5 py-2 shadow-sm">
                      <Calendar className="w-4 h-4 text-amber-600" />
                      <div className="text-left leading-tight">
                        <div className="text-[10px] text-slate-400 font-medium">Status</div>
                        <div className="text-xs font-semibold text-slate-800">Office Closed</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 bg-white/90 border border-slate-200/80 rounded-xl px-3.5 py-2 shadow-sm">
                      <Zap className="w-4 h-4 text-emerald-600" />
                      <div className="text-left leading-tight">
                        <div className="text-[10px] text-slate-400 font-medium">Celebration Mode</div>
                        <div className="text-xs font-semibold text-slate-800">Enjoy your holiday!</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : data.day_info?.is_weekly_off ? (
              <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#eef2ff] via-sky-50 to-emerald-50/60 border border-indigo-200/70 p-6 sm:p-8 shadow-sm flex flex-col md:flex-row items-center gap-6">
                <div className="w-36 h-36 sm:w-40 sm:h-40 shrink-0 rounded-2xl overflow-hidden border border-sky-200/80 shadow-sm bg-white">
                  <img src="/sunday-off.jpg" alt="Relaxing Sunday" className="w-full h-full object-cover" />
                </div>
                <div className="flex-1 text-center md:text-left space-y-2.5">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 border border-indigo-200 text-indigo-700 text-[11px] font-bold uppercase tracking-wider shadow-sm">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                    Weekly Off · {data.day_info.weekday_name}
                  </div>
                  <h2
                    className="text-3xl sm:text-4xl font-bold text-slate-900 italic"
                    style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
                  >
                    Happy {data.day_info.weekday_name}! ☕
                  </h2>
                  <p className="text-sm text-slate-600 max-w-xl">
                    Today is a scheduled weekly off. Sit back, relax, and recharge for the week ahead!
                  </p>
                  <div className="flex flex-wrap justify-center md:justify-start gap-3 pt-2">
                    <div className="flex items-center gap-2.5 bg-white/90 border border-slate-200/80 rounded-xl px-3.5 py-2 shadow-sm">
                      <Clock className="w-4 h-4 text-sky-600" />
                      <div className="text-left leading-tight">
                        <div className="text-[10px] text-slate-400 font-medium">Next Shift</div>
                        <div className="text-xs font-semibold text-slate-800">Monday · 10:00 AM</div>
                      </div>
                    </div>
                    {data.day_info.upcoming_holiday && (
                      <button
                        type="button"
                        onClick={() => setDate(data.day_info!.upcoming_holiday!.date)}
                        className="flex items-center gap-2.5 bg-white/90 border border-amber-200/80 rounded-xl px-3.5 py-2 shadow-sm hover:bg-amber-50 transition cursor-pointer"
                      >
                        <Sparkles className="w-4 h-4 text-amber-500" />
                        <div className="text-left leading-tight">
                          <div className="text-[10px] text-slate-400 font-medium">Upcoming Holiday</div>
                          <div className="text-xs font-semibold text-slate-800">
                            {data.day_info.upcoming_holiday.name} · {data.day_info.upcoming_holiday.date}
                          </div>
                        </div>
                      </button>
                    )}
                    <div className="flex items-center gap-2.5 bg-white/90 border border-slate-200/80 rounded-xl px-3.5 py-2 shadow-sm">
                      <Zap className="w-4 h-4 text-emerald-600" />
                      <div className="text-left leading-tight">
                        <div className="text-[10px] text-slate-400 font-medium">Recharge Mode</div>
                        <div className="text-xs font-semibold text-slate-800">Enjoy your weekend!</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* 4 Clickable Summary Cards */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {/* Total Employees */}
              <button
                type="button"
                onClick={() => navigate('/employees')}
                className="rounded-2xl bg-white border border-slate-200/90 p-5 text-left shadow-sm hover:shadow-md hover:border-sky-300 transition cursor-pointer flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-sky-100 text-sky-600 flex items-center justify-center">
                      <Users className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-slate-500">Total Employees</div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-2xl font-bold text-slate-900">{total}</span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                          Active workforce
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
                <svg viewBox="0 0 120 24" className="w-full h-6 text-sky-600">
                  <path
                    d="M2 20 Q 25 18, 42 12 T 78 14 T 118 4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              </button>

              {/* Full Day */}
              <button
                type="button"
                onClick={() => navigate(`/attendance?date=${date}&status=FULL_DAY${deptParam}`)}
                className="rounded-2xl bg-white border border-slate-200/90 p-5 text-left shadow-sm hover:shadow-md hover:border-emerald-300 transition cursor-pointer flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between w-full">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                      <CalendarCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-slate-500">Full Day</div>
                      <div className="text-2xl font-bold text-slate-900 mt-0.5">{full}</div>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
                    {fullPct}% of total
                  </span>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 mb-1.5">On-time check-in</div>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div style={{ width: `${fullPct}%` }} className="h-full bg-emerald-500 rounded-full" />
                  </div>
                </div>
              </button>

              {/* Half Day */}
              <button
                type="button"
                onClick={() => navigate(`/attendance?date=${date}&status=HALF_DAY${deptParam}`)}
                className="rounded-2xl bg-white border border-slate-200/90 p-5 text-left shadow-sm hover:shadow-md hover:border-amber-300 transition cursor-pointer flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between w-full">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center">
                      <Clock className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-slate-500">Half Day</div>
                      <div className="text-2xl font-bold text-slate-900 mt-0.5">{half}</div>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-semibold">
                    {halfPct}% of total
                  </span>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 mb-1.5">Late in or early out</div>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div style={{ width: `${halfPct}%` }} className="h-full bg-amber-500 rounded-full" />
                  </div>
                </div>
              </button>

              {/* Absent */}
              <button
                type="button"
                onClick={() => navigate(`/attendance?date=${date}&status=ABSENT${deptParam}`)}
                className="rounded-2xl bg-white border border-slate-200/90 p-5 text-left shadow-sm hover:shadow-md hover:border-rose-300 transition cursor-pointer flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between w-full">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center">
                      <XCircle className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-slate-500">Absent</div>
                      <div className="text-2xl font-bold text-slate-900 mt-0.5">{absent}</div>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-600 text-[10px] font-semibold">
                    {absPct}% of total
                  </span>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 mb-1.5">No punch recorded</div>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div style={{ width: `${absPct}%` }} className="h-full bg-rose-500 rounded-full" />
                  </div>
                </div>
              </button>
            </div>
            )}

            {/* Bottom Breakdown + Weekly Overview */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 rounded-2xl bg-white border border-slate-200/90 p-6 shadow-sm flex flex-col justify-between gap-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
                      <BarChart2 className="w-4 h-4" />
                    </div>
                    <span className="font-semibold text-slate-900">Daily Attendance Breakdown</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-medium">
                      {total} Total Employees
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Live tracking
                  </span>
                </div>

                {data.day_info?.is_holiday || data.day_info?.is_weekly_off ? (
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-5 flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0">
                      {data.day_info.is_holiday ? (
                        <Sparkles className="w-6 h-6 text-amber-500" />
                      ) : (
                        <Coffee className="w-6 h-6 text-sky-600" />
                      )}
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-800">
                        {data.day_info.is_holiday
                          ? `${data.day_info.holiday_name} · Team Is Off Duty`
                          : `Quiet ${data.day_info.weekday_name} · Team Is Off Duty`}
                      </div>
                      <div className="mt-1 inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
                        Office Closed · 0 Shifts Scheduled
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="w-full h-3.5 rounded-full bg-slate-100 overflow-hidden flex">
                      {fullPct > 0 && <div style={{ width: `${fullPct}%` }} className="bg-emerald-500" />}
                      {halfPct > 0 && <div style={{ width: `${halfPct}%` }} className="bg-amber-400" />}
                      {absPct > 0 && <div style={{ width: `${absPct}%` }} className="bg-rose-500" />}
                    </div>

                    <div className="flex flex-wrap gap-8 text-xs">
                      <div>
                        <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                          Full Day ({fullPct}%)
                        </div>
                        <div className="text-slate-400 mt-0.5 pl-4">{full} Employees</div>
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                          <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                          Half Day ({halfPct}%)
                        </div>
                        <div className="text-slate-400 mt-0.5 pl-4">{half} Employees</div>
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                          <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                          Absent ({absPct}%)
                        </div>
                        <div className="text-slate-400 mt-0.5 pl-4">{absent} Employees</div>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Weekly Overview (Clickable Dates) */}
              <div className="rounded-2xl bg-white border border-slate-200/90 p-6 shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-sm font-semibold text-slate-900">Weekly Overview</span>
                  <span className="text-[11px] text-slate-400">Click date to view</span>
                </div>
                <div className="flex items-end justify-between gap-2 h-24">
                  {weekly.map((day) => {
                    const count = day.full_day + day.half_day;
                    const hPct = Math.max(12, Math.round((count / maxTrend) * 100));
                    const isSelected = day.date === date;
                    return (
                      <button
                        type="button"
                        key={day.date}
                        onClick={() => setDate(day.date)}
                        title={`View ${day.label} (${count} present)`}
                        className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end cursor-pointer group"
                      >
                        <div className="w-3.5 rounded-full bg-slate-100 h-full flex items-end overflow-hidden group-hover:bg-sky-50 transition">
                          <div
                            style={{ height: `${hPct}%` }}
                            className={`w-full rounded-full transition-all ${isSelected ? 'bg-sky-600' : 'bg-sky-300 group-hover:bg-sky-500'}`}
                          />
                        </div>
                        <span className={`text-[10px] font-medium ${isSelected ? 'text-sky-700 font-bold' : 'text-slate-400 group-hover:text-sky-600'}`}>
                          {day.label.split(' ')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </>
        )
      )}
    </div>
  );
};
