#!/usr/bin/env bash
set -euo pipefail

# Orbit Attendance PostgreSQL Backup Script
# Schedule via cron on Ubuntu Server:
# 0 2 * * * /opt/orbit-attendance/scripts/backup_db.sh >> /var/log/orbit_backup.log 2>&1

BACKUP_DIR="${BACKUP_DIR:-$(dirname "$0")/../backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
CONTAINER="${DB_CONTAINER:-orbit_db}"
DB_NAME="${POSTGRES_DB:-orbit_attendance}"
DB_USER="${POSTGRES_USER:-orbit_user}"

mkdir -p "$BACKUP_DIR"

echo "[$(date)] Starting PostgreSQL backup for ${DB_NAME}..."
docker exec -t "$CONTAINER" pg_dump -U "$DB_USER" -d "$DB_NAME" -F c > "${BACKUP_DIR}/orbit_${TIMESTAMP}.dump"

echo "[$(date)] Pruning backups older than ${RETENTION_DAYS} days..."
find "$BACKUP_DIR" -name "orbit_*.dump" -type f -mtime +"$RETENTION_DAYS" -delete

echo "[$(date)] Backup complete: ${BACKUP_DIR}/orbit_${TIMESTAMP}.dump"
