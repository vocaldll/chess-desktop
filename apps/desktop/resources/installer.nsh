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
  !define SC_MOVE_WITH_MOUSE 0xF012 # SC_MOVE and HTCAPTION
  !define INSTALLER_ACCESS 0x101000 # SYNCHRONIZE and PROCESS_QUERY_LIMITED_INFORMATION
  Var installer
  Var splash
  Var splashProgress

  !macro setSplashProgress PERCENT
    FindWindow $0 "STATIC" "Updating ${PRODUCT_NAME}"
    FindWindow $0 "msctls_progress32" "" $0
    SendMessage $0 ${PBM_SETPOS} ${PERCENT} 0
  !macroend

  !macro preInit
    # The app runs the installer once in advance so that antivirus software scans it before the update.
    ${StdUtils.TestParameter} $R9 "scan-only"
    ${If} $R9 == "true"
      SetErrorLevel 0
      Quit
    ${EndIf}

    # The installer cannot respond to the mouse while it copies files, so a second instance runs the splash.
    ${StdUtils.GetParameter} $R9 "splash" ""
    ${If} $R9 != ""
      Call runSplash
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
        System::Call 'kernel32::GetCurrentProcessId() i.r0'
        System::Call 'user32::AllowSetForegroundWindow(i -1)'
        Exec '"$EXEPATH" /NCRC --splash=$0'
      ${EndIf}
    ${EndIf}
  !macroend

  !macro customInstall
    !insertmacro setSplashProgress 75
  !macroend

  Function runSplash
    System::Call 'kernel32::OpenProcess(i ${INSTALLER_ACCESS}, i 0, i R9) p.s'
    Pop $installer

    # Leave the installation directory so that the installer can replace it.
    SetOutPath $TEMP
    InitPluginsDir
    File "/oname=$PLUGINSDIR\splash.bmp" "${BUILD_RESOURCES_DIR}\splash.bmp"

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

    System::Call 'user32::CreateWindowEx(i ${WS_EX_APPWINDOW}, t "STATIC", t "Updating ${PRODUCT_NAME}", i ${WS_POPUP}|${WS_CLIPCHILDREN}|${SS_BITMAP}|${SS_NOTIFY}, i r1, i r2, i ${SPLASH_WIDTH}, i ${SPLASH_HEIGHT}, p 0, p 0, p 0, p 0) p.r0'
    StrCpy $splash $0

    # The app passes a position centered on its window in physical pixels, but this process uses scaled ones.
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
    SendMessage $splashProgress ${PBM_SETPOS} 10 0

    # The app keeps its window open until the splash is showing.
    FindWindow $0 "Chrome_WidgetWin_1" "${PRODUCT_NAME}"
    ${If} $0 <> 0
      System::Call 'user32::PostMessage(p r0, i ${WM_CLOSE}, p 0, p 0)'
    ${EndIf}

    System::Alloc 48
    Pop $R8
    StrCpy $R7 0
    ${Do}
      ${Do}
        System::Call 'user32::PeekMessage(p R8, p 0, i 0, i 0, i 1) i.r0'
        ${If} $0 = 0
          ${Break}
        ${EndIf}
        System::Call '*$R8(p, i .r1)'
        ${If} $1 = ${WM_LBUTTONDOWN}
          # Let Windows move the splash as if its title bar had been pressed.
          System::Call 'user32::ReleaseCapture()'
          SendMessage $splash ${WM_SYSCOMMAND} ${SC_MOVE_WITH_MOUSE} 0
        ${Else}
          System::Call 'user32::DispatchMessage(p R8)'
        ${EndIf}
      ${Loop}

      System::Call 'user32::IsWindow(p $splash) i.r0'
      ${If} $0 = 0
        ${Break}
      ${EndIf}

      System::Call 'kernel32::WaitForSingleObject(p $installer, i 0) i.r0'
      ${If} $0 = 0
        System::Call 'kernel32::GetExitCodeProcess(p $installer, *i .r0)'
        ${If} $0 <> 0
          ${Break}
        ${EndIf}

        # The first launch is slow because antivirus software scans the new files.
        IntOp $R7 $R7 + 1
        ${If} $R7 > 2000
          ${Break}
        ${EndIf}
        IntOp $R6 $R7 / 32
        IntOp $R6 $R6 + 75
        SendMessage $splashProgress ${PBM_SETPOS} $R6 0
      ${EndIf}

      # The installer stays open for a second after it starts the app, so look for the app once its files are installed.
      SendMessage $splashProgress ${PBM_GETPOS} 0 0 $0
      ${If} $0 >= 75
        FindWindow $0 "Chrome_WidgetWin_1" "${PRODUCT_NAME}"
        System::Call 'user32::IsWindowVisible(p r0) i.r1'
        ${If} $1 <> 0
          System::Call 'user32::SetForegroundWindow(p r0)'
          ${Break}
        ${EndIf}
      ${EndIf}
      Sleep 15
    ${Loop}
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
