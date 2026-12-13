Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
RequestExecutionLevel user

!ifndef VERSION | VERSION_NUMERIC | X64_EXE | ARM64_EXE | WEBVIEW2_SETUP | OUT_FILE
  !error "Build with installer/build.mjs, which defines VERSION, VERSION_NUMERIC, X64_EXE, ARM64_EXE, WEBVIEW2_SETUP and OUT_FILE."
!endif

!define PRODUCT_NAME "Chess Desktop"
!define PUBLISHER "vocal"
!define HOMEPAGE "https://chessdesktop.app"
!define EXE "chess-desktop.exe"
!define UNINSTALLER "Uninstall ${PRODUCT_NAME}.exe"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ChessDesktop"
; Must match settings::data_dir.
!define DATA_DIR "$LOCALAPPDATA\chess-desktop-native"
; electron-builder derives this from the Electron appId app.chessdesktop.client.
!define ELECTRON_GUID "a7e51e9e-48bd-5dbb-9d46-83cfa446d935"
!define WEBVIEW2_CLIENT "Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"

!include MUI2.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!include WinVer.nsh
!include x64.nsh
!include nsDialogs.nsh

Name "${PRODUCT_NAME}"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\${PRODUCT_NAME}"
InstallDirRegKey HKCU "${UNINSTALL_KEY}" "InstallLocation"
BrandingText "${PRODUCT_NAME} ${VERSION}"

VIProductVersion "${VERSION_NUMERIC}"
VIAddVersionKey "ProductName" "${PRODUCT_NAME}"
VIAddVersionKey "CompanyName" "${PUBLISHER}"
VIAddVersionKey "FileDescription" "${PRODUCT_NAME} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Copyright (c) 2026 ${PUBLISHER}"

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "sidebar.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "sidebar.bmp"
!define MUI_ABORTWARNING

Var Updated
Var ForceRun
Var PreviousLocation
Var KeepDesktopShortcut
Var DeleteAppDataCheckbox
Var DeleteAppData

!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfUpdated
!insertmacro MUI_PAGE_LICENSE "..\..\..\LICENSE"
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfUpdated
!insertmacro MUI_PAGE_DIRECTORY
!define MUI_PAGE_CUSTOMFUNCTION_PRE EnsureAppFolder
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION LaunchApp
!insertmacro MUI_PAGE_FINISH

UninstPage custom un.OptionsCreate un.OptionsLeave
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH

!insertmacro MUI_LANGUAGE "English"

!macro HasOption OPTION RESULT
  ClearErrors
  ${GetParameters} $R0
  ${GetOptions} $R0 "${OPTION}" $R1
  ${If} ${Errors}
    StrCpy ${RESULT} 0
  ${Else}
    StrCpy ${RESULT} 1
  ${EndIf}
!macroend

; Closes this installation's running app, asking first unless the install is silent.
!macro CloseApp UN
  Function ${UN}CloseApp
    System::Call 'kernel32::SetEnvironmentVariable(t "CHESS_DESKTOP_EXE", t "$INSTDIR\${EXE}")'
    StrCpy $1 `powershell -NoProfile -NonInteractive -Command "$$p = Get-Process -Name chess-desktop -ErrorAction SilentlyContinue | Where-Object { $$_.Path -eq $$env:CHESS_DESKTOP_EXE }`
    nsExec::Exec `$1; if ($$p) { exit 1 }"`
    Pop $0
    ${If} $0 != 1
      Return
    ${EndIf}
    MessageBox MB_OKCANCEL|MB_ICONINFORMATION "${PRODUCT_NAME} is running. Select OK to close it and continue." /SD IDOK IDOK +2
    Quit
    nsExec::Exec `$1; $$p | ForEach-Object { [void]$$_.CloseMainWindow() }; if ($$p) { Wait-Process -InputObject $$p -Timeout 10 -ErrorAction SilentlyContinue }; $$p | Where-Object { -not $$_.HasExited } | Stop-Process -Force"`
    Pop $0
  FunctionEnd
!macroend
!insertmacro CloseApp ""
!insertmacro CloseApp "un."

