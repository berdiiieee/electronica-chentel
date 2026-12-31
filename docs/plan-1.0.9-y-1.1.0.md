# Plan de Chentel 1.0.9 y 1.1.0

> **Avance (31 dic 2026).** Etapas A, B y C terminadas y probadas: salen en la 1.0.9. Falta
> que el usuario pruebe en Windows los números que decían "no tiene WhatsApp". Etapa D (1.1.0)
> programada y probada; falta que el usuario apruebe los colores y la revise. Siguen E y F.
>
> En pantalla, el estado de "El cliente no quiso" se llama **"No quiso reparar"**: el nombre largo no cabía en la tabla.

## Contexto

La auditoría de la 1.0.8 (`docs/auditoria-ux-1.0.8.md`, 27 puntos) mostró que el camino normal funciona, pero no se puede corregir un error y al cliente le puede llegar un dato equivocado. Después el usuario pidió cuatro cosas más:

- **N1.** Mandar el WhatsApp a mano. Le ha fallado varias veces con otras ladas y con números que sí tienen WhatsApp.
- **N2.** Estadísticas del taller, no de los productos, y sin "Entró menos lo que se compró".
- **N3.** Una notificación de pendientes por día, semana o mes, y un calendario para ver semanas anteriores donde aplique.
- **N4.** Colores más marcados en la tabla, sin estorbar para leer.

**Meta:** que todo error se pueda corregir, que al cliente nunca le llegue un dato falso y que el mostrador siga siendo rápido para los técnicos mayores.

**Primer paso al aprobar:** copiar este plan a `docs/plan-1.0.9-y-1.1.0.md` (sin commit) y guardar las decisiones en la memoria. Se trabaja en `windows/fase-d`. Se pregunta antes de cada commit y de publicar.

## Decisiones del usuario (no volver a preguntar)

| Tema                                      | Decisión                                                                                                        |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Regresar lo entregado o vendido           | Quien sea, sin PIN ni límite de días. Queda en el Historial                                                     |
| Devolución de una venta                   | Se resta en el día de la venta                                                                                  |
| "No tuvo arreglo" y "El cliente no quiso" | El aviso viene marcado y dice la revisión                                                                       |
| El cliente no quiso                       | Solo se cobra la revisión y se le regresa el equipo                                                             |
| "Cancelar la reparación"                  | Se queda solo para errores: "Cancelar (se hizo por error)"                                                      |
| Cliente sin teléfono                      | Se puede guardar la nota                                                                                        |
| Garantía                                  | 30 días de fábrica, ajustable en cada entrega. **Siempre vale la de la última entrega**, aunque sean menos días |
| WhatsApp a mano                           | WhatsApp Web en Edge                                                                                            |
| Pendientes                                | Solo una notificación, sin ventanas. Día, semana, mes y calendario                                              |
| Mis productos y Partes en Estadísticas    | Hasta abajo y cerradas                                                                                          |

## Lo que se encontró en el código

- **"No tiene WhatsApp" cuando sí tiene** (`server/src/services/whatsapp.service.ts`):
  1. Los números de México solo se buscan como `521…`, nunca como `52…`.
  2. Si WhatsApp no contesta la consulta, se toma como "no tiene", y `message-queue.ts` ya no lo reintenta.
  3. Un número de Estados Unidos sin la casilla "+1" se busca como si fuera de México.
  - Son causas probables: falta confirmarlas con los números que le fallaron.
- **"Reintentar" usa el número viejo.** `retryMessage` no toma el número nuevo si ya se cambió en la nota.
- **Las dos PCs siempre trabajan con la misma versión** (`lib/app-version.ts`). No hace falta que una versión vieja entienda los datos nuevos.
- **El anticipo y la entrega guardan la misma hora** (`depositUsedAt` = `deliveredAt`). Así se sabe con exactitud a qué entrega regresarlo.

---

## Versión 1.0.9: nada sale mal y todo se corrige

**Una sola migración**, `…_correcciones`. Todo se agrega vacío; ninguna nota cambia. El migrador ya guarda una copia antes.

