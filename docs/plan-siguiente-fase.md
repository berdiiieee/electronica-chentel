# Plan para continuar: revisiones con el usuario, juntar ramas y fase D (Windows)

> **Para el próximo chat:** lee este archivo completo antes de tocar código. **Empieza por la sección 8** ("Lo que sigue"): ahí está el orden de trabajo, las listas de revisión, las preguntas para el usuario y el plan detallado de la fase D. Las secciones 2 a 7 son la historia y la referencia de A1, A2, B y C (arquitectura, trampas, decisiones ya tomadas): no vuelvas a preguntar lo que ya está decidido ahí.
>
> Historia: A1 (`ae97249`), A2 (`cd16bd6`) y B (`e1ff25f`) se hicieron el 22 dic 2026 en la rama `cimientos/fase-a`; C (`ecac55f`…`150cf1e`) en `rediseno/fase-c`, que sale de `cimientos/fase-a` y **ya contiene todo** (también `rediseno/fase-1`, `master` y `origin/main`). Nada tiene push: son 15 commits locales encima de `origin/main`.

---

## 1. Cómo trabajar con el usuario

- **Siempre en español** (México, tono cercano), incluidos los reportes largos.
- **Pregúntale seguido.** Él lo pidió: "pregúntame mucho, siempre". Usa preguntas con opciones antes de cada decisión que sea suya.
- **El repo es PÚBLICO** (github.com/berdiiieee/electronica-chentel):
  - Nunca hagas push sin que lo pida.
  - Pregunta antes de cada commit.
  - Nunca subas `.env`, `server/.env`, `.dev-data/` (base y sesión de WhatsApp) ni `dist/`.
- **Nunca mandes WhatsApp reales en pruebas.** Usa carpetas de datos sin `wa-auth/`; el driver ya lo hace por defecto. Si necesitas teléfonos, que sean imposibles (`0000001001`…).
- **A quién va dirigido:** los técnicos son personas mayores y el mostrador es rápido. Texto y botones grandes, una acción principal por pantalla, mensajes que digan exactamente qué falta, nada escondido en clic derecho o doble clic (la excepción la pidió él: quitar algo de una lista de sugerencias, 2.12).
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

