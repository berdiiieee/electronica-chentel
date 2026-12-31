# Auditoría de uso de la versión 1.0.8

25 de diciembre de 2026. Sirve para decidir qué trae la siguiente actualización. **No se cambió nada del programa.**

**Conclusión:** el camino normal (recibir, reparar, avisar, entregar) funciona bien. Lo que falla es salirse de ese camino: corregir un error, un equipo sin arreglo, un cliente que dice que no, un mensaje que no salió. Por eso la siguiente versión debería arreglar eso antes de agregar cosas nuevas.

## Cómo se hizo

- Se abrió la app real con datos inventados y se usó con teclado y ratón, a 1366×768 y 1920×1080, con letra Compacto y Muy grande.
- También se leyó el código de las pantallas y del servidor.
- Cada punto dice cómo se supo: **[probado]** = pasó al usar la app; **[código]** = se leyó, no se probó.

**No se revisó:** Windows, la DYMO, un WhatsApp real (los mensajes fallidos se simularon), la segunda PC, restaurar un respaldo ni el asistente de instalación.

## 1. Lo que está mal

### Grave: dinero, avisos al cliente o errores sin regreso

**1. El WhatsApp de "listo" puede decir un precio equivocado.** [probado]

- Pasa si se marca como listo sin poner el costo final. El mensaje usa la revisión: con una revisión de $150, al cliente le llega "Ya puedes pasar a recoger… COSTO: $150.00".
- En la ventana, el 150 sale en gris dentro de "Costo final" y parece que ya está puesto.
- **Debería:** sin costo final, el mensaje no dice costo y la ventana avisa que falta. Chico.

**2. Lo entregado por error no se puede regresar.** [probado]

- Una nota entregada solo deja editar datos, abrir garantía, imprimir la etiqueta o mandarla a la Papelera. El servidor también lo rechaza.
- **Debería:** "Deshacer" en el aviso y "Se entregó por error" en Más. Al regresar se quitan la garantía y el cobro, y vuelve el anticipo. Mediano.

**3. Una venta por error no se puede deshacer.** [probado]

- Un producto vendido solo se puede editar o mandar a la Papelera. Tampoco hay forma de anotar una devolución.
- **Debería:** "Deshacer" y "Regresar a la venta". Mediano.

**4. Cuando algo no tiene arreglo, no se le puede avisar al cliente.** [probado]

- No hay botón de avisar. A los 7 días aparece en los recordatorios, pero ese mensaje dice que su equipo lo espera, con falla y costo, sin decir que no quedó.
- Al devolverlo le llega "Tu Laptop HP fue entregado".
- **Debería:** un mensaje propio ("no tuvo arreglo, puedes pasar por él; revisión $150") y botón "Avisar". Mediano.

**5. Dice "Se le avisó" aunque el mensaje no haya salido.** [probado, con un fallo simulado]

- La fecha se guarda al mandarlo a la cola. Si falla, la nota sigue diciendo "Se le avisó el…" y ya no sale el botón "Avisar". El fallo solo se ve abajo, en Mensajes, con "Reintentar"; la lista de Notas no dice nada.
- **Debería:** "No se le pudo avisar" en la nota y un aviso en Notas con los mensajes que no salieron. Mediano.

**6. La rueda del ratón cambia los precios.** [probado]

- Con el cursor en el anticipo, 500 pasó a 499.97 con tres giros. Las flechas ↑ ↓ hacen lo mismo. Todos los campos de dinero, cantidades y días son del mismo tipo.
- **Debería:** la rueda solo mueve la página. Chico.

**7. Un clic afuera de una ventana borra lo escrito.** [probado]

- Pasa en Nuevo producto, Nuevo cliente y Marcar como listo. En Marcar como listo también se probó Esc: cierra sin preguntar. Las pantallas completas sí preguntan "¿Salir sin guardar?".
- **Debería:** si hay algo escrito, el clic afuera no cierra y Esc pregunta. Chico.

**8. El cliente dice que no: no hay un camino correcto.** [probado]

- "Cancelar la reparación" no cobra la revisión ni registra que se llevó el equipo. "No tiene arreglo" sí cobra, pero no es verdad y ensucia las cuentas.
- Si dejó anticipo, la nota cancelada sigue diciendo "se descuenta al entregar" y no hay cómo anotar que se le regresó.
- **Debería:** "El cliente no quiso", que cobra la revisión, devuelve el equipo y hace la cuenta del anticipo. Mediano.

### Importante: estorba o confunde seguido

**9. La segunda garantía se rechaza al final.** [probado]

- Un equipo que ya entró por garantía dice "quedan 30 días" y deja llenar todo. Al guardar contesta que la garantía ya no está activa, porque revisa la del primer equipo.
- **Debería:** valer lo que dice la pantalla. Chico (regla: respuesta 5).

**10. La nota de garantía sale incompleta.** [probado]

