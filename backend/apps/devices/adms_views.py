from datetime import datetime
import pytz
from django.conf import settings
from django.db import IntegrityError, transaction
from django.http import HttpResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt

from apps.employees.models import Employee
from .models import BiometricDevice, RawPunchLog, UnmappedPunch

IST = pytz.timezone(getattr(settings, 'TIME_ZONE', 'Asia/Kolkata'))


def _get_client_ip(request):
    xff = request.META.get('HTTP_X_FORWARDED_FOR')
    return xff.split(',')[0].strip() if xff else request.META.get('REMOTE_ADDR')


def _validate_device(request, sn):
    if not sn:
        return None, HttpResponse('ERROR: Missing SN\n', status=400, content_type='text/plain')

    device = BiometricDevice.objects.filter(serial_number=sn).first()
    if not device:
        if getattr(settings, 'ADMS_ALLOW_UNREGISTERED_DEVICES', False):
            device = BiometricDevice.objects.create(
                serial_number=sn,
                name=f'Device {sn}',
                ip_address=_get_client_ip(request),
                is_active=True,
            )
        else:
            return None, HttpResponse('ERROR: Unregistered device\n', status=403, content_type='text/plain')

    if not device.is_active:
        return None, HttpResponse('ERROR: Device disabled\n', status=403, content_type='text/plain')

    if getattr(settings, 'ADMS_REQUIRE_DEVICE_TOKEN', False) and device.api_token:
        supplied = request.headers.get('X-Device-Token') or request.GET.get('token', '')
        if supplied != device.api_token:
            return None, HttpResponse('ERROR: Invalid device token\n', status=401, content_type='text/plain')

    return device, None


def _parse_punch_timestamp(ts_str):
    ts_str = ts_str.strip()
    for fmt in ('%Y-%m-%d %H:%M:%S', '%Y/%m/%d %H:%M:%S', '%Y-%m-%dT%H:%M:%S'):
        try:
            naive = datetime.strptime(ts_str, fmt)
            return IST.localize(naive)
        except ValueError:
            continue
    return None


@csrf_exempt
def adms_cdata(request):
    """
    ZKTeco / eSSL ADMS Cloud Push Receiver endpoint: /iclock/cdata
    - GET: Device registration handshake & config response
    - POST: Receive ATTLOG attendance events (ignores biometric templates!)
    """
    sn = (request.GET.get('SN') or request.GET.get('sn') or '').strip()
    device, error_resp = _validate_device(request, sn)
    if error_resp:
        return error_resp

    now = timezone.now()
    device.last_seen = now
    device.ip_address = _get_client_ip(request)
    device.save(update_fields=['last_seen', 'ip_address', 'updated_at'])

    if request.method == 'GET':
        config_lines = [
            f'GET OPTION FROM: {sn}',
            'Stamp=9999',
            'OpStamp=9999',
            'ErrorDelay=30',
            'Delay=10',
            'TransTimes=00:00;14:05',
            'TransInterval=1',
            'TransFlag=TransData AttLog',
            'Realtime=1',
            'Encrypt=0',
            'TimeZone=5.5',
        ]
        return HttpResponse('\n'.join(config_lines) + '\n', content_type='text/plain')

    if request.method != 'POST':
        return HttpResponse('METHOD NOT ALLOWED\n', status=405, content_type='text/plain')

    table = (request.GET.get('table') or '').upper()
    # Strictly ignore biometric templates / face / fingerprint / user photo data
    if table in ('BIODATA', 'BIOPHOTO', 'USERPIC', 'TEMPLATE', 'FP', 'FACE'):
        return HttpResponse('OK: 0\n', content_type='text/plain')

    if table and table != 'ATTLOG':
        # Acknowledge non-ATTLOG tables (e.g. OPERLOG) cleanly without storing biometric templates
        return HttpResponse('OK: 0\n', content_type='text/plain')

    body = request.body.decode('utf-8', errors='ignore')
    lines = [ln.strip() for ln in body.splitlines() if ln.strip()]

    accepted = 0
    affected = set()  # (employee_id, date)

    for line in lines:
        # Standard ADMS ATTLOG format: PIN\tTIMESTAMP\tSTATUS\tVERIFY\tWORKCODE\tRESERVED
        parts = line.split('\t') if '\t' in line else line.split()
        if len(parts) < 2:
            continue

        bio_id = parts[0].strip()
        ts_raw = parts[1].strip()
        # Handle space-split timestamp where date and time are separate tokens
        if len(parts) >= 3 and '-' in parts[1] and ':' in parts[2]:
            ts_raw = f"{parts[1]} {parts[2]}"
            status_idx = 3
        else:
            status_idx = 2

        punch_dt = _parse_punch_timestamp(ts_raw)
        if not bio_id or not punch_dt:
            continue

        punch_direction = parts[status_idx].strip() if len(parts) > status_idx else '255'
        if punch_direction not in ('0', '1', '2', '3', '4', '5', '255'):
            punch_direction = '255'
        verify_mode = parts[status_idx + 1].strip() if len(parts) > status_idx + 1 else ''
        work_code = parts[status_idx + 2].strip() if len(parts) > status_idx + 2 else ''

        employee = Employee.objects.filter(biometric_user_id=bio_id).first()
        try:
            with transaction.atomic():
                raw_log = RawPunchLog.objects.create(
                    employee=employee,
                    device=device,
                    biometric_user_id=bio_id,
                    punch_timestamp=punch_dt,
                    device_serial_number=sn,
                    punch_direction=punch_direction,
                    verify_mode=verify_mode,
                    work_code=work_code,
                    raw_line=line[:500],
                )
                if not employee:
                    UnmappedPunch.objects.create(
                        raw_punch=raw_log,
                        biometric_user_id=bio_id,
                        device_serial_number=sn,
                        punch_timestamp=punch_dt,
                    )
                else:
                    affected.add((employee.id, punch_dt.astimezone(IST).date()))
                accepted += 1
        except IntegrityError:
            # Duplicate punch event prevented cleanly
            continue

    if accepted:
        device.last_sync_at = timezone.now()
        device.total_punches_received += accepted
        device.save(update_fields=['last_sync_at', 'total_punches_received', 'updated_at'])

    # Trigger automatic attendance recalculation for affected employees/dates (preserving manual corrections)
    if affected:
        from apps.attendance.services import recalculate_employee_day
        for emp_id, att_date in affected:
            recalculate_employee_day(emp_id, att_date)

    return HttpResponse(f'OK: {accepted}\n', content_type='text/plain')


@csrf_exempt
def adms_getrequest(request):
    """Device heartbeat polling endpoint: /iclock/getrequest"""
    sn = (request.GET.get('SN') or request.GET.get('sn') or '').strip()
    device, error_resp = _validate_device(request, sn)
    if error_resp:
        return error_resp

    device.last_seen = timezone.now()
    device.ip_address = _get_client_ip(request)
    device.save(update_fields=['last_seen', 'ip_address', 'updated_at'])
    return HttpResponse('OK\n', content_type='text/plain')


@csrf_exempt
def adms_devicecmd(request):
    """Device command acknowledgement endpoint: /iclock/devicecmd"""
    sn = (request.GET.get('SN') or request.GET.get('sn') or '').strip()
    device, error_resp = _validate_device(request, sn)
    if error_resp:
        return error_resp

    device.last_seen = timezone.now()
    device.save(update_fields=['last_seen', 'updated_at'])
    return HttpResponse('OK\n', content_type='text/plain')
