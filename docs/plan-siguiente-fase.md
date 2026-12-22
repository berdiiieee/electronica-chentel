# Plan para continuar: fase A2 (dos PCs y seguridad) y después B (respaldos)

> **Para el próximo chat:** lee este archivo completo antes de tocar código. A1 terminó el 22 dic 2026 (commit `ae97249`). **A2 quedó implementada el mismo día** en la rama `cimientos/fase-a` y espera la Revisión 2 del usuario (ver sección 2.1). A2 se guardó en el commit `cd16bd6`. **B (respaldos) quedó implementada el mismo día** y espera la Revisión 3 (ver sección 2.2). Lo siguiente es C (sección 7).

---

## 1. Cómo trabajar con el usuario

- **Siempre en español** (México, tono cercano), incluidos los reportes largos.
- **Pregúntale seguido.** Él lo pidió: "pregúntame mucho, siempre". Usa preguntas con opciones antes de cada decisión que sea suya.
- **El repo es PÚBLICO** (github.com/berdiiieee/electronica-chentel):
  - Nunca hagas push sin que lo pida.
  - Pregunta antes de cada commit.
  - Nunca subas `.env`, `server/.env`, `.dev-data/` (base y sesión de WhatsApp) ni `dist/`.
- **Nunca mandes WhatsApp reales en pruebas.** Usa carpetas de datos sin `wa-auth/`; el driver ya lo hace por defecto. Si necesitas teléfonos, que sean imposibles (`0000001001`…).
- **A quién va dirigido:** los técnicos son personas mayores y el mostrador es rápido. Texto y botones grandes, una acción principal por pantalla, mensajes que digan exactamente qué falta, nada escondido en clic derecho o doble clic.
- Al terminar cada sub-fase, avísale y espera su revisión ("Revisión 2", "Revisión 3").

## 2. Estado al cierre de A1

### Arquitectura
```
Electron main (src/main)
  ├─ ServerManager → utilityProcess.fork(out/main/server.js)   [server-process.ts]
  │     Express + Prisma + SQLite, escucha 127.0.0.1:<puerto aleatorio>
  │     llave aleatoria por arranque (Authorization: Bearer), /api/health sin llave
  ├─ api-bridge.ts: ipcMain.handle('chentel:request') → fetch al servidor con la llave
  └─ ventana (sandbox, contextIsolation, CSP connect-src 'self')
renderer (src/renderer) → window.chentel.request(method, path, bodyJSONtexto)  [preload]
```
- **Rutas** ([src/main/paths.ts](../src/main/paths.ts)):
  - Datos: `CHENTEL_DATA_DIR` si existe. Si no, en desarrollo `.dev-data/` y en la app instalada `userData/data/`.
  - Logs: `userData/logs/` en la instalada; en desarrollo, `<datos>/logs/`.
- **Base:**
  - [server/prisma/schema.prisma](../server/prisma/schema.prisma) para SQLite, con una sola migración inicial.
  - El migrador propio ([server/src/db/migrate.ts](../server/src/db/migrate.ts)) aplica las migraciones al abrir, es compatible con la tabla `_prisma_migrations` de Prisma y antes copia la base a `antes-de-actualizar/`.
- **Tablas nuevas de A1:**
  - `Counter`: el folio, con `formatTicket` → `ID-0001`.
  - `Setting`: clave/valor JSON. Las claves `internal.*` son privadas: usa `getInternal`/`setInternal` de [services/settings.ts](../server/src/services/settings.ts).
  - `AuditLog`: se escribe con `audit()` de [services/audit.ts](../server/src/services/audit.ts).
  - Columnas `deletedAt`/`deletedBy` para la Papelera.
