; Close any running Bando before installing/updating. The default electron-builder check asks the
; app to close and gives up with "Não é possível fechar o Bando" when a process lingers.
; No /T: electron-updater starts this installer as a child of the old Bando.exe, so a tree kill
; could take the installer down with it when the app is slow to quit (leaving a call). /IM already
; catches every Bando process (renderer, GPU, utility are all Bando.exe). On an update, give the app
; a moment to quit on its own first.
!macro customCheckAppRunning
  ${if} ${isUpdated}
    Sleep 1500
  ${endIf}
  nsExec::Exec 'taskkill /F /IM "Bando.exe"'
  Sleep 800
!macroend
