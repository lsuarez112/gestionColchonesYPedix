#!/usr/bin/env bash
# Copia de la base en ~/backups/gestor-pedidos (o BACKUP_DIR). La corren el cron del servidor y cada deploy.
# Fuera de la carpeta de la app: el rsync del deploy borra lo que no está en el repo.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
dir="${BACKUP_DIR:-$HOME/backups/gestor-pedidos}"
mkdir -p "$dir"
file="$dir/$(date +%F-%H%M%S).dump"
trap 'rm -f "$file.tmp"' EXIT

docker compose exec -T db pg_dump -U gestor -Fc gestor > "$file.tmp"
# Un archivo cortado no se puede listar: así no queda como si fuera una copia buena.
docker compose exec -T db pg_restore --list < "$file.tmp" > /dev/null
mv "$file.tmp" "$file"
find "$dir" -name '*.dump' -mtime +14 -delete
echo "Copia lista: $file ($(du -h "$file" | cut -f1))"
