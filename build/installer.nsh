; Electrónica Chentel: regla del firewall de Windows para que la otra PC del
; local alcance a la PC principal (HTTPS 47800 y búsqueda UDP 47801).
; Solo aplica a redes "Privadas". Si la red de Windows está como "Pública", la
; regla no aplica: el asistente debe explicar cómo cambiarla (se prueba en la fase D).
; netsh necesita permisos de administrador: con la instalación por usuario puede
; fallar sin avisar, y entonces Windows pregunta la primera vez que la app escucha
; en la red. La fase D decide si la instalación es por máquina.

!macro customInstall
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="Electronica Chentel"'
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="Electronica Chentel" dir=in action=allow program="$INSTDIR\chentel.exe" enable=yes profile=private'
!macroend

!macro customUnInstall
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="Electronica Chentel"'
!macroend
