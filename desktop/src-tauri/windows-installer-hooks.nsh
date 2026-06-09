!macro NSIS_HOOK_PREINSTALL
  DetailPrint "Stopping running SantiCode sidecars..."
  nsExec::ExecToLog 'taskkill /F /T /IM santicode-sidecar-x86_64-pc-windows-msvc.exe'
  Pop $0
  nsExec::ExecToLog 'taskkill /F /T /IM santicode-sidecar-aarch64-pc-windows-msvc.exe'
  Pop $0
  nsExec::ExecToLog 'taskkill /F /T /IM santicode-sidecar.exe'
  Pop $0
  Sleep 1000
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  DetailPrint "Stopping running SantiCode processes..."
  nsExec::ExecToLog 'taskkill /F /T /IM santicode-desktop.exe'
  Pop $0
  nsExec::ExecToLog 'taskkill /F /T /IM santicode-sidecar-x86_64-pc-windows-msvc.exe'
  Pop $0
  nsExec::ExecToLog 'taskkill /F /T /IM santicode-sidecar-aarch64-pc-windows-msvc.exe'
  Pop $0
  nsExec::ExecToLog 'taskkill /F /T /IM santicode-sidecar.exe'
  Pop $0
  Sleep 1000
!macroend
