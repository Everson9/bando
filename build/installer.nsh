; Close any running Bando before installing/updating. The default electron-builder check asks the
; app to close and gives up with "Não é possível fechar o Bando" when a process lingers.
!macro customCheckAppRunning
  nsExec::Exec 'taskkill /F /T /IM "Bando.exe"'
  Sleep 800
!macroend