- Pierde el nombre con el que se hizo la original, no pregunta quién recibió ni qué dejó, no avisa por WhatsApp y no ofrece la etiqueta. Mediano.

**11. "¿Quién lo reparó?" ya viene con quien recibió la última nota.** [probado]

- Si nadie lo cambia, la reparación cuenta para otra persona en Estadísticas.
- **Debería:** recordar por separado al último que reparó. Chico.

**12. En Nueva nota, el cursor se atora después de la falla.** [probado]

- Si falta quién recibió, Enter ya no avanza. A 1366×768 esa pregunta queda abajo, fuera de la vista. F9 sacude el letrero de lo que falta, pero no lleva ahí.
- **Debería:** avanzar a "¿Dejó algo más?" y a "¿Quién recibió?"; F9 lleva a lo primero que falte. Chico.

**13. Cambiar de aparato borra la marca y la falla.** [probado]

- Pasa hasta si se regresa al mismo aparato.
- **Debería:** conservar lo que se escribió a mano. Chico.

**14. Al entregar varios, el cursor cae en "Se lleva todo".** [probado]

- Un Enter marca también los que siguen en reparación, para entregarlos "como reparados". Sí salen avisos antes de confirmar.
- **Debería:** marcar solo los listos y poner el cursor en el precio. Chico.

**15. El buscador de Notas se vacía al regresar de una nota.** [probado] Chico.

**16. Partes dice que no hay algo que sí está en Agotadas.** [probado]

- Notas y Mis productos buscan en todas las pestañas; Partes solo en la elegida. Chico.

**17. No se puede corregir a quién se le hizo la nota ni quién la recibió.** [código]

- Hay que borrarla y hacerla otra vez, con otro ID y otra etiqueta. Mediano.

**18. Sin teléfono no se puede registrar a un cliente.** [código]

- Hay que inventar un número, y el WhatsApp puede llegarle a un desconocido. Chico (respuesta 4).

**19. Las ventanas de listo y entregar no dicen a qué número va el WhatsApp.** [código]

- Además deciden si se puede avisar con el teléfono de la ficha, no con el de la nota. Chico.

**20. Quitar un aparato de una nota lo borra de verdad.** [código]

- No pasa por la Papelera. Si queda uno solo, su ID pierde la letra (ID-1012-A pasa a ID-1012) aunque la etiqueta ya esté pegada. Mediano.

### Detalles

- **21.** La liga "+90 días" de Estadísticas abre "Todas". [probado] Chico.
- **22.** Al editar un aparato no hay sugerencias de aparato, marca ni falla; en Nueva nota sí. [probado] Chico.
- **23.** Con un solo aparato, el ID y el estado salen dos veces y hay dos botones "Más". [probado] Mediano.
- **24.** Con letra Muy grande a 1366×768, en Nueva nota se ven unos 420 px de formulario entre el aviso de respaldos y la barra de guardar. [probado] Mediano.
- **25.** En garantías, la lista dice "$0.00 rev."; debería decir "Garantía". [probado] Chico.
- **26.** El aviso de venta dice "Vendido" y la pestaña se llama "Vendidos". [probado] Chico.
- **27.** Lo escrito en Nueva nota se pierde si se va la luz. [código] Mediano.

## 2. Todas las interacciones, pantalla por pantalla

**✓** hace lo que se espera, **½** a medias, **✗** falta o está mal. El número es el punto de la sección 1.

### En todo el programa

| Interacción                                       | Lo esperado                            | Hoy                                |
| ------------------------------------------------- | -------------------------------------- | ---------------------------------- |
| F1 a F9 y Esc                                     | Ir a cada parte, botón negro, regresar | ✓                                  |
| Salir de una pantalla con cambios                 | Preguntar                              | ✓                                  |
| Cerrar una ventana con algo escrito               | Preguntar                              | ✗ (7)                              |
| Deshacer lo que se acaba de hacer                 | "Deshacer" en el aviso                 | ½ Solo "Usé…" y quitar sugerencias |
| Girar la rueda sobre un número                    | Mover la página                        | ✗ (6)                              |
| Ver todo sin barra horizontal ni botones cortados | En los dos tamaños                     | ✓                                  |

### Nueva nota

| Interacción                            | Lo esperado             | Hoy                      |
| -------------------------------------- | ----------------------- | ------------------------ |
| Buscar o crear al cliente ahí mismo    | Sin cambiar de pantalla | ✓                        |
| Cliente que ya tiene equipos aquí      | Avisar                  | ✓                        |
| Cliente sin teléfono                   | Poder guardarlo         | ✗ (18)                   |
| Llenar todo con Enter                  | Llegar hasta Guardar    | ½ (12)                   |
| Cambiar de aparato                     | Conservar lo escrito    | ✗ (13)                   |
| Varios aparatos, accesorios y anticipo | Opcionales              | ✓                        |
| Saber qué falta                        | Decirlo y llevar ahí    | ½ Lo dice, no lleva (12) |

### Notas (lista)