- `clients.phone` acepta vacío. SQLite obliga a rehacer la tabla; se prueba con una base llena.
- `note_items`: `declined` (no quiso) y `notice_message_id` (su aviso).
- `service_notes`: `deposit_returned`.
- `whatsapp_messages`: `kind` (recibido, listo, sin arreglo, no quiso, recordatorio, entregado), `manual` y `dismissed_at`.

### Etapa A. WhatsApp y precios

**A1. Buscar bien el número (N1).** `checkNumber` contesta una de tres cosas:

- **Sí tiene:** en México busca `52…` y `521…` en la misma consulta y usa la dirección que devuelva WhatsApp.
- **No contestó:** "WhatsApp no contestó; se vuelve a intentar". Sigue en la cola.
- **No tiene:** solo si WhatsApp dice que no dos veces. Si en el otro país sí existe, **no manda nada solo** (podría ser otra persona): "Ese número sí tiene WhatsApp en Estados Unidos (+1)", con botón **"Cambiar a +1"**.

"Reintentar" usa el número actual de la nota.

**A2. Mandar a mano (N1).**

- Botón **"Mandar a mano"** en cada mensaje que no salió o sigue en camino, junto a "Reintentar".
- **"Mandar WhatsApp a mano…"** en el "Más" de la nota: se elige el mensaje (recibido, listo, recordatorio… o en blanco) y se puede corregir antes.
- Abre `web.whatsapp.com/send` en Edge, con número y texto puestos. Si no hay Edge, usa el navegador de la PC. Lo hace una función nueva en `src/main/api-bridge.ts` que solo acepta dígitos y texto.
- Mientras tanto la cola suelta ese mensaje, para que no llegue doble. Al volver pregunta **"¿Ya lo mandaste?"**: "Sí, ya lo mandé" / "Todavía no". Queda como "Enviado a mano".

**A3. Precio correcto en "listo" (1).** `itemVars` usa solo el costo final. Sin él, no salen COSTO, TOTAL ni RESTA. El "150" gris desaparece del campo; abajo dice "Revisión: $150.00". Aviso amarillo, sin bloquear: "Falta el costo final: el mensaje no dirá cuánto es". En garantía: "COSTO: Sin costo (garantía)".

**A4. Avisar lo que no tuvo arreglo (4).** Plantilla nueva, editable en Configuración → Mensajes:

> Revisamos tu equipo y no tuvo arreglo: / APARATO… / FALLA… / REVISIÓN: $150.00 / Puedes pasar por él. / Horario…

- Casilla marcada en "No tiene arreglo" y botón "Avisar" después.
- El recordatorio y el mensaje de devuelto también dicen que va sin reparar.

**A5. Decir la verdad del aviso (5).** La nota muestra "Se le avisó el…", "Aviso en camino", "Esperando a que se conecte WhatsApp" o **"No se le pudo avisar: motivo"**, con Reintentar, Mandar a mano y "Ya le avisé".

- En Notas: "2 avisos no salieron" → "Ver cuáles".
- Solo cuenta mensajes nuevos de notas abiertas. En los viejos se queda lo de hoy.

**A6. Diez segundos para arrepentirse.** Los avisos de listo, sin arreglo, no quiso y entregado esperan 10 s en la cola. "Deshacer" los cancela antes de salir.

**A7. Saber a quién se le avisa (19).** "Avisar por WhatsApp al 000 000 1001", con el número de la nota y no el de la ficha.

**A8. La rueda no cambia números (6).** `MoneyInput` y un `NumberInput` nuevo pasan a ser campos de texto que solo aceptan números ("1,500" vale 1500). Se cambian todos los `type="number"`.

**A9. No perder lo escrito en una ventana (7).** Se arregla una vez en `components/ui/dialog.tsx`:

- El clic afuera no cierra una ventana con campos.
- Esc y la × preguntan dentro de la ventana si ya se escribió: "¿Cerrar y perder lo escrito?" "Seguir escribiendo" / "Cerrar". "Cancelar" cierra sin preguntar.