| Comando                                                                                                              | Uso                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run dev`                                                                                                        | App en desarrollo (datos en `.dev-data/`)                                                                                                                                                                    |
| `npm test`                                                                                                           | vitest (97 pruebas en `server/test/`; nunca tocan `.dev-data`, ver trampa 11)                                                                                                                                |
| `npm run typecheck`                                                                                                  | tipos de main y renderer                                                                                                                                                                                     |
| `npm run lint`                                                                                                       | lint. Los errores que quedan en `components/ui/*` (shadcn) ya existían                                                                                                                                       |
| `npm run db:migrate` / `npm run db:seed`                                                                             | migración nueva / datos de prueba (el seed solo corre sobre `.dev-data`)                                                                                                                                     |
| `npm run e2e -- scripts/e2e/flujos/a1-papelera.mjs`                                                                  | prueba de punta a punta con la app real (ventana invisible). Igual con `c-dos-aparatos`, `c-lista-clientes` y `c-productos-partes`. Con `E2E_DB=<ruta>` copian otra base en lugar de `.dev-data` (trampa 14) |
| `npx electron-vite build && node scripts/e2e/dos-pcs.mjs`                                                            | principal + secundaria a la vez en la Mac                                                                                                                                                                    |
| `d=$(mktemp -d) && MODE=setup DATA_DIR=$d node scripts/e2e/driver.mjs scripts/e2e/flujos/a2-asistente-principal.mjs` | asistente en una instalación nueva                                                                                                                                                                           |
| `npx electron-vite build && node scripts/e2e/respaldo-restaurar.mjs`                                                 | Revisión 3: activar respaldos, restaurar, y recuperar en una PC nueva con la etiqueta                                                                                                                        |
| `CSC_IDENTITY_AUTO_DISCOVERY=false npm run build:unpack`                                                             | app empacada en `dist/` para probar                                                                                                                                                                          |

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
14. **Las e2e copian `.dev-data/chentel.db` y teclean el PIN `1234` y la etiqueta del seed.** Si en `.dev-data` se cambió el PIN (pasó el 22 dic en la Revisión 4), `dos-pcs` y `respaldo-restaurar` se atoran en "código de enlace" / "rechaza un código equivocado". No es un error del código: corre las e2e con una base recién sembrada aparte, sin tocar `.dev-data`: `D=<carpeta temporal>/.dev-data && mkdir -p $D && DATABASE_URL="file:$D/chentel.db" npx prisma migrate deploy && DATABASE_URL="file:$D/chentel.db" npx prisma db seed`, y luego `E2E_DB=$D/chentel.db node scripts/e2e/dos-pcs.mjs` (la ruta debe contener `.dev-data` para que el seed acepte).
15. **WhatsApp (Baileys) envejece rápido.** Con la `7.0.0-rc13` (mayo 2026) el QR salía, pero el teléfono rechazaba la vinculación; se arregló con la `7.3.0` (22 dic). Si "no deja vincular", lo primero es actualizar `@whiskeysockets/baileys` (`npm view @whiskeysockets/baileys dist-tags`). El registro de Baileys está en silencio (`pino({ level: 'silent' })`); para depurar, súbelo temporalmente.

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

## 2.3 Estado de C (implementada, falta Revisión 4)

Rama `rediseno/fase-c`. Commits: `6d20466` plan · `ecac55f` C1 (varios aparatos en la base y el servidor) · `8b5999d` C2 (pantallas de notas y etiqueta DYMO) · `6f342aa` C3 (Clientes) · `0b66a6c` C4 (Productos y Partes) · `6541de2` prueba de "versiones distintas" · `2c08323` plan · `6bac680` sin agregar aparatos a una nota hecha + WhatsApp de listo por aparato · `dcf44cc` "Entregar todo" + WhatsApp de entregado por aparato · `150cf1e` entregar no vuelve a pedir el costo.

Lo de la sección 7 está hecho, con estas diferencias y detalles:

- **Base:** tabla `note_items` (migración `20261222230000_note_items`, copia cada nota vieja como aparato `A`, con su garantía y su cadena de garantías). El estado de la nota se calcula en `server/src/lib/note-status.ts` (`summarizeNoteStatus`). Se quitó el campo `notes` de la nota: las notas van por aparato.
- **"No tiene arreglo"** cuenta como "esperando que lo recojan" (la nota sale en "Listos para entregar") hasta que se devuelve; al devolverlo no lleva garantía.
- **Búsqueda:** `1012-B` o `1012b` encuentran la nota; si el texto parece código de aparato no se busca por teléfono (si no, "1010-b" encontraba un teléfono con 1010).
- **Lista:** recargar en vivo usa `through=<cursor>` para no perder lo cargado con "Cargar más". La pestaña elegida se recuerda (`chentel-notes-tab`).
- **Días en el taller:** siempre "N días"; con más de 15, en negritas con un reloj, **sin color y sin la palabra "tardado"** (decisión del usuario).
- **Etiqueta DYMO:** `src/main/device-label.ts` (una página por aparato, 3.5 × 1.125 in). La impresora se elige en Configuración ("Impresora de etiquetas"); sin elegir, sale el diálogo del sistema. "Guardar como PDF" para probar sin la DYMO.
- **Versiones:** la secundaria compara versión y esquema con la principal (`/api/health`) y, si son distintos, muestra "Las dos PCs tienen versiones distintas" en vez de trabajar. En e2e se finge otra versión con `CHENTEL_E2E_FAKE_VERSION`.
- **Productos:** "Editar" manda solo lo que cambió y el servidor rechaza cambiar la cantidad o poner "Vendido"/"En partes" por ahí. Acciones: Vender (precio, cantidad, fecha y ganancia), Ya está listo, Mandar a partes, **Regresar de partes** (`POST /products/:id/from-parts`; no regresa unidades cuyas partes ya se usaron). La pestaña inicial es "En venta".
- **Partes:** agrupadas por nombre (sin importar acentos ni mayúsculas) con "Usé 1" (`POST /parts/:id/use`; descuenta primero las compradas) y "Compré más". "Agotada" sale de la cantidad (0 = agotada). Las partes hechas a mano siempre son "Comprada"; las que salieron de un producto no cambian de nombre.
- **Componentes nuevos compartidos:** `common/StatusTabs`, `common/SearchBox`, `common/MoneyInput`, `common/menu.ts` (renglones del menú "Más").
- **Seed:** ahora trae 4 productos (uno por pestaña) y 4 partes.
- **Decisión del usuario (22 dic):** a una nota ya hecha **no se le agregan aparatos**; si llega otro equipo después, se hace otra nota. Varios aparatos solo cuando los dejan juntos al recibir. Se quitó el botón del detalle y la ruta `POST /service-notes/:id/items` (quitar un aparato no entregado sí se puede).
- **WhatsApp de "listo":** un bloque por aparato (APARATO / FALLA / TRABAJO / COSTO) con la variable `{listos}`, y `TOTAL: {total}` si son varios (decisión del usuario). Si en la base quedó guardada la plantilla de fábrica vieja (de recibido o de listo) se usa la nueva; las editadas a mano se respetan.
- **WhatsApp de "entregado"** (decisión del usuario): `{entregados}` da un renglón por aparato entregado ("Se entregó: APARATO ID-1024-A: …"); si se llevan todos juntos, una sola línea ("Se entregaron tus 2 equipos."); con un solo aparato en la nota, "Tu … fue entregado.".
- **"Entregar todo (N)"** arriba en el detalle cuando la nota tiene varios aparatos y todos esperan al cliente; si solo algunos están listos, el botón dice "Entregar los N listos". En el diálogo de entregar hay "Se lleva todo" para marcar todos. **El costo final no se vuelve a pedir al entregar** si ya se puso en "Marcar como listo": solo se muestra (en cada renglón y "A cobrar"); el campo aparece solo si el aparato no tiene costo final.

**Pruebas:** `npm test` (97: además de las de B, varios aparatos, estado calculado, migración de datos viejos, búsqueda `1012-B`, Cargar más, productos y partes con errores en español). e2e nuevas: `c-dos-aparatos.mjs`, `c-lista-clientes.mjs`, `c-productos-partes.mjs`; `dos-pcs.mjs` ahora prueba "versiones distintas". Las viejas siguen pasando (`a1-papelera`, `dos-pcs`, `respaldo-restaurar`, `a2-asistente-principal`).

**Pendiente con el usuario (Revisión 4):**

- Imprimir en la **DYMO real** (Revisión 2 también lo esperaba) y elegirla en Configuración → Impresora de etiquetas.
- Una nota con 2 aparatos de punta a punta en la Mac (recibir, etiquetas, listo, entregar uno y luego el otro).

## 2.4 Estado de D (D1–D3 hechas en la Mac y en GitHub Actions; falta D4 en Windows real)

Rama `windows/fase-d` (sale de `main` ya juntado). Lo de la sección 8.4 está hecho, con estas diferencias y detalles:

- **D1 — Instalador:** `.github/workflows/windows.yml` (windows-latest, Node 24, acciones v7). Corre con una rama `windows/*`, a mano, o con una etiqueta `v*`. `npm ci` → `npm test` (pasan en Windows) → `build:win` → revisa que vaya el motor de Prisma de Windows (no el de Mac) y `app-update.yml` → sube `chentel-<versión>-setup.exe` como _artifact_ (14 días). `nsis.perMachine: true`. Cada sistema empaca solo su motor de Prisma (`win.files` / `mac.files` en `electron-builder.yml`). Primera corrida: [#51193511806](https://github.com/berdiiieee/electronica-chentel/actions/runs/51193511806), 107 MB.
- **D2 — Actualizaciones:** `electron-updater` en `src/main/updater.ts` (solo en la app instalada en Windows; en desarrollo y Mac queda "off"). Revisa al minuto de abrir y cada 4 h, baja sola, aviso verde arriba (`components/update/UpdateBanner.tsx`) + "Reiniciar y actualizar" con confirmación (`InstallUpdateButton.tsx`); se instala sola al cerrar. Antes de instalar, `controller.stopForUpdate()` detiene el servidor en orden; si el instalador no arranca, el servidor se levanta de nuevo. Configuración → **"Versión del programa"** (`settings/UpdateCard.tsx`) con "Buscar versión nueva". Publicar: `publish` de GitHub con `releaseType: draft`; con una etiqueta `v*` el workflow revisa que coincida con `package.json` y sube un Release **en borrador**. Guía: [docs/publicar-version.md](publicar-version.md).
- **Dos PCs y versiones:** `server/src/lib/app-version.ts` (`versionGap`) decide quién va atrás; el estado `mismatch` trae `gap`. Si la secundaria va atrás: "Actualizar esta PC" (`UpdateThisPc.tsx`); si va adelante: "Actualiza la PC Taller".
- **Migraciones solo hacia adelante:** `runMigrations` lanza `NewerDatabaseError` si la base tiene migraciones que el programa no conoce (no toca nada, ni la copia previa) → pantalla "Hay que actualizar el programa en esta PC". **Restaurar** un respaldo de una versión más nueva también se rechaza antes de cambiar nada (`assertNotNewer` en `restore.ts`).
- **D3 — Red "Pública":** `src/main/network-profile.ts` (PowerShell `Get-NetConnectionProfile`) + `server/src/lib/network-profile.ts` (lectura, con pruebas). En la principal, la tarjeta "PCs enlazadas" muestra `PublicNetworkWarning` con los pasos de Windows 11 (y 10) para cambiarla a Privada.
- **No hizo falta código** para: usuario con acentos (el usuario dijo que no tiene; la Mac ya corre con una ruta con "í"), OneDrive (no tiene), DPAPI (ya estaba en B). Se prueban en D4.
- **Para probar sin Windows** (e2e, solo sin empacar): `CHENTEL_E2E_FAKE_UPDATE=1.1.0` (finge una versión ya bajada), `CHENTEL_E2E_FAKE_NETWORK=Public`, y `CHENTEL_E2E_FAKE_VERSION` (ya existía).

**Pruebas:** `npm test` (110: además, versiones entre PCs, base y respaldo de versión más nueva, perfil de red, programa anterior). e2e nuevas: `d-actualizacion.mjs`, `d-red-publica.mjs`, `d-base-nueva.mjs`, `d-importar-anterior.mjs` (comandos en su encabezado); `dos-pcs.mjs` ahora prueba los dos sentidos de "versiones distintas". Todas las anteriores siguen pasando (con `E2E_DB`, trampa 14).

**Después de instalar D1 en Windows** (sesión 2, a pedido del usuario):

- **DYMO salió en blanco** con "Imprimir prueba" (D1 usaba `pageSize` horizontal 88.9 × 28.6 mm). Ahora hay **tres formas de imprimir** (`src/main/label-print.ts`, se guarda en `config.json` → `labelPrintMode`), y se eligen en Configuración → Impresora de etiquetas → "Forma de imprimir": **Forma 1** (por defecto) `landscape: true` con la página vertical 28.6 × 88.9 mm, como la define el controlador de DYMO para la 30252; **Forma 2** `landscape: true` con el tamaño que tenga el controlador; **Forma 3** la de D1. La usan las etiquetas de equipo y la de recuperación. Falta probarla con la DYMO real (D4).
- **Traer datos del programa anterior** (cambia la decisión de "empezar de cero", sección 3): el programa viejo era una base de Access (`Servicio.accdb`, tablas `Cliente` y `Servicio`; también `Fotos` y `Usuario`, que **no** se leen). Se lee con `mdb-reader` (JS puro, versión fija 3.2.2; es ESM y se carga con `import()` como Baileys).
  - `server/src/lib/legacy-format.ts`: convierte, sin tocar la base. Fechas largas en español ("lunes, 18 de noviembre de 2024") y cortas con "p. m."; costo "0" = sin costo; clientes con el mismo teléfono (últimos 10 dígitos) se juntan con el nombre del que tiene la nota más reciente; los apellidos "NA"/"X" se quitan. Estado: con fecha de entrega → entregada; si no, "Avisado = SI" → lista; si no, pendiente. Notas "NO" → vacío.
  - `server/src/services/legacy-import.ts`: resumen (`/api/legacy-import/preview`) y traerlos (`/api/legacy-import/run`, con PIN), **solo en el canal local de la principal**. Antes de traerlos guarda una copia (`VACUUM INTO` en `antes-de-importar/`). Cada nota conserva su folio viejo (`ticketSeq` = Id, aparato A); las entregadas llevan garantía; el contador sigue después del folio más alto. **Se puede repetir**: no duplica (guarda los folios traídos en `internal.legacyImport`) y solo avanza las que avanzaron (pendiente → lista → entregada). Un folio que ya existe en el programa nuevo y no vino del viejo **no se pisa**: se avisa en el resumen.
  - Interfaz: Configuración → **"Traer datos del programa anterior"** (`settings/LegacyImportCard.tsx`, solo en la principal): elegir el archivo → resumen → "Traer los datos" (PIN y confirmación). Las fotos no se traen (todavía no hay fotos en el programa nuevo).
  - Los folios viejos empiezan en números bajos, como el programa nuevo: si en Windows hicieron muchas notas de prueba antes de traer los datos, alguna puede chocar (se avisa). Lo más limpio es traer los datos en una base sin notas.
  - **Nunca** poner el archivo del usuario, capturas o datos de él en el repo: tiene datos reales de clientes. Las pruebas usan datos inventados (`server/test/legacy-import.test.ts`); la e2e `d-importar-anterior.mjs` recibe la ruta de una copia por variable y sus capturas quedan en la carpeta temporal.

## 2.5 Sesión 3: con el programa instalado en Windows y los datos reales

El usuario instaló `c1ba8ea` en Windows 11, trajo `Servicio.accdb` y la DYMO ya imprime con la **Forma 1**. Pidió lo siguiente, y ya está hecho en `windows/fase-d`:

- **Varios teléfonos por cliente:** tabla `client_phones` (migración `20261223000000_client_phones`; un número es de un solo cliente, sea principal u otro). `server/src/services/client-phones.ts` (`phoneOwner`, `clientIdsByPhone`, `ensureClientPhone`). Rutas `POST /clients/:id/phones`, `DELETE /clients/:id/phones/:phoneId`, `POST /clients/:id/phones/:phoneId/main`; si en el PUT el principal nuevo es uno de los otros, se intercambian. Ficha: `components/clients/OtherPhones.tsx`.
- **Teléfono de cada nota** (`service_notes.contact_phone` / `contact_country`): en "Nueva nota" el teléfono está siempre a la vista y se puede cambiar (así desde la 1.0.7, ver 2.11). Un número nuevo se agrega al cliente; uno de otro cliente da 409. **El WhatsApp de la nota va a ese número** (`contactOf` en `service-notes.ts`). Se cambia en el detalle con "Cambiar número" (`notes/ContactPhone.tsx`, `PUT /service-notes/:id/contact`). Las garantías copian el de la nota original.
- **Mismo teléfono con otros nombres en el programa viejo:** el usuario eligió **dejarlos juntos**. `clients.other_names` (se busca por ellos; la ficha dice "También aparece como…") y `service_notes.client_name` (el nombre con el que llegó esa nota, si es otro). Al **repetir** "Traer datos" se acomodan los nombres de lo ya traído (la tarjeta lo dice y deja traer aunque no haya notas nuevas). La migración además limpia marcas de relleno ("X", "NA", "-"…) **solo** en notas traídas.
- **Lista de notas como tabla** (`notes/NotesTable.tsx`, reemplaza a `NoteRow.tsx`): recibido, días / entrega, cliente, teléfono, aparato, falla, costo, recibió y estado; color por estado en orilla, fondo y etiqueta. Pestañas como tarjetas de color; **por defecto "Todas"** (se recuerda solo en la sesión: `sessionStorage`). La ficha del cliente usa la misma tabla (sin cliente; muestra el nombre propio de la nota si lo tiene).
- **Clientes en tabla** (`clients/ClientsTable.tsx`): con `withStats` y sin búsqueda trae **todos** (antes 200), ordenados por última visita; la pantalla los muestra de 100 en 100. Cada renglón trae `inShop` (notas en taller) y `lastItem` (primer aparato de la última nota). **Trampa:** pedir ese aparato anidado, o con `orderBy` y una lista `in` de miles de ids, hace tronar a Prisma ("no entry found for key"); se pide aparte, en tandas de 500 y sin `orderBy`.
- **Pestaña "+90 días"** (pidió el usuario: hay muchos olvidados, entregados sin marcar o dejados): las notas sin entregar (pendientes o listas) recibidas hace más de 90 días (`OLD_IN_SHOP_DAYS` en `server/src/lib/note-status.ts` y en `renderer/lib/notes.ts`). `GET /service-notes?age=old|recent`; En taller y Listos piden `age=recent`. `/service-notes/counts` trae `old`, y `pending`/`completed` ya no cuentan lo de más de 90 días.
- **Etiqueta DYMO nueva** (`src/main/device-label.ts`): un script corto (permitido por su hash en la CSP) acomoda el tamaño de las letras para llenar la etiqueta sin cortarse (ID + teléfono arriba; nombre, aparato, falla de 2 renglones como máximo, y pie). **Márgenes izquierdo/derecho** en `config.json` → `labelMargins` (de fábrica 6.5 / 2 mm, porque la DYMO cortaba a la izquierda), con vista previa (`chentel:label-preview`) en Configuración (`LabelMarginsEditor.tsx`). La etiqueta de prueba lleva marco. También la de recuperación usa los márgenes.
- **Letra "Compacto"** (14 px) por defecto para 1080p; **el logo regresa a la lista de notas**.
- **Auditoría de uso** con lo que sigue: [docs/auditoria-uso.md](auditoria-uso.md).

**Pruebas:** `npm test` 117 (nuevas: `client-phones.test.ts`, "+90 días" en `api.test.ts`; nombres en `legacy-import.test.ts`). e2e: `a1-papelera`, `c-lista-clientes` (ahora revisa que entre en "Todas"), `c-dos-aparatos`, `c-productos-partes`, `dos-pcs` y `d-importar-anterior` pasan con `E2E_DB`. Revisado también con una copia de los datos reales (solo en la carpeta temporal): repetir la importación acomoda los nombres una vez y la segunda vez ya no hay nada que acomodar.

**Para el usuario después de actualizar:** volver a "Traer datos del programa anterior" (acomoda los nombres), "Imprimir prueba" y ajustar los márgenes si el marco se corta, y revisar el horario (el programa viejo decía 11 AM a 7 PM).

**Ojo:** en Actions, npm avisa que los scripts de instalación (`postinstall` de Prisma, etc.) "aún no están cubiertos por `allowScripts`". Hoy corren; si una versión futura de npm los bloquea por defecto, el `prisma generate` del `postinstall` no correría y el build fallaría: habría que aprobarlos (`npm install-scripts approve …`).

## 2.6 Sesión 4: etiqueta, tablas con scroll y pantallas parejas

El usuario probó la v1.0.1: la etiqueta se cortaba de alto, la prueba no se veía igual que la de una nota, "Cargar más" no cargaba y las pantallas se veían distintas entre sí. Hecho en `windows/fase-d` (reemplaza lo de la etiqueta y los márgenes de 2.5):

- **Etiqueta DYMO** (`src/main/label-print.ts`, `device-label.ts`): tamaños fijos en lugar del autoajuste; el script solo encoge el renglón que no cabe. La prueba, la vista previa y las notas usan el mismo dibujo. En `config.json`: `labelMargins` (4 lados), `labelDesign` (`columnas` de fábrica o `renglones`) y `labelScale` (70 a 130 %). Se ajusta en Configuración → "Etiquetas (DYMO)" (`LabelLayoutEditor.tsx`, antes `LabelMarginsEditor.tsx`). **Falta probarla en la DYMO real:** que el corte venga de la orilla de arriba es una deducción.
- **Tablas con su propio scroll** (`common/TableScroll.tsx`, `lib/use-note-pages.ts`) en lugar de "Cargar más"; encabezado fijo y un `key` por pestaña o búsqueda.
  - En la 1.0.1, si "Cargar más" se tocaba unos 0.3 s después de un cambio en vivo, la lista regresaba (2 de 41 intentos con 1,712 notas inventadas). Fuera de ese cruce sí cargaba, así que no es seguro que sea lo que vio el usuario. En la nueva: 0 de 41.
  - **Trampa:** el servidor da hasta 1,000 notas con `through`; `refresh` sigue pidiendo con `cursor` + `through` para no recortar la lista.
- **Pantallas parejas:** `layout/page-layout.ts`, `common/StatusTabs.tsx`, `common/table-styles.ts`, `RadioCards.tsx`, `Stepper.tsx`; Productos y Partes ahora son tablas.

**Pruebas:** `npm test` 122 (nueva: `label-settings.test.ts`). e2e con `E2E_DB`: `a1-papelera`, `c-lista-clientes`, `c-dos-aparatos`, `c-productos-partes`, `dos-pcs`, `respaldo-restaurar`, `d-actualizacion`, `d-base-nueva` y `d-red-publica`. No se repitieron `d-importar-anterior` ni el instalador de Windows.

## 2.7 Después de la 1.0.2: avisos, tablas y auditoría de UX

La 1.0.2 (`a87b1a3`) se publicó el 23 dic a pedido del usuario; esta vez salió un solo borrador. Todo lo de abajo salió en la **1.0.3** (23 dic):

- **Avisos** (`hooks/use-toast.ts`): 3 como máximo; los de mismo título se juntan ("×3") con el dato más nuevo; se van solos (éxito 5–10 s, error 10–20 s, según el texto) y no se van con el ratón encima. `toastLiftRef` los sube arriba de la barra de "Guardar nota".
- **Cancelar la impresión** ya no sale como error (`isPrintCancel` en `label-print.ts`: en Mac llega "Print job canceled", no "cancelled").
- **Tablas que no caben** (`lib/use-container-rem.ts`): Notas quita "Recibió" y "Recibido" y luego junta Aparato y Falla; Mis productos quita "Comprado".
- **Auditoría** con heurísticas y leyes de UX, casos de uso por trámite, pendientes y preguntas: [auditoria-ux.md](auditoria-ux.md).
- **Arreglos chicos de la auditoría:** "A cobrar" con el costo ya puesto, aviso de equipos que ya tiene el cliente (`notes/AlreadyInShop.tsx`), Ctrl+F, sugerencias que no se abren solas, "Para guardar falta" en gris, ficha con notas primero, × de 40 px, "Cambiar número" como botón.
- **Colores** (`assets/main.css`, con las reglas en un comentario): botón principal negro (`primary`), rojo solo para la marca (`brand`), errores y borrar; azul solo para el foco (`ring`).
- **"Usé…" con cantidad** (`pages/Partes.tsx`): diálogo con cantidad y "¿En qué equipo?" (ID opcional), descuenta de varias compras en orden (`lib/parts.ts` → `partsToUse`), aviso con "Deshacer" (los avisos aceptan `action`). Servidor: `POST /parts/consume` (todo o nada) y `POST /parts/uses/undo`; el `POST /parts/:id/use` viejo se queda (por si la otra PC no se ha actualizado) y también guarda el uso.
- **Migración `20261224000000_part_uses_ready_at`:** tabla `part_uses` (cada uso con nombre y costo de la pieza, para que las cuentas no cambien si la parte se borra) y `note_items.ready_at` (se rellena con `notified_at`, o `updated_at` si sigue listo). `markItemReady` y "No tiene arreglo" la ponen; "Regresar al taller" la quita.
- **Nota:** fecha de cada paso debajo de Recibido → Listo → Entregado y "Piezas usadas (de Partes)" en cada aparato.
- **Estadísticas** (`pages/Stats.tsx`, `components/stats/`): las cuentas en `server/src/lib/stats.ts` (función pura, con pruebas) y la consulta en `services/stats.ts`; `GET /api/stats?from&to` **pide el PIN** (`requireAdmin`; ver pregunta 5 de la auditoría: es una excepción a "el PIN solo protege lo de sistema"). La gráfica sigue las reglas de visualización (paleta validada, leyenda, tooltip y "Ver como tabla").
- **Trampa:** para probar Estadísticas en e2e hay que desbloquear antes (`api('POST', '/admin/unlock', { pin: '1234' })`) o el flujo se queda en el teclado del PIN.

**Pruebas:** `npm test` 132 (nueva: `stats.test.ts`, con las cuentas, "Usé…" en varias compras, "Deshacer", el ID con letra y el PIN). e2e: `c-productos-partes` (cambió a "Usé…" + "Deshacer"), `c-lista-clientes`, `c-dos-aparatos` y `a1-papelera`. Las capturas de Estadísticas se hicieron con una base inventada en el scratchpad, a 1920×1040 y 1366×768.

**Segunda ronda (respuestas del usuario, mismo día, sin commit):**

- **Migración `20261224010000_deposit_accessories_reminders`:** `service_notes.deposit`, `deposit_at` y `deposit_used_at`; `note_items.accessories`, `reminded_at`, `reminder_count` y `abandoned_at`. Estado nuevo de aparato **`abandoned`** ("Se quedó en el taller"): cuenta como cerrado; una nota donde todos están cancelados o se quedaron queda `cancelled` (la lista muestra "Se quedó en el taller" si son todos `abandoned`).
- **Accesorios:** `items[].accessories` al crear y editar. Van en `{aparatos}` como "DEJÓ: …" y en el diálogo de entregar. (Los botones de `settings.accessoryOptions` se quitaron en la tercera ronda.)
- **Anticipo:** `deposit` al crear y `PUT /service-notes/:id/deposit` (se rechaza si ya se usó). `deliverNote` lo descuenta una vez (`depositUsedAt`) y responde `depositApplied`. Variables `{anticipo}` y `{resta}`, que solo salen si hay anticipo sin usar. Estadísticas: lo cobrado suma el anticipo el día que se dejó y lo resta al entregar (`repairs.deposits`); lo que espera también lo resta.
- **Sin arreglo se cobra la revisión:** al devolver, si no hay `finalCost`, se guarda `estimatedCost`. Con un solo aparato, el diálogo deja cambiarlo.
- **Recordatorios (nunca automáticos):** `GET /service-notes/reminders`, `POST /:id/remind` (plantilla `templateReminder`, `{listo_desde}`) y `remind` y `remindDays` en `/counts`. Toca cuando está listo o sin arreglo y lleva `reminderDays` (7) desde `readyAt`, `notifiedAt` o el último recordatorio. **Solo notas de los últimos 90 días**: las del programa anterior van en "+90 días". Pantalla: `RemindersDialog`, campana en `Sidebar` (`lib/use-reminder-count.ts`, que revisa cada 15 min y con cambios en vivo) y aviso en Notas.
- **"Se quedó en el taller":** `POST /:id/items/:itemId/keep` `{reason?, toProducts=true}` crea el producto `scrapped` (compra $0) con su parte `from_product`. "Regresar al taller" lo devuelve a pendiente (el producto se queda; el diálogo lo dice).
- **Configuración por secciones** (`pages/Settings.tsx`): las públicas son Esta PC, Papelera y Versión. Las demás solo aparecen con el PIN; sin él, la sección muestra "Abrir con PIN". En el servidor, `PUT /settings`, `GET /settings/audit` y `POST`/`PUT /technicians` ahora usan `requireAdmin`. Cada tarjeta guarda solo sus datos (`use-settings-form.ts`, PUT parcial). El historial solo apunta lo que cambió ("Cambió: días para recordar").
- **Permiso del encargado que se alarga:** `requireAdmin` vuelve a dar 5 min en cada acción. En la pantalla, `useAdminKeepAlive` llama a `POST /admin/check` (con `noPinPrompt`) al escribir o dar clic, como mucho una vez por minuto, en Configuración del encargado y en Estadísticas. `refresh()` vuelve a leer `/admin/status` al entrar a Configuración.
- **404 "Ruta no encontrada"** → "Esta función todavía no está en la PC principal…" (`lib/api.ts`). Pasó en la PC del usuario porque su `npm run dev` era de antes de la ruta de Estadísticas.

**Pruebas:** `npm test` 144 (nueva: `reception.test.ts`, 12). e2e nuevo: `c-anticipo-recordatorios` (accesorios, anticipo, entregar, recordatorio, "Se quedó en el taller", Configuración con y sin PIN). Se ajustaron a las secciones y al PIN: `a1-papelera`, `a2-asistente-principal`, `d-actualizacion`, `d-red-publica`, `d-importar-anterior` (no se corrió: falta la copia del `.accdb`), `dos-pcs` y `respaldo-restaurar`. Pasan todos los demás; `empacada` necesita la app empacada y no se corrió.

**Tercera ronda (respuestas del usuario, mismo día):**

- **Accesorios sin botones:** se quitaron `settings.accessoryOptions` y los botones de "Notas" (la pantalla ya no usa `/note-suggestions`; la ruta se queda). La tarjeta "Notas y equipos" ahora es **"Recordatorios"** (solo `reminderDays`).
  - `GET /device-types/:name/suggestions` devuelve `accessories`: lo que más se ha escrito para ese aparato (últimas 500 notas) y lo del catálogo (`ACCESSORIES` en `catalog-data.ts`; `GENERAL_ACCESSORIES` para lo que no está). Lo escrito que no está en el catálogo sale cuando se repite 2 veces.
  - Pantalla: `components/common/ListAutocomplete.tsx` (varias cosas separadas por coma; lo elegido no se repite; al salir acomoda las comas). El servidor también limpia la lista (`splitList`: sin vacíos ni repetidos).
- **Precio al entregar:** `POST /service-notes/:id/deliver` acepta `finalCosts: { itemId: number | null }`.
  - El diálogo pide el precio de cada uno: ya viene `finalCost`, o `estimatedCost` si no tuvo arreglo.
  - Si falta en algo reparado que no es garantía (`rework`), lo marca y pregunta "¿Entregar sin precio?" antes de entregar.
  - El historial dice el precio: "Entregó ID-1013 ($850.00)" o "(sin precio)".
  - Estadísticas: las garantías ya no cuentan como "sin costo".
- `useConfirm` no se usó: la pregunta va dentro del mismo diálogo (sin una ventana encima de otra).

**Pruebas:** `npm test` 149 (5 nuevas en `reception.test.ts`). e2e: `c-anticipo-recordatorios` (campo con sugerencias de una TV, precio que se cambia al entregar, sección Recordatorios) y `c-dos-aparatos` ("Falta el precio", "Ponerle precio", "Entregar sin precio").

## 2.8 Sesión 5: diseño como Windows 11 y respuesta en todo

Pedido del usuario (23 dic, después de la 1.0.4): que la falla muy larga no salga en la etiqueta, que "En el taller" de Estadísticas siga el periodo, que siempre se diga cómo va la actualización, "que haya respuesta al usuario en todas las acciones" y **todo el programa** con el estilo de la Configuración de Windows 11. Las decisiones están en la sección 3.

- **Etiqueta** (`src/main/device-label.ts`): la falla se achica hasta 75 %; si ni así cabe en 2 renglones, no sale (quedan ID, teléfono, nombre y equipo).
- **Estadísticas → "En el taller"** (`server/src/lib/stats.ts`, `services/stats.ts`): los 3 cuadros cuentan lo que **entró** en el periodo y sigue sin entregar.
- **Piezas del estilo nuevo.** Úsalas en lo que se agregue, para que todo se vea igual:

| Para                                                               | Pieza                                                                                                  |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Un aviso que se queda en la pantalla (error, advertencia, listo)   | `common/InfoBar.tsx`                                                                                   |
| Algo que no cargó, con "Intentar otra vez"                         | `common/LoadError.tsx`. Nunca pongas "No hay…" si lo que falló fue la carga                            |
| Por qué está gris un botón                                         | `common/MissingFields.tsx`                                                                             |
| Pantalla completa con un solo asunto (sin la principal, versiones) | `layout/StatusScreen.tsx`                                                                              |
| Una pantalla que falla al dibujarse                                | `layout/Failures.tsx` (`errorElement` del enrutador en `App.tsx`)                                      |
| Opciones de Configuración, en renglones                            | `settings/rows.tsx` (`SettingsRow`, `SettingsExpander`, `SettingsStatus`)                              |
| Título tipo "Notas › ID-1012" con la flecha para regresar          | `lib/breadcrumb.ts`                                                                                    |
| "¿Salir sin guardar?"                                              | `hooks/use-leave-guard.tsx`                                                                            |
| Un campo que sugiere cosas                                         | `common/SuggestInput.tsx` (ver 2.10)                                                                   |
| "Cargando…", "Guardando…", "Imprimiendo…" en el encabezado         | sale solo con `api()`; para lo demás, `withActivity()` de `lib/activity.ts`. Lo de fondo lleva `quiet` |

- **Según el espacio:** el menú se reduce a íconos con menos de 92 rem (`layout/use-nav-mode.ts`); el encabezado, las tablas y las pestañas también se encogen (consultas de contenedor de Tailwind y `columnsFor` en `NotesTable.tsx`).
- **Actualizaciones** (`layout/UpdateStatus.tsx`, `settings/UpdateCard.tsx`): indicador en el encabezado y avisos al buscar.
- **El programa instalado nunca había buscado versiones** (de la 1.0.1 a la 1.0.4, ni solo ni con el botón). `import('electron-updater')` no da `autoUpdater` por nombre, solo dentro de `default`: `Updater.start()` tronaba al abrir y el error se quedaba en `main.log` (`Cannot set properties of undefined (setting 'logger')`). El permiso de administrador que se arregló en la 1.0.4 hacía falta, pero no era la causa. Ya corregido en `src/main/updater.ts`: si algo falla se dice en pantalla, y si no pudo buscar lo intenta otra vez a los 10 minutos. **Una PC con 1.0.1–1.0.4 no se puede actualizar sola: la siguiente versión se instala a mano, una vez.**
- **WhatsApp:** la ventana distingue "conectando" de "hay que escanear el QR", y dice por qué no se pudo conectar.
- **"Reintentar ahora"** en la segunda PC de verdad intenta en ese momento (`targets/remote.ts`).

**Trampas:**

- `d-actualizacion` da clic en el **primer** `[role="status"]` de la pantalla: los avisos de Notas llevan `live={false}` y el indicador de versión no usa ese rol.
- La clase `sr-only` es `position: absolute`. Dentro de algo con scroll necesita un padre `relative`; si no, sale una segunda barra de desplazamiento en la orilla de la ventana.
- El enrutador acepta **un solo** `useBlocker` por pantalla.
- El actualizador solo corre en la app instalada en Windows; en desarrollo y en Mac está apagado, y `d-actualizacion` finge que la versión ya se bajó. Por eso nadie vio que no cargaba. `d-buscar-version` sí busca, con el `electron-updater` de verdad y un servidor local: córrela antes de publicar.
- El tamaño de letra de fábrica es 14 px (Compacto): los `rem` de las consultas de contenedor cambian con la letra.

**Pruebas:** `npm test` 167 (10 nuevas: `updater.test.ts`) y todas las e2e menos `empacada`, con la nueva `d-buscar-version` (`d-importar-anterior`, con una copia que se borró). `c-anticipo-recordatorios` cambió: los mensajes de WhatsApp ahora son renglones que se abren. Además se descompuso a propósito cada tabla en una base de prueba: las 12 pantallas lo dicen y se recuperan con "Intentar otra vez". Falta ver la etiqueta en la DYMO y el diseño en Windows.

## 2.9 Sesión 6: sección "Etiquetas"

Pedido del usuario (23 dic): no tener que abrir la app de DYMO para precios, laptops, hotspots e IDs. Sale junto con lo de 2.8 en la **1.0.5**.

- **Pantalla** `pages/Labels.tsx` (`#/labels`, **F7** desde 2.12), con cinco tipos: Precio, Laptop / PC, Hotspot, ID y Texto libre. Vista previa mientras se escribe (`lib/use-label-preview.ts`), copias (1 a 20), PDF y **F9** para imprimir.
- **Dibujo** (`src/main/custom-label.ts`, textos en `label-text.ts`): la letra crece hasta llenar la etiqueta. Usa los márgenes de esa PC; el diseño y el % de letra de Configuración son solo de la etiqueta del aparato. El ID a mano usa el mismo dibujo que la nota (`labelsHtml`).
- **`src/main/label-output.ts`:** imprimir, vista previa y PDF, ahora compartidos por la etiqueta del aparato y las nuevas.
- **Qué es obligatorio** (`server/src/lib/label-data.ts`, lo usan main y el servidor): el precio en Precio, el ID en ID, el texto en Texto libre y al menos un dato en Laptop y Hotspot. Nada más.
- **Últimas 5** (tabla `saved_labels`, `services/labels.ts`, `GET/POST /labels`, `DELETE /labels/:id`): solo las impresas (no los PDF), en total y no por tipo; una igual no se repite y las que ya no caben se borran de verdad. Incluye hotspots con su contraseña a la vista, y entra en los respaldos: el usuario lo pidió sabiéndolo.
- **Mis productos:** botón "Etiqueta" en lo que está en venta (en ventanas chicas y en lo que está en proceso, va en "Más") y datos opcionales `shortName`, `cpu`, `ram`, `storage`, `os`. Si el producto no los tiene, se proponen a partir de la descripción (`lib/label-specs.ts`) y se ofrece guardarlos; nunca se guardan solos.
- **Migración** `20261225000000_labels`.

**Pruebas:** `npm test` 185 contando lo de 2.8 (nueva: `labels.test.ts`) y e2e nuevo `c-etiquetas`. En e2e no hay impresora: `CHENTEL_E2E_PICK_PRINT=<archivo.pdf>` recibe lo que se imprimiría. Falta verlas en la DYMO.

## 2.10 Sesión 7: listas con muchas coincidencias

Pedido del usuario (23 dic, ya con los datos reales): "registré un cliente que se llama Ángel y resulta que hay muchos Ángeles clientes y se satura, hay que tener previsto este tipo de cosas para todos los dropdowns". También: el procesador con su marca, y que el ID de Etiquetas sugiera los datos de la nota. Sale en la **1.0.6**.

- **Regla para cualquier campo que sugiera algo:** usa `common/SuggestInput.tsx` (o sus dos envolturas, `Autocomplete` para un texto y `ListAutocomplete` para varios separados por coma). Ya resuelve lo que se satura: enseña 8 renglones y lo demás con scroll, dice cuántas opciones hay, sale arriba si abajo no cabe, no pasa de la orilla de la ventana o del diálogo, y con ↑↓ la marcada siempre se ve.
- **Orden de lo que coincide** (`matchRank`): primero lo que es justo eso ("Ángel"), luego lo que trae la palabra completa ("Ángel López"), lo que así empieza ("Ángeles") y al final lo que la trae en medio ("Evangelina"). Las palabras van en cualquier orden, con o sin acentos y con comas. Está dos veces, en `server/src/lib/text.ts` y en `src/renderer/src/lib/match.ts`; una prueba revisa que den lo mismo.
- **Buscar cliente en Nueva nota** (`GET /clients/search`, `services/client-search.ts`; los campos cambiaron en 2.11): trae los 30 mejores y dice cuántos hay ("28 clientes con “angel”. Escribe también el apellido o parte del teléfono."). Entre iguales, primero quien vino hace menos; quien todavía no tiene notas cuenta desde que se registró, para que el recién dado de alta no quede al final. "angel 4567" busca el nombre y el teléfono juntos.
- **La lista de clientes sale encima de la barra "Guardar nota"** mientras se busca, como los demás desplegables. Al dar clic fuera, la barra vuelve a quedar encima.
- **Etiquetas → ID** (`labels/IdField.tsx`, `GET /labels/note?code=`): si es el de una nota, sugiere ahí mismo un renglón por aparato y con Enter llena los demás campos. Si después se cambia el ID por el de otro aparato, se quitan los datos que venían de la nota; lo escrito a mano se queda.
- **Procesador con su marca:** "Intel Core i5", "AMD Ryzen 5", "Intel Celeron" (`labels/spec-options.ts`), también en lo que se propone a partir de la descripción (`cpuName` en `lib/label-specs.ts`).

**Trampas:**

- SQLite pone la "Á" después de la "Z". Con orden alfabético y un límite, justo los que se llaman Ángel quedaban fuera: ordena con `bestFirst` y corta después, nunca antes.
- Una barra fija abajo usa `bottomBarRef` (`lib/bottom-bar.ts`). Sin eso, el campo al que se llega con Enter queda escondido detrás de ella.
- Radix oye Esc antes que React: `ui/dialog.tsx` no cierra la ventana si lo que está abierto es una lista.

**Pruebas:** `npm test` 223 (nueva: `search.test.ts`) y e2e nuevo `c-listas-largas`; `c-etiquetas` prueba también el ID de una nota. Se midió con una copia de los datos reales, que ya se borró: de 4 a 23 ms por búsqueda.

## 2.11 Sesión 8: de quién es la nota, y buscar por palabras en todos lados

Pedido del usuario (23 dic): "deja el buscador de notas igual que el de clientes" y "debería salir siempre el campo de teléfono, y las sugerencias de cliente bajo el nombre, y si se selecciona uno ya se pone el número registrado, pero también la opción de cambiar los números manualmente". Sale en la **1.0.7**.

- **Nombre y Teléfono siempre a la vista** (`notes/ClientFields.tsx`). Los dos sugieren a quien ya ha venido; al elegirlo se llenan solos. Las reglas están en `lib/note-client.ts`, sin pantalla, y se prueban solas; `notes/use-note-client.ts` busca. Ya no existen `ClientPicker` ni `client-choice`.
- **Nadie queda elegido por llamarse igual:** Enter en el nombre pasa al teléfono, y si hay uno con ese nombre se ofrece "Es la misma persona". En cambio, un teléfono completo que ya está registrado sí elige a su dueño, si el nombre escrito no dice otra cosa.
- **Otro número para un cliente registrado:** se guardan los dos y la nota avisa al nuevo.
- **El teléfono es de otro cliente:** se avisa de quién es y se deja seguir. Sin cliente elegido, la nota queda en la ficha del dueño del teléfono con el nombre que se escribió (`service_notes.client_name`), y ese nombre se agrega a "También aparece como". Con otro cliente elegido, el número se usa solo en esa nota (`contactShared`). El WhatsApp saluda a quien trajo el equipo (`nameOf` en `lib/client-names.ts`).
- **El cliente nuevo se registra junto con la nota**, todo o nada (`newClient` en `POST /service-notes`, `services/note-client.ts`). Si su teléfono era de alguien en la Papelera, se recupera esa ficha con el nombre nuevo. Si la ficha del programa anterior no tenía nombre o traía el teléfono incompleto, se completa con lo que se escriba.
- **Teléfonos** (`lib/phone.ts`, `lib/use-phone-input.ts`): se acomodan solos al escribir ("867 123 4567"), al corregir uno de en medio el cursor no brinca, y si se pega con +52, 044 o +1 se le quita. También en Clientes y en la ficha.
- **Buscar por palabras, en cualquier orden:** Notas (`services/note-search.ts`: aparato, falla, ID, nombre y teléfonos), Mis productos y Partes. "1012-B" o "ID 1012" sigue siendo un ID, no un pedazo de teléfono.
- **"Nueva nota" o F2 después de guardar** empieza otra, y guardar dos veces seguidas ya no hace dos notas.
- **Etiquetas de laptop y PC:** el modelo también sugiere (`MODEL_OPTIONS` en `labels/spec-options.ts`), igual que "Modelo corto" en Mis productos. Son **pocas y generales** ("Dell Latitude", "HP Pavilion"), sin números ni códigos. Se había hecho con miles de modelos y el usuario lo rechazó: no volver a llenarla.

**Trampas:**

- `phoneDigits` y `queryWords` están dos veces (`server/src/lib/text.ts` y, en la pantalla, `lib/phone.ts` y `lib/match.ts`); una prueba revisa que den lo mismo.
- En `SuggestInput`, lo marcado se recuerda por su clave y no por su renglón: si llega otra búsqueda, Enter no debe elegir a quien quedó en ese lugar.

**Pruebas:** `npm test` 272 (nuevas: `note-client`, `client-fields` y `spec-options`) y e2e nuevos `c-cliente-nota` y `c-modelos`.

## 2.12 Sesión 9: atajos de teclado, quitar de las listas y Estadísticas

Pedido del usuario (23 dic): "atajos para las cosas importantes, reasígnalos y acomódalos, no tengas en cuenta los que ya están"; "con clic derecho poder borrar elementos de la lista […] cuando tenga sentido para el usuario hacerlo" (alguien escribió "JVC 60" como marca y debe quedar "JVC"); y que Estadísticas abra en esta semana o se quede en lo último. Sale en la **1.0.8**.

**Atajos**, acomodados de cero para que nadie tenga que aprendérselos: cada tecla sale junto a lo que hace.

| Tecla                    | Qué hace                                                                                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **F1**                   | Enseña la lista (también está en el menú, arriba de Configuración)                                                                             |
| **F2** a **F8**          | Nueva nota, Notas, Clientes, Mis productos, Partes, Etiquetas y Estadísticas: el orden del menú. Si ya está ahí, pone el cursor en el buscador |
| **F9** (o Ctrl+Enter)    | Presiona el botón negro de lo que está al frente: guardar, imprimir, marcar como listo, entregar… El botón dice "F9"                           |
| **Esc**                  | Cierra lo que está abierto o regresa. En un campo es del campo; con datos sin guardar, pregunta                                                |
| **Ctrl+P**               | La etiqueta de la nota abierta. Sin nota abierta, va a Etiquetas                                                                               |
| **Ctrl+F**               | El buscador de la pantalla o, si no tiene, el de Notas                                                                                         |
| **↓ ↑ ← →**              | Del buscador a los renglones, de uno a otro y entre los botones de un renglón                                                                  |
| **Enter** en un buscador | Abre el único resultado, aunque todavía venga en camino: se puede teclear "1012" y Enter de corrido                                            |

- **Dónde está:** la lista y el "botón negro" en `lib/shortcuts.ts`, quien oye las teclas en `layout/use-shortcuts.ts` y la ventana de F1 en `layout/ShortcutsDialog.tsx`. El menú sale de la misma lista (`SECTIONS`).
- **Para que F9 sirva en una pantalla nueva:** `data-main-key` en su botón negro, uno solo a la vez. En una ventana no hay que poner nada: es el botón negro de su `DialogFooter`. El letrero "F9" lo pone `main.css`. Los botones rojos (borrar, salir sin guardar) no responden a F9, a propósito.
- **Con una ventana abierta** las teclas de sección no cambian de pantalla: solo la sacuden. Dos toques de F9 en menos de 0.4 s cuentan como uno, para no abrir una ventana y confirmarla sin leerla. Si falta un dato, F9 sacude "Para guardar falta: …" (`data-missing`).
- **En Windows se quitó el menú de Electron** (`main/index.ts`): salía en inglés al tocar Alt, y su Ctrl+W cerraba el programa a media nota. En la Mac se queda, porque sin él no se puede copiar ni pegar.

**Quitar algo de una lista:** clic derecho → "Quitar “JVC 60” de la lista", con "Deshacer".

- **Solo deja de sugerirse.** Las notas que ya lo tienen no cambian. Si alguien lo vuelve a escribir se puede usar, pero no regresa solo a la lista: hay que darle "Volver a sugerirlo".
- **En cuáles:** aparato, marca, falla y lo que dejó (estas tres, por aparato), y modelo, procesador, RAM, disco y sistema (Etiquetas y Mis productos). Clientes, productos y notas no son sugerencias: se borran en su pantalla y van a la Papelera. Los botones grandes de aparato tampoco se quitan.
- **Dónde está:** tabla `hidden_suggestions` (migración `20261226000000`), `services/hidden-suggestions.ts`, `GET/PUT /suggestions/hidden`. En la pantalla, `listEdit()` de `lib/hidden-suggestions.ts` va en `edit` de `Autocomplete` y `ListAutocomplete` (o `onRemove` de `ChoiceChips`); el menú es `common/ListEditing.tsx`. Se ve al momento en las dos PCs y queda en el historial.

**Estadísticas** abre en "Esta semana" y después en lo último que se eligió en esa PC (`chentel-stats-period`). Un mes elegido en la gráfica no se guarda.

**"No tiene arreglo" pregunta la revisión** (pedido del usuario: "me traen una laptop, estaba en corto y no funcionó […] de ahí debo poder poner el precio de la revisión"). Es `UnrepairableDialog` en `notes/NoteDialogs.tsx`:

- El precio es opcional y ya trae el "Costo de revisión" si se anotó al recibirlo. Se guarda en `estimatedCost`, y al devolverlo ya viene puesto y se puede cambiar.
- Si el aparato tenía costo final (quedó listo, regresó al taller y al final no quedó), la ventana lo dice y lo quita: si no, al devolverlo saldría ese precio en lugar de la revisión.

**De paso:** tocar un aviso ("Deshacer" o la ×) con una ventana abierta cerraba la ventana y se perdía lo escrito (`data-toaster` en `ui/dialog.tsx`); cada pantalla empieza arriba; y con la letra más grande en la ventana más chica ya no se salen "Guardar cambios" del cliente ni los conteos de las pestañas.

**Trampas:**

- Al apretar Esc, React puede quitar el campo antes de que `window` oiga la tecla: para saber de dónde vino usa `e.target`, no `document.activeElement`.
- `data-algo={false}` se dibuja como `data-algo="false"` y el selector lo encuentra: usa `undefined`.
- En las e2e, F9 (o Ctrl+Enter) dos veces seguidas necesita una pausa de 0.4 s.
- Imprimir la etiqueta de una nota en e2e abría el diálogo del sistema y la prueba se atoraba. Ahora también usa `CHENTEL_E2E_PICK_PRINT`.

**Pruebas:** `npm test` 281 (nueva: `hidden-suggestions.test.ts`) y e2e nuevos `c-atajos`, `c-atajos-nota`, `c-quitar-de-listas`, `c-estadisticas` y `c-sin-arreglo`. Pasan todas las demás menos `empacada` y `d-importar-anterior`, que no se corrieron. En la Mac no se puede probar que en Windows ya no salga el menú en inglés.

## 2.13 Sesión 10: auditoría de uso y versión 1.0.9

La auditoría de la 1.0.8 está en [auditoria-ux-1.0.8.md](auditoria-ux-1.0.8.md) y el plan aprobado, con las decisiones del usuario, en [plan-1.0.9-y-1.1.0.md](plan-1.0.9-y-1.1.0.md). La **1.0.9** son sus etapas A (WhatsApp y precios), B (corregir errores) y C (Nueva nota y listas). Lo que sigue es la etapa D, que empieza la 1.1.0.

**Dónde está lo nuevo:**

- **Garantías:** `services/warranty-chain.ts` decide cuál vale (la de la última entrega) y si el equipo ya está otra vez adentro.
- **Regresar una entrega o un anticipo:** `controllers/note-corrections.ts` y `services/deposit.ts`. Una venta: `undoSale` en `services/products.service.ts`.
- **"El cliente no quiso"** se guarda como `unrepairable` + `declined`. En pantalla usa `shownStatus()` de `lib/notes.ts`, no `item.status`.
- **Al regresar a una lista:** `lib/list-place.ts`. Las ligas para regresar llevan `state={GO_BACK}`; sin él, la lista empieza limpia.
- **A dónde va el cursor en Nueva nota:** `goToMissing` y `afterItem` en `NoteForm.tsx`. F9 presiona el botón que va dentro de `data-missing`.

**Pruebas:** `npm test` 332 y e2e nuevos `c-corregir`, `c-pantallas`, `c-nueva-nota-listas` y `c-liga-90-dias`. No se corrieron `empacada` ni `d-importar-anterior`. Falta confirmar en Windows, con los números que fallaron, que ya no diga "no tiene WhatsApp".

## 2.14 Etapa D de la 1.1.0 (31 dic 2026)

- **Fechas:** `lib/period.ts` (día, semana desde lunes, mes, año) y `components/common/PeriodPicker.tsx`.
  Se usan en Notas, Estadísticas, Vendidos, Historial y la barra de pendientes. En "Entregados" la
  fecha es la de entrega; en lo demás, la de recibido. Al buscar se busca en todas las fechas.
- **Pendientes:** `countShop` (`server/src/lib/shop.ts`) cuenta igual para Estadísticas y para
  `GET /service-notes/pending`, que no trae dinero ni pide PIN. La barra junta los avisos que no
  salieron y los recordatorios. En el menú se queda la campana de recordatorios, sin número de
  pendientes (así lo pidió el usuario).
- **Estadísticas:** primero el taller. Se quitaron "Se gastó en compras" y "Entró menos lo que se
  compró"; la gráfica es solo de reparaciones y "Mis productos y Partes" va cerrada hasta abajo.
- **Colores:** franja de 6 px, fondos más marcados y días en ámbar (más de 7) o naranja (más de 15).
  Aprobados por el usuario. Contraste más bajo medido en la lista: 5.26:1.
- **Pruebas:** `period.test.ts`, `pending.test.ts` y el recorrido `c-pendientes-calendario`.

## 2.15 Etapa E de la 1.1.0 (31 dic 2026)

- **Entregar desde la lista:** `use-deliver.tsx` es la misma ventana y el mismo "Deshacer" en la nota
  y en Notas. El botón sale en "Listos" y al buscar (llega el cliente y se busca su nombre).
- **Deshacer:** `services/undo.ts` recuerda 10 minutos, en memoria, cómo estaba cada aparato antes de
  marcarlo listo, sin arreglo o no quiso. Si el aparato ya cambió, no deja; el aviso que no ha salido
  se cancela. Lo de la Papelera se recupera desde el mismo aviso.
- **"+90 días":** casillas y `POST /service-notes/close` (`delivered`, `kept`, `trash`). "Ya se
  entregaron" usa la fecha en que quedó listo o se recibió, sin garantía ni WhatsApp.
- **Etiqueta al guardar:** preferencia de cada PC (`chentel-auto-label`), apagada de fábrica.
- **Pruebas:** `undo.test.ts` y el recorrido `c-mostrador` (necesita varias notas de más de 90 días).

## 2.16 Etapa F y versión 1.1.0 (31 dic 2026)

- **Una sola tarjeta:** con un aparato, `NoteDetail` le pasa a `ItemCard` el encabezado de la nota
  (`noteHeader`) y sus opciones (`noteMenu`): un ID, un estado y un "Más". Con varios se ve como antes.
- **Letras:** `service_notes.lettered` dice que la nota tuvo varios aparatos. Aunque quede uno, conserva
  su letra (`itemCode` en `lib/note-status.ts`), porque así dice su etiqueta.
- **Quitar un aparato:** se guarda completo en `removed_items` y se recupera con "Deshacer" o desde la
  Papelera, con su letra, sus mensajes y sus piezas.
- **Corregir cliente o quién recibió:** `PUT /service-notes/:id/correct`, con el mismo cuerpo de cliente
  que al crear. Los avisos que no han salido se van al número corregido. Sustituye a `PUT /:id`.
- **Juntar fichas:** `POST /clients/:id/merge`. Pasa notas, números, nombres y datos; cada nota sigue
  diciendo el nombre y el número con los que se hizo. No se puede deshacer: antes enseña qué va a pasar.
- **Borrador de Nueva nota:** `lib/note-draft.ts`, en `localStorage` de cada PC, por 24 horas. Se borra
  al guardar o al salir a propósito.
- **Pantallas bajitas:** la variante `short:` (820 px de alto o menos, en `main.css`) deja el encabezado
  más bajo y "Guardar nota" en un renglón. A 1366×768 con letra Muy grande se ven 518 px del formulario,
  aun con el aviso de respaldos.
- **Al editar un aparato** se sugieren marca, falla y accesorios (`device-lists.ts`, el mismo de Nueva nota).
- **Pruebas:** `note-fixes.test.ts`, `note-draft.test.ts`, el paso 1.0.9 → 1.1.0 en
  `migrate-corrections.test.ts` y el recorrido `c-nota-clientes`.

## 3. Decisiones del usuario (ya tomadas, no volver a preguntar)

- **SQLite local**, sin servidor externo. ~~Empezar de cero~~ **Cambió (sesión 2):** el usuario pidió traer los clientes y las notas del programa anterior (base de Access), las viejas tal cual, y que el folio siga después del último (sección 2.4).
- **Dos PCs con la misma información:**
  - La **principal** tiene la base y manda los WhatsApp.
  - La **segunda** se conecta por la red del local.
  - Si la principal está apagada, la segunda **avisa y espera**.
- **Respaldos cifrados** en otra carpeta o disco de la principal, **y además una copia diaria en la segunda PC**.
- **Llave de los respaldos:** contraseña + **hoja de recuperación impresa**.
- **El PIN de encargado protege lo de sistema:**
  - respaldos (configurar y restaurar);
  - enlazar y desenlazar PCs;
  - vincular y desvincular WhatsApp;
  - vaciar la Papelera;
  - cambiar el PIN.
  - **Desde el 23 dic** también Estadísticas, y la Configuración que aplica en todas las PCs (taller, mensajes, técnicos, notas y equipos, historial y traer datos). El usuario dijo que "lo de admin solo lo debe ver el admin". Sin PIN ni se ven.
- **Sin PIN:** borrar notas y clientes, y todo lo del uso diario. Cualquiera puede hacerlo porque va a la Papelera.
- **Respuestas de la sección 5 (22 dic):** la principal es **"Taller"** y la secundaria **"Mostrador"**; PIN de **4 dígitos**; vaciar la Papelera borra **solo lo de más de 30 días**; la impresora es una **DYMO LabelWriter 450 Turbo con etiquetas 30252 de 1-1/8" × 3-1/2"** (no hay impresora carta); **no hay segunda computadora** por ahora: la prueba en red real queda para D.
- **Respuestas de B (22 dic):** los respaldos van **solo en Documentos de la PC** (`Documentos\Respaldos Chentel`, se puede cambiar la carpeta), más la copia diaria en la otra PC; contraseña de respaldos de **mínimo 8 caracteres**.
- **Respuestas de D (22 dic, sesión 2):** instalación **para toda la PC** (`perMachine`, pide administrador; la regla del firewall sí se crea); **sin firma** por ahora; **actualizaciones automáticas desde GitHub Releases** (baja sola, "se instala al cerrar" + "Reiniciar y actualizar", nunca reinicia sola; Actions deja el release **en borrador** y el usuario lo publica); **solo Windows** (sin instalador de Mac). PC de prueba: **una sola**, **Windows 11**, **un solo usuario de Windows, administrador, sin acentos**, **sin OneDrive**. La red real entre dos PCs se prueba después.
- **Respuestas de la sesión 5 (23 dic):** la falla larga de la etiqueta primero se achica y luego se quita; "En el taller" cuenta lo que **entró** en el periodo; las notas viejas del programa anterior **se quedan como están** (ni cerrarlas de golpe ni esconderlas); diseño inspirado en la Configuración de Windows 11 en todo el programa, con acento **negro**, íconos cuando no cabe el texto y siempre diciendo qué se está haciendo.
- **Git (22 dic, sesión 2):** `master` se renombró a `main`, se avanzó hasta lo de C y **ya está en GitHub** (`1f713fd`). El repo es de la cuenta `berdiiieee` (la cuenta activa de `gh` en la Mac; `22041153ems` solo puede leer). **Seguir preguntando antes de cada commit.**
- **Etiquetas a mano (23 dic, sesión 6):** solo el rollo de 28×89. Precio: nada más el precio, enorme. Laptop: detalles a la izquierda y precio a la derecha (modelo corto, CPU, RAM, SSD, sistema). Hotspot: número, red y contraseña grandes, **sin QR**. ID a mano igual a la de la nota. Una o copias de la misma (sin lista de varias). Se guardan las **últimas 5**. "No obligues al usuario a esas cosas no tan necesarias".
- **Listas y sugerencias (23 dic, sesión 7):** todos los desplegables tienen que aguantar muchas coincidencias. El ID de Etiquetas sugiere los datos de la nota **en el mismo campo, sin botón nuevo**. Los procesadores van **todos con su marca**.
- **De quién es la nota (23 dic, sesión 8):** el teléfono se ve siempre y se puede cambiar a mano; si es otro número, se guardan **los dos**; si es de otro cliente, se avisa y **se deja seguir**; los clientes se sugieren **en los dos campos**.
- **Sugerencias de datos (23 dic, sesión 8):** pocas y generales, "tampoco es tenerlos todos". Del modelo de una laptop, solo la línea.
- **Atajos (23 dic, sesión 9):** pidió acomodarlos de cero, sin respetar los de antes. Quedaron como en 2.12; falta que diga si cambia alguna tecla.
- **Quitar de las listas (23 dic, sesión 9):** con **clic derecho**, donde tenga sentido. Que las pulgadas vayan en otro campo no le importa: lo que quiere es poder limpiar la lista.
- **Estadísticas (23 dic, sesión 9):** abre en **esta semana** o en lo último que se eligió.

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
  - Una extensión de Prisma (`$extends`, `query.$allModels.$allOperations`) detecta escrituras (create, update, upsert, delete, \*Many) y emite `{ entities: [...] }`, agrupado cada 300 ms.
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

## 7. Fase C: plan detallado

### 7.0 Decisiones del usuario para C (no volver a preguntar)

De la sesión del 19 dic (auditoría y rediseño) y del 22 dic:

- Monitor de **21–24" a 1080p**. Estilo **neutro + rojo Chentel** (ya hecho en Nueva nota y Configuración: copiar de ahí).
- **Lista de notas: pestañas + renglones** (no la tabla de 9 columnas).
- **Detalle de nota: un botón grande de "siguiente paso"** + menú "Más" para lo demás (hoy son 6 botones iguales en fila).
- Registrar **quién recibió y quién reparó** (los campos `receivedBy`/`repairedBy` ya existen; falta "quién reparó" en la pantalla).
- Estado **"No tiene arreglo"** (`unrepairable`, ya existe en `lib/status.ts`). No se pidió "En revisión".
- **Impresión: SOLO la DYMO LabelWriter 450 Turbo** (etiquetas 30252, 1-1/8" × 3-1/2" = 28×89 mm). **No hay impresora térmica ni ticket para el cliente** (esto reemplaza lo de "térmica" del 19 dic). La etiqueta se imprime aparte y se pega al aparato para identificarlo como trabajo de un cliente.
  - **Contenido:** "ELECTRÓNICA CHENTEL" arriba; el **ID es lo más grande**, **después el teléfono**; además nombre, aparato + marca, falla corta y fecha de entrada.
  - **Cuándo:** botón grande **"Imprimir etiqueta"** en la pantalla de "Nota guardada" (acción principal) y en el detalle para reimprimir, con número de copias. No se imprime sola.
- **Varios aparatos en una nota:** a veces un cliente deja 2 o más aparatos y hoy los meten en una sola nota como texto. El usuario eligió **"Una nota, varios aparatos"**:
  - Un folio con varios aparatos dentro: **ID-1012-A, ID-1012-B**. Cada aparato tiene su marca, modelo, serie, falla, estado, técnico que reparó, trabajo realizado, costo y **su propia etiqueta**.
  - El cliente recibe **un solo WhatsApp** de recibido que nombra todos los aparatos.
  - **A veces se lleva uno y a veces los dos:** se debe poder entregar uno solo o todos juntos.
- **Productos y Partes sí se usan los dos:** rediseño completo de las dos pantallas, con el arreglo del error que "revive" productos.
- **Orden:** el usuario eligió **hacer toda la fase C y revisarla una sola vez al final** ("Revisión 4"). Aun así, haz commits por partes (pregunta antes de cada uno) para poder regresar.
- Ligar partes a reparaciones: **después** de C (no entra).

### 7.1 Rama y arranque

- Sugerencia: rama nueva `rediseno/fase-c` a partir de `cimientos/fase-a` (pregúntale; `main` todavía no tiene A1–B).
- Antes de empezar: `npm test`, `npm run typecheck` y `npx electron-vite build` deben pasar (52 pruebas al cierre de B).
- `.dev-data` hoy **no tiene respaldos activados** (el seed los borra): la app muestra el aviso amarillo arriba. Es normal; para quitarlo, actívalos en Configuración con el código `CHENT-AAAAA-BBBBB-CCCCC` y PIN `1234`.

### 7.2 Varios aparatos por nota (hacer PRIMERO: cambia la base y todo lo demás depende de esto)

**Modelo de datos** (migración nueva con `npx prisma migrate dev`, dentro de `server/`):

- Tabla nueva `note_items` (`NoteItem`): `id`, `noteId`, `letter` (`A`, `B`, …; única por nota), `position`, `deviceType`, `brand`, `model`, `serialNumber`, `defect`, `notes`, `estimatedCost`, `finalCost`, `status`, `rework`, `workDone`, `repairedById`, `deliveredAt`, `createdAt`, `updatedAt`.
- `ServiceNote` se queda con lo de la nota completa: folio, cliente, fecha, `receivedById`, notas generales, `notifiedAt`, `searchText`, borrado (`deletedAt`), garantía (`originalNoteId`).
- `ServiceNote.status` **se queda como resumen calculado** (para filtrar e indexar la lista), y se recalcula en la misma transacción cada vez que cambia un aparato:
  - `pending` si algún aparato está en taller;
  - `completed` ("Listo") si ninguno está en taller y queda alguno sin entregar;
  - `delivered` cuando todos están entregados, cancelados o sin arreglo ya devuelto. Define bien este caso con pruebas.
- **Migrar los datos que ya existen:** cada nota actual pasa a tener un aparato `A` con sus campos de hoy (`INSERT … SELECT`) y luego se quitan esas columnas de `service_notes`. Prisma en SQLite reconstruye la tabla: revisa el SQL generado, mantén los índices y cuida que la cadena de garantía y los mensajes de WhatsApp sigan ligados.
- **Garantía por aparato:** `Warranty` pasa a colgar de `NoteItem`. La nota de garantía nueva guarda la nota original y qué aparato.
- **El folio no cambia:** `ID-1012` es la nota y la letra es el aparato. **Si la nota tiene un solo aparato, la letra no se muestra** (la etiqueta dice `ID-1012`, como hoy). Con 2 o más, `ID-1012-A`, `ID-1012-B`.
- La búsqueda (`searchText`) incluye los datos de todos los aparatos. Buscar `1012-B` o `1012b` debe encontrar la nota.

**Servidor** (`controllers/service-notes.ts` ya usa zod):

- `POST /service-notes` recibe `items: [...]` (1 a 10). Mantén por un tiempo la forma vieja de un solo aparato, o cambia todas las llamadas y pruebas de una vez (más limpio; lo prefiero).
- Rutas por aparato: `PUT /service-notes/:id/items/:itemId` (estado, técnico que reparó, trabajo, costo), ~~`POST /service-notes/:id/items` (agregar un aparato que se olvidó)~~ (se quitó: ver 2.3) y quitar un aparato (solo si no se ha entregado).
- `POST /service-notes/:id/deliver` recibe `itemIds` (por defecto, todos los que estén listos). La garantía se crea por aparato entregado.
- **WhatsApp:** las plantillas usan `{aparato}` y `{falla}`. Con varios aparatos:
  - recibido: un solo mensaje con la lista ("1. Celular Apple, falla: batería · 2. Laptop HP, falla: no enciende");
  - listo y entregado: nombran solo los aparatos de los que se avisa.

  Agrega una variable `{aparatos}` (la lista) y revisa `MessagesCard` y los valores por defecto en `services/settings.ts`. **Nunca mandes WhatsApp reales en pruebas.**

- **Historial (auditoría):** registra por aparato ("Entregó ID-1012-A").

**Restaurar respaldos viejos:** un `.chbk` de antes de C trae la base sin `note_items`. Al restaurar, el servidor arranca y corre las migraciones (`runMigrations` en `server/src/index.ts`), así que debería funcionar. **Pruébalo**: agrega una prueba que restaure una base con el esquema de B y revise que quedó con un aparato `A` por nota.

**Dos PCs con versiones distintas:** C es el primer cambio de base desde que hay dos PCs. Si la principal se actualiza y el Mostrador no (o al revés), las pantallas se rompen. Agrega `version` y `schema` a `/api/health` y al enlace. La secundaria debe mostrar una pantalla clara: "Esta PC tiene otra versión del programa que la principal. Actualiza las dos." Esto también sirve para D (actualizaciones automáticas).

### 7.3 Nueva nota con varios aparatos

- En [NoteForm.tsx](../src/renderer/src/pages/NoteForm.tsx), la sección del aparato (tipo, marca, falla, "Más datos") pasa a ser una **tarjeta por aparato**. Abajo va el botón **"+ Agregar otro aparato"**: grande, visible, no escondido.
- Con un solo aparato la pantalla se ve **igual que hoy** (no estorbar al caso común). Con 2 o más, cada tarjeta lleva su letra (A, B…) y un botón "Quitar".
- `MissingFields` dice qué falta por aparato ("Aparato B: falta la falla"). Se guarda con F9 (o Ctrl+Enter).
- **Pantalla "Nota guardada":** ID grande, la lista de aparatos y **"Imprimir etiqueta"** como botón principal (rojo, lg). Con varios aparatos imprime **una etiqueta por aparato** de un jalón; deja elegir copias. Después vienen "Nueva nota", "Ver nota" e "Ir a la lista".
- Revisa que las sugerencias (marcas y fallas más usadas por tipo) y los sinónimos funcionen igual en cada tarjeta.

### 7.4 Etiqueta DYMO del equipo

- Reutiliza el mecanismo de [recovery-label.ts](../src/main/recovery-label.ts): ventana oculta, HTML de 3.5" × 1.125", `pageSize` en micras, `margins: none`. Ya se probó que sale bien en PDF. **La DYMO real no se ha probado** (Revisión 2 pendiente).
- **Diseño:**
  - "ELECTRÓNICA CHENTEL" en letra chica arriba.
  - **ID enorme** a la izquierda (`ID-1012-A`; lo más visible).
  - **Teléfono** grande y agrupado (`000 000 1003`) como segundo dato más visible.
  - Nombre del cliente, aparato + marca, falla cortada a 1–2 renglones y fecha de entrada.
  - Solo negro, sin fondos (térmica directa). Que se lea a un brazo de distancia.
  - Haz el PDF y míralo antes de dar por buena la etiqueta (como se hizo con la de recuperación).
- **Impresora por PC:** no siempre se quiere el diálogo del sistema (es un paso más en el mostrador).
  - En Configuración, tarjeta **"Impresora de etiquetas"**: lista de `webContents.getPrintersAsync()`, elegir la DYMO, botón "Imprimir prueba".
  - Se guarda en `config.json` **de cada PC** (cada PC tiene su propia impresora, y no se sabe todavía en cuál PC va a estar la DYMO).
  - Con impresora elegida: `print({ silent: true, deviceName })`. Sin elegir: diálogo del sistema. Si falla, mensaje exacto ("La DYMO no responde: revisa que esté prendida y conectada").
- IPC nuevo, por ejemplo `chentel:print-device-labels(noteId, itemIds, copies)`. Main pide los datos al servidor por el mismo `target` (funciona igual en la principal y en el Mostrador). Que el HTML **no** acepte texto sin escapar (nombres con `<`).
- **"Guardar como PDF"** también, para probar sin la DYMO.

### 7.5 Lista de notas (pestañas + renglones)

- Pestañas grandes con conteo: **En taller · Listos para entregar · Entregados · Todas**. Usa `GET /service-notes/counts`, que ya existe; ajústalo al estado calculado. Recuerda en esta PC la última pestaña usada.
- **Renglones**, no tabla ancha:
  - ID (con `-A/-B` si aplica) y cliente con teléfono;
  - aparato + marca · falla (con varios aparatos: "2 aparatos: Celular Apple, Laptop HP");
  - **días en el taller** (resaltar los de muchos días; por ejemplo, más de 15 en ámbar y más de 30 en rojo; pregúntale los números);
  - estado con color + ícono + palabra.
- **Buscador** arriba: nombre, teléfono, ID o aparato (el servidor ya busca por `searchText`).
- **"Cargar 50 más"** abajo (paginación por cursor `date,id` en `listNotes`, que hoy usa `take` hasta 300). Las recargas en vivo no deben perder lo ya cargado ni la posición (trampa 10).
- **Quitar el clic derecho** (`Notes.tsx:353`): todo lo que hoy está ahí va al detalle o a un botón visible.
- Clic en el renglón abre el detalle. Enter en el buscador con un solo resultado también.

### 7.6 Detalle de nota

- Arriba: ID grande, cliente (con enlace a su ficha) y teléfono, fecha y quién recibió.
- **Una tarjeta por aparato:** letra, aparato, marca, modelo, serie, falla, notas, **barra de avance** (Recibido → Listo → Entregado), técnico que reparó, trabajo realizado, costo estimado y final.
- **Botón grande de siguiente paso, por aparato:**
  - en taller → **"Marcar como listo"**: pide trabajo realizado, costo final y quién reparó (chips de técnicos); luego ofrece avisar por WhatsApp;
  - listo → **"Entregar"**;
  - además "No tiene arreglo".

  En el menú **"Más"**: editar, reimprimir etiqueta, garantía, cancelar, mandar a la Papelera. Todo con texto, nada escondido.

- **Entregar varios:** si hay 2 o más listos, un diálogo con casillas (todos marcados) para entregar uno o varios a la vez. Un solo WhatsApp de entregado.
- **Avisar:** un solo WhatsApp para los aparatos listos que no se han avisado.
- ~~**"+ Agregar otro aparato"** en el detalle~~: se quitó por decisión del usuario (ver 2.3).
- **Historial de WhatsApp** de la nota (`whatsappMessages` ya viene en `getNote`): enviado / pendiente / falló, con **"Reintentar"** en los que fallaron. La cola (`services/message-queue.ts`) ya reintenta sola y marca `failed` al pasar `MAX_ATTEMPTS`. Falta una ruta para reintentar a mano y mostrarlo en pantalla.
- **Mensajes honestos (bug que sigue):** al entregar, `NoteDetail.tsx` (~línea 175) dice "Mensaje de WhatsApp enviado" siempre que la casilla estaba marcada, aunque solo se haya puesto en la cola. Debe decir "Aviso en camino" y el historial mostrar el resultado real.
- El modo edición no debe perder lo escrito si llega un cambio en vivo de la otra PC (hoy `NoteDetail` no recarga mientras `editMode`; mantenlo).

### 7.7 Clientes

- Pasar `controllers/clients.ts` a zod; ya lo usa en buena parte, termina de revisar.
- Lista con buscador grande y renglones (nombre, teléfono, cuántas notas, última visita). **Quitar el clic derecho** (`Clients.tsx:201`).
- **Ficha del cliente:** datos editables (nombre, teléfono, país, correo, dirección, notas), sus notas con estado (clic → detalle) y "Nueva nota para este cliente" (abre NoteForm con el cliente ya elegido).
- Cambiar el teléfono de un cliente: validar que no choque con otro (el teléfono es único) y decirlo claro.

### 7.8 Productos ("Mis productos": equipos que compran, arreglan y venden)

- Pasar `products.controller.ts` a zod (hoy lee `req.body` a mano, con `Number(...)` sueltos).
- **Arreglar "Editar revive un producto"** (auditoría del 19 dic):
  - Al abrir Editar, `openEdit` en `Products.tsx` siempre pone el estado en "En venta" (`status: 'for_sale'`), aunque esté vendido o mandado a partes.
  - Además, al guardar (`Math.max(1, Number(form.quantity) || 1)`, ~línea 195) convierte la cantidad 0 en 1.
  - Luego el servidor (`updateProductHandler`, "Si sube la cantidad, regresa unidades desde partes a stock") saca una parte del inventario.

  O sea, corregir un error de dedo en la descripción descuadra el inventario. **Arreglo:**
  - el formulario de edición manda solo lo que cambió y respeta estado y cantidad reales;
  - los cambios de cantidad o estado van por acciones explícitas ("Vender", "Mandar a partes", "Regresar de partes");
  - una **prueba vitest** que edite la descripción de un producto vendido y revise que no cambian ni cantidad, ni estado, ni partes.

- **Pantalla:** pestañas por estado (En proceso · En venta · Vendidos · A partes), renglones con descripción, costo total (compra + partes), precio de venta y ganancia, y acciones con botón visible. Hoy la tabla tiene 8+ columnas con scroll de lado y se edita con **doble clic** (`Products.tsx:501`): quitarlo.
- "Vender": diálogo con precio, cantidad y fecha (usa `ProductSale`). Muestra la ganancia.
- Revisa `services/products.service.ts` y `parts.service.ts` (mandar a partes / regresar) con pruebas.

### 7.9 Partes

- Pasar `parts.controller.ts` a zod.
- **Agrupar** las partes iguales (la auditoría lo pedía): por nombre, con cantidad total y de dónde salieron (compradas o de qué producto).
- Quitar el **doble clic** (`Partes.tsx:250`): botones visibles. Pestañas o filtro Disponibles / Agotadas.
- No ligar partes a reparaciones todavía (decisión del usuario: después de C).

### 7.10 Pruebas y Revisión 4

- **vitest:** migración de datos viejos (una nota → aparato `A`), estado calculado de la nota en todos los casos, entregar uno de dos, garantía por aparato, búsqueda `1012-B`, restaurar un respaldo con el esquema de B, el bug de productos, zod en clientes/productos/partes (errores en español).
- **e2e** (agregar en `scripts/e2e/flujos/`):
  - nota con 2 aparatos → etiquetas en PDF (2 páginas) → marcar A listo → entregar solo A → la nota sigue en "En taller" → entregar B → pasa a "Entregados";
  - lista: pestañas, conteos, "Cargar más" y buscador;
  - productos: editar uno vendido no lo revive;
  - las pruebas viejas (`a1-papelera`, `dos-pcs`, `respaldo-restaurar`, `a2-asistente-principal`) deben seguir pasando: actualízalas a la forma nueva de crear notas.
- Revisa las capturas tú mismo antes de entregar (como en A2/B).
- **Revisión 4 con el usuario:** recorrer las pantallas nuevas en la Mac, imprimir una etiqueta en la DYMO real e intentar una nota con 2 aparatos de punta a punta.

## 8. Lo que sigue (empieza aquí)

Estado al 24 dic 2026 (sesión 9): lo de la sección 2.12 sale en la **1.0.8**, a pedido del usuario. Falta que diga si cambia alguna tecla. Sigue pendiente lo de la sesión 8 (abajo).

Estado al 23 dic 2026 (sesión 8): lo de la sección 2.11 sale en la **1.0.7**. Falta confirmar con el usuario que la PC con Windows se actualiza sola, y cómo salen las etiquetas en la DYMO.

Estado al 23 dic 2026 (sesión 7): lo de la sección 2.10 sale en la **1.0.6**, que es la primera que una PC con la 1.0.5 debe encontrar e instalar sola. Falta confirmarlo con el usuario.

Estado al 23 dic 2026 (sesiones 5 y 6): lo de las secciones 2.8 y 2.9 sale en la **1.0.5**. La PC con Windows la necesita instalada **a mano, una vez** (ver 2.8). Falta confirmar con el usuario: que quedó instalada, las etiquetas en la DYMO, el diseño en Windows y, con la versión que siga, la primera actualización sola.

Estado al 22 dic 2026 (sesión 3): lo de la sección 2.5 sale como **v1.0.1** (la primera actualización automática, etiquetada desde `windows/fase-d`; `main` todavía no se junta). Falta elegir qué sigue de la auditoría ([docs/auditoria-uso.md](auditoria-uso.md)).

Estado anterior (sesión 2): A1, A2, B y C están en `main` y en GitHub. D1, D2 y D3 están hechas en `windows/fase-d` (sección 2.4). Falta lo que solo puede hacer el usuario: las revisiones a mano (R4, R3, R2) y la prueba en Windows real (D4).

**Orden de trabajo:**

1. ~~Juntar ramas y subir~~ (hecho, 8.2) · ~~Preguntas de D~~ (hecho, sección 3) · ~~D1–D3~~ (hecho, 2.4).
2. **Revisiones 4, 3 y 2 con el usuario** (8.1), en ese orden (lo eligió él). Lo de imprimir en la DYMO pasa a D4.
3. **D4 en la PC con Windows 11** (8.4): instalar el _artifact_ de Actions, todo lo de la lista, y la primera actualización real (publicar una versión de prueba, preguntando: el Release es público).
4. Juntar `windows/fase-d` en `main` cuando D4 pase (o antes, si el usuario quiere sacar la primera versión).
5. Después: funciones de negocio por preguntar (8.5).

**Reglas que siguen valiendo** (sección 1): todo en español; preguntar seguido; **nunca push sin que lo pida**; **pregunta antes de cada commit** (el permiso de "commits sin preguntar" fue solo para la rama de C); nunca WhatsApp reales en pruebas; nunca subir `.env`, `.dev-data/`, `dist/`.

### 8.1 Revisiones con el usuario (2, 3 y 4)

Se acumularon tres revisiones. Hazlas en una sola sesión con el usuario, en la Mac, con `npm run dev` (datos de prueba: `npm run db:seed`; PIN `1234`; código de recuperación `CHENT-AAAAA-BBBBB-CCCCC`). Pregúntale primero **si tiene la DYMO conectada a la Mac**: si la DYMO solo está en el taller (Windows), lo de imprimir se pasa a la prueba en Windows de D (8.4, D4) y lo demás se revisa en la Mac.

Anota lo que pida cambiar; cada corrección va con su prueba (vitest o e2e) y su commit (preguntando).

**Ojo con WhatsApp en la revisión:** `.dev-data/` tiene una sesión de WhatsApp vinculada (se vinculó de nuevo el 22 dic, ya con Baileys 7.3.0; se vincula con el aviso del **encabezado**, no en Configuración). Los clientes del seed tienen teléfonos imposibles (`000…`), pero si el usuario crea un cliente con un número real, el aviso **sí se manda**. El usuario autorizó usar **su propio número** en las pruebas a mano (está en la memoria local del asistente; **nunca lo escribas en el repo**, que es público).

**Avance del 22 dic (sesión 2):** el usuario eligió el orden R4 → R3 → R2. La DYMO está en el taller: **lo de imprimir (R2 y R4) se pasa a D4**. En `.dev-data` el PIN ya no es `1234` (lo cambió el usuario; él lo sabe). Con Baileys 7.3.0 se volvieron a correr todas las e2e y pasan (`dos-pcs` y `respaldo-restaurar` con `E2E_DB`, trampa 14).

**Revisión 2 — dos PCs y etiqueta de recuperación (A2):**

- [ ] Imprimir la **etiqueta de recuperación** en la DYMO. El código solo se ve cuando se crea (se guarda cifrado), así que se imprime en el **asistente de una instalación nueva** (carpeta de datos vacía: `d=$(mktemp -d) && CHENTEL_DATA_DIR=$d npm run dev`) o con **"Etiqueta nueva"** en la tarjeta de Respaldos (ojo: cambia el código; en `.dev-data` da igual). Usa el diálogo del sistema a propósito, porque es un secreto. Revisar tamaño 3.5" × 1.125", que el código se lea bien y que no se corte.
- [ ] Ver las dos instancias en la Mac (`npx electron-vite build && node scripts/e2e/dos-pcs.mjs` deja capturas; o abrir dos a mano con `USER_DATA`/`DATA_DIR`/`CDP_PORT` distintos): enlazar con código, nota en vivo, apagar la principal (aviso "Sin conexión"), reconexión sola.

**Revisión 3 — respaldos (B):** seguir a mano lo que hace `scripts/e2e/respaldo-restaurar.mjs`:

- [ ] Activar respaldos (contraseña ≥ 8) y **guardar la etiqueta impresa**.
- [ ] "Respaldar ahora" y ver el archivo en `Documentos/Respaldos Chentel`.
- [ ] Hacer un cambio, **restaurar** el respaldo y ver que regresó lo anterior.
- [ ] "Recuperar en una PC nueva" (asistente, opción Recuperar) con la etiqueta impresa: en la Mac se simula con una carpeta vacía (`d=$(mktemp -d) && CHENTEL_DATA_DIR=$d npm run dev`) y el archivo de respaldo.

**Revisión 4 — pantallas nuevas (C):**

- [ ] **Nueva nota con 2 aparatos** de punta a punta: guardar → imprimir etiquetas (o PDF) → marcar A listo con costo → "Avisar que está listo" (ver el texto en Mensajes de la nota) → entregar solo A → la nota sigue "En taller" → B listo → **"Entregar todo"** / entregar B → pasa a "Entregados".
- [ ] **Etiqueta del aparato en la DYMO:** Configuración → "Impresora de etiquetas" → elegir la DYMO → "Imprimir prueba"; luego desde una nota. Revisar que el ID sea lo más grande, después el teléfono, y que nada se corte.
- [ ] Lista de notas: pestañas, conteos, buscar `1012-B`, "Cargar más", días en el taller (más de 15: negritas + reloj, sin color).
- [ ] Detalle: ya **no** existe "Agregar otro aparato" (decisión del usuario); "No tiene arreglo"; garantía de un aparato entregado; el costo no se vuelve a pedir al entregar.
- [ ] Clientes y ficha del cliente; "Nueva nota para este cliente".
- [ ] Mis productos (pestañas, Vender con fecha y ganancia, Mandar a partes, Regresar de partes, Editar no revive) y Partes (agrupadas, "Usé 1", "Compré más", Agotadas).
- [ ] Configuración → Mensajes: los tres textos con el ejemplo de dos aparatos.

### 8.2 Juntar ramas y subir a GitHub

- `rediseno/fase-c` contiene todo. Propuesta para el usuario: **fast-forward de `main` a `rediseno/fase-c`** (la rama local se llama `master` y apunta a lo mismo que `origin/main`; crear `main` local o renombrar `master` → `main`, preguntando). Las ramas viejas (`cimientos/fase-a`, `rediseno/fase-1`, `rediseno/fase-c`) se pueden borrar después, preguntando.
- **Antes del primer push (el repo es PÚBLICO):**
  - `git ls-files | grep -E "dev-data|\.env|wa-auth|\.db$|dist/"` → solo debe salir `.env.example`.
  - `git log --all --oneline -- .env server/.env .dev-data` → vacío (ya se revisó el 22 dic: limpio).
  - Revisar que los documentos no tengan datos personales reales (teléfonos de prueba son `000…`).
- **Push solo si el usuario lo pide.** Es necesario para D (GitHub Actions y Releases), así que la pregunta es inevitable: explícale que el código queda público (ya lo es lo de `origin/main`).

### 8.3 Preguntas para el usuario antes de D

Hazlas con opciones (y una recomendación) antes de escribir código de D:

1. **¿Tiene una PC con Windows para probar?** ¿Cuándo? ¿Las dos del taller (Taller y Mostrador) o solo una? ¿Qué Windows (10/11)? ¿El usuario de Windows tiene acentos en el nombre (p. ej. "José")? ¿Es administrador?
2. **Instalación por máquina o por usuario** (recomendado: **por máquina**):
   - Por máquina: pide permiso de administrador una vez al instalar (y en cada actualización), queda en `Program Files` y la **regla del firewall sí se crea** (hoy `netsh` falla sin avisar en la instalación por usuario).
   - Por usuario: no pide administrador, pero Windows muestra su propio aviso del firewall la primera vez y, si el usuario no es administrador, la otra PC no podrá conectarse.
   - Ojo: los datos siguen en el `AppData` de cada usuario de Windows; si en el taller entran con usuarios distintos, cada uno vería otra base. Preguntar si usan un solo usuario de Windows.
3. **Firma del instalador.** Sin certificado, Windows muestra "Windows protegió su PC / editor desconocido" (se instala con "Más información → Ejecutar de todas formas") y algunos antivirus desconfían. Opciones: (a) sin firma por ahora (gratis; recomendado para empezar si el usuario está de acuerdo), (b) certificado de firma de código (costo anual; investigar precios y requisitos al momento, no inventar cifras), (c) servicios de firma en la nube (investigar disponibilidad para México). Decide el usuario.
4. **Actualizaciones:** ¿automáticas desde GitHub Releases (recomendado) o instalando a mano? ¿Se instalan al cerrar la app o con un botón "Reiniciar y actualizar"? (Nunca reiniciar sola a media atención.)
5. **¿Quién publica una versión?** Propuesta: el usuario dice "saca la versión", se sube el número en `package.json`, se crea una etiqueta `v1.1.0`, GitHub Actions arma el instalador y deja un _release_ en borrador; el usuario lo revisa y lo publica.
6. **Mac:** ¿se necesita instalador de Mac o solo Windows? (Hoy se desarrolla en Mac; recomendado: solo Windows en Actions.)

Guarda las respuestas en la memoria del proyecto y en la sección 3 de este archivo.

### 8.4 Fase D (Windows): plan detallado

Rama nueva (p. ej. `windows/fase-d`) desde `main` ya juntado. Sub-fases con revisión del usuario al final de cada una.

**D1 — Instalador de Windows en GitHub Actions**

- `.github/workflows/windows.yml`: `runs-on: windows-latest`, Node de la misma versión mayor que se usa aquí, `npm ci`, `npm test`, `npm run typecheck`, `npm run build:win`, subir `dist/*.exe` como _artifact_. Disparo: manual (`workflow_dispatch`) y al empujar etiquetas `v*`.
- `postinstall` corre `electron-builder install-app-deps && prisma generate`: en el runner de Windows eso compila/baja lo nativo de Windows. Revisa que `npm ci` no necesite `.env` (Prisma generate no lo necesita; `migrate`/`seed` sí, y no se usan en CI).
- **Solo el motor de Prisma de cada sistema** (hoy van ~20 MB de más): en `electron-builder.yml`, filtros por plataforma, p. ej. en `win.files`: `'!node_modules/.prisma/client/libquery_engine-darwin*'`, y en `mac.files`: `'!node_modules/.prisma/client/query_engine-windows*'`. Comprobar con la app empacada (`empacada.mjs` en Mac; en Windows, abrir el instalador real).
- Decisión de 8.3 sobre **por máquina**: `nsis.perMachine: true` (y revisar `build/installer.nsh`: la regla de firewall usa `$INSTDIR\chentel.exe`, `profile=private`).
- Si hay certificado: configurar la firma con secretos del repo (nunca en el código).
- Prueba: el _artifact_ se baja y se instala en la PC de Windows (D4).

**D2 — Actualizaciones automáticas (las dos PCs)**

- `electron-updater` (va en `dependencies`, porque lo usa main). En `electron-builder.yml`: `publish: { provider: github, owner: berdiiieee, repo: electronica-chentel }` (repo público: bajar no necesita token; publicar desde Actions usa `GITHUB_TOKEN`).
- Workflow de _release_: con la etiqueta `v*`, `electron-builder --win --publish always` deja un release **en borrador** con `latest.yml` y el `.exe`.
- En main (`src/main/updater.ts`): revisar al abrir y cada pocas horas; bajar en segundo plano; avisar en la interfaz ("Hay una versión nueva: se instala al cerrar" + botón "Reiniciar y actualizar"). Nunca reiniciar solo. Registrar en el log.
- **Dos PCs y versiones** (ya existe la pantalla "Las dos PCs tienen versiones distintas", `SystemGate.tsx`, y la comparación en `targets/remote.ts`):
  - Si la secundaria quedó **atrás**: en esa pantalla, botón **"Actualizar esta PC"** que use el actualizador.
  - Si la secundaria quedó **adelante**: el texto debe decir "Actualiza la PC Taller".
  - La principal migra la base al abrir (con copia `antes-de-<migración>.db`); las migraciones solo van hacia adelante: una versión vieja no debe abrir una base nueva (revisar que el migrador lo impida con un mensaje claro y probarlo).
- Pruebas: vitest de la lógica de "quién va adelante"; e2e con `CHENTEL_E2E_FAKE_VERSION` (ya existe) para los dos sentidos; prueba real publicando una versión de prueba (preguntar antes: un release en un repo público es visible).

**D3 — Detalles de Windows**

- **Red "Pública"**: la regla del firewall solo aplica a redes privadas. En la principal, detectar el perfil de red (p. ej. `Get-NetConnectionProfile` por PowerShell desde main) y, si es Pública, mostrar en Configuración → PCs enlazadas cómo cambiarla a Privada (texto simple, con pasos de Windows 10/11).
- **Usuarios con acentos**: probar la base, el motor de Prisma, los respaldos y los logs con una ruta de datos con acentos (`CHENTEL_DATA_DIR="C:\Datos\José"` o un usuario de Windows "José").
- **Impresión DYMO en Windows**: `print({ silent, deviceName })` con el nombre exacto que da Windows; tamaño de página en micras (3.5" × 1.125"); probar con y sin impresora elegida.
- **WhatsApp en Windows** (Baileys): vincular con QR, mandar un mensaje **a un número del usuario, preguntando antes** (nunca a clientes reales en pruebas).
- **Respaldos**: carpeta `Documentos\Respaldos Chentel` (con OneDrive, "Documentos" puede estar sincronizada: preguntar si eso le parece bien o si cambia la carpeta).
- `safeStorage` en Windows usa DPAPI (ligado al usuario de Windows): si se reinstala Windows o cambia de usuario, la llave guardada se pierde y la tarjeta de Respaldos pide la contraseña o la etiqueta (ya implementado en B). Probarlo.

**D4 — Prueba en Windows real con el usuario (Revisión 5)**

- Instalar en la PC Taller → asistente como principal → folio inicial real → respaldos activados con etiqueta impresa en la DYMO.
- Instalar en la PC Mostrador → enlazar por código (si la búsqueda automática no la encuentra, usar "O escribe la dirección de la PC principal").
- Nota real con 2 aparatos desde Mostrador → aparece en Taller → etiquetas en la DYMO → listo → WhatsApp (a un número del usuario) → entregar.
- Apagar Taller → Mostrador avisa y espera → prender → se reconecta. Copia diaria en Mostrador.
- Restaurar un respaldo en Taller. Desinstalar y reinstalar (los datos deben quedarse en `AppData`; la regla del firewall se recrea).
- Actualizar de una versión a la siguiente en las dos PCs (D2).
- Revisar puertos abiertos (`netstat -ano | findstr 4780`) y que sin llave el canal de red responda 401.
- **Solo hay una PC con Windows** (decisión del usuario): Taller en Windows y, para la red, la Mac como Mostrador (`npm run dev` con otra carpeta de datos) o dejarlo para cuando haya segunda PC. Instalación para toda la PC: Windows pide administrador (el usuario lo es).
- **Red "Pública":** si la red de la PC está como Pública, debe salir el aviso en Configuración → PCs enlazadas; cambiarla a Privada y "revisar de nuevo". Revisar que `netsh` creó la regla "Electronica Chentel" (`netsh advfirewall firewall show rule name="Electronica Chentel"`).
- **DYMO en Windows:** elegir la DYMO en "Impresora de etiquetas" y probar Forma 1, 2 y 3 con "Imprimir prueba" (2.4). Anotar cuál sale bien y, si es la 2 o la 3, pensar en dejarla por defecto. Si ninguna, revisar `[etiqueta]` en `main.log`.
- **Traer el programa anterior:** en Taller, con el programa viejo cerrado, Configuración → "Traer datos del programa anterior" → elegir `Servicio.accdb` → revisar el resumen (la siguiente nota debe ser la que sigue al último folio del programa viejo) → traer. Revisar unas notas a mano (nombres, teléfonos, estados, entregadas con garantía) y que la siguiente nota nueva sea la que dijo el resumen.
- **Primera actualización real:** subir a 1.0.1, etiqueta `v1.0.1` (ver `docs/publicar-version.md`), publicar el borrador y ver que la PC la baje, avise y se instale con "Reiniciar y actualizar" (y al cerrar). Hasta la 1.0.4 no podía pasar (ver 2.8): la 1.0.5 se instala a mano y la prueba de verdad es la que siga. Revisar `AppData\Roaming\Electronica Chentel\logs\main.log` (`[update]`).

### 8.5 Después de D: funciones de negocio por preguntar

No empezar sin preguntar al usuario qué quiere y cómo: anticipos, fotos al recibir, equipos no recogidos (aviso después de N días), corte del día, ligar partes a reparaciones (decidido: después de C), y si quiere un WhatsApp de "entregado" distinto para garantías.
