; The 2.5 GB AI model is too large for the installer itself (NSIS stops at
; 2 GB), so it ships in a "models" folder next to the setup file.
!macro customInstall
  ${If} ${FileExists} "$EXEDIR\models\*.gguf"
    DetailPrint "Installing the offline AI model (2.5 GB). This can take a minute..."
    CreateDirectory "$INSTDIR\resources\models"
    ClearErrors
    CopyFiles /SILENT "$EXEDIR\models\*.gguf" "$INSTDIR\resources\models" 2440000
    ${If} ${Errors}
      MessageBox MB_OK|MB_ICONEXCLAMATION "The AI model could not be copied. inKD will work, but AI features need the .gguf file placed in: $INSTDIR\resources\models"
    ${EndIf}
  ${Else}
    MessageBox MB_OK|MB_ICONEXCLAMATION "The AI model was not found next to the setup file. inKD will work, but AI features need the 'models' folder from the download kept beside this setup file."
  ${EndIf}
!macroend