- **Búsqueda sin acentos:** columnas normalizadas (`searchText`, `nameKey`, `textKey`) con `normalizeText` de [server/src/lib/text.ts](../server/src/lib/text.ts).
- **Validación:** zod con los helpers de [server/src/lib/validate.ts](../server/src/lib/validate.ts). Excepción: productos y partes siguen con validación manual, que pasa a zod en la fase C.
- **WhatsApp:** solo corre donde está la base. La cola de [services/message-queue.ts](../server/src/services/message-queue.ts) reintenta cada 2 min, hasta 5 veces.
- **Interfaz:**
  - [SystemGate.tsx](../src/renderer/src/components/layout/SystemGate.tsx) muestra "Iniciando…", la pantalla de error con Reintentar y el aviso "Reconectando…".
  - Las tarjetas de Configuración están en [components/settings/](../src/renderer/src/components/settings/).
  - `useConfirm()` se usa para todas las confirmaciones.

### Comandos
| Comando | Uso |
|---|---|
| `npm run dev` | App en desarrollo (datos en `.dev-data/`) |
| `npm test` | vitest (52 pruebas en `server/test/`; nunca tocan `.dev-data`, ver trampa 11) |
| `npm run typecheck` | tipos de main y renderer |
| `npx eslint server src/main src/preload src/renderer/src/pages src/renderer/src/components/{common,layout,settings} src/renderer/src/hooks src/renderer/src/lib scripts` | lint. Los errores que quedan en `components/ui/*` (shadcn) ya existían |
| `npm run db:migrate` / `npm run db:seed` | migración nueva / datos de prueba (el seed solo corre sobre `.dev-data`) |
| `npm run e2e -- scripts/e2e/flujos/a1-papelera.mjs` | prueba de punta a punta con la app real (ventana invisible) |
| `npx electron-vite build && node scripts/e2e/dos-pcs.mjs` | principal + secundaria a la vez en la Mac |
| `d=$(mktemp -d) && MODE=setup DATA_DIR=$d node scripts/e2e/driver.mjs scripts/e2e/flujos/a2-asistente-principal.mjs` | asistente en una instalación nueva |
| `npx electron-vite build && node scripts/e2e/respaldo-restaurar.mjs` | Revisión 3: activar respaldos, restaurar, y recuperar en una PC nueva con la etiqueta |
| `CSC_IDENTITY_AUTO_DISCOVERY=false npm run build:unpack` | app empacada en `dist/` para probar |

**Driver e2e:** [scripts/e2e/driver.mjs](../scripts/e2e/driver.mjs). Las opciones están en el encabezado del archivo.
- Flujos de ejemplo en `scripts/e2e/flujos/`.
- El driver falla si la app no cierra sola en 15 s.
- Para dos instancias a la vez usa `USER_DATA`, `DATA_DIR` y `CDP_PORT` distintos.

### Trampas ya encontradas (no repetir)
1. **Nunca abras la base viva con `node:sqlite` mientras Prisma está conectado en el mismo proceso.** Son dos copias de SQLite que no respetan los candados entre sí: da "disk I/O error" y puede corromper la base. Para respaldos usa Prisma: `$executeRawUnsafe("VACUUM INTO '<ruta>'")`. Usa `node:sqlite` solo sobre otro archivo, como la copia, para verificarla.
2. **Baileys es solo ESM:** importa `makeWASocket` con nombre, no por default.
3. **electron-builder:** si `files` tiene un patrón positivo, hay que poner `'**/*'` explícito. El cliente `.prisma` se copia con `from/to`. Los WASM de Prisma se excluyen, porque se usa el motor nativo.
4. **No llames `app.quit()` dentro de `before-quit` en el mismo ciclo.** Electron lo ignora y en Mac la app se queda viva sin ventana. Usa `setImmediate`. Ya está así en [src/main/index.ts](../src/main/index.ts).
5. **El puente recibe el body como texto JSON** (`JSON.stringify`), no como objeto.
6. **Candado de instancia única:** va por carpeta de userData. Dos instancias en la misma Mac necesitan `--user-data-dir` distinto; el driver lo pasa con `USER_DATA`.
7. **Dependencias:** las de la interfaz van en `devDependencies`, porque Vite las empaqueta. En `dependencies` solo va lo que usan main o el servidor.
8. **El Node de Electron (BoringSSL) no acepta un certificado autofirmado como `ca` si no está marcado como CA.** Da "unable to verify the first certificate" aunque en vitest (Node normal) funcione. Por eso `CERT_OPTIONS` lleva `basicConstraints cA: true`. Prueba cualquier cambio de TLS con la app real (`dos-pcs.mjs`), no solo con vitest.
9. **Prisma `$extends`:** el cliente exportado ya es el extendido; el tipo `Tx` sale de él. Las escrituras que NO deben recargar pantallas (como `last_seen_at`) van con `$executeRaw`.
10. **Las recargas en vivo no ponen `loading`:** si no, la lista parpadea con "Cargando…" cada vez que la otra PC guarda.
11. **Pruebas y base de desarrollo:** un `import` de nivel superior de un servicio que usa Prisma crea el cliente con la URL de `.env` (`.dev-data`) antes de que el helper ponga la suya. Ya pasó una vez y escribió en `.dev-data`. Ahora `vitest.config.ts` pone una URL que no existe como protección. En las pruebas, importa los servicios con `await import()` después de `startTestServer()`, y lo que no usa la base va en módulos aparte (`lib/backup-retention.ts`, `lib/backup-names.ts`).
12. **Mac en desarrollo, app empacada y Llavero:** la app empacada tiene otra firma que el Electron de desarrollo, así que macOS pregunta por el Llavero ("Electronica Chentel Safe Storage") y la ventana se queda esperando. En las pruebas con la empacada hay que dar "Permitir siempre". En Windows (DPAPI) no pasa.
13. **Ventanas de "Elegir archivo/carpeta" en e2e:** no se pueden manejar por CDP. Con `CHENTEL_E2E=1` (solo sin empacar) se pueden contestar con `CHENTEL_E2E_PICK_FILE` / `CHENTEL_E2E_PICK_FOLDER` ([api-bridge.ts](../src/main/api-bridge.ts)).

