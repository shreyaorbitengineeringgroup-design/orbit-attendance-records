from datetime import timedelta
from django.conf import settings
from django.core.exceptions import PermissionDenied
from django.db import models
from django.utils import timezone


class BiometricDevice(models.Model):
    serial_number = models.CharField(max_length=100, unique=True)
    name = models.CharField(max_length=150)
    location = models.CharField(max_length=150, blank=True, default='')
    model_name = models.CharField(max_length=120, blank=True, default='ZKTeco/eSSL ADMS')
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    api_token = models.CharField(max_length=128, blank=True, default='', help_text='Optional token for ADMS push validation')
    is_active = models.BooleanField(default=True)
    last_seen = models.DateTimeField(null=True, blank=True)
    last_sync_at = models.DateTimeField(null=True, blank=True)
    total_punches_received = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']

    @property
    def is_online(self):
        if not self.last_seen:
            return False
        timeout = timedelta(minutes=getattr(settings, 'ADMS_ONLINE_TIMEOUT_MINUTES', 10))
        return (timezone.now() - self.last_seen) <= timeout

    def __str__(self):
        return f"{self.name} ({self.serial_number})"


class RawPunchLog(models.Model):
    DIRECTION_CHOICES = [
        ('0', 'Check-In'),
        ('1', 'Check-Out'),
        ('2', 'Break-Out'),
        ('3', 'Break-In'),
        ('4', 'OT-In'),
        ('5', 'OT-Out'),
        ('255', 'Unknown'),
    ]

    employee = models.ForeignKey(
        'employees.Employee',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='raw_punches',
    )
    device = models.ForeignKey(
        BiometricDevice,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='raw_punches',
    )
    biometric_user_id = models.CharField(max_length=64, db_index=True)
    punch_timestamp = models.DateTimeField(db_index=True)
    device_serial_number = models.CharField(max_length=100, db_index=True)
    punch_direction = models.CharField(max_length=16, choices=DIRECTION_CHOICES, default='255')
    verify_mode = models.CharField(max_length=16, blank=True, default='')
    work_code = models.CharField(max_length=32, blank=True, default='')
    raw_line = models.TextField(blank=True, default='')
    received_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-punch_timestamp']
        constraints = [
            models.UniqueConstraint(
                fields=['biometric_user_id', 'punch_timestamp', 'device_serial_number'],
                name='unique_raw_punch_event',
            )
        ]
        indexes = [
            models.Index(fields=['punch_timestamp', 'employee']),
            models.Index(fields=['device_serial_number', '-punch_timestamp']),
        ]

    def delete(self, *args, **kwargs):
        raise PermissionDenied('Raw punch logs are immutable and cannot be deleted.')

    def __str__(self):
        return f"{self.biometric_user_id} @ {self.punch_timestamp} ({self.device_serial_number})"


class UnmappedPunch(models.Model):
    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        MAPPED = 'MAPPED', 'Mapped'
        IGNORED = 'IGNORED', 'Ignored'

    raw_punch = models.OneToOneField(RawPunchLog, on_delete=models.CASCADE, related_name='unmapped_entry')
    biometric_user_id = models.CharField(max_length=64, db_index=True)
    device_serial_number = models.CharField(max_length=100)
    punch_timestamp = models.DateTimeField()
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDING)
    mapped_employee = models.ForeignKey(
        'employees.Employee',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='mapped_punches',
    )
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='resolved_unmapped_punches',
    )
    resolved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-punch_timestamp']

    def __str__(self):
        return f"Unmapped {self.biometric_user_id} @ {self.punch_timestamp} [{self.status}]"
