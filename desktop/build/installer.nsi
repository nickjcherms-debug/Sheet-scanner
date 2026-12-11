; Sheet Scanner installer: per-user (no admin rights), keeps user data on upgrade and by default on uninstall.
Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"
!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!define APP "Sheet Scanner"
!define EXE "Sheet Scanner.exe"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\SheetScanner"

Name "${APP}"
OutFile "..\dist\Sheet Scanner Setup ${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\${APP}"
InstallDirRegKey HKCU "${UNKEY}" "InstallLocation"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "${APP} ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "FileDescription" "${APP} installer"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Copyright 2026"

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TEXT "This will install ${APP} ${VERSION} for your Windows account. Administrator rights are not needed.$\r$\n$\r$\nIf ${APP} is already installed it will be updated. Your assessments, answer keys, scores and backups are kept.$\r$\n$\r$\nClick Next to continue."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Open ${APP} now"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!define MUI_COMPONENTSPAGE_TEXT_TOP "Choose what to remove. Your assessments, scores and backups are kept unless you tick the second box."
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_COMPONENTS
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

!macro CheckClosedBody
  retry:
  ClearErrors
  IfFileExists "$INSTDIR\${EXE}" 0 done
  Rename "$INSTDIR\${EXE}" "$INSTDIR\${EXE}.check"
  ${If} ${Errors}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "${APP} is open. Close it, then click Retry." IDRETRY retry
    Quit
  ${EndIf}
  Rename "$INSTDIR\${EXE}.check" "$INSTDIR\${EXE}"
  done:
!macroend
Function CheckClosed
  !insertmacro CheckClosedBody
FunctionEnd
Function un.CheckClosed
  !insertmacro CheckClosedBody
FunctionEnd

Section "Install"
  SetOutPath "$INSTDIR"
  Call CheckClosed
  ; remove the previous program files only (user data lives in %APPDATA%\${APP})
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  File /r "..\dist\win-unpacked\*.*"
  WriteUninstaller "$INSTDIR\Uninstall ${APP}.exe"
  CreateShortCut "$SMPROGRAMS\${APP}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
  CreateShortCut "$DESKTOP\${APP}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "Publisher" "Sheet Scanner"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\${EXE},0"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall ${APP}.exe"'
  WriteRegStr HKCU "${UNKEY}" "QuietUninstallString" '"$INSTDIR\Uninstall ${APP}.exe" /S'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
  WriteRegDWORD HKCU "${UNKEY}" "EstimatedSize" 280000
SectionEnd

Section "un.${APP} program" SecProg
  SectionIn RO
  Call un.CheckClosed
  Delete "$SMPROGRAMS\${APP}.lnk"
  Delete "$DESKTOP\${APP}.lnk"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNKEY}"
SectionEnd

Section /o "un.Also delete my assessments, scores and backups" SecData
  RMDir /r "$APPDATA\${APP}"
SectionEnd