## 2.1 Estado de A2 (implementada, falta Revisión 2)

Lo de la sección 4 está hecho, con estas diferencias:
- **Código de recuperación de prueba:** `CHENT-AAAAA-BBBBB-CCCCC` (el `PRUEB-…` del plan tenía una U, que no existe en Crockford). PIN de prueba `1234`. `npm run db:seed` también crea `.dev-data/config.json` como principal "Taller".
- **Archivos nuevos (main):** `config.ts` (config.json atómico + secretos con `safeStorage` en `secretos.bin`), `tls.ts` (certificado EC de 20 años, llave cifrada en `tls/key.bin`), `app-controller.ts` (decide principal/secundaria/asistente), `targets/{local,remote,sse,types}.ts` (la interfaz `ApiTarget`), `discovery.ts` (UDP), `pairing.ts`, `recovery-label.ts` (etiqueta DYMO y PDF).
- **Archivos nuevos (servidor):** `lan.ts` (HTTPS + UDP; recibe el certificado por `postMessage` de main, no por variables de entorno), `lib/changes.ts` + extensión de Prisma en `lib/prisma.ts`, `lib/secret-hash.ts` (scrypt y código Crockford), `services/{admin,pairing,events,lan-info,device-name}.ts`, controladores `setup`, `admin`, `devices`. `createApp({ auth, scope: 'local' | 'lan' })`: `/setup/*` solo existe en local y `/pair` solo en la red.
- **Pantalla:** `pages/Setup.tsx`, `components/admin/{PinPad,PinProvider,admin-context}`, `components/layout/SystemProvider.tsx` + `lib/system.ts` (`useSystem`, `useServerEvent`, `useLiveRefresh`), tarjetas `DevicesCard`, `SecurityCard`, `HistoryCard`; la Papelera tiene "Vaciar lo de más de 30 días".
- **Sin conexión:** la pantalla se atenúa y no acepta clics (`fieldset[data-offline]` en `main.css`); al reconectar se manda un aviso `changes: ['*']` y cada pantalla recarga sus datos **sin perder lo que se escribía** (no se remonta nada).
- **Desenlazar esta PC (secundaria):** con conexión pide PIN y avisa a la principal; sin conexión o ya desenlazada se permite sin PIN, para poder enlazarla de nuevo (por ejemplo, si la principal se reinstaló y cambió de certificado).
- **Fuses** activos y comprobados con la app empacada. El NSIS agrega la regla del firewall, pero `netsh` necesita administrador: con la instalación por usuario de hoy puede fallar sin avisar (Windows preguntará la primera vez). **Decidir en D** si se instala por máquina.

