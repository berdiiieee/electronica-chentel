# Auditoría de uso y apariencia (2): heurísticas y leyes de UX

> **Actualizado el 25 de diciembre de 2026:** la revisión de la 1.0.8 y lo que sigue están en [auditoria-ux-1.0.8.md](auditoria-ux-1.0.8.md).

23 de diciembre de 2026, sobre la versión 1.0.2. Lo arreglado después de eso (secciones 1 y 2) salió en la 1.0.3. Al final del día se agregaron una segunda y una tercera ronda con las respuestas del usuario (punto 11 de la sección 1 y la sección 9). La meta es la de siempre: **rápido en el mostrador y fácil para los técnicos mayores**.

**Cómo se hizo:** se recorrieron todas las pantallas, diálogos y avisos con datos de prueba (no hay datos de clientes en este documento: el repositorio es público). Se probaron tres tamaños de pantalla (1920×1080, una laptop de 1366×768 y 1280×720) y las letras Compacto, Grande y Muy grande. También se revisó el código de los avisos, las tablas, la impresión y los diálogos.

**Con qué se midió:**

- Las 10 heurísticas de Nielsen: estado visible, lenguaje del taller, control y deshacer, consistencia, prevenir errores, reconocer en vez de recordar, atajos, pantalla limpia, errores claros y ayuda.
- Las leyes de UX que más pesan aquí:
  - **Fitts:** los botones grandes y cercanos se atinan más rápido.
  - **Hick:** con más opciones, se tarda más en decidir.
  - **Jakob:** la gente espera lo que ya conoce de otros programas.
  - **Von Restorff:** lo distinto resalta, pero si todo resalta, nada resalta.
  - **Pico y final:** se recuerda el momento más fuerte y el final de cada trámite.
  - **Región común:** lo que va junto se agrupa.

---

## 1. Ya arreglado en esta revisión (falta commit; saldría en la 1.0.3)

1. **Avisos que se amontonaban** (lo notó el usuario):
   - **Antes:**
     - No había límite de avisos.
     - Cada "Usé 1" o "Cambios guardados" agregaba otro.
     - Los de error no se iban nunca y se quedaban al cambiar de pantalla.
     - En una laptop tapaban botones, como el "Más" de un aparato.
   - **Ahora:**
     - Hay **3 como máximo**. Si llega otro, se va primero el aviso de éxito más viejo.
     - **El mismo aviso se junta en uno**, con el dato más nuevo: "Usaste 1: Capacitor **×3** — Quedan 6".
     - **Se van solos:** los de éxito de 5 a 10 s y los de error de 10 a 20 s, según cuánto texto tengan. **Con el ratón encima no se van.**
     - En "Nueva nota" salen arriba de la barra de "Guardar nota" y ya no la tapan.
     - La × para cerrar es más grande.
   - Heurísticas: estado visible y pantalla limpia.
2. **"No se imprimió (Print job canceled)" al cancelar la impresión.**
   - **Antes:** cancelar el diálogo de imprimir salía como error, y en inglés.
   - **Ahora:** cancelar no avisa nada, en Mac ni en Windows.
   - Heurística: errores claros.
3. **Columnas aplastadas en la tabla de notas.**
   - **Antes:** en una laptop, o con letra Grande, Aparato y Falla quedaban en "S…", "B…". Eran justo las columnas que más se leen.
   - **Ahora:** cuando falta espacio se quitan primero "Recibió" y "Recibido". La columna de días sigue diciendo cuánto lleva cada equipo. Si aun así no cabe, Aparato y Falla se juntan en una columna de dos renglones.
   - **Mis productos:** quita "Comprado" cuando el nombre no cabe.
   - Ley de Fitts y lectura para los técnicos mayores.

4. **"Usé 1" de uno en uno** (lo notó el usuario: "¿y si usé más?").
   - **Antes:** para 5 piezas había que darle 5 veces a "Usé 1", y no quedaba dónde se usaron.
   - **Ahora:** el botón dice **"Usé…"** y abre un diálogo:
     - "¿Cuántas usaste?" con − y +, y "Todas (N)". Viene en 1: para una sola pieza basta Enter.
     - "¿En qué equipo?" (si quieres): el ID, por ejemplo 1012 o 1012-B. Si la nota tiene varios aparatos y no se pone la letra, dice cuáles hay.
     - Si se usan piezas en el mismo equipo, ofrece "Mismo equipo que hace rato: 1012" (por 30 minutos).
     - Descuenta de varias compras a la vez: primero las compradas y la más vieja. Si no alcanzan, no descuenta nada.
   - El aviso trae **"Deshacer"** (unos 10 s): las piezas regresan a su compra.
   - Cada uso queda guardado, con su costo. En "Ver detalle" de Partes salen los últimos usos ("2 en ID-1012"), y en la nota sale "Piezas usadas (de Partes)".
   - Heurísticas: control y deshacer, atajos, prevenir errores.
