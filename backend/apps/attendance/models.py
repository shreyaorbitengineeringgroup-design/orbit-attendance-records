from datetime import time
from django.conf import settings
from django.db import models


class AttendancePolicy(models.Model):
    name = models.CharField(max_length=100, default='Default Policy')
    checkin_cutoff = models.TimeField(default=time(10, 30), help_text='Latest check-in time for Full Day (IST)')
    checkout_cutoff = models.TimeField(default=time(16, 0), help_text='Earliest check-out time for Full Day (IST)')
    finalization_time = models.TimeField(default=time(20, 0), help_text='Scheduled daily attendance finalization/declaration time (IST)')
    # Weekday integers: 0=Monday ... 6=Sunday. Default Mon-Sat working (Sun off = [6]).
    working_days = models.JSONField(
        default=list,
        blank=True,
        help_text='List of working weekday integers (0=Mon .. 6=Sun)',
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name_plural = 'Attendance Policies'

    def save(self, *args, **kwargs):
        if not self.working_days:
            self.working_days = [0, 1, 2, 3, 4, 5]  # Mon-Sat default, Sunday Weekly Off
        super().save(*args, **kwargs)

    @classmethod
    def get_active(cls):
        policy, _ = cls.objects.get_or_create(
            pk=1,
            defaults={
                'name': 'Default Policy',
                'checkin_cutoff': time(10, 30),
                'checkout_cutoff': time(16, 0),
                'finalization_time': time(20, 0),
                'working_days': [0, 1, 2, 3, 4, 5],
            },
        )
        return policy

    def __str__(self):
        return f"{self.name} (In <= {self.checkin_cutoff}, Out >= {self.checkout_cutoff})"


class Holiday(models.Model):
    name = models.CharField(max_length=150)
    date = models.DateField(unique=True)
    description = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['date']

    def __str__(self):
        return f"{self.name} ({self.date})"


class AttendanceFinalization(models.Model):
    date = models.DateField(unique=True)
    finalized_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    finalized_at = models.DateTimeField(auto_now_add=True)
    remarks = models.TextField(blank=True, default='')

    class Meta:
        ordering = ['-date']

    def __str__(self):
        return f"Finalized: {self.date}"


class DailyAttendance(models.Model):
    class Status(models.TextChoices):
        FULL_DAY = 'FULL_DAY', 'Full Day'
        HALF_DAY = 'HALF_DAY', 'Half Day'
        ABSENT = 'ABSENT', 'Absent'
        INCOMPLETE = 'INCOMPLETE', 'Incomplete Punch'
        LEAVE = 'LEAVE', 'Leave'
        WEEKLY_OFF = 'WEEKLY_OFF', 'Weekly Off'
        HOLIDAY = 'HOLIDAY', 'Holiday'
        NO_PUNCH = 'NO_PUNCH', 'No Punch (Pending)'

    employee = models.ForeignKey('employees.Employee', on_delete=models.CASCADE, related_name='daily_attendance')
    date = models.DateField(db_index=True)
    check_in = models.DateTimeField(null=True, blank=True)
    check_out = models.DateTimeField(null=True, blank=True)
    working_minutes = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.NO_PUNCH, db_index=True)
    is_late = models.BooleanField(default=False)
    is_early_departure = models.BooleanField(default=False)
    is_finalized = models.BooleanField(default=False)
    is_manual_override = models.BooleanField(default=False)
    leave_type_name = models.CharField(max_length=100, blank=True, default='')
    remarks = models.TextField(blank=True, default='')
    correction_reason = models.TextField(blank=True, default='')
    corrected_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='corrected_attendance',
    )
    corrected_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-date', 'employee__employee_id']
        constraints = [
            models.UniqueConstraint(fields=['employee', 'date'], name='unique_employee_daily_attendance')
        ]
        indexes = [
            models.Index(fields=['date', 'status']),
            models.Index(fields=['employee', '-date']),
        ]

    @property
    def working_duration_display(self):
        if not self.working_minutes:
            return '-'
        hours, mins = divmod(self.working_minutes, 60)
        return f"{hours}h {mins:02d}m"

    def __str__(self):
        return f"{self.employee.employee_id} - {self.date}: {self.status}"
