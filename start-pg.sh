#!/bin/bash
# start-pg.sh — Inicia PostgreSQL si no está corriendo

PG_BIN="$HOME/Desktop/carpeta sin título/Postgres.app/Contents/Versions/14/bin"
PG_DATA="$HOME/Desktop/carpeta sin título/chentel_data"
PIDFILE="$PG_DATA/postmaster.pid"

if [ -f "$PIDFILE" ] && kill -0 "$(head -1 "$PIDFILE")" 2>/dev/null; then
  echo "PostgreSQL ya está corriendo (PID $(head -1 "$PIDFILE"))"
  exit 0
fi

rm -f "$PIDFILE"
"$PG_BIN/pg_ctl" -D "$PG_DATA" -l "$PG_DATA/logfile" start
echo "PostgreSQL iniciado"