5. **"A cobrar" al entregar** (era el punto 2 de la sección 4).
   - El costo final ya viene con el de revisión: solo se cambia si fue otro.
   - "A cobrar" sale siempre, en grande y en un recuadro.
6. **Aviso de equipos que ya tiene el cliente** (era el punto 5).
   - En "Nueva nota", al elegir al cliente: "Ya tiene 2 equipos aquí (1 listo para entregar). ¿Viene a recoger?", con cada equipo y "Abrir nota".
7. **Fechas de cada paso** (era el punto 13): debajo de Recibido → Listo → Entregado sale la fecha de cada uno. En las notas de antes, "Listo" toma la fecha en que se avisó al cliente.
8. **Detalles chicos** (eran los puntos 9, 10, 11, 14 y 15):
   - **Ctrl+F** busca desde cualquier pantalla. En las listas va a su buscador; en las demás, al de Notas.
   - La lista de aparatos sugeridos ya **no se abre sola** al elegir al cliente. Se abre al escribir o al darle clic.
   - "Falta: …" ahora es gris: **"Para guardar falta: …"**. En "Nuevo cliente" ya no queda apretado junto a los botones.
   - **Ficha del cliente:** primero sus notas y después sus datos. El teléfono sale con espacios.
   - La **× de los diálogos** es de 40 px y "Cambiar número" es un botón de tamaño normal.
9. **Colores** (era el punto 1). Ver la sección 2: el botón principal pasó a negro y el rojo quedó para la marca, los errores y borrar.
10. **Estadísticas** (nueva pantalla, pide el PIN del encargado). Ver la sección 3.
11. **Segunda ronda, con las respuestas del usuario** (sección 9):
    - **"¿Dejó algo más con el aparato?"** (opcional) al recibir. Primero fueron botones; en la tercera ronda el usuario pidió **un solo campo, sin botones, que sugiera lo común de cada aparato**:
      - Al entrar al campo sale "Lo más común con este aparato". Una TV: Control, Base, Patas, Cable de corriente, Tornillos. Un celular: Funda, Chip, Memoria, Cargador, Cable USB.
      - Se elige con un clic o con ↓ y Enter; lo elegido ya no se vuelve a ofrecer. También se escribe cualquier otra cosa ("2 tornillos").
      - Lo que más se escribe para ese aparato sale primero.
      - Sale en la nota, en "Nota guardada" y en el WhatsApp de recibido ("DEJÓ: Control, Base").
      - Al entregar sale en el renglón de cada aparato ("Dejó: Control, Base"), sin aviso aparte: se entrega junto con el aparato.
      - Se quitaron los botones de "Notas" ("Con cargador", "Sin cargador"…): eran lo mismo.
    - **Precio al entregar** (tercera ronda): cada aparato que se entrega lleva su precio, ahí mismo en el diálogo.
      - Ya viene el costo final si se puso al marcarlo listo; lo que no tuvo arreglo trae la revisión. Se puede cambiar.
      - Si algo reparado va sin precio, el campo se marca en amarillo con "Falta el precio de …". Al dar "Entregar" pregunta **"¿Entregar sin precio?"**, con "Ponerle precio" (lleva al campo) o "Entregar sin precio".
      - No pregunta por lo que no tuvo arreglo ni por las garantías: ahí puede no cobrarse.
      - "A cobrar" y el anticipo se calculan con lo que se escriba.
    - **Anticipo** (opcional) al recibir, o después desde "Más → Dejó anticipo…".
      - Al entregar: "Total $850 − anticipo $200 · **A cobrar: $650**". Si el anticipo alcanza, dice cuánto hay que regresar.
      - Se descuenta una sola vez, en la primera entrega, y ya no se puede cambiar.
      - Los mensajes de recibido, listo y recordatorio dicen el ANTICIPO y lo que RESTA, solo si dejó.
    - **Costo de revisión = lo que se cobra por revisar**, y cambia según lo que se revisó.
      - Lo que no tiene arreglo se cobra la revisión al devolverlo. Se puede anotar desde que se le pica a "No tiene arreglo". En el diálogo de entregar su campo dice "Revisión", ya viene puesto y se puede cambiar (0 o vacío si no se cobra).
      - En la lista, si todavía no hay costo final, sale en gris "$150 rev." en vez de "aprox.".
    - **Recordatorios, siempre a mano**:
      - Una campana con el número en el menú (junto a "Notas") y un aviso en Notas: "2 clientes no han pasado por su equipo".
      - "Ver y mandar recordatorio" abre la lista, con "Mandar recordatorio" en cada uno y "Mandar a todos" (pide confirmar). Nada se manda solo.
      - Salen los que llevan 7 días o más desde el aviso o el último recordatorio. Los días se cambian en Configuración → Recordatorios.
      - Solo cuentan notas de los últimos 90 días. Las más viejas (muchas del programa anterior) siguen en "+90 días"; si no, la lista se llenaba de notas de hace años.
      - En la nota: "Se le avisó el … · Último recordatorio el … (2 en total)", y el botón "Mandar recordatorio" cuando ya toca.
      - El mensaje tiene su propia plantilla en Configuración → Mensajes de WhatsApp.
    - **"No lo recogieron: se queda en el taller…"**, en el "Más" del aparato. Es un solo paso, no dos botones:
      - Razón opcional: No vino por él, No contesta o Dijo que lo dejaba.
      - Viene marcado "Pasarlo a Mis productos, en A partes", porque casi siempre es lo que no servía. Si sí sirve, desde Mis productos se regresa a la venta.
      - El aviso trae "Ver en Mis productos". El aparato queda como "Se quedó en el taller" (gris, con su ícono) y se puede regresar al taller.
      - En Estadísticas: "No los recogieron (se quedaron)".
    - **Configuración por secciones**, una a la vez, con un menú a la izquierda:
      - Cualquiera ve **Esta PC (letra y etiqueta), Papelera y Versión del programa**.
      - Con el PIN del encargado aparecen **Taller, Mensajes de WhatsApp, Recordatorios, Técnicos, Respaldos, PCs enlazadas, PIN, Historial y Traer datos**. Sin PIN ni se ven.
      - Mientras el encargado sigue trabajando, el permiso no se acaba: se cierra a los 5 minutos sin usarlo, no a media edición. También "Bloquear".
      - Guardar una sección ya no pisa lo que se escribe en otra.
    - Si una PC tiene una versión más nueva que la principal, en vez de "Ruta no encontrada" dice: "Esta función todavía no está en la PC principal: actualízala o cierra y abre el programa".