**Pruebas:** `npm test` (35), `node scripts/e2e/dos-pcs.mjs` (enlace, nota en vivo, apagón, reconexión, desenlace, puertos), `a2-asistente-principal.mjs` (instalación nueva), `arranque-fallido.mjs` y `empacada.mjs` (con fuses).

**Pendiente de probar con el usuario (Revisión 2):** imprimir la etiqueta en la DYMO real (3.5" × 1.125", diálogo del sistema) y ver las dos instancias en la Mac.

## 2.2 Estado de B (implementada, falta Revisión 3)

Lo de la sección 6 está hecho, con estas diferencias y detalles:
- **Formato** en [server/src/lib/backup-format.ts](../server/src/lib/backup-format.ts) (lo usan el servidor y main). `"CHBK"` + versión + encabezado JSON (es el AAD de GCM: si alguien lo cambia, no abre) + IV + tag + datos.
- **Llave guardada en la PC:** el servidor manda `backup-key-new` a main y main la guarda en `secretos.bin` (`backupKey`); al arrancar main se la pasa (`backup-key`). Si se pierde (perfil de Windows nuevo), la tarjeta pide la contraseña o la etiqueta (`POST /backup/unlock`).
- **Retención:** además de 14/8/12, se queda **todo lo de las últimas 48 h**. Dos respaldos en el mismo segundo no se pisan (sufijo `-2`).
- **Antes de migrar** sigue la copia simple de A1 (`antes-de-<migración>.db`, sin cifrar, junto a la base). **Antes de restaurar**, la base actual se copia a `antes-de-restaurar/` (también sin cifrar, en la carpeta de datos).
- **Activar después** (instalaciones que ya existían): la tarjeta pide contraseña ×2 + el código de la etiqueta actual; el servidor **revisa que sea el de la etiqueta** (así una sola etiqueta sirve para PIN y respaldos).
- **Etiqueta nueva:** en la tarjeta de Respaldos. Cambia el código del PIN y de los respaldos nuevos; los viejos se siguen abriendo con la etiqueta anterior.
- **Restaurar en la principal:** pide PIN antes de empezar → lista de la carpeta (o "Elegir otro archivo") → contraseña o etiqueta → resumen revisado → confirmar. Main detiene el servidor, cambia la base y arranca de nuevo; la otra PC ve "Reconectando" unos segundos. **Restaurar en una PC nueva** (opción 3 del asistente): queda como principal con el PIN y la contraseña del respaldo; la otra PC hay que enlazarla otra vez (el certificado es nuevo).
- **Copia diaria de la secundaria:** `SecondaryCopier` en main, cada 20 h, guarda las últimas 7 en su `Documentos\Respaldos Chentel`, y le avisa a la principal ("Copia en la otra PC" en la tarjeta). Botón "Copiar ahora".
- **Aviso arriba:** en la principal, si no están activados, si la llave falta, si la carpeta falla o si pasaron más de 26 h; en la secundaria, solo lo de las 26 h.
- **Archivos:** servidor `services/backup.ts`, `controllers/backup.ts`, `routes/backup.ts`, `lib/backup-*.ts`; main `restore.ts`, `secondary-copy.ts`; pantalla `components/backup/*`, `settings/BackupsCard.tsx`, paso "respaldo" y opción "Recuperar" en `pages/Setup.tsx`.

**Pruebas:** `npm test` (52: formato, retención, contraseña/etiqueta, llave perdida, activar después), `respaldo-restaurar.mjs` (Revisión 3 completa en la Mac), `dos-pcs.mjs` (ahora también la copia de la secundaria), `a2-asistente-principal.mjs` (con el paso de respaldos).

**Pendiente de probar con el usuario (Revisión 3):** lo de `respaldo-restaurar.mjs` a mano, con la etiqueta impresa de verdad. En la Mac, si se prueba la empacada, macOS pregunta por el Llavero (trampa 12).

## 3. Decisiones del usuario (ya tomadas, no volver a preguntar)

