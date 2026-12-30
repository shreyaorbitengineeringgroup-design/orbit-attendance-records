export type UserRole = 'ADMIN' | 'HR' | 'VIEWER';

export interface User {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  role: UserRole;
  is_active: boolean;
  date_joined: string;
}

export interface Department {
  id: number;
  name: string;
  code: string;
  description: string;
  is_active: boolean;
  employee_count: number;
}

export interface Employee {
  id: number;
  employee_id: string;
  name: string;
  department: number;
  department_name: string;
  designation: string;
  biometric_user_id: string | null;
  joining_date: string;
  email: string;
  phone: string;
  is_active: boolean;
  deactivated_date: string | null;
}

export interface BiometricDevice {
  id: number;
  serial_number: string;
  name: string;
  location: string;
  model_name: string;
  ip_address: string | null;
  is_active: boolean;
  is_online: boolean;
  last_seen: string | null;
  last_sync_at: string | null;
  total_punches_received: number;
}

export interface RawPunchLog {
  id: number;
  employee: number | null;
  employee_id_code: string | null;
  employee_name: string | null;
  device: number | null;
  device_serial_number: string;
  biometric_user_id: string;
  punch_timestamp: string;
  punch_direction: string;
  direction_display: string;
  verify_mode: string;
  work_code: string;
  received_at: string;
}

export interface UnmappedPunch {
  id: number;
  raw_punch: number;
  biometric_user_id: string;
  device_serial_number: string;
  punch_timestamp: string;
  status: 'PENDING' | 'MAPPED' | 'IGNORED';
  mapped_employee: number | null;
  mapped_employee_name: string | null;
  resolved_at: string | null;
}

export type AttendanceStatus =
  | 'FULL_DAY'
  | 'HALF_DAY'
  | 'ABSENT'
  | 'INCOMPLETE'
  | 'LEAVE'
  | 'WEEKLY_OFF'
  | 'HOLIDAY'
  | 'NO_PUNCH';

export interface DailyAttendance {
  id: number;
  employee: number;
  employee_id_code: string;
  employee_name: string;
  department_id: number;
  department_name: string;
  date: string;
  check_in: string | null;
  check_out: string | null;
  working_minutes: number;
  working_duration: string;
  status: AttendanceStatus;
  status_display: string;
  is_late: boolean;
  is_early_departure: boolean;
  is_finalized: boolean;
  is_manual_override: boolean;
  leave_type_name: string;
  remarks: string;
  correction_reason: string;
  corrected_by_name: string | null;
  corrected_at: string | null;
}

export interface AttendancePolicy {
  id: number;
  name: string;
  checkin_cutoff: string;
  checkout_cutoff: string;
  finalization_time: string;
  working_days: number[];
  updated_at: string;
}

export interface Holiday {
  id: number;
  name: string;
  date: string;
  description: string;
}

export interface LeaveType {
  id: number;
  name: string;
  code: string;
  is_paid: boolean;
  description: string;
  is_active: boolean;
}

export interface LeaveRecord {
  id: number;
  employee: number;
  employee_id_code: string;
  employee_name: string;
  department_name: string;
  leave_type: number;
  leave_type_name: string;
  leave_type_code: string;
  start_date: string;
  end_date: string;
  total_days: number;
  reason: string;
  remarks: string;
  status: 'APPROVED' | 'CANCELLED';
  approved_by_name: string;
  created_at: string;
}

export interface AuditLog {
  id: number;
  username: string;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  created_at: string;
}

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}