## 2. Reglas de color

Antes el rojo se usaba para todo (botón principal, casilla activa, lo elegido, errores y borrar), y un error de verdad ya no resaltaba. Ahora cada color tiene un solo trabajo:

| Color                              | Para qué                                                | Ejemplos                                                                               |
| ---------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| **Rojo Chentel**                   | Solo la marca y la acción principal del programa        | Logo, "CHENTEL", botón "Nueva nota"                                                    |
| **Negro (tinta)**                  | Botones principales y lo elegido                        | "Guardar", "Entregar", "Descontar 3"; la letra o forma elegida; el teléfono de la nota |
| **Azul**                           | Solo el marco de donde está el cursor (teclado)         | La casilla en la que se escribe                                                        |
| **Rojo de error**                  | Errores y borrar                                        | "No se pudo…", "Mandar a la Papelera", cantidades negativas en Estadísticas            |
| **Verde / ámbar / gris**           | Estados (siempre con palabra e ícono, nunca solo color) | En taller, Listo, Entregado; avisos de "revisa esto"                                   |
| **Azul y naranja de las gráficas** | Solo en las gráficas: reparaciones y ventas             | Revisados con el validador de paletas: se distinguen también con daltonismo            |

Reglas que se siguen en todo el programa:

- El texto va en negro o gris, nunca en el color de una gráfica o de un estado.
- Un número que es una pérdida lleva signo (−$530) además del rojo.
- Lo que se puede elegir se ve como botón con borde; lo elegido, relleno negro con palomita.
- Las ligas van subrayadas, en el color del texto.

**Apariencia, desde la sesión 5** (inspirada en la Configuración de Windows 11):

- Fondo gris claro, tarjetas blancas con borde fino, esquinas de 8 px en tarjetas y ventanas y de 4 px en botones y campos.
- Los avisos que se quedan en la pantalla son barras de color con ícono: rojo (error), amarillo (revisa esto), verde (listo) y gris (información). El texto siempre va en negro.
- En las ventanas, los botones van abajo a la derecha, en una franja gris.
- Todas las pantallas empiezan en la misma orilla que el título.
- Cuando no cabe, se reduce a íconos o al nombre corto; la palabra completa sale al pasar el mouse.

**El programa siempre dice qué está pasando:**

- Mientras carga, guarda o imprime, lo dice arriba y en el botón.
- Al terminar, sale un aviso. Si falla, dice por qué y qué hacer.
- Si algo no se pudo cargar, no dice "No hay…": dice que falló y trae "Intentar otra vez".
- Si un botón está gris, dice qué falta.
- Si hay cambios sin guardar, pregunta antes de salir.

## 3. Estadísticas: qué cuenta y qué no

Pantalla nueva en el menú, **"Estadísticas"**. Pide el PIN del encargado (son las cuentas del negocio).

**En el taller** (desde la sesión 5 también cambia con el periodo: cuenta lo que entró en él y sigue sin entregar):

- En reparación.
- Listos esperando al cliente, y cuánto se cobraría al entregarlos.
- Pendientes de hoy, de esta semana, de este mes…, y de cuántos que entraron.

Antes contaba todo lo que seguía abierto, y las notas del programa anterior que nunca se cerraron no dejaban ver lo que falta.

**El periodo:** Hoy, Esta semana (desde el lunes), Este mes, Mes pasado, Este año o Todo. También se puede dar clic en un mes de la gráfica.

**Lo que cambia con el periodo:**

