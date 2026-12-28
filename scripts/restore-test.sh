#!/usr/bin/env bash
# Prueba que una copia se pueda restaurar, en una base aparte que se borra al final. No toca la base real.
# Uso: bash scripts/restore-test.sh [archivo.dump]   (sin archivo, la última copia)
set -euo pipefail
dir="${BACKUP_DIR:-$HOME/backups/gestor-pedidos}"
file="${1:-$(ls -1 "$dir"/*.dump | tail -1)}"
file="$(realpath "$file")"
cd "$(dirname "$0")/.."
test_db=restore_test
db() { docker compose exec -T db "$@"; }
count() { db psql -U gestor -d "$1" -Atc "select (select count(*) from sales_orders) || ' pedidos, ' || (select count(*) from users) || ' usuarios, ' || (select count(*) from stock_movements) || ' movimientos'"; }

trap 'db dropdb -U gestor --if-exists "$test_db"' EXIT
db dropdb -U gestor --if-exists "$test_db"
db createdb -U gestor "$test_db"
db pg_restore -U gestor -d "$test_db" --no-owner --exit-on-error < "$file"
echo "Copia:  $(count "$test_db")   ($file)"
echo "Actual: $(count gestor)"
