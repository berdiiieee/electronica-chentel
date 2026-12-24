# Auditoría de uso: qué mejorar ahora que el programa ya funciona

Diciembre 2026. Revisé el programa con los datos del programa anterior ya traídos, en una pantalla de 1080p y con el tamaño de letra nuevo ("Compacto"). La meta es la misma de siempre: **rápido en el mostrador y fácil para los técnicos mayores**.

Este documento no lleva datos de clientes: el repositorio es público.

> **Actualizado el 23 de diciembre de 2026:** la lista de pendientes sigue en [auditoria-ux.md](auditoria-ux.md), que revisa todo el programa con heurísticas y leyes de UX. Los puntos de aquí que siguen pendientes están incluidos allá.

## Lo que ya quedó en esta ronda

- **Teléfono en cada nota:** al elegir un cliente se pone su número, y ahí mismo se puede escoger otro de los suyos o escribir uno nuevo. El WhatsApp de esa nota va a ese número.
- **Varios números por cliente:** en la ficha se agregan, se quitan o se cambia cuál es el principal.
- **Mismo teléfono con otro nombre** (del programa anterior): quedan en una sola ficha. La ficha dice "También aparece como…" y cada nota conserva el nombre con el que llegó. El buscador encuentra los dos nombres.
- **Lista de notas como tabla:** columnas de fecha de recibido, días en el taller (o día de entrega), cliente, teléfono, aparato, falla, costo, quién recibió y estado. Cada estado tiene su color en la orilla, en el fondo y en la etiqueta. Las pestañas son tarjetas de color con su conteo, y al abrir el programa siempre empieza en **"Todas"**.
- **Pestaña "+90 días":** lo que lleva más de 90 días sin entregarse sale aparte (ya no llena "En taller" ni "Listos"). Ahí están los olvidados, los entregados sin marcar y los que dejaron.
- **Clientes en tabla:** ya salen todos (antes solo 200), de 100 en 100, primero los que vinieron más recientemente. Cada renglón dice su último equipo y cuántos tiene ahorita en el taller.
- **Etiqueta DYMO nueva:** las letras se acomodan solas para llenar la etiqueta sin cortarse. El ID va en grande, junto al teléfono. Hay márgenes izquierdo y derecho ajustables con vista previa, y una etiqueta de prueba con marco para ver si algo se corta.
- **Letra "Compacto"** por defecto (cabe más en 1080p). Las de antes siguen en Configuración.
- **Logo:** al darle clic regresa a la lista de notas.

## Prioridad 1: proteger la información (hacerlo ya)

1. **Activar los respaldos.** Ya están los datos reales del taller y el aviso amarillo de arriba sigue diciendo que los respaldos no están activados. Configuración → Respaldos: poner la contraseña e imprimir la hoja de recuperación. Sin esto, si el disco falla se pierde todo. Al activarlos, también se quita el aviso que ocupa espacio arriba.
2. **Vincular WhatsApp en la PC del taller** ("Escanea el QR") para que los avisos de "ya está listo" salgan solos.
3. **Revisar el horario** en Configuración → "Taller y mensajes de WhatsApp". Va dentro de los mensajes. El programa anterior decía "lunes a domingo, 11 AM a 7 PM", y el nuevo trae "11 AM a 8 PM" de fábrica.

## Prioridad 2: lo que más ayuda en el mostrador

4. **Avisar si el cliente ya tiene equipos en el taller.** Al elegir al cliente en "Nueva nota", mostrar "Ya tiene 2 equipos aquí: ID-1234 (listo para entregar)…" con un botón para abrir esa nota. Muchas veces el cliente viene a recoger, no a dejar, y así no se hace una nota de más.
5. **Limpiar "+90 días".** Ya están aparte, pero siguen siendo muchos. Lo que falta:
   - poder marcar varios a la vez (por ejemplo "ya se entregó" o "no lo recogieron");
   - un estado **"No lo recogieron"**, para cerrarlos sin borrarlos;
   - opcional: un recordatorio por WhatsApp a los listos de más de N días.
6. **Entregar desde la lista.** En la pestaña "Listos para entregar", un botón "Entregar" en cada renglón, con su confirmación, sin tener que abrir la nota.
7. **Comprobante para el cliente.** Hoy el cliente se lleva solo el WhatsApp de "recibimos tu equipo" (si está prendido). ¿Quieren también algo impreso? Por ejemplo, una segunda etiqueta DYMO con el ID y el teléfono del taller para que el cliente la traiga al recoger.
8. **Juntar clientes repetidos.** Hay clientes que quedaron dos veces con teléfonos distintos (por ejemplo, el mismo nombre con un número viejo y uno nuevo). Un botón "Juntar con otro cliente" en la ficha pasaría las notas y los números a una sola ficha.

## Prioridad 3: claridad y detalles

9. **Fechas de cada paso en la nota:** "Listo el 3 dic", "Entregado el 5 dic" debajo de Recibido → Listo → Entregado. Hoy solo se ve la de recibido.
10. **Quitar la hora falsa de las notas traídas.** El programa anterior no guardaba la hora y salen todas como "12:00 p.m.". Mejor mostrar solo la fecha.
11. **Nota de un solo aparato:** el ID y el estado salen dos veces (arriba y en la tarjeta del aparato). Con un solo aparato bastaría una vez.
12. **Ficha del cliente:** primero sus notas y después los datos para editar (o los datos plegados). Casi siempre se abre la ficha para ver qué ha traído, no para cambiarle el nombre.
13. **El teléfono en la ficha** se ve como 8671234567, sin espacios. Mostrarlo como en todo lo demás: 867 123 4567.
14. **La lista de aparatos sugeridos** se abre sola al elegir al cliente y tapa parte del formulario. Que se abra solo al escribir.
15. **Nombres con errores del programa anterior** (por ejemplo "MRAIA" en vez de "MARIA"). No se corrigen solos, pero se pueden arreglar en la ficha del cliente. Idea: al cambiar el nombre, guardar el anterior en "También aparece como" para que siga sirviendo al buscar.

## Más adelante (ya estaban en el plan)

Anticipos, corte del día, fotos al recibir el equipo y ligar partes a reparaciones. Antes de empezar cualquiera hay que preguntar cómo lo quieren.
