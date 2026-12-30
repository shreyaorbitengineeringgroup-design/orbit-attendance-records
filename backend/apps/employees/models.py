from django.db import models


class Department(models.Model):
    name = models.CharField(max_length=120, unique=True)
    code = models.CharField(max_length=32, unique=True, blank=True, default='')
    description = models.TextField(blank=True, default='')
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']

    def save(self, *args, **kwargs):
        if not self.code:
            self.code = self.name.upper().replace(' ', '_')[:32]
        super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class Employee(models.Model):
    employee_id = models.CharField(max_length=50, unique=True, help_text='Company Employee ID (e.g., EMP001)')
    name = models.CharField(max_length=180)
    department = models.ForeignKey(Department, on_delete=models.PROTECT, related_name='employees')
    designation = models.CharField(max_length=120, blank=True, default='')
    biometric_user_id = models.CharField(
        max_length=64,
        unique=True,
        null=True,
        blank=True,
        help_text='User ID registered on biometric device',
    )
    joining_date = models.DateField()
    email = models.EmailField(blank=True, default='')
    phone = models.CharField(max_length=30, blank=True, default='')
    is_active = models.BooleanField(default=True)
    deactivated_date = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['employee_id']
        indexes = [
            models.Index(fields=['biometric_user_id']),
            models.Index(fields=['is_active', 'department']),
        ]

    def __str__(self):
        return f"{self.employee_id} - {self.name}"
