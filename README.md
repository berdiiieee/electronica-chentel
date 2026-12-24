# Electrónica Chentel: app de mostrador

App de escritorio para **Electrónica Chentel**, un taller de reparación de electrónica en Durango. Con ella el taller registra cada equipo que recibe, lleva su seguimiento hasta la entrega y le avisa al cliente por WhatsApp desde el número del negocio.

## Qué hace

- **Notas de servicio.** Cada equipo recibe un folio con el tipo de equipo, la marca, el modelo, el número de serie, la falla, el costo estimado y el final, el trabajo realizado y su estado.
- **Garantías y reingresos.** Una nota puede abrir una garantía con fechas de inicio y fin. Un reingreso queda ligado a su nota original.
- **Clientes.** Directorio con historial de servicios. El teléfono no se repite: si ya es de alguien, la app avisa de quién y la nota queda en su ficha.
- **Avisos por WhatsApp.** La app se vincula una vez con un código QR y después envía mensajes al cliente, por ejemplo cuando su equipo está listo. Los textos se editan en Configuración. Si no hay conexión, el mensaje queda pendiente y se reintenta solo. Cada mensaje queda registrado en la nota.
- **Mis productos.** Equipos que el taller compra para reparar y revender: precio de compra, precio esperado y mínimo, precio de venta y costo de las piezas usadas.
- **Partes.** Inventario de refacciones.
- **Catálogo inteligente.** Tipos de equipo con sinónimos, marcas y fallas frecuentes para capturar más rápido. Lo que no sirve se quita de la lista con clic derecho.
- **Atajos de teclado.** Cada tecla sale junto a lo que hace, y F1 enseña la lista completa.
- **Papelera.** Lo que se borra (notas, clientes, productos, partes) se puede recuperar desde Configuración, y queda anotado quién lo borró.

## Stack

| Capa | Tecnología |
|---|---|
| Escritorio | Electron, electron-vite, electron-builder |
| Interfaz | React, TypeScript, React Router, Tailwind CSS, componentes Radix (estilo shadcn/ui), lucide-react |
| Servidor interno | Node.js, Express, zod. Corre en un proceso aparte que abre la propia app |
| Datos | SQLite con Prisma. La base es un archivo local; no hay que instalar nada aparte |
| WhatsApp | Baileys, con vinculación por código QR |

```
src/main          Proceso principal de Electron: arranca el servidor interno y le pasa las peticiones
src/preload       Puente seguro entre Electron y la interfaz (window.chentel)
src/renderer      Interfaz en React (Notas, Clientes, Mis productos, Partes, Configuración)
server/src        Servidor interno: rutas, servicios, migrador y cola de WhatsApp
server/prisma     Esquema, migraciones y datos de prueba
server/test       Pruebas automáticas (vitest)
```

La interfaz no se conecta a la red: cada petición pasa por el proceso principal, que la manda al servidor interno con una llave que cambia en cada arranque. El servidor solo escucha en `127.0.0.1`.

## Cómo correrlo

Requisitos: Node.js 24 (la misma versión que trae Electron; las pruebas usan `node:sqlite`).

```bash
npm install
cp .env.example .env     # solo para los comandos de Prisma en desarrollo
npm run db:migrate       # crea .dev-data/chentel.db
npm run db:seed          # datos de prueba (borra lo que haya en .dev-data)
npm run dev              # abre la app; escanea el QR de WhatsApp una vez
```

| Comando | Qué hace |
|---|---|
| `npm run dev` | Abre la app en modo desarrollo |
| `npm test` | Corre las pruebas automáticas |
| `npm run typecheck` | Revisa los tipos |
| `npm run db:migrate` | Crea una migración nueva después de cambiar `schema.prisma` |
| `npm run db:seed` | Llena `.dev-data` con datos de prueba |
| `npm run build:win` / `build:mac` | Genera el instalador |
| `npm run build:unpack` | Genera la app sin instalador, para probarla |

### Dónde quedan los datos

- **En desarrollo:** `.dev-data/` dentro del proyecto. Ahí están la base (`chentel.db`), la sesión de WhatsApp (`wa-auth/`) y los registros (`logs/`). No se sube al repositorio.
- **En la app instalada:** en la carpeta de datos del usuario. En Windows es `%APPDATA%\Electronica Chentel\`, en macOS `~/Library/Application Support/Electronica Chentel/`. La base se crea y se actualiza sola al abrir. Antes de aplicar una actualización de la base se guarda una copia en `data/antes-de-actualizar/`.

## Contexto

Lo hice para el taller donde aprendí el oficio, y reemplazó una primera versión de escritorio en Java. Lo diseñé a partir del trabajo diario del mostrador: recibir, diagnosticar, cotizar, avisar y entregar.