Function .onInit
  System::Call 'kernel32::CreateMutex(p 0, i 0, t "ChessDesktopSetup") p .r0 ?e'
  Pop $0
  ${If} $0 != 0
    MessageBox MB_ICONEXCLAMATION "${PRODUCT_NAME} Setup is already running." /SD IDOK
    Abort
  ${EndIf}
  ${IfNot} ${AtLeastWin10}
  ${OrIfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "${PRODUCT_NAME} requires 64-bit Windows 10 or later." /SD IDOK
    Abort
  ${EndIf}
  ; electron-builder wrote per-machine Electron keys to the 64-bit registry view.
  SetRegView 64
  !insertmacro HasOption "--updated" $Updated
  !insertmacro HasOption "--force-run" $ForceRun
  ReadRegStr $PreviousLocation HKCU "${UNINSTALL_KEY}" "InstallLocation"
FunctionEnd

Function SkipIfUpdated
  ${If} $Updated == 1
    Abort
  ${EndIf}
FunctionEnd

Function EnsureAppFolder
  ${If} $INSTDIR == $PreviousLocation
    Return
  ${EndIf}
  ${GetFileName} "$INSTDIR" $0
  ${If} $0 != "${PRODUCT_NAME}"
    StrCpy $INSTDIR "$INSTDIR\${PRODUCT_NAME}"
  ${EndIf}
FunctionEnd

!macro RemoveElectron ROOT MODE
  ReadRegStr $0 ${ROOT} "Software\${ELECTRON_GUID}" "InstallLocation"
  ReadRegStr $1 ${ROOT} "Software\Microsoft\Windows\CurrentVersion\Uninstall\${ELECTRON_GUID}" "UninstallString"
  ${If} $0 != ""
  ${AndIf} $1 != ""
  ${AndIf} ${FileExists} "$0\${UNINSTALLER}"
    DetailPrint "Removing the previous version of ${PRODUCT_NAME}"
    ; The uninstaller deletes its own folder, so run a copy. Electron's app data stays for the native app to import.
    CopyFiles /SILENT "$0\${UNINSTALLER}" "$PLUGINSDIR\electron-uninstall.exe"
    !if "${MODE}" == "/allusers"
      ExecShellWait "runas" "$PLUGINSDIR\electron-uninstall.exe" '/S --updated /allusers _?=$0'
    !else
      ExecWait '"$PLUGINSDIR\electron-uninstall.exe" /S --updated /currentuser _?=$0'
    !endif
    Delete "$PLUGINSDIR\electron-uninstall.exe"
  ${EndIf}
!macroend

Function HasWebView2
  ReadRegStr $0 HKLM "SOFTWARE\WOW6432Node\${WEBVIEW2_CLIENT}" "pv"
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    ReadRegStr $0 HKCU "Software\${WEBVIEW2_CLIENT}" "pv"
  ${EndIf}
  ${If} $0 == "0.0.0.0"
    StrCpy $0 ""
  ${EndIf}
FunctionEnd

Function InstallWebView2
  Call HasWebView2
  ${If} $0 != ""
    Return
  ${EndIf}
  DetailPrint "Installing Microsoft Edge WebView2 Runtime"
  File "/oname=$PLUGINSDIR\MicrosoftEdgeWebview2Setup.exe" "${WEBVIEW2_SETUP}"
  ExecWait '"$PLUGINSDIR\MicrosoftEdgeWebview2Setup.exe" /silent /install'
  Call HasWebView2
  ${If} $0 == ""
    MessageBox MB_ICONEXCLAMATION "${PRODUCT_NAME} needs the Microsoft Edge WebView2 Runtime, which could not be installed. Check your internet connection and run Setup again." /SD IDOK
  ${EndIf}
FunctionEnd

Function WriteShortcut
  Exch $0
  CreateShortCut "$0" "$INSTDIR\${EXE}" "" "$INSTDIR\icon.ico" 0
  Pop $0
FunctionEnd

Section "Install"
  InitPluginsDir
  Call CloseApp

  ; A desktop shortcut is added on first install. Updates keep the user's choice.
  StrCpy $KeepDesktopShortcut 0
  ${If} $PreviousLocation == ""
  ${AndIf} $Updated == 0
    StrCpy $KeepDesktopShortcut 1
  ${EndIf}
  ${If} ${FileExists} "$DESKTOP\${PRODUCT_NAME}.lnk"
    StrCpy $KeepDesktopShortcut 1
  ${EndIf}
  SetShellVarContext all
  ${If} ${FileExists} "$DESKTOP\${PRODUCT_NAME}.lnk"
    StrCpy $KeepDesktopShortcut 1
  ${EndIf}
  SetShellVarContext current

  !insertmacro RemoveElectron HKCU "/currentuser"
  !insertmacro RemoveElectron HKLM "/allusers"

  SetOutPath "$INSTDIR"
  ${If} ${IsNativeARM64}
    File "/oname=${EXE}" "${ARM64_EXE}"
  ${Else}
    File "/oname=${EXE}" "${X64_EXE}"
  ${EndIf}
  File "icon.ico"
  WriteUninstaller "$INSTDIR\${UNINSTALLER}"

  Call InstallWebView2

  Push "$SMPROGRAMS\${PRODUCT_NAME}.lnk"
  Call WriteShortcut
  ${If} $KeepDesktopShortcut == 1
    Push "$DESKTOP\${PRODUCT_NAME}.lnk"
    Call WriteShortcut
  ${EndIf}
  ; Point an existing taskbar pin, including one left by the Electron app, at the new executable.
  StrCpy $0 "$APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\${PRODUCT_NAME}.lnk"
  ${If} ${FileExists} "$0"
    Push "$0"
    Call WriteShortcut
  ${EndIf}

  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "${PRODUCT_NAME}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "${PUBLISHER}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "URLInfoAbout" "${HOMEPAGE}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\${UNINSTALLER}"'
  WriteRegStr HKCU "${UNINSTALL_KEY}" "QuietUninstallString" '"$INSTDIR\${UNINSTALLER}" /S'
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "EstimatedSize" "$0"

  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

Function LaunchApp
  Exec '"$INSTDIR\${EXE}"'
FunctionEnd

Function .onInstSuccess
  ${If} ${Silent}
  ${AndIf} $ForceRun == 1
    Call LaunchApp
  ${EndIf}
FunctionEnd

Function un.onInit
  SetRegView 64
  !insertmacro HasOption "--delete-app-data" $DeleteAppData
FunctionEnd

Function un.OptionsCreate
  !insertmacro MUI_HEADER_TEXT "Uninstall ${PRODUCT_NAME}" "Choose uninstall options."
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}
  GetDlgItem $0 $HWNDPARENT 1
  SendMessage $0 ${WM_SETTEXT} 0 "STR:$(^UninstallBtn)"
  ${NSD_CreateLabel} 0 0 100% 28u "${PRODUCT_NAME} will be removed from your computer."
  Pop $0
  ${NSD_CreateCheckbox} 0 40u 100% 12u "Delete application data"
  Pop $DeleteAppDataCheckbox
  ${NSD_SetState} $DeleteAppDataCheckbox $DeleteAppData
  nsDialogs::Show
FunctionEnd

Function un.OptionsLeave
  ${NSD_GetState} $DeleteAppDataCheckbox $DeleteAppData
FunctionEnd

Section "Uninstall"
  Call un.CloseApp

  Delete "$INSTDIR\${EXE}"
  Delete "$INSTDIR\icon.ico"
  Delete "$INSTDIR\${UNINSTALLER}"
  RMDir "$INSTDIR"

  Delete "$SMPROGRAMS\${PRODUCT_NAME}.lnk"
  Delete "$DESKTOP\${PRODUCT_NAME}.lnk"
  Delete "$APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\${PRODUCT_NAME}.lnk"

  ${If} $DeleteAppData == 1
    RMDir /r "${DATA_DIR}"
    ; WebView2 processes can hold profile files briefly after the app exits.
    ${If} ${FileExists} "${DATA_DIR}\*.*"
      Sleep 3000
      RMDir /r "${DATA_DIR}"
    ${EndIf}
  ${EndIf}

  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd
