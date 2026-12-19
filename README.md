# Electrónica Chentel: app de mostrador

App de escritorio para **Electrónica Chentel**, un taller de reparación de electrónica en Durango. Con ella el taller registra cada equipo que recibe, lleva su seguimiento hasta la entrega y le avisa al cliente por WhatsApp desde el número del negocio.

## Qué hace

- **Notas de servicio.** Cada equipo recibe un folio con el tipo de equipo, la marca, el modelo, el número de serie, la falla, el costo estimado y el final, el trabajo realizado y su estado.
- **Garantías y reingresos.** Una nota puede abrir una garantía con fechas de inicio y fin. Un reingreso queda ligado a su nota original.
- **Clientes.** Directorio con historial de servicios. Se puede recibir a un cliente sin registrarlo.
- **Avisos por WhatsApp.** La app se vincula una vez con un código QR y después envía mensajes al cliente, por ejemplo cuando su equipo está listo. Cada mensaje queda registrado en la nota.
- **Mis productos.** Equipos que el taller compra para reparar y revender: precio de compra, precio esperado y mínimo, precio de venta y costo de las piezas usadas.
- **Partes.** Inventario de refacciones.
- **Catálogo inteligente.** Tipos de equipo con sinónimos, marcas y fallas frecuentes para capturar más rápido.

## Stack

| Capa | Tecnología |
|---|---|
| Escritorio | Electron, electron-vite, electron-builder |
| Interfaz | React, TypeScript, React Router, Tailwind CSS, componentes Radix (estilo shadcn/ui), lucide-react |
| Servidor local | Node.js, Express, TypeScript |
| Datos | PostgreSQL con Prisma (migraciones y datos iniciales) |
| WhatsApp | Baileys, con vinculación por código QR |

```
src/main        Proceso principal de Electron
src/preload     Puente seguro entre Electron y la interfaz
src/renderer    Interfaz en React (páginas: Notas, Clientes, Mis productos, Partes)
server/         API local en Express + Prisma + Baileys
server/prisma   Esquema, migraciones y datos iniciales
```

## Cómo correrlo

Requisitos: Node.js LTS y PostgreSQL.

```bash
npm install
cp server/.env.example server/.env      # escribe aquí tu DATABASE_URL
createdb chentel
cd server && npx prisma migrate deploy && npx prisma db seed && cd ..
npm run dev                              # abre Electron y el servidor local; escanea el QR de WhatsApp una vez
```

- `start-pg.sh` (macOS) y `start-pg.bat` (Windows) arrancan PostgreSQL si no está corriendo. Ajusta las rutas a tu instalación.
- `npm run build:win`, `npm run build:mac` y `npm run build:linux` generan el instalador.
- La sesión de WhatsApp se guarda en `server/.wa-auth`. No se sube al repositorio y se vincula a cada computadora.

## Contexto

Lo hice para el taller donde aprendí el oficio, y reemplazó una primera versión de escritorio en Java. Lo diseñé a partir del trabajo diario del mostrador: recibir, diagnosticar, cotizar, avisar y entregar.