### Etapa B. Corregir errores

**B1. Regresar una entrega (2).** `POST /service-notes/:id/undo-deliver`. "Deshacer" en el aviso, y después "Se entregó por error…" en Más.

- Vuelve a Listo, a sin arreglo o a En taller, según estaba.
- Se quita su garantía y deja de contar en Estadísticas. El precio se conserva para volver a entregar.
- El anticipo vuelve solo si se descontó en esa misma entrega y ya no queda otro aparato entregado en ella.
- Si ya entró por garantía, no deja: "Primero manda ID-1020 a la Papelera".
- Si el WhatsApp de entregado ya salió, lo dice antes de confirmar.

**B2. Regresar una venta (3).** "Deshacer" y **"Regresar a la venta…"** en Vendidos y en los lotes. Si hubo varias ventas, se elige cuál y cuántas unidades. Regresan a la existencia y el producto queda "En venta". Precio y fecha se toman de la venta que quede.

**B3. "El cliente no quiso" (8).** Botón junto a "No tiene arreglo", solo en lo que ya está en el taller. Por dentro es `unrepairable` + `declined`: así ya sirven entregar, recordatorios y revisión.

- Pregunta la revisión (viene puesta) y el aviso viene marcado: "Tu equipo te espera sin reparar, como quedamos".
- Si el anticipo es mayor: "Sobran $150: regrésaselos".
- En Estadísticas va aparte: "No quisieron la reparación".

**B4. Cancelar solo por error (8).** Si hay anticipo pregunta "¿Ya se le regresó?". Con "Sí", se resta ese día y la nota dice "Anticipo de $300: se le regresó el…".

**B5. Garantía sobre garantía (9).** Vale la de la **última entrega** de la cadena, la misma que se ve en pantalla.

- Al volver a entregar: "Esta garantía reemplaza a la de antes (vencía el…)".
- Si el equipo ya está adentro por garantía: "Ya está en el taller: ID-1020".

**B6. Nota de garantía completa (10).** Conserva a nombre de quién iba y pregunta quién recibió, qué dejó y si se avisa. Al crearla se abre la ventana de su etiqueta.

**B7. Quién reparó (11).** `preferences.ts` guarda por separado al último que recibió y al último que reparó.

**B8. Cliente sin teléfono (18).** Casilla **"No tiene teléfono"** en Nueva nota, Nuevo cliente y la ficha.

- No ofrece WhatsApp y en la lista sale "Sin teléfono".
- Si ya hay alguien con ese nombre, usa el aviso de hoy "Ya hay un cliente que se llama así".
- "Cambiar número" se lo agrega después. La etiqueta sale sin ese renglón.

### Etapa C. Nueva nota y listas

- **12.** Enter sigue: falla → ¿dejó algo más? → ¿quién recibió? → Guardar. F9 lleva al primer campo que falte (`MissingFields` + `pressMain`).
- **13.** Cambiar de aparato ya no borra marca ni falla.
- **14.** Al entregar, el cursor empieza en el precio.
- **15.** Al regresar de una nota o de una ficha siguen la búsqueda y el lugar en la lista. Entrar por el menú o con F3/F4 empieza limpio.
- **16.** En Partes, buscar encuentra también lo agotado, con su letrero.
- **21, 25, 26.** La liga abre "+90 días"; en garantías dice "Garantía" y no "$0.00 rev."; el aviso dice "Vendidos".

---

## Versión 1.1.0: el taller a la vista y mostrador rápido

**Migración:** `service_notes.lettered` (la nota tuvo varios aparatos) y tabla `removed_items`.

### Etapa D. Pendientes, calendario, Estadísticas y colores

**D1. Calendario (N3).** `components/common/PeriodPicker.tsx`, sin librerías nuevas: Hoy, Esta semana, Este mes y **"Elegir fecha"**.