- **SQLite local**, sin servidor externo. **Empezar de cero:** el folio inicial se elige en la configuración inicial y no se importa nada del sistema anterior en Java.
- **Dos PCs con la misma información:**
  - La **principal** tiene la base y manda los WhatsApp.
  - La **segunda** se conecta por la red del local.
  - Si la principal está apagada, la segunda **avisa y espera**.
- **Respaldos cifrados** en otra carpeta o disco de la principal, **y además una copia diaria en la segunda PC**.
- **Llave de los respaldos:** contraseña + **hoja de recuperación impresa**.
- **El PIN de encargado solo protege lo de sistema:**
  - respaldos (configurar y restaurar);
  - enlazar y desenlazar PCs;
  - vincular y desvincular WhatsApp;
  - vaciar la Papelera;
  - cambiar el PIN.
- **Sin PIN:** borrar notas y clientes, y todo lo del uso diario. Cualquiera puede hacerlo porque va a la Papelera.
- **Respuestas de la sección 5 (22 dic):** la principal es **"Taller"** y la secundaria **"Mostrador"**; PIN de **4 dígitos**; vaciar la Papelera borra **solo lo de más de 30 días**; la impresora es una **DYMO LabelWriter 450 Turbo con etiquetas 30252 de 1-1/8" × 3-1/2"** (no hay impresora carta); **no hay segunda computadora** por ahora: la prueba en red real queda para D.
- **Respuestas de B (22 dic):** los respaldos van **solo en Documentos de la PC** (`Documentos\Respaldos Chentel`, se puede cambiar la carpeta), más la copia diaria en la otra PC; contraseña de respaldos de **mínimo 8 caracteres**.

## 4. Fase A2: dos PCs y seguridad

### 4.1 Configuración de la PC: `config.json` y secretos (main)
- `dataDir/config.json`, escrito por main: `{ mode: 'principal' | 'secundaria', deviceName, principal?: { host, port, fingerprint, certPem, name } }`.
- **Secretos con `safeStorage`** (DPAPI en Windows, Llavero en Mac), guardados en `dataDir/secretos.bin`. Por ahora solo la llave de dispositivo de la secundaria; en B también la llave de datos de los respaldos. Si `safeStorage.isEncryptionAvailable()` es falso, muestra un error claro y no guardes nada en texto plano.
- Nuevo `src/main/config.ts` con `readConfig`, `writeConfig` (atómico: temporal + rename), `readSecret` y `writeSecret`.

### 4.2 Pantalla de configuración inicial (`pages/Setup.tsx`)
Aparece si `config.json` no tiene `mode`. Tres opciones grandes:
1. **"Esta es la PC principal".** Pide, en pasos cortos:
   - nombre del taller;
   - nombre de esta PC (sugerir "Mostrador");
   - PIN del encargado (se escribe dos veces);
   - folio inicial (por defecto 1);
   - **hoja de recuperación:** se muestra el código, se imprime y se confirma tecleando los últimos 5 caracteres.

   La contraseña de respaldos y la carpeta se agregan en B como un paso más.
2. **"Esta PC se conecta a la principal".** Busca en la red (4.5) o se escribe la IP, luego se pide el código de enlace de 6 dígitos.
3. **"Recuperar desde un respaldo"**: se deja visible pero desactivada, con el texto "Disponible pronto". Se implementa en B.

- **Endpoint `POST /api/setup/init`:** solo funciona si `internal.setupDone` no existe y solo por la llave local. Recibe `{ businessName, pin, firstFolio, recoveryCode }` y guarda:
  - el PIN y el código de recuperación como hash scrypt;
  - el contador en `firstFolio - 1`, solo si no hay notas;
  - `internal.setupDone`.
- **En desarrollo:** `db:seed` debe dejar `setupDone` con PIN `1234` y el código de recuperación `PRUEB-AAAAA-BBBBB-CCCCC`. Además, si no existe `.dev-data/config.json`, se crea con `mode: 'principal'`, para que `npm run dev` no pida el asistente cada vez.

