# Sacar una versión nueva de Electrónica Chentel

Las dos PCs del taller se actualizan solas desde los _Releases_ de GitHub. Una versión
nueva **solo les llega cuando el dueño la publica**: GitHub la arma y la deja en borrador.

## Pasos

1. **El dueño pide la versión** ("saca la versión"). Antes, todo debe estar en `main` y
   las pruebas en verde (`npm test`, `npm run typecheck`).
2. **Subir el número** en `package.json`, sin crear la etiqueta todavía:
   - arreglos pequeños: `npm version patch --no-git-tag-version` (1.0.0 → 1.0.1);
   - funciones nuevas: `npm version minor --no-git-tag-version` (1.0.1 → 1.1.0).
3. **Commit y etiqueta** (preguntando antes al dueño, como siempre):
   ```
   git commit -am "Versión 1.0.1"
   git tag v1.0.1
   git push origin main v1.0.1
   ```
   La etiqueta debe ser igual a la versión de `package.json` con una `v` adelante; si no,
   GitHub Actions se detiene con un aviso.
4. **GitHub Actions** (workflow "Windows") corre las pruebas en Windows, arma
   `chentel-1.0.1-setup.exe` y crea un **Release en borrador** con el instalador,
   `latest.yml` y el `.blockmap`. Tarda unos 5 minutos.
5. **El dueño lo revisa y lo publica**: en GitHub → _Releases_ → el borrador `v1.0.1` →
   escribir qué cambió (en español, para el taller) → **Publish release**.
6. **Las PCs** lo bajan solas en las siguientes 4 horas, o al abrir el programa. Arriba
   sale "Hay una versión nueva del programa"; se instala al cerrar el programa o con
   **Reiniciar y actualizar**. Windows pide permiso de administrador: dar "Sí".

## Cosas a saber

- **Las dos PCs deben quedar en la misma versión.** Si una se actualiza antes, la
  secundaria muestra "Las dos PCs tienen versiones distintas" y dice cuál actualizar
  (con el botón "Actualizar esta PC" si es ella la que quedó atrás).
- **Las migraciones solo van hacia adelante.** La principal actualiza su base al abrir
  (antes guarda una copia en `antes-de-actualizar/`). Una versión vieja ya no abre una base
  nueva: avisa que hay que actualizar y no cambia nada.
- **Un borrador no le llega a nadie.** Si algo sale mal antes de publicarlo, basta con
  borrar el borrador y la etiqueta (`git push origin :v1.0.1`) y empezar otra vez.
- **Dos borradores con la misma etiqueta** (pasó con v1.0.1, antes de que el workflow creara
  el borrador primero): uno trae el `.exe` y `latest.yml`, el otro solo el `.blockmap`.
  Pasar el `.blockmap` al borrador completo, borrar el otro y publicar el completo.
- **Hasta la 1.0.3 las PCs bajaban la versión pero nunca la instalaban.** El programa está
  instalado para toda la PC, así que el instalador necesita permiso de administrador, y
  `latest.yml` no lo decía (`isAdminRightsRequired`): el actualizador abría el instalador sin
  permiso, Windows lo rechazaba y el programa ya se había cerrado. Desde la 1.0.4,
  `nsis.packElevateHelper: true` hace que `latest.yml` lo diga y el instalador se abre con
  `elevate.exe` (Windows pregunta "¿Permites cambios?": dar "Sí"). Lo lee la PC de la versión
  **nueva**, así que hasta una 1.0.1 instala bien la 1.0.4. GitHub Actions revisa que esa
  línea venga en cada versión.
- **Si algo falla al actualizar**, Configuración → Versión del programa dice por qué (ya no
  culpa siempre al internet), con el detalle en chiquito y el botón "Bajar el instalador a
  mano". En la PC, el registro está en `%APPDATA%\Electronica Chentel\logs\main.log`
  (renglones `[update]`).
- **Una versión publicada no se debe borrar** si alguna PC ya la bajó: mejor sacar la
  siguiente (1.0.2) con el arreglo.
- **Primera instalación:** se baja `chentel-<versión>-setup.exe` del Release publicado (o
  del _artifact_ de una corrida de Actions para probar). Sin firma digital, Windows dice
  "Windows protegió su PC": _Más información → Ejecutar de todas formas_.
- El repo es **público**: el Release (instalador incluido) lo puede ver cualquiera.