- Se elige día, semana o mes, con flechas para ir atrás. La semana empieza en lunes y no hay fechas futuras. Extiende `periodRange` de `lib/stats.ts`.
- Aplica en Notas (por fecha de recibido; en Entregados, por la de entrega), Estadísticas, Vendidos de Mis productos e Historial.
- Notas empieza sin filtro. Si hay uno, dice "Semana del 14 al 20 de diciembre", con "Quitar". Al buscar texto se busca en todas las fechas.

**D2. Notificación de pendientes (N3).** Una sola barra arriba de Notas, que junta los avisos de hoy:

> **Esta semana quedan 5 de 12** ▓▓▓▓░░ · 3 por reparar · 1 listo sin avisar · 1 no ha pasado · El más atrasado: ID-1004, 6 días

- Cada dato es un botón que filtra la lista. Se elige día, semana o mes, y cada PC lo recuerda.
- Número en "Notas" del menú, y un aviso chico que se va solo la primera vez que se abre cada día.
- En cero dice "Esta semana: todo entregado", en verde.
- Cuenta igual que "En el taller" de Estadísticas, con la misma función. No trae dinero, así que no pide PIN. Lo de más de 90 días sigue en su pestaña.

**D3. Estadísticas del taller (N2).** En orden:

1. **En el taller:** en reparación, listos y pendientes.
2. **Cobrado en reparaciones** (el número grande), aparatos entregados y por cobrar.
3. **Reparaciones:** tiempos, garantías, sin arreglo y no quisieron; por técnico y por aparato.
4. **Últimos 12 meses**, solo reparaciones.
5. **"Mis productos y Partes"**, hasta abajo y cerrada, con sus cuentas de hoy.

Se quitan "Se gastó en compras" y "Entró menos lo que se compró".

**D4. Colores de la tabla (N4).** En `NotesTable.tsx` y `lib/status.ts`:

- Franja de 6 px y fondos un tono más fuertes en ámbar, azul y verde; etiquetas de estado más marcadas.
- Los días cambian con el atraso: 8 a 15 en ámbar, más de 15 en naranja con fondo, más de 90 como hoy.
- Texto en negro, contraste mínimo de 4.5:1 y siempre palabra o ícono además del color. El usuario ve la captura de antes y después antes de darlo por bueno.

### Etapa E. Mostrador más rápido

- **"Entregar" en cada renglón de Listos**, con la misma ventana. Se saca la lógica de `NoteDetail` para usarla en los dos lados.
- **Imprimir la etiqueta al guardar la nota:** opción por PC, apagada de fábrica, con 1 o 2 copias.
- **Marcar varios en "+90 días":** "Ya se entregaron", "Se quedaron en el taller" o Papelera, con confirmación y "Deshacer". "Ya se entregaron" usa la fecha en que quedó listo (o se recibió), sin garantía ni WhatsApp, para no inflar lo cobrado hoy.
- **"Deshacer"** al marcar listo, sin arreglo, no quiso y Papelera.

### Etapa F. La nota y los clientes

- **17.** "Corregir cliente o quién recibió…" en el Más. Reusa `ClientFields` y `services/note-client.ts`.
- **20.** Quitar un aparato lo guarda en `removed_items`: se recupera desde la Papelera, y los que quedan conservan su letra.
- **22.** Editar un aparato sugiere marca y falla como Nueva nota.
- **23.** Con un solo aparato: una tarjeta, un ID, un estado y un "Más".
- **24.** Con letra Muy grande se ven al menos 500 px del formulario a 1366×768.
- **27.** Borrador de Nueva nota: "Tienes una nota sin terminar de las 3:40", "Seguir" / "Empezar de nuevo". Solo en esa PC; se borra al guardar, al salir a propósito o a las 24 horas.
- **Juntar clientes repetidos** desde la ficha: pasa notas, números y nombres. No se puede deshacer, así que antes enseña qué va a pasar.

## Después (no entra en estas versiones)