**Código de recuperación:** 20 caracteres base32 de Crockford (sin I/L/O/U), en 4 grupos de 5, unos 100 bits. Se genera en main con `crypto.randomBytes`. En B el mismo código abre los respaldos, así que hay que guardarlo una sola vez.

### 4.3 Red: la principal escucha en la red del local
- **Se conserva el canal local de A1** (127.0.0.1, puerto aleatorio, llave por sesión) para la propia ventana de la principal.
- **Se agrega un segundo servidor HTTPS en `0.0.0.0:47800`** (configurable con `CHENTEL_LAN_PORT`, útil en pruebas), solo en modo principal. Usa la misma app de Express con otro middleware de autenticación: llave de dispositivo.
- **Certificado propio:**
  - Se genera la primera vez con el paquete `selfsigned` (revisa la API de la versión actual) o `@peculiar/x509`.
  - Se guarda en `dataDir/tls/`, con la llave privada cifrada con `safeStorage` desde main.
  - Main se lo pasa al servidor por variable de entorno o por `postMessage` al arrancar.
- **Tabla `Device`:** `id`, `name`, `tokenHash` (sha256; la llave son 32 bytes aleatorios), `createdAt`, `lastSeenAt`, `revokedAt`. Migración nueva con `npm run db:migrate`.
- **Middleware LAN:**
  - `Authorization: Bearer <llave>` → busca el hash y revisa que no esté revocada.
  - `req.deviceName = device.name`. El nombre sale de la base, nunca de lo que mande el cliente.
  - Sin llave o con llave revocada → `401`.
  - Exentos: `/api/health` y `/api/pair`.
- **Secundaria (main):** no arranca servidor ni base. `api-bridge` habla con `https://<host>:47800` usando `node:https` con:
  - `ca: certPem` fijado;
  - `checkServerIdentity` que compara `cert.fingerprint256` con el guardado (la IP puede cambiar, así que no se valida el nombre);
  - la llave de dispositivo.

  Separa el puente en una interfaz `ApiTarget` (`request`, `state`, `onState`, `events`) con dos implementaciones: `LocalServerTarget` (envuelve `ServerManager`) y `RemotePrincipalTarget`.

### 4.4 Enlazar una PC
1. **En la principal:** Configuración → "PCs enlazadas" → "Enlazar otra PC" (pide PIN).
   - `POST /api/devices/pairing-code` → código de 6 dígitos, válido 10 minutos y de un solo uso, guardado en memoria como hash.
   - Después de 5 intentos fallidos se invalida.
   - La pantalla muestra el código grande y la cuenta regresiva.
2. **En la secundaria:** `POST /api/pair { deviceName, proof }`, donde `proof = HMAC-SHA256(code, fingerprintQueVe)`.
   - La principal calcula lo mismo con su propia huella; así se detecta si alguien se metió en medio con otro certificado.
   - Respuesta: `{ token, principalName, fingerprint }`.
   - La secundaria guarda la llave en `safeStorage` y la huella y el certificado en `config.json`.
3. **Lista de PCs enlazadas:** nombre, último uso y botón "Desenlazar" (PIN), que pone `revokedAt`. Cada acción queda en `AuditLog`.

### 4.5 Encontrar a la principal (UDP)
- La principal responde en UDP `47801`. Corre en el proceso del servidor con `dgram`.
- **Pregunta:** `CHENTEL?v1`. **Respuesta (unicast):** `{ name, port, fingerprint }`.
- La secundaria manda un broadcast a `255.255.255.255` y a la dirección de broadcast de cada interfaz (`os.networkInterfaces()`), y espera 2 s.
- **Si cambia la IP de la principal:** cuando falla la conexión, la secundaria vuelve a buscar y acepta solo una respuesta con la **misma huella**, y actualiza `host`.
- Siempre se puede escribir la IP a mano. En la misma Mac se prueba con `127.0.0.1`.

### 4.6 Cambios en vivo y aviso de conexión
- **Servidor:**
  - `GET /api/events` (SSE).
  - Una extensión de Prisma (`$extends`, `query.$allModels.$allOperations`) detecta escrituras (create, update, upsert, delete, *Many) y emite `{ entities: [...] }`, agrupado cada 300 ms.
  - También manda el estado de WhatsApp, para dejar de consultarlo cada 5 s.
  - Un latido cada 20 s.
