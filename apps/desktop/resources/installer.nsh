!include nsDialogs.nsh
!include MUI2.nsh
!include getProcessInfo.nsh
!include nsProcess.nsh

Var pid

!macro customCheckAppRunning
  ${If} ${isUpdated}
    ${For} $R1 1 50
      ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
      ${If} $R0 != 0
        ${Break}
      ${EndIf}
      Sleep 100
    ${Next}
  ${EndIf}

  # The default check starts PowerShell several times, so only use it to close an app that is still open.
  ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
  ${If} $R0 == 0
    !insertmacro IS_POWERSHELL_AVAILABLE
    !insertmacro _CHECK_APP_RUNNING
  ${EndIf}

  !ifndef BUILD_UNINSTALLER
    !insertmacro setSplashProgress 25
  !endif
!macroend

!ifndef BUILD_UNINSTALLER
  !define SPLASH_WIDTH 400
  !define SPLASH_HEIGHT 132
  !define /ifndef WS_POPUP 0x80000000
  !define /ifndef PBS_SMOOTH 1
  !define SWP_MOVE_ONLY 0x15 # SWP_NOSIZE, SWP_NOZORDER and SWP_NOACTIVATE
  Var splash
  Var splashProgress

  !macro setSplashProgress PERCENT
    ${If} $splash != ""
      SendMessage $splashProgress ${PBM_SETPOS} ${PERCENT} 0
      # Nothing processes window messages while files are copied.
      System::Call 'user32::UpdateWindow(p $splashProgress)'
    ${EndIf}
  !macroend

  !macro preInit
    # The app runs the installer once in advance so that antivirus software scans it before the update.
    ${StdUtils.TestParameter} $R9 "scan-only"
    ${If} $R9 == "true"
      SetErrorLevel 0
      Quit
    ${EndIf}
  !macroend

  !macro customInit
    ${If} ${Silent}
    ${AndIf} ${isUpdated}
    ${AndIf} ${isForceRun}
      # A per-machine update restarts the installer as administrator, and only that instance installs.
      ${If} $hasPerMachineInstallation != "1"
      ${OrIf} ${UAC_IsAdmin}
        Call showSplash
      ${EndIf}
    ${EndIf}
  !macroend

  !macro customInstall
    !insertmacro setSplashProgress 75
  !macroend

  Function showSplash
    InitPluginsDir
    File "/oname=$PLUGINSDIR\splash.bmp" "${BUILD_RESOURCES_DIR}\splash.bmp"
    System::Call 'user32::DisableProcessWindowsGhosting()'

    # Center on the monitor with the pointer, which is where the update was started.
    System::Call '*(i, i) p.r0'
    System::Call 'user32::GetCursorPos(p r0)'
    System::Call '*$0(i .r1, i .r2)'
    System::Free $0
    System::Call 'user32::MonitorFromPoint(i r1, i r2, i 2) p.r1'
    System::Call '*(i 40, i, i, i, i, i, i, i, i, i) p.r0'
    System::Call 'user32::GetMonitorInfo(p r1, p r0)'
    System::Call '*$0(i, i, i, i, i, i .r1, i .r2, i .r3, i .r4, i)'
    System::Free $0
    IntOp $1 $1 + $3
    IntOp $1 $1 - ${SPLASH_WIDTH}
    IntOp $1 $1 / 2
    IntOp $2 $2 + $4
    IntOp $2 $2 - ${SPLASH_HEIGHT}
    IntOp $2 $2 / 2

    System::Call 'user32::CreateWindowEx(i ${WS_EX_APPWINDOW}, t "STATIC", t "Updating ${PRODUCT_NAME}", i ${WS_POPUP}|${WS_CLIPCHILDREN}|${SS_BITMAP}, i r1, i r2, i ${SPLASH_WIDTH}, i ${SPLASH_HEIGHT}, p 0, p 0, p 0, p 0) p.r0'
    StrCpy $splash $0

    # The app passes the position of its update card in physical pixels, but this process uses scaled ones.
    ReadEnvStr $1 CHESS_DESKTOP_SPLASH_X
    ReadEnvStr $2 CHESS_DESKTOP_SPLASH_Y
    ${If} $1 != ""
      System::Call 'user32::SetThreadDpiAwarenessContext(p -4) p.r3'
      System::Call 'user32::SetWindowPos(p $splash, p 0, i r1, i r2, i 0, i 0, i ${SWP_MOVE_ONLY})'
      System::Call 'user32::SetThreadDpiAwarenessContext(p r3)'
    ${EndIf}

    # Match the app window on Windows 11: rounded corners with a border in the theme color.
    System::Call 'dwmapi::DwmSetWindowAttribute(p $splash, i 33, *i 2, i 4)'
    System::Call 'dwmapi::DwmSetWindowAttribute(p $splash, i 34, *i 0x332E2C, i 4)'
    System::Call 'user32::LoadImage(p 0, t "$PLUGINSDIR\splash.bmp", i ${IMAGE_BITMAP}, i 0, i 0, i ${LR_LOADFROMFILE}) p.r0'
    SendMessage $splash ${STM_SETIMAGE} ${IMAGE_BITMAP} $0

    System::Call 'user32::CreateWindowEx(i 0, t "msctls_progress32", t "", i ${WS_CHILD}|${WS_VISIBLE}|${PBS_SMOOTH}, i 24, i 100, i 352, i 6, p $splash, p 0, p 0, p 0) p.r0'
    StrCpy $splashProgress $0
    # Themed progress bars ignore custom colors.
    System::Call 'uxtheme::SetWindowTheme(p $splashProgress, w " ", w " ")'
    SendMessage $splashProgress ${PBM_SETBARCOLOR} 0 0x7FD5A6
    SendMessage $splashProgress ${PBM_SETBKCOLOR} 0 0x33302E

    System::Call 'user32::ShowWindow(p $splash, i ${SW_SHOW})'
    System::Call 'user32::SetForegroundWindow(p $splash)'
    System::Call 'user32::UpdateWindow(p $splash)'
    !insertmacro setSplashProgress 10

    # The app keeps its window open until the splash has replaced the update card.
    FindWindow $0 "Chrome_WidgetWin_1" "${PRODUCT_NAME}"
    ${If} $0 <> 0
      System::Call 'user32::PostMessage(p r0, i ${WM_CLOSE}, p 0, p 0)'
    ${EndIf}
  FunctionEnd

  Function .onInstSuccess
    ${If} $splash == ""
      Return
    ${EndIf}

    # The first launch is slow because antivirus software scans the new files.
    ${For} $R1 1 300
      FindWindow $0 "Chrome_WidgetWin_1" "${PRODUCT_NAME}"
      System::Call 'user32::IsWindowVisible(p r0) i.r1'
      ${If} $1 <> 0
        System::Call 'user32::SetForegroundWindow(p r0)'
        ${Break}
      ${EndIf}
      IntOp $R2 $R1 / 5
      IntOp $R2 $R2 + 75
      !insertmacro setSplashProgress $R2
      Sleep 100
    ${Next}
    System::Call 'user32::DestroyWindow(p $splash)'
  FunctionEnd
!endif

!ifdef BUILD_UNINSTALLER
  Var DeleteAppDataCheckbox
  Var DeleteAppData

  !macro customUnWelcomePage
    UninstPage custom un.DeleteAppDataPageCreate un.DeleteAppDataPageLeave
  !macroend

  Function un.DeleteAppDataPageCreate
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
    ${NSD_Uncheck} $DeleteAppDataCheckbox

    nsDialogs::Show
  FunctionEnd

  Function un.DeleteAppDataPageLeave
    ${NSD_GetState} $DeleteAppDataCheckbox $DeleteAppData
  FunctionEnd

  !macro customUnInstall
    ${If} $DeleteAppData == ${BST_CHECKED}
      ${If} $installMode == "all"
        SetShellVarContext current
      ${EndIf}

      RMDir /r "$APPDATA\${APP_FILENAME}"
      !ifdef APP_PRODUCT_FILENAME
        RMDir /r "$APPDATA\${APP_PRODUCT_FILENAME}"
      !endif
      !ifdef APP_PACKAGE_NAME
        RMDir /r "$APPDATA\${APP_PACKAGE_NAME}"
      !endif

      ${If} $installMode == "all"
        SetShellVarContext all
      ${EndIf}
    ${EndIf}
  !macroend
!endif