- **Entró:** lo cobrado en reparaciones más lo vendido de productos.
- **Se gastó en compras:** productos y partes que se dieron de alta.
- **Entró menos lo que se compró.** Dice claro que no es la ganancia final (no hay renta, sueldos ni luz).
- **Gráfica de los últimos 12 meses:** barras de reparaciones y ventas, con "Ver como tabla" (también trae compras y la diferencia de cada mes).
- **Reparaciones:**
  - recibidos y cancelados;
  - entregados arreglados y devueltos sin arreglo;
  - cobrado y promedio por aparato;
  - piezas usadas en lo entregado y "cobrado menos piezas";
  - tiempo típico para tenerlo listo y para que lo recojan (la mediana: un equipo olvidado no la descompone);
  - garantías que regresaron y lo que costaron en piezas;
  - por técnico y por tipo de aparato.
- **Mis productos:**
  - unidades vendidas, vendido, lo que costaron y la ganancia;
  - ventas por menos de lo que costó (aviso);
  - lo que se compró y lo que se mandó a partes;
  - lo que hay para vender: lo que costó y lo que se espera sacar;
  - los 5 que más dejaron.
- **Partes:** piezas compradas, piezas usadas (y cuántas con equipo anotado) e inventario de hoy.

**Cómo se cuenta** (también está en la pantalla, al final):

- **Cobrado** = el costo final de cada aparato el día que se entregó. El programa no guarda anticipos ni pagos aparte.
- Si se entregó un aparato **sin costo final**, no cuenta y sale un aviso con cuántos son.
- **Lo que costó un producto** = su compra más las refacciones, repartidas entre las unidades del lote.
- **Piezas:** solo las que se descuentan con "Usé…". Para que cuenten en una reparación hay que escribir el ID del equipo.
- **Compras:** por la fecha en que se dieron de alta en el programa. Lo que se usó antes de esta versión no quedó guardado, así que las compras viejas de partes pueden salir más chicas.
- Lo que está en la Papelera no cuenta.

**Lo que no se puede saber con lo que guarda el programa** (para no inventar números):

- Anticipos y pagos parciales, y si se pagó en efectivo o con tarjeta.
- Gastos del taller (renta, luz, sueldos, herramienta).
- Cuándo se canceló una reparación (solo que se canceló).
- Las piezas que se compran por fuera para una reparación sin darlas de alta en Partes.

## 4. Lo que está bien y hay que cuidar

- **Nueva nota en 4 pasos numerados**, con "Falta: …" abajo. Agrupar ayuda a recordar (Miller) y la lista de lo que falta enseña cuánto queda (ley del gradiente de la meta).
- **Atajos:** cada tecla sale junto a lo que hace, así que nadie tiene que aprendérselas. F2 a F8 van a cada parte del programa, en el orden del menú. F9 presiona el botón negro (guardar, imprimir, entregar). Esc regresa y F1 enseña la lista. Enter en el buscador abre la nota si hay un solo resultado.
- **El estado se ve de tres formas:** franja, fondo y palabra. No depende solo del color, y eso ayuda a quien no distingue bien los colores.
- **Borrar no es definitivo:** todo pasa por la Papelera y pide confirmar.
- **Cambios en vivo entre las dos PCs**, con avisos de respaldo, de WhatsApp y de versión.
- **Etiqueta:** "Así va a salir" antes de imprimir y prueba con marco.
- **Buscador que entiende el taller:** "1012-B", un nombre, un teléfono o un aparato.

## 5. Lo que falta, por prioridad

Cada punto dice qué pasa, qué regla rompe, qué propongo y cuánto trabajo lleva (chico, mediano o grande).

**Ya hechos (sección 1):** 1, 2, 3, 5, 9, 10, 11, 13, 14 y 15. El 7 está a medias: ya existe "Se quedó en el taller", falta marcar varios a la vez. El 4 está hecho solo para "Usé…"; falta para "Marcar como listo", "Entregar" y la Papelera.

### Prioridad 1: se nota todos los días

**1. ✓ Hecho. El rojo se usa para todo.** _(Von Restorff, consistencia, prevenir errores)_

- **Qué pasa:** son rojos el botón principal, la casilla donde escribes (el marco), lo elegido (letra "Compacto", "Forma 1", el teléfono de la nota), las casillas marcadas, los errores y los botones de borrar.
- **Por qué importa:** un campo vacío con marco rojo parece que tiene un error. Si todo es rojo, el rojo de un error de verdad ya no llama la atención.
- **Propuesta:** el rojo, solo para errores y para borrar. El marco de la casilla activa y lo elegido, en azul. Para el botón principal hay dos caminos; ver la pregunta 1.
- **Trabajo:** chico a mediano. Se cambia en un solo lugar: los colores del tema.

**2. ✓ Hecho. Al entregar no queda claro cuánto cobrar.** _(prevenir errores, pico y final)_