- **Main** se suscribe (local o remoto) y reenvía al renderer por `chentel:changes` y `chentel:connection`.
- **Renderer:**
  - Hook `useLiveRefresh(['ServiceNote', 'Client'], reload)` en Notas, Detalle y Clientes; en Productos y Partes si es fácil.
- **Secundaria sin conexión:**
  - Aviso fijo arriba: "Sin conexión con la PC principal (Mostrador). Reintentando…".
  - Todo el contenido se envuelve en `<fieldset disabled className="contents">`, que desactiva de una vez todos los botones y campos.
  - Al reconectar, todo vuelve solo y se recarga la página actual.
  - Se reintenta cada 3 s, con búsqueda UDP cada 30 s.

### 4.7 PIN del encargado
- **Guardado:** hash scrypt con sal, en `internal.adminPin`. Usa `crypto.scrypt` con N=2^15 y guarda los parámetros junto al hash.
- **Desbloqueo:** `POST /api/admin/unlock { pin }` da un permiso de 5 minutos **por dispositivo** (local o id de Device), en memoria.
- **Bloqueo:** 5 intentos fallidos → 5 minutos bloqueado. La respuesta incluye los intentos que quedan.
- **Middleware `requireAdmin`:** responde `403 { code: 'ADMIN_REQUIRED' }`. Rutas que lo usan:
  - `devices/*`;
  - `whatsapp/start` y `whatsapp/disconnect`;
  - `trash/empty` (nueva: borra de verdad lo que tenga más de N días o todo, según se decida);
  - `admin/change-pin`;
  - en B, todo `backup/*`.
- **Renderer:**
  - Un `PinProvider` global. Cuando `api.ts` recibe `ADMIN_REQUIRED`, abre un teclado numérico grande y reintenta la petición al acertar.
  - Mientras dure el permiso se ve un indicador "Encargado: 4:32" con un botón "Bloquear".
- **PIN olvidado:** "¿Olvidaste el PIN?" → se escribe el código de recuperación (se compara con su hash) → se pone un PIN nuevo.

### 4.8 Historial
- Tarjeta "Historial" en Configuración que usa `GET /api/settings/audit`, que ya existe. Columnas: fecha, PC, qué pasó y detalle. Muestra las últimas 200 acciones, con filtro por tipo. No pide PIN.

### 4.9 Endurecer Electron e instalador
- `session.setPermissionRequestHandler` → negar todo.
- Bloquear `will-attach-webview`.
- `devTools: !app.isPackaged`.
- **Fuses** (`electronFuses` en electron-builder.yml):
  - `runAsNode: false`;
  - `enableNodeOptionsEnvironmentVariable: false`;
  - `enableNodeCliInspectArguments: false`;
  - `onlyLoadAppFromAsar: true`.

  Comprueba que `utilityProcess` y Prisma sigan funcionando empacados.
- **NSIS** (`nsis.include: build/installer.nsh`):
  - En `customInstall`: `netsh advfirewall firewall add rule name="Electronica Chentel" dir=in action=allow program="$INSTDIR\chentel.exe" profile=private`.
  - En `customUnInstall`: borrar la regla.
  - Si la red de Windows está como "Pública", la regla no aplica. El asistente debe decirlo y explicar cómo cambiarla. Esto se prueba en Windows real en la fase D.

### 4.10 Pruebas
- **vitest:**
  - llave de dispositivo: sin llave, revocada y válida;
  - enlace: código equivocado 5 veces, código vencido (temporizadores falsos), un solo uso, `proof` con otra huella → rechazo;
  - PIN: equivocado → intentos restantes; bloqueo; el permiso vence; ruta de encargado sin permiso → `ADMIN_REQUIRED`;
  - código de recuperación → PIN nuevo;
  - `setup/init` solo una vez;
  - una escritura emite un evento SSE.
