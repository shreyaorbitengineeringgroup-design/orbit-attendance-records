# Orbit Attendance

A production-ready, standalone **Employee Attendance Management System** built with **React + TypeScript + Vite + Tailwind CSS**, **Django + Django REST Framework**, **PostgreSQL**, **JWT RBAC**, **Docker**, and **Nginx**, configured for **Asia/Kolkata (IST)**.

Designed with a modular, API-first architecture ready for future **Odoo 18 Community** integration (without connecting to or modifying any existing Odoo environment).

---

## Features

1. **Employee Management**
   - Add, edit, activate, and deactivate employees with Employee ID, Name, Department, Designation, Biometric User ID, and Joining Date.
   - Bulk import via CSV and Excel (`.xlsx`).
   - Map biometric device user IDs to employee records (automatically links pending unmapped punches).

2. **Biometric Device Integration (ADMS Cloud Push)**
   - Compatible with ZKTeco / eSSL ADMS push protocol:
     - `GET /iclock/cdata?SN=<SERIAL>&options=all` (handshake & config)
     - `POST /iclock/cdata?SN=<SERIAL>&table=ATTLOG` (attendance punch ingestion)
     - `GET /iclock/getrequest?SN=<SERIAL>` (device heartbeat)
     - `POST /iclock/devicecmd?SN=<SERIAL>` (command acknowledgement)
   - Immutable raw punch logs (`RawPunchLog`) with database-level duplicate prevention.
   - Strictly ignores biometric template/face/fingerprint tables (`BIODATA`, `BIOPHOTO`, `TEMPLATE`, `FP`, `FACE`).
   - Unmapped employee punch queue for unknown biometric user IDs.
   - Online/offline connectivity and last sync tracking.

3. **Attendance Rule Engine (`Asia/Kolkata`)**
   - Check-in ≤ **10:30 AM** and check-out ≥ **4:00 PM** → **Full Day**
   - Check-in > **10:30 AM** → **Half Day** (regardless of checkout time)
   - Check-out < **4:00 PM** (both punches present) → **Half Day**
   - Single punch on a working day → **Incomplete Punch** (never treated as both check-in and check-out)
   - No punch on a working day → **No Punch (Pending)** before finalization, **Absent** after finalization
   - Approved leave → **On Leave**
   - Configured weekly offs (default Sunday) → **Weekly Off**
   - Company holidays → **Holiday**
   - Uses first valid check-in and last valid check-out of the day.
   - Manual corrections are preserved during automatic recalculation (`is_manual_override=True`).
   - Admin-configurable cutoff timings, working days, and finalization time.

4. **Leave Management**
   - Displays employees without punch records for any date.
   - Single-day and multi-day approved leave declarations (type, date range, reason, remarks).
   - Automatically updates daily attendance while preserving manual overrides.
   - Full audit history.

5. **Dashboard & Reports**
   - Summary cards: Total Employees, Full Day, Half Day, Absent, On Leave, Incomplete Punch.
   - 14-day stacked attendance trend chart, department-wise breakdown, recent punches, device status.
   - 8 reports with CSV & Excel (`.xlsx`) export: Daily, Monthly Register, Employee-Wise, Department-Wise, Late Arrival, Early Departure, Leave, Missing Punch.

6. **Security & Roles**
   - JWT authentication with refresh token rotation and blacklisting.
   - Role-based access control: `ADMIN`, `HR`, `VIEWER`.
   - Complete audit log (`AuditLog`) tracking all critical actions.
   - Protected ADMS endpoints with registered device validation and optional token check.

---

## Project Structure

```text
orbit-attendance/
├── backend/
│   ├── config/                # Django settings, urls, wsgi, asgi
│   ├── apps/
│   │   ├── accounts/          # Custom User (RBAC), JWT auth, AuditLog, seed command
│   │   ├── employees/         # Department, Employee, CSV/Excel bulk import
│   │   ├── devices/           # BiometricDevice, immutable RawPunchLog, UnmappedPunch, ADMS receiver
│   │   ├── attendance/        # Policy, Holiday, Finalization, DailyAttendance, rule engine & tests
│   │   ├── leaves/            # LeaveType, LeaveRecord, no-punch employees list
│   │   └── reports/           # Dashboard analytics & 8 reports (CSV/Excel export)
│   ├── sample_data/           # sample_employees.csv
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── api/               # Axios JWT client with refresh interceptor
│   │   ├── components/        # Top-nav Layout, StatusBadge, Modal, ConfirmDialog, Loader
│   │   ├── context/           # AuthContext
│   │   ├── pages/             # Login, Dashboard, Employees, Devices, PunchRecords, Attendance, Leaves, Reports, Settings
│   │   └── types/
│   ├── package.json
│   └── Dockerfile
├── nginx/nginx.conf
├── scripts/backup_db.sh
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## Production Deployment (Docker + Nginx on Ubuntu Server)

1. Copy `.env.example` to `.env` and set strong secrets:
   ```bash
   cp .env.example .env
   nano .env
   ```

2. Build and start all services:
   ```bash
   docker compose up -d --build
   ```

3. (Optional) Load sample employees for initial testing:
   ```bash
   docker exec -it orbit_backend python manage.py seed_orbit_data --with-sample-employees
   ```

4. Access the application:
   - **Web UI**: `http://<server-ip>/`
   - **Swagger API Docs**: `http://<server-ip>/api/docs/`
   - **ReDoc API Docs**: `http://<server-ip>/api/redoc/`
   - **OpenAPI Schema**: `http://<server-ip>/api/schema/`
   - **ADMS Device Push URL**: `http://<server-ip>/iclock/cdata`

5. Schedule automated PostgreSQL backups on Ubuntu cron:
   ```bash
   chmod +x scripts/backup_db.sh
   crontab -e
   # Add: 0 2 * * * /opt/orbit-attendance/scripts/backup_db.sh >> /var/log/orbit_backup.log 2>&1
   ```

---

## Local Development Setup

### Backend
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_orbit_data --with-sample-employees
python manage.py runserver 0.0.0.0:8000
```

Run automated attendance rule engine & ADMS tests:
```bash
python manage.py test apps.attendance.tests --verbosity=2
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

Default admin login (seeded from `.env`):
- **Username**: `admin` (configurable via `DEFAULT_ADMIN_USERNAME`)
- **Password**: `Admin@12345` (configurable via `DEFAULT_ADMIN_PASSWORD` — change immediately in production)

---

## Biometric Device Configuration (ZKTeco / eSSL ADMS)

1. Log into Orbit Attendance → **Devices** → **Register Device** with the exact device Serial Number.
2. On the biometric terminal:
   - **Cloud Server / ADMS Server IP**: `<your-orbit-server-ip>`
   - **Server Port**: `80` (or your configured `HTTP_PORT`)
   - **Enable Domain Name**: OFF (unless using HTTPS/domain)
3. The terminal will automatically handshake with `GET /iclock/cdata` and push real-time attendance logs to `POST /iclock/cdata?table=ATTLOG`.

---

## Future Odoo 18 Community Integration

All domain models are exposed via clean, version-ready REST API endpoints documented at `/api/docs/`. A future sync worker can read finalized `DailyAttendance` records from `/api/attendance/records/?is_finalized=true` and push them into Odoo 18 Community's `hr.attendance` without altering any core Orbit Attendance modules.