- **Qué pasa:** si el aparato no tiene costo final, la casilla muestra el costo de revisión en gris, por ejemplo "$ 500". Parece que ya está puesto, pero está vacía. Si se deja así, la nota queda sin costo final y no sale "A cobrar".
- **Propuesta:**
  - Poner ya el costo de revisión en la casilla, para cambiarlo si es otro.
  - Mostrar siempre **"A cobrar: $…"** en grande.
  - Es el final del trámite con el cliente: lo que más se recuerda.
- **Trabajo:** chico.

**3. ✓ Hecho (con PIN para lo del encargado). Configuración es una sola página muy larga.** _(Hick, reconocer en vez de recordar, región común)_

- **Qué pasa:** son 12 tarjetas, una tras otra, unas 6 pantallas para abajo. Para encontrar "Respaldos" o "PIN" hay que bajar y buscar. Se mezcla lo que vale para las dos PCs (mensajes, técnicos) con lo de esta PC (letra, impresora).
- **Propuesta:** un menú a la izquierda dentro de Configuración, y en cada sección decir si es de "Esta PC" o de "Las dos PCs".
  - Taller
  - Mensajes
  - Técnicos
  - Etiquetas
  - Esta PC
  - Respaldos y seguridad
  - Historial y Papelera
  - Programa
- **Trabajo:** mediano.

**4. A medias (falta todo menos "Usé…"). Lo que se hace con un clic no se puede deshacer en el momento.** _(control y libertad)_

- **Qué pasa:** "Usé 1", "Marcar como listo", "Entregar" y "Mandar a la Papelera" no se pueden deshacer ahí mismo. "Regresar al taller" existe en "Más", pero solo mientras no se haya entregado; lo ya entregado no se puede regresar (corregido el 25 de diciembre). Un clic de más en "Usé 1" descuenta una pieza sin que nadie lo note.
- **Propuesta:** que el aviso traiga un botón **"Deshacer"** por unos 10 s.
- **Trabajo:** mediano (cada acción necesita su forma de regresar).

**5. ✓ Hecho. No avisa si el cliente ya tiene equipos en el taller.** _(prevenir errores)_

- **Qué pasa:** al elegir al cliente en "Nueva nota" no dice qué tiene ya aquí. A veces viene a recoger, no a dejar.
- **Propuesta:** "Ya tiene 2 equipos aquí: ID-1234 (listo para entregar)", con botón para abrir esa nota.
- Ya estaba en la auditoría anterior (punto 4).
- **Trabajo:** chico.

### Prioridad 2: mostrador más rápido

**6. Entregar desde la lista.** En "Listos para entregar", un botón "Entregar" en cada renglón, sin abrir la nota. _(atajos, Fitts)_ Mediano.

**7. A medias (ya existe "Se quedó en el taller", uno por uno). Limpiar "+90 días".** Marcar varios a la vez, y un estado "No lo recogieron" para cerrarlos sin borrarlos. _(atajos)_ Mediano.

**8. Imprimir la etiqueta sola al guardar la nota.** Una opción en Etiquetas: "Imprimir la etiqueta al guardar". Hoy hay que darle al botón en la pantalla de "Nota guardada". Es un clic menos por equipo. _(atajos)_ Chico.

**9. ✓ Hecho. Ctrl+F para buscar, desde cualquier pantalla.** Es lo que todos esperan en Windows _(Jakob)_. En las listas pondría el cursor en el buscador; en otras pantallas iría al buscador de Notas. Chico.

**10. ✓ Hecho. La lista de aparatos sugeridos se abre sola** al elegir al cliente y tapa media pantalla (se vio en la captura de "Nueva nota"). Que se abra solo al escribir o con la flecha ↓. _(control del usuario)_ Chico.

### Prioridad 3: claridad y detalles

**11. ✓ Hecho. "Falta: …" en color de alerta desde que se abre un diálogo** ("Nuevo cliente", "Nuevo producto"). Regaña antes de que se haya escrito algo. Propuesta: en gris, "Para guardar falta: …", y en naranja solo si se intenta guardar. En "Nuevo cliente" además queda apretado en 3 renglones junto a los botones. _(prevenir errores, pantalla limpia)_ Chico.

**12. Detalle de la nota con cosas repetidas** (✓ hecho el título: "Notas › ID-1010" con flecha para regresar; siguen los dos "Más" y el ID repetido):

- El título de arriba dice "Detalle de nota", luego "← Notas" y luego el ID en grande.
- Con un solo aparato, el ID y el estado salen dos veces.
- Hay dos botones "Más": el de la nota y el del aparato, y no se sabe cuál es cuál.

Propuesta: arriba "Notas › ID-1010"; con un aparato, una sola tarjeta; los menús, "Más de la nota" y "Más de este aparato". _(pantalla limpia, reconocer)_ Mediano.

**13. ✓ Hecho. Fechas de cada paso:** "Listo el 3 dic", "Entregado el 5 dic", debajo de Recibido → Listo → Entregado. Hoy solo se ve la fecha de recibido. _(estado visible)_ Chico.

**14. ✓ Hecho. Ficha del cliente:**