- **e2e** (dos instancias en la Mac): principal con `CHENTEL_LAN_PORT=47890`, secundaria con otro `USER_DATA`, `DATA_DIR` y `CDP_PORT`.
  1. Enlazar con el código.
  2. Crear una nota en la secundaria → aparece sola en la principal.
  3. Matar la principal → aviso en la secundaria y campos desactivados.
  4. Volver a abrir la principal → la secundaria se reconecta sola.
  5. Desenlazar → la secundaria recibe 401 y muestra "Esta PC fue desenlazada".
- **Red:** `curl -k https://127.0.0.1:47890/api/service-notes` sin llave → 401. `lsof` muestra solo los puertos esperados.

**Revisión 2 con el usuario:** mostrarle las dos instancias simuladas en la Mac. Si tiene otra computadora en la misma red, probar en red real.

## 5. Preguntas para el usuario antes de empezar A2

1. ¿Cómo se llamarán las PCs? (sugerencia: "Mostrador" y "Taller")
2. ¿Cuál será la principal? Debe ser la que más tiempo pasa prendida.
3. ¿Qué impresora hay para la hoja de recuperación: una normal (carta) o solo la de tickets (80 mm)? Esto decide el formato de impresión.
4. ¿PIN de 4 o de 6 dígitos?
5. Vaciar la Papelera: ¿borrar todo de una vez, o solo lo que tenga más de 30 días?
6. ¿Tiene ahora una segunda computadora para probar en red real, o lo dejamos para la fase D en Windows?

## 6. Después: fase B (respaldos cifrados)

Resumen del plan aprobado:
- **Formato `.chbk`:**
  1. Copia con Prisma `VACUUM INTO` (ver trampa 1) → gzip → AES-256-GCM con una llave de datos (DEK) aleatoria.
  2. El encabezado lleva la DEK cifrada dos veces: con la contraseña (scrypt) y con el código de recuperación.
  3. Escritura atómica.
  4. La DEK se guarda en la PC con `safeStorage`, para que los respaldos automáticos no pidan nada.
- **Verificación:** descifrar a un archivo temporal → `PRAGMA integrity_check` con `node:sqlite` sobre esa copia → contar notas → registrar en `BackupLog`.
- **Cuándo:**
  - al abrir, si el último tiene más de 20 h;
  - cada 24 h con la app abierta;
  - al cerrar, si hubo cambios;
  - antes de migrar y antes de restaurar.
- **Retención:** 14 diarios, 8 semanales y 12 mensuales.
- **Dónde:** la carpeta elegida, por defecto `Documentos\Respaldos Chentel`, con un segundo disco recomendado. La secundaria baja una vez al día `GET /api/backup/latest` (ya cifrado) a su propia carpeta.
- **Restaurar (con PIN):**
  1. Elegir el archivo.
  2. Escribir la contraseña o el código si el respaldo es de otra PC.
  3. Ver un resumen: fecha, notas, clientes y último folio.
  4. Copia de la base actual.
  5. Detener el servidor, reemplazar la base y arrancar de nuevo.

  También habilita la opción 3 del asistente ("Recuperar desde un respaldo").
- **Pantalla:**
  - Tarjeta "Respaldos": último respaldo, verificado o no, carpeta, "Respaldar ahora", "Restaurar…", "Cambiar contraseña" e "Imprimir hoja".
  - Aviso en toda la app si el último respaldo tiene más de 26 h o si la carpeta no está disponible.
- **Revisión 3:** respaldar → borrar la base → recuperar en una carpeta nueva con la hoja → confirmar que todo regresó.

## 7. Más adelante

- **C (rediseño de pantallas que faltan):**
  - Lista de notas, con paginación; hoy muestra las 300 más recientes.
  - Detalle e impresión térmica.
  - Clientes, Productos y Partes: pasar a zod y corregir el error de "Editar revive un producto".
- **D (Windows):**
  - Instalador en GitHub Actions (necesita push: preguntar).
  - Actualizaciones automáticas.
  - Prueba en Windows real (firewall y red privada).
  - Incluir solo el motor de Prisma de cada sistema (hoy van los dos, unos 20 MB de más).
  - Considerar instalación por máquina, por usuarios de Windows con acentos en el nombre.
- **Funciones de negocio por preguntar:** anticipos, fotos al recibir, equipos no recogidos, corte del día.