| Interacción                               | Lo esperado                  | Hoy           |
| ----------------------------------------- | ---------------------------- | ------------- |
| Buscar por nombre, teléfono, ID o aparato | En todas las pestañas        | ✓             |
| Regresar a la misma búsqueda              | Seguir ahí                   | ✗ (15)        |
| Saber qué mensajes no salieron            | Avisar                       | ✗ (5)         |
| Recordatorios                             | A mano, con aviso de a quién | ✓             |
| Entregar sin abrir la nota                | Botón en "Listos"            | ✗             |
| Cerrar varios de "+90 días"               | Marcarlos juntos             | ✗ Uno por uno |

### Una nota

| Interacción                      | Lo esperado                        | Hoy                   |
| -------------------------------- | ---------------------------------- | --------------------- |
| Marcar como listo y avisar       | Precio correcto y técnico correcto | ½ (1, 11)             |
| No tiene arreglo                 | Cobrar revisión y avisar           | ½ Cobra, no avisa (4) |
| El cliente no quiso              | Cobrar revisión y devolver         | ✗ (8)                 |
| Entregar uno o varios            | "A cobrar" menos el anticipo       | ✓ (cuidar 14)         |
| Regresar de listo al taller      | Desde Más                          | ✓                     |
| Regresar lo entregado            | Con confirmación                   | ✗ (2)                 |
| Garantía                         | Nota ligada y completa             | ½ (9, 10)             |
| No lo recogieron                 | Se queda en el taller              | ✓                     |
| Editar datos del aparato         | Con sugerencias                    | ½ (22)                |
| Cambiar el número                | Desde la nota                      | ✓                     |
| Corregir cliente o quién recibió | Desde la nota                      | ✗ (17)                |
| Papelera                         | Confirmar y poder recuperar        | ✓                     |

### Clientes, Mis productos y Partes

| Interacción                                | Lo esperado            | Hoy          |
| ------------------------------------------ | ---------------------- | ------------ |
| Ver las notas y los números de un cliente  | En su ficha            | ✓            |
| Juntar dos fichas repetidas                | Una sola               | ✗            |
| Dar de alta, editar, vender                | En una ventana         | ✓ (cuidar 7) |
| Deshacer una venta o anotar una devolución | Regresar a la venta    | ✗ (3)        |
| Mandar a partes y regresar                 | Las dos direcciones    | ✓            |
| Usar varias piezas y anotar en qué equipo  | Con "Deshacer"         | ✓            |
| Buscar una pieza agotada                   | Decir que está agotada | ✗ (16)       |

### Etiquetas, Estadísticas y Configuración

| Interacción                        | Lo esperado           | Hoy                           |
| ---------------------------------- | --------------------- | ----------------------------- |
| Ver la etiqueta antes de imprimir  | "Así va a salir"      | ✓                             |
| Cuentas por periodo, con PIN       | Hoy, semana, mes, año | ✓                             |
| Ir a "+90 días" desde Estadísticas | Abrir esa pestaña     | ✗ (21)                        |
| Cambiar los mensajes               | Los cuatro momentos   | ½ Falta "no tuvo arreglo" (4) |
| Lo del encargado                   | Solo con PIN          | ✓                             |

## 3. Hacia dónde llevar las siguientes versiones

**1.0.9: que nada salga mal y todo se pueda corregir.** Puntos 1 al 16, 18, 19, 21, 25 y 26. Primero 1, 6 y 7: son chicos y evitan errores de dinero y trabajo perdido.

**1.1.0: mostrador más rápido.**

- "Entregar" en cada renglón de "Listos".
- Opción de imprimir la etiqueta al guardar.
- Marcar varios en "+90 días".
- Nota con un solo aparato sin repetir cosas (23) y Nueva nota más compacta con letra grande (24).
- Corregir cliente y quién recibió (17), quitar aparato sin borrar (20), editar con sugerencias (22) y borrador de Nueva nota (27).

**Después, si se necesita:** "Esperando pieza" y "Esperando respuesta" con presupuesto por WhatsApp, "Prometido para", contraseña del celular, comprobante para el cliente, forma de pago y corte del día. El detalle está en [auditoria-ux.md](auditoria-ux.md), secciones 5 a 7.

## 4. Respuestas del usuario (25 de diciembre de 2026)

1. **Regresar algo ya entregado o vendido:** lo puede hacer quien sea, sin PIN y sin límite de días. Queda en el Historial.
2. **El aviso de "no tuvo arreglo"** viene marcado, como el de listo, y dice cuánto es la revisión.
3. **El cliente no quiso la reparación:** solo se cobra la revisión y se le regresa el equipo. Es siempre después de haberlo dejado: si ya entró al sistema, fue para revisarlo.
4. **Clientes sin teléfono:** a veces llegan, así que se debe poder guardar la nota.
5. **Garantía:** 30 días de fábrica, pero ajustable en cada entrega según lo que se hizo. También al entregar algo que regresó por garantía.
