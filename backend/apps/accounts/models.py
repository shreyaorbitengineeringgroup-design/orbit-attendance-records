from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    class Role(models.TextChoices):
        ADMIN = 'ADMIN', 'Admin'
        HR = 'HR', 'HR Manager'
        VIEWER = 'VIEWER', 'Read-Only Viewer'

    role = models.CharField(max_length=20, choices=Role.choices, default=Role.VIEWER)
    email = models.EmailField(unique=True, blank=True, null=True)
    updated_at = models.DateTimeField(auto_now=True)

    @property
    def is_admin(self):
        return self.role == self.Role.ADMIN or self.is_superuser

    @property
    def is_hr_or_admin(self):
        return self.role in (self.Role.ADMIN, self.Role.HR) or self.is_superuser

    def __str__(self):
        return f"{self.username} ({self.get_role_display()})"


class AuditLog(models.Model):
    ACTION_CHOICES = [
        ('CREATE', 'Create'),
        ('UPDATE', 'Update'),
        ('DELETE', 'Delete'),
        ('IMPORT', 'Bulk Import'),
        ('FINALIZE', 'Finalize Attendance'),
        ('CORRECT', 'Manual Correction'),
        ('BULK_UPDATE', 'Bulk Attendance Update'),
        ('LEAVE_APPROVE', 'Approve Leave'),
        ('LEAVE_CANCEL', 'Cancel Leave'),
        ('MAP_PUNCH', 'Map Unmapped Punch'),
        ('POLICY_CHANGE', 'Policy Change'),
        ('RECALCULATE', 'Recalculate Attendance'),
    ]

    user = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='audit_logs')
    action = models.CharField(max_length=32, choices=ACTION_CHOICES)
    entity_type = models.CharField(max_length=64)
    entity_id = models.CharField(max_length=64, blank=True, default='')
    summary = models.TextField()
    details = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['entity_type', 'entity_id']),
            models.Index(fields=['action', '-created_at']),
        ]

    def __str__(self):
        return f"[{self.action}] {self.entity_type} #{self.entity_id} by {self.user}"


def log_audit(user, action, entity_type, entity_id='', summary='', details=None, request=None):
    ip = None
    if request:
        xff = request.META.get('HTTP_X_FORWARDED_FOR')
        ip = xff.split(',')[0].strip() if xff else request.META.get('REMOTE_ADDR')
    return AuditLog.objects.create(
        user=user if getattr(user, 'is_authenticated', False) else None,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id),
        summary=summary,
        details=details or {},
        ip_address=ip,
    )