- Primero sus notas y después sus datos, o los datos plegados. Casi siempre se abre para ver qué ha traído, no para cambiarle el nombre.
- El teléfono sale sin espacios (0000001009): mostrarlo como en el resto del programa.

Ya estaban en la auditoría anterior (puntos 12 y 13). Chico.

**15. ✓ Hecho. Botones chicos:** la × de los diálogos (unos 14 px con la letra Compacto, sin espacio alrededor) y "Cambiar número", que es texto chico junto al teléfono. Propuesta: la × de 40 px y "Cambiar número" como botón. _(Fitts; técnicos mayores)_ Chico.

**16. Errores técnicos en inglés.** El de cancelar ya se quitó. Otros, de la impresora o de WhatsApp, todavía pueden llegar tal cual. Propuesta: traducirlos y decir qué hacer ("Revisa que la DYMO esté prendida y con etiquetas"). _(errores claros)_ Chico.

**17. A medias (F1 ya enseña los atajos). No hay ayuda dentro del programa.** Propuesta: una sección "Ayuda" con instrucciones cortas: imprimir la prueba, vincular WhatsApp, activar respaldos, enlazar la otra PC y los atajos. _(ayuda y documentación)_ Mediano.

**18. De la auditoría anterior, siguen pendientes:**

- La hora falsa ("12:00 p.m.") de las notas traídas.
- Juntar clientes repetidos.
- Guardar el nombre viejo al corregir un nombre mal escrito.
- El comprobante para el cliente.

## 6. Casos de uso, trámite por trámite

Lo que pasa de verdad en el mostrador y en el banco de trabajo, y si el programa lo cubre. **✓** ya está, **½** a medias, **✗** falta. Cada falta dice qué propongo y qué tan grande es.

### 6.1 Recibir un equipo

| Caso                                               | Hoy                                                                                  | Propuesta                                                                                                                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cliente nuevo o que ya vino                        | ✓ Buscador por nombre o teléfono, alta rápida                                        | —                                                                                                                                                                 |
| El cliente ya tiene equipos aquí y viene a recoger | ✓ Aviso con "Abrir nota" (nuevo)                                                     | —                                                                                                                                                                 |
| Trae varios aparatos                               | ✓ Varios en una nota (A, B, C)                                                       | —                                                                                                                                                                 |
| Deja accesorios (control, cargador, cable, funda)  | ✓ "¿Dejó algo más?": un campo con lo común de cada aparato (nuevo); sale al entregar | Falta imprimirlo en un comprobante para el cliente                                                                                                                |
| Celular con contraseña o patrón                    | ✗ Nada                                                                               | Campo "Contraseña o patrón" que **no** sale en la etiqueta ni en WhatsApp. Mediano (es dato delicado: no va en los respaldos sin cifrar, y estos ya van cifrados) |
| El cliente pide fecha de entrega                   | ✗ Nada                                                                               | "Prometido para" (opcional) y que la lista resalte lo que vence hoy. Chico                                                                                        |
| Deja anticipo                                      | ✓ "¿Dejó anticipo?" (nuevo); se descuenta al entregar                                | —                                                                                                                                                                 |
| Llevarse un papel                                  | ½ Etiqueta para el equipo; no hay comprobante para el cliente                        | Comprobante en la misma DYMO o en hoja, con folio, aparato, falla, accesorios, anticipo y condiciones. Mediano                                                    |

### 6.2 Revisar y cotizar

| Caso                                        | Hoy                                                                              | Propuesta                                                                                                                   |
| ------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Hay que esperar una pieza                   | ✗ Sigue como "En taller", igual que lo que nadie ha visto                        | Estado "Esperando pieza" (con nota de qué pieza). Mediano                                                                   |
| Hay que esperar a que el cliente diga si sí | ✗ Igual                                                                          | Estado "Esperando respuesta" y un mensaje de WhatsApp de **presupuesto** ("Su tele queda en $850, ¿la reparamos?"). Mediano |
| Costo de revisión vs. presupuesto           | ✓ Es lo que se cobra por revisar (respuesta 6); sin arreglo se cobra al devolver | Si se quiere, un "Presupuesto" aparte para el mensaje de "¿lo reparamos?"                                                   |
| No tiene arreglo                            | ✓ "No tiene arreglo" y "Devolver al cliente"                                     | —                                                                                                                           |

### 6.3 Reparar

| Caso                                         | Hoy                                        | Propuesta                                                                                               |
| -------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Usar varias piezas                           | ✓ "Usé…" con cantidad y "Deshacer" (nuevo) | —                                                                                                       |
| Anotar en qué equipo se usaron               | ✓ ID del equipo en "Usé…" (nuevo)          | Botón "Usé piezas" dentro de la nota, buscando la pieza por nombre. Así no hay que ir a Partes. Mediano |
| Pieza comprada por fuera para esa reparación | ✗ No queda en ningún lado                  | En "Marcar como listo": "Piezas que compré para esto: $…". Cuenta en Estadísticas. Chico                |
| Qué técnico la reparó                        | ✓ "Reparó"                                 | —                                                                                                       |
| Se acaba una pieza que siempre se usa        | ✗ Se ve hasta que dice "Agotada"           | "Avisar cuando queden menos de N" por pieza, y una pestaña "Por acabarse". Chico                        |