| Idea                                                                                   | Recomendación                                     |
| -------------------------------------------------------------------------------------- | ------------------------------------------------- |
| "Esperando pieza" y "Esperando respuesta", con presupuesto por WhatsApp                | **Lo primero de la 1.2.0**: aclara los pendientes |
| "Prometido para"                                                                       | Sí, junto con lo anterior                         |
| Comprobante para el cliente                                                            | Sí, en la misma DYMO                              |
| Forma de pago y corte del día                                                          | Solo si hacen corte                               |
| Contraseña del celular                                                                 | Con cuidado: es un dato delicado                  |
| Usar piezas desde la nota, pieza comprada por fuera, "Por acabarse"                    | Sí, son chicas                                    |
| Garantía por tipo de aparato, elegir botones de Nueva nota, hora falsa de notas viejas | Esperar a que las pidan                           |
| Errores en inglés y sección de Ayuda                                                   | Traducir los que vayan saliendo                   |

## Que no falte nada

| Punto | Paso   | Punto | Paso | Punto   | Paso        |
| ----- | ------ | ----- | ---- | ------- | ----------- |
| 1     | A3     | 11    | B7   | 21      | C           |
| 2     | B1     | 12    | C    | 22      | F           |
| 3     | B2     | 13    | C    | 23      | F           |
| 4     | A4     | 14    | C    | 24      | F           |
| 5     | A5     | 15    | C    | 25      | C           |
| 6     | A8     | 16    | C    | 26      | C           |
| 7     | A9     | 17    | F    | 27      | F           |
| 8     | B3, B4 | 18    | B8   | N1      | A1, A2      |
| 9     | B5     | 19    | A7   | N2      | D3          |
| 10    | B6     | 20    | F    | N3 / N4 | D1, D2 / D4 |

## Orden y tamaño

| Etapa | Tamaño  | Por qué ahí                                          |
| ----- | ------- | ---------------------------------------------------- |
| A     | Grande  | Es lo que más afecta al cliente. A1 y A2 van primero |
| B     | Grande  | Usa los mensajes y la migración de A                 |
| C     | Chica   | Independiente. Con ella sale la 1.0.9                |
| D     | Grande  | D1 va antes que D2 y D3                              |
| E     | Mediana | "Deshacer" usa lo de A6 y B1                         |
| F     | Grande  | Con ella sale la 1.1.0                               |

Al terminar cada etapa se avisa y el usuario la revisa.

## Cómo se prueba

Una etapa termina con todo en verde y las capturas revisadas.

- **Siempre:** `npm test`, `npm run typecheck`, `npm run lint` y las e2e que ya existen. Usan una base inventada y recién sembrada con `E2E_DB`, nunca la real, y nunca mandan WhatsApp.
- **Pruebas nuevas en `server/test/`:**
  - Migración con una base de la 1.0.8 llena: mismas notas, clientes y teléfonos.
  - `checkNumber` con WhatsApp simulado: solo `52`, solo `521`, sin respuesta, dice que no, existe en el otro país.
  - Mensaje de listo sin costo; aviso fallido; "Deshacer" antes de 10 s.
  - Regresar entrega: uno, varios, con anticipo y con garantía ya usada. Regresar venta: lote y parcial.
  - No quiso con anticipo mayor, segunda garantía con menos días, clientes sin teléfono.
  - Periodos: semana que cruza de año, y pendientes iguales a los de Estadísticas.
- **Recorridos nuevos en `scripts/e2e/flujos/`:** WhatsApp a mano (sin abrir Edge de verdad), regresar entrega y venta, no quiso, sin teléfono, ventanas con datos, Nueva nota solo con teclado, pendientes y calendario.
- **Pantallas:** 1366×768 y 1920×1080, con letra Compacto y Muy grande.

**Lo que prueba el usuario en la PC con Windows:**

1. Reintentar 2 o 3 números que decían "no tiene WhatsApp", y uno de otra lada.
2. "Mandar a mano": que abra Edge en el chat correcto, con el texto completo.
3. Que se actualice sola a la 1.0.9 y sigan todas las notas.
4. Etiqueta en la DYMO de un cliente sin teléfono y de una garantía.
5. Activar los respaldos y restaurar uno.
6. La segunda PC, cuando la haya: que vea los cambios y avise si la principal está apagada.
