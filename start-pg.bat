@echo off
REM start-pg.bat - Inicia PostgreSQL si no esta corriendo (Windows)
REM Requiere PostgreSQL instalado: https://www.postgresql.org/download/windows/

setlocal

REM ---- Configuracion (ajustar si tu instalacion es distinta) ----
set "PGDATA=%USERPROFILE%\Desktop\carpeta sin titulo\chentel_data"
set "PG_BIN=%ProgramFiles%\PostgreSQL\16\bin"

REM Si el binario no esta en 16, buscar versiones instaladas
if not exist "%PG_BIN%\pg_isready.exe" (
  for %%v in (17 16 15 14 13 12) do (
    if exist "%ProgramFiles%\PostgreSQL\%%v\bin\pg_isready.exe" (
      set "PG_BIN=%ProgramFiles%\PostgreSQL\%%v\bin"
      goto found
    )
  )
  echo No se encontro PostgreSQL en %ProgramFiles%\PostgreSQL.
  echo Instalalo desde https://www.postgresql.org/download/windows/ y vuelve a intentar.
  exit /b 1
)
:found

if exist "%PG_BIN%\pg_isready.exe" (
  "%PG_BIN%\pg_isready.exe" -p 5432 >nul 2>&1
  if errorlevel 1 goto startpg
  echo PostgreSQL ya esta corriendo (puerto 5432)
  exit /b 0
)

:startpg
echo Intentando iniciar PostgreSQL...
set "SERVICE="
for /f "delims=" %%s in ('sc query type= service state= all ^| findstr /i "postgresql"') do set "SERVICE=%%s"
if defined SERVICE (
  net start postgresql-x64-16 >nul 2>&1 || net start %SERVICE% >nul 2>&1
  if not errorlevel 1 (
    echo PostgreSQL iniciado como servicio de Windows
    exit /b 0
  )
)

if exist "%PG_BIN%\pg_ctl.exe" (
  "%PG_BIN%\pg_ctl.exe" -D "%PGDATA%" -l "%PGDATA%\logfile.txt" start
  if not errorlevel 1 (
    echo PostgreSQL iniciado con pg_ctl
    exit /b 0
  )
)

echo No se pudo iniciar PostgreSQL. Revisa la instalacion o el servicio de Windows.
exit /b 1