### 6.4 Avisar y entregar

| Caso                       | Hoy                                               | Propuesta                                                                                  |
| -------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Avisar que está listo      | ✓ WhatsApp con un clic                            | —                                                                                          |
| Cobrar lo correcto         | ✓ "A cobrar" en grande, menos el anticipo (nuevo) | —                                                                                          |
| Forma de pago              | ✗ Nada                                            | Efectivo / tarjeta / transferencia al entregar, para el corte del día. Chico, si se quiere |
| Entregar sin abrir la nota | ✗                                                 | "Entregar" en cada renglón de "Listos" (punto 6). Mediano                                  |
| Se entregó por error       | ✗ No se puede regresar (corregido el 25 dic)      | "Deshacer" en el aviso de entregado (punto 4). Mediano                                     |

### 6.5 Lo que no recogen

| Caso                          | Hoy                                                                  | Propuesta                                                  |
| ----------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------- |
| Ver qué está olvidado         | ✓ Pestaña "+90 días" y, en Estadísticas, cuánto dinero está detenido | —                                                          |
| Recordarle al cliente         | ✓ Aviso de a quién toca y "Mandar recordatorio" (nuevo, nunca solo)  | —                                                          |
| Cerrar los que nunca vinieron | ✓ "Se quedó en el taller" → Mis productos, A partes (nuevo)          | Marcar varios a la vez desde "+90 días" (punto 7). Mediano |

### 6.6 Garantía

| Caso                               | Hoy                                                                       | Propuesta                                   |
| ---------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------- |
| Regresa dentro de la garantía      | ✓ "Entrada por garantía" crea la nota ligada                              | —                                           |
| Saber cuánto cuestan las garantías | ✓ En Estadísticas: cuántas regresaron y lo que costaron en piezas (nuevo) | —                                           |
| Garantía distinta por aparato      | ✗ Una sola (30 días)                                                      | Días por tipo de aparato (sección 7). Chico |

### 6.7 Mis productos y Partes

| Caso                                          | Hoy                                                                            | Propuesta                                     |
| --------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------- |
| Compré un lote, vendo de a uno                | ✓ Costo repartido entre las unidades                                           | —                                             |
| ¿Gané o perdí con un producto?                | ✓ Ganancia por producto y en Estadísticas (nuevo: ventas por debajo del costo) | —                                             |
| Desarmar un producto para piezas              | ✓ "Mandar a partes" y "Regresar de partes"                                     | —                                             |
| Pieza del inventario usada en un producto mío | ✗ Se descuenta, pero no se suma a las refacciones del producto                 | En "Usé…", opción "En un producto mío". Chico |
| Cuántas compré originalmente de una pieza     | ½ Desde esta versión sí (lo usado queda guardado); antes no                    | —                                             |

### 6.8 El negocio

| Caso                                   | Hoy                                            | Propuesta                                                                                                                   |
| -------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| ¿Cuánto entró hoy, este mes, este año? | ✓ Estadísticas (nueva)                         | —                                                                                                                           |
| Corte de caja del día                  | ½ Estadísticas → "Hoy" da lo cobrado y vendido | Si se guarda la forma de pago (6.4), un "Corte del día" imprimible. Mediano                                                 |
| ¿Quién repara más?                     | ✓ Por técnico, en Estadísticas                 | —                                                                                                                           |
| Gastos del taller                      | ✗                                              | Fuera del alcance a propósito: el programa no es contabilidad. Si se quiere, una lista simple de gastos del mes. Pregunta 7 |
| Que un técnico no vea las cuentas      | ✓ Estadísticas pide el PIN (respuesta 5: bien) | —                                                                                                                           |

### 6.9 Las dos PCs, respaldos y fallas

| Caso                          | Hoy                                                         | Propuesta                                                                                 |
| ----------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Dos PCs al mismo tiempo       | ✓ Cambios en vivo y aviso si la principal se apaga          | —                                                                                         |
| Se descompone la PC principal | ✓ Respaldos cifrados y copia diaria en la otra PC           | **Activar los respaldos**: en las pruebas todavía sale "Los respaldos no están activados" |
| Se va la luz a media nota     | ½ Lo guardado queda; lo que se estaba escribiendo se pierde | Guardar el borrador de "Nueva nota" cada pocos segundos. Mediano                          |
| WhatsApp se desconecta        | ✓ Aviso arriba y mensajes en cola                           | —                                                                                         |

## 7. Configuración más completa: casos de uso que hoy no se cubren

Hoy se puede configurar:

- técnicos;
- nombre del taller, horario y días de garantía;
- los 3 mensajes de WhatsApp;
- tamaño de letra;
- etiqueta DYMO;
- respaldos;
- PIN;
- PCs enlazadas;
- historial y Papelera;
- traer datos del programa anterior.

