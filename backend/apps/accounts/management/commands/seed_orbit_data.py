import os
from datetime import date
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from apps.attendance.models import AttendancePolicy, Holiday
from apps.devices.models import BiometricDevice
from apps.employees.models import Department, Employee
from apps.leaves.models import LeaveType

User = get_user_model()


class Command(BaseCommand):
    help = 'Safely initialize default policy, leave types, base departments, and initial superuser (idempotent, never overwrites existing passwords).'

    def add_arguments(self, parser):
        parser.add_argument('--with-sample-employees', action='store_true', help='Also load sample employee records')

    def handle(self, *args, **options):
        # 1. Initial superuser creation — NEVER overwrites existing admins, NEVER uses hardcoded passwords.
        if User.objects.filter(is_superuser=True).exists():
            self.stdout.write(self.style.SUCCESS('Existing superuser detected; skipping admin initialization.'))
        else:
            admin_username = os.getenv('DEFAULT_ADMIN_USERNAME', '').strip()
            admin_password = os.getenv('DEFAULT_ADMIN_PASSWORD', '').strip()
            admin_email = os.getenv('DEFAULT_ADMIN_EMAIL', '').strip()

            if not admin_username or not admin_password:
                self.stdout.write(
                    self.style.WARNING(
                        'No superuser exists and DEFAULT_ADMIN_USERNAME / DEFAULT_ADMIN_PASSWORD are not set. '
                        'Set them in .env or run: python manage.py createsuperuser'
                    )
                )
            else:
                User.objects.create_superuser(
                    username=admin_username,
                    email=admin_email or None,
                    password=admin_password,
                    role=User.Role.ADMIN,
                    first_name='System',
                    last_name='Administrator',
                )
                # Never print password or sensitive values in logs
                self.stdout.write(self.style.SUCCESS(f'Created initial admin user: {admin_username}'))

        # 2. Default Attendance Policy
        AttendancePolicy.get_active()
        self.stdout.write(self.style.SUCCESS('Verified default attendance policy (10:30 AM / 4:00 PM IST).'))

        # 3. Default Leave Types
        leave_types = [
            ('Casual Leave', 'CL', True, 'Short personal or casual leave'),
            ('Sick Leave', 'SL', True, 'Medical or health-related leave'),
            ('Earned Leave', 'EL', True, 'Accrued annual privilege leave'),
            ('Leave Without Pay', 'LWP', False, 'Unpaid authorized leave'),
            ('Emergency Leave', 'EML', True, 'Urgent unforeseen leave'),
        ]
        for name, code, is_paid, desc in leave_types:
            LeaveType.objects.get_or_create(code=code, defaults={'name': name, 'is_paid': is_paid, 'description': desc})
        self.stdout.write(self.style.SUCCESS('Verified default leave types.'))

        # 4. Default Departments
        dept_names = ['Engineering', 'Human Resources', 'Operations', 'Finance', 'Sales']
        depts = {}
        for dn in dept_names:
            d, _ = Department.objects.get_or_create(name=dn)
            depts[dn] = d

        # 5. Optional sample employees (explicit opt-in only)
        if options['with_sample_employees']:
            sample_emps = [
                ('EMP001', 'Aarav Sharma', 'Engineering', 'Senior Engineer', '101', date(2024, 1, 15), 'aarav.sharma@company.com'),
                ('EMP002', 'Priya Patel', 'Human Resources', 'HR Executive', '102', date(2024, 2, 1), 'priya.patel@company.com'),
                ('EMP003', 'Rohan Verma', 'Operations', 'Operations Manager', '103', date(2023, 11, 10), 'rohan.verma@company.com'),
                ('EMP004', 'Sneha Iyer', 'Finance', 'Accountant', '104', date(2024, 3, 5), 'sneha.iyer@company.com'),
                ('EMP005', 'Vikram Nair', 'Sales', 'Sales Lead', '105', date(2024, 1, 20), 'vikram.nair@company.com'),
                ('EMP006', 'Ananya Deshmukh', 'Engineering', 'Frontend Developer', '106', date(2024, 4, 1), 'ananya.d@company.com'),
                ('EMP007', 'Karthik Menon', 'Operations', 'Coordinator', '107', date(2024, 5, 12), 'karthik.m@company.com'),
                ('EMP008', 'Meera Joshi', 'Finance', 'Financial Analyst', '108', date(2024, 6, 1), 'meera.j@company.com'),
            ]
            for eid, name, dname, desig, bio, jdate, email in sample_emps:
                Employee.objects.get_or_create(
                    employee_id=eid,
                    defaults={
                        'name': name,
                        'department': depts[dname],
                        'designation': desig,
                        'biometric_user_id': bio,
                        'joining_date': jdate,
                        'email': email,
                    },
                )
            BiometricDevice.objects.get_or_create(
                serial_number='ORBIT-DEV-001',
                defaults={'name': 'Main Entrance Terminal', 'location': 'HQ Lobby', 'model_name': 'ZKTeco/eSSL ADMS'},
            )
            Holiday.objects.get_or_create(
                date=date(date.today().year, 1, 26),
                defaults={'name': 'Republic Day', 'description': 'National Holiday'},
            )
            Holiday.objects.get_or_create(
                date=date(date.today().year, 8, 15),
                defaults={'name': 'Independence Day', 'description': 'National Holiday'},
            )
            self.stdout.write(self.style.SUCCESS('Seeded sample employees, device, and holidays.'))