Lo que falta, según lo que pasa en el taller:

| Caso de uso                                            | Hoy                                                          | Propuesta                                                                                                         |
| ------------------------------------------------------ | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Entra mucho equipo y cada clic cuenta                  | La etiqueta se imprime con un botón aparte                   | "Imprimir la etiqueta al guardar" y cuántas copias salen de fábrica (1 o 2)                                       |
| El cliente no viene a recoger                          | ✓ Hecho: días para recordar y su mensaje, en Configuración   | —                                                                                                                 |
| Cada taller mide distinto lo "tardado"                 | 15 días (negritas) y 90 días ("+90 días") fijos en el código | Elegir los dos números en Configuración                                                                           |
| Garantía distinta por aparato                          | Una sola: 30 días                                            | Días de garantía por tipo de aparato (por ejemplo, celulares 15, teles 30)                                        |
| Los botones de aparatos de "Nueva nota"                | Fijos: TV, Celular, Laptop…                                  | Elegir cuáles salen como botones y editar marcas y fallas sugeridas. El servidor ya lo permite; falta la pantalla |
| El cliente pregunta dónde están o a qué número llamar  | Los mensajes solo llevan nombre y horario                    | Teléfono y dirección del taller, para usarlos en mensajes y en un comprobante                                     |
| Cada PC se usa distinto (mostrador o banco de trabajo) | La pestaña de Notas al abrir es siempre "Todas"              | Elegirla por PC                                                                                                   |
| Cosas que solo hace el encargado                       | ✓ Lo del encargado en Configuración ya solo se ve con PIN    | Si se quiere: elegir qué otras acciones piden PIN (borrar, cambiar costos…)                                       |
| Avisos de WhatsApp                                     | "Avisar al cliente" viene prendido siempre                   | Elegir si viene prendido o apagado de fábrica                                                                     |

## 8. Orden que propongo

1. **1.0.3** (publicada el 23 dic): todo lo de la sección 1, con la segunda y la tercera ronda.
2. **Mostrador:** entregar desde la lista (6), "Deshacer" en entregar y marcar listo (4), "Prometido para" (6.1) y marcar varios "Se quedó en el taller" en "+90 días" (7).
3. **Dinero bien contado:** forma de pago para el corte del día (6.4), piezas compradas por fuera (6.3), "Usé piezas" desde la nota (6.3).
4. **Estados nuevos:** "Esperando pieza" y "Esperando respuesta" con mensaje de presupuesto (6.2).
5. **Comprobante** para el cliente con lo que dejó y el anticipo (6.1).
6. **Ayuda** (17) y lo pendiente de la auditoría anterior (18).

## 9. Preguntas para el usuario

Respuestas del 23 de diciembre:

1. ~~Botón principal~~: se decidió negro. El rojo queda para el logo, "Nueva nota", los errores y borrar.
2. **Configuración:** "más robusta, pero que solo muestre lo que debe; lo de encargado, solo el encargado". Hecho (sección 1, punto 11). **Sigue abierto:** de la tabla de la sección 7, ¿cuáles opciones nuevas sirven?
3. **Recordatorios:** "que se me den recordatorios y la opción de mandarlos, pero que no se haga automáticamente". Hecho: aviso a los 7 días (se cambia) y se vuelve a sugerir 7 días después del último.
4. **Lo que no recogen:** se queda en el taller para partes o venta, casi siempre porque no servía, "no necesitamos dos botones". Hecho: un solo paso que lo manda a "A partes".
5. **Estadísticas con PIN:** "está bien".
6. **Costo de revisión:** "depende de lo que se revisó". Se toma como lo que se cobra por revisar; sin arreglo, se cobra al devolver.
7. **Anticipos:** "a veces; casi nunca, porque no se pide, pero hay quien prefiere dejarlo y no se niega". Hecho, opcional. **Sigue abierto:** ¿les sirve anotar si pagaron en efectivo o con tarjeta, para el corte del día?
8. **Lo que más falta:** accesorios ("dejó cargador, control, con base, con antena…"). Hecho.

Tercera ronda (mismo día):

9. **Accesorios:** "no quiero botones para los accesorios, solo un campo donde se detalla qué dejó y que sugiere opciones comunes de acuerdo al aparato". Y "si se entrega algo, claro que se entrega lo que dejó también". Hecho: un campo con sugerencias por aparato; al entregar solo se muestra en el renglón, sin aviso.
10. **Precio al entregar:** "que todo al ser entregado se ponga el precio que se pagó de trabajo o revisión, sea lo que sea, y una advertencia si se entrega sin precio, a menos que no haya jalado o se haya regresado". Hecho: precio de cada aparato en el diálogo de entregar; pregunta antes de entregar sin precio, salvo lo que no tuvo arreglo y las garantías. **Por confirmar:** "se haya regresado" se tomó como garantía (el aparato regresó); si quiso decir otra cosa, se ajusta.
