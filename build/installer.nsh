; Custom NSIS-Skript für EM4me
; (Registry-ProgID heißt aus Migrations-Gründen weiterhin „MarkdownViewer.md" —
; siehe Kommentar bei customInstall: Umbenennen würde Datei-Assoziationen aus
; einer bestehenden 0.5.x-Installation nicht sauber überschreiben.)
; Bietet eine optionale Datei-Assoziation für .md, .markdown, .mdown, .mkd
; Wird per electron-builder via nsis.include eingebunden.

!include "MUI2.nsh"
!include "nsDialogs.nsh"
!include "LogicLib.nsh"

; 4T-003017: Seite, Seiten-Funktionen und ihre Variablen nur im Installer-Bau.
; Die Bau-Vorlage fügt customPageAfterChangeDir im Deinstaller-Bau nicht ein;
; unbenutzte Funktionen und Variablen wären dort NSIS-Warnungen, und der Bau
; läuft mit -WX (Warnungen sind Fehler). AssocCheckbox_State setzt preInit
; in beiden Bauten.
!ifndef BUILD_UNINSTALLER
  Var AssocDialog
  Var AssocCheckbox
!endif
Var AssocCheckbox_State

; --- Sprach-Texte der Seite zur Datei-Zuordnung ------------------------------
; 4T-003137 (4S-000682 AK16): Texte in den fünf Sprachen der Anwendung, in jeder
; anderen Sprache des Assistenten englisch. Das Bau-Werkzeug (app-builder-lib,
; out/util/langs.js, bundledLanguages) baut den Assistenten mit 26 Sprachen und
; mit -WX; ein Sprach-Text, der für eine davon fehlt, bricht den Bau. Sprach-
; Kennungen als Zahl, weil diese Datei vor MUI_LANGUAGE eingebunden wird und
; die Konstanten LANG_GERMAN und Verwandte dort noch fehlen; das Bau-Werkzeug schreibt
; seine eigenen Sprach-Texte ebenso. Ein Text je Zeile, damit keine Zeile lang
; wird. Kein gerades Anführungszeichen im Text, weil er als Makro-Argument
; weitergereicht wird. test/unit/installer-identitaet.test.js hält die Liste
; unten gegen die des Bau-Werkzeugs.
!macro EM4meEnglischFuerUebrige NAME TEXT
  LangString ${NAME} 1033 "${TEXT}"
  LangString ${NAME} 2052 "${TEXT}"
  LangString ${NAME} 1028 "${TEXT}"
  LangString ${NAME} 1041 "${TEXT}"
  LangString ${NAME} 1042 "${TEXT}"
  LangString ${NAME} 1043 "${TEXT}"
  LangString ${NAME} 1030 "${TEXT}"
  LangString ${NAME} 1053 "${TEXT}"
  LangString ${NAME} 1044 "${TEXT}"
  LangString ${NAME} 1035 "${TEXT}"
  LangString ${NAME} 1049 "${TEXT}"
  LangString ${NAME} 2070 "${TEXT}"
  LangString ${NAME} 1046 "${TEXT}"
  LangString ${NAME} 1045 "${TEXT}"
  LangString ${NAME} 1058 "${TEXT}"
  LangString ${NAME} 1029 "${TEXT}"
  LangString ${NAME} 1051 "${TEXT}"
  LangString ${NAME} 1038 "${TEXT}"
  LangString ${NAME} 1025 "${TEXT}"
  LangString ${NAME} 1055 "${TEXT}"
  LangString ${NAME} 1054 "${TEXT}"
  LangString ${NAME} 1066 "${TEXT}"
!macroend

; Deutsch 1031, Spanisch 3082, Französisch 1036, Italienisch 1040
LangString em4meAssocTitel 1031 "Datei-Zuordnung"
LangString em4meAssocTitel 3082 "Asociación de archivos"
LangString em4meAssocTitel 1036 "Association de fichiers"
LangString em4meAssocTitel 1040 "Associazione dei file"
!insertmacro EM4meEnglischFuerUebrige em4meAssocTitel "File association"

LangString em4meAssocUntertitel 1031 "Optional: Markdown-Dateien direkt mit EM4me öffnen"
LangString em4meAssocUntertitel 3082 "Opcional: abrir los archivos Markdown directamente con EM4me"
LangString em4meAssocUntertitel 1036 "Facultatif : ouvrir les fichiers Markdown directement avec EM4me"
LangString em4meAssocUntertitel 1040 "Facoltativo: aprire i file Markdown direttamente con EM4me"
!insertmacro EM4meEnglischFuerUebrige em4meAssocUntertitel "Optional: open Markdown files directly with EM4me"

LangString em4meAssocHinweis 1031 "Sie können festlegen, ob Markdown-Dateien (.md, .markdown, .mdown, .mkd) standardmäßig mit EM4me geöffnet werden sollen.$\r$\n$\r$\nDiese Einstellung kann jederzeit über die Windows-Einstellungen («Standard-Apps») wieder geändert werden."
LangString em4meAssocHinweis 3082 "Puede decidir si los archivos Markdown (.md, .markdown, .mdown, .mkd) se abren con EM4me de forma predeterminada.$\r$\n$\r$\nEsta opción se puede cambiar en cualquier momento en la configuración de Windows («Aplicaciones predeterminadas»)."
LangString em4meAssocHinweis 1036 "Vous pouvez choisir si les fichiers Markdown (.md, .markdown, .mdown, .mkd) s'ouvrent par défaut avec EM4me.$\r$\n$\r$\nCe réglage peut être modifié à tout moment dans les paramètres de Windows (« Applications par défaut »)."
LangString em4meAssocHinweis 1040 "È possibile stabilire se i file Markdown (.md, .markdown, .mdown, .mkd) si aprono con EM4me per impostazione predefinita.$\r$\n$\r$\nQuesta impostazione può essere modificata in qualsiasi momento nelle impostazioni di Windows («App predefinite»)."
!insertmacro EM4meEnglischFuerUebrige em4meAssocHinweis "You can choose whether Markdown files (.md, .markdown, .mdown, .mkd) open with EM4me by default.$\r$\n$\r$\nYou can change this setting at any time in the Windows settings (“Default apps”)."

LangString em4meAssocSchalter 1031 "EM4me für Markdown-Dateien registrieren"
LangString em4meAssocSchalter 3082 "Registrar EM4me para los archivos Markdown"
LangString em4meAssocSchalter 1036 "Enregistrer EM4me pour les fichiers Markdown"
LangString em4meAssocSchalter 1040 "Registrare EM4me per i file Markdown"
!insertmacro EM4meEnglischFuerUebrige em4meAssocSchalter "Register EM4me for Markdown files"

; Texte, die Windows zu den zugeordneten Dateien zeigt (Dateityp, Öffnen-Befehl)
LangString em4meAssocDateityp 1031 "Markdown-Datei"
LangString em4meAssocDateityp 3082 "Archivo Markdown"
LangString em4meAssocDateityp 1036 "Fichier Markdown"
LangString em4meAssocDateityp 1040 "File Markdown"
!insertmacro EM4meEnglischFuerUebrige em4meAssocDateityp "Markdown file"

LangString em4meAssocOeffnen 1031 "Öffnen"
LangString em4meAssocOeffnen 3082 "Abrir"
LangString em4meAssocOeffnen 1036 "Ouvrir"
LangString em4meAssocOeffnen 1040 "Apri"
!insertmacro EM4meEnglischFuerUebrige em4meAssocOeffnen "Open"

; --- Default-Status der Checkbox: aktiviert ---------------------------------
!macro preInit
  StrCpy $AssocCheckbox_State ${BST_CHECKED}
!macroend

; --- Seite zur Datei-Zuordnung zwischen Zielordner und Installation ----------
; 4T-003017: Die Bau-Vorlage von electron-builder (assistedInstaller.nsh) fügt
; das Makro customPageAfterChangeDir nach der Zielordner-Seite und vor der
; Installations-Seite ein. Bis 4T-003017 stand die Seite im Makro customHeader
; und erschien damit erst nach der Installation, als die Zuordnung schon
; geschrieben war; ihre Wahl wirkte nicht (Anforderung 4S-000682, AK1, AK12).
!macro customPageAfterChangeDir
  Page custom AssocPageCreate AssocPageLeave
!macroend

; --- Eigene Datei-Zuordnung entfernen ---------------------------------------
; Gemeinsam für die Deinstallation und für eine Installation mit abgewähltem
; Schalter über eine frühere Fassung (4T-003017, 4S-000682 AK13 und AK14).
; X-04 (4T-000182): KEIN DeleteRegKey auf die Extension-Keys — das löschte den
; gesamten Key rekursiv inklusive der OpenWithProgids-Werte FREMDER Programme.
; Stattdessen wird nur der eigene Default-Wert zurückgesetzt und der eigene
; OpenWithProgids-Eintrag entfernt; der Extension-Key selbst bleibt bestehen.
!macro EM4meZuordnungEntfernen
  ; Default-Wert der Endungen nur leeren, wenn er auf unsere ProgID zeigt —
  ; sonst könnten wir eine inzwischen anders gesetzte Assoziation eines
  ; anderen Programms mit aushebeln.
  ReadRegStr $0 HKCU "Software\Classes\.md" ""
  ${If} $0 == "MarkdownViewer.md"
    DeleteRegValue HKCU "Software\Classes\.md" ""
  ${EndIf}
  ReadRegStr $0 HKCU "Software\Classes\.markdown" ""
  ${If} $0 == "MarkdownViewer.md"
    DeleteRegValue HKCU "Software\Classes\.markdown" ""
  ${EndIf}
  ReadRegStr $0 HKCU "Software\Classes\.mdown" ""
  ${If} $0 == "MarkdownViewer.md"
    DeleteRegValue HKCU "Software\Classes\.mdown" ""
  ${EndIf}
  ReadRegStr $0 HKCU "Software\Classes\.mkd" ""
  ${If} $0 == "MarkdownViewer.md"
    DeleteRegValue HKCU "Software\Classes\.mkd" ""
  ${EndIf}

  ; Eigene OpenWithProgIDs-Einträge entfernen (fremde bleiben unberührt)
  DeleteRegValue HKCU "Software\Classes\.md\OpenWithProgids" "MarkdownViewer.md"
  DeleteRegValue HKCU "Software\Classes\.markdown\OpenWithProgids" "MarkdownViewer.md"
  DeleteRegValue HKCU "Software\Classes\.mdown\OpenWithProgids" "MarkdownViewer.md"
  DeleteRegValue HKCU "Software\Classes\.mkd\OpenWithProgids" "MarkdownViewer.md"

  ; Eigene ProgID entfernen (eigener Key, rekursiv ok)
  DeleteRegKey HKCU "Software\Classes\MarkdownViewer.md"

  ; Shell-Notification
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!ifndef BUILD_UNINSTALLER
Function AssocPageCreate
  !insertmacro MUI_HEADER_TEXT "$(em4meAssocTitel)" "$(em4meAssocUntertitel)"

  nsDialogs::Create 1018
  Pop $AssocDialog
  ${If} $AssocDialog == error
    Abort
  ${EndIf}

  ; 4T-003137: 58u statt 36u, damit beide Sätze samt Leerzeile in jeder der
  ; fünf Sprachen Platz haben; der Schalter bleibt bei 60u.
  ${NSD_CreateLabel} 0 0 100% 58u "$(em4meAssocHinweis)"
  Pop $0

  ${NSD_CreateCheckbox} 0 60u 100% 12u "$(em4meAssocSchalter)"
  Pop $AssocCheckbox
  ${If} $AssocCheckbox_State == ${BST_CHECKED}
    ${NSD_Check} $AssocCheckbox
  ${EndIf}

  nsDialogs::Show
FunctionEnd

Function AssocPageLeave
  ${NSD_GetState} $AssocCheckbox $AssocCheckbox_State
FunctionEnd
!endif

; --- Nach erfolgreicher Installation: Registry-Einträge anlegen -------------
!macro customInstall
  ; 4T-001005: Verwaisten Deinstallations-Eintrag der früheren appId entfernen.
  ; Bis v0.105.0 lautete die appId net.stumm.perspective-markdown; ihr Eintrag
  ; (GUID per UUIDv5 aus der appId) blieb beim Wechsel auf net.stumm.em4me
  ; stehen und zeigte eine zweite, scheinbar parallele Installation. Der
  ; Installations-Ordner ist derselbe; entfernt werden nur die verwaisten
  ; Registrierungs-Schlüssel (mit und ohne Klammern, je nach Schreibweise).
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ad498cc2-6de3-53e6-b6c0-7fba67d55371"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\{ad498cc2-6de3-53e6-b6c0-7fba67d55371}"

  ; 4T-003116: Eigener Anzeigename für «Öffnen mit» und «Standard-Apps» auf dem
  ; dokumentierten Weg (Microsoft, «Application Registration», Unterschlüssel
  ; Applications, Wert FriendlyAppName). Ohne ihn nimmt Windows die
  ; Datei-Beschreibung und merkt sie sich je Pfad im Shell-Zwischenspeicher;
  ; nach einer Installation über eine frühere Fassung blieb deshalb deren
  ; Beschreibungs-Satz stehen (Abnahme 3E-000488/001, in der Prüfmaschine am
  ; 2026-12-14 nachgestellt). Der eingetragene Name geht dem gemerkten vor.
  ; SHELL_CONTEXT wie die Bau-Vorlage: «Nur für mich» schreibt in den Zweig
  ; des installierenden Benutzers, «Für alle Benutzer» in den des Rechners.
  ; Geschrieben wird nur der eigene Schlüssel; die Deinstallation entfernt ihn.
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\${PRODUCT_FILENAME}.exe" "FriendlyAppName" "${PRODUCT_NAME}"

  ${If} $AssocCheckbox_State == ${BST_CHECKED}
    ; ProgID anlegen
    WriteRegStr HKCU "Software\Classes\MarkdownViewer.md" "" "$(em4meAssocDateityp)"
    WriteRegStr HKCU "Software\Classes\MarkdownViewer.md\DefaultIcon" "" '"$INSTDIR\${PRODUCT_FILENAME}.exe",0'
    WriteRegStr HKCU "Software\Classes\MarkdownViewer.md\shell" "" "open"
    WriteRegStr HKCU "Software\Classes\MarkdownViewer.md\shell\open" "" "$(em4meAssocOeffnen)"
    WriteRegStr HKCU "Software\Classes\MarkdownViewer.md\shell\open\command" "" '"$INSTDIR\${PRODUCT_FILENAME}.exe" "%1"'

    ; Endungen verlinken
    WriteRegStr HKCU "Software\Classes\.md" "" "MarkdownViewer.md"
    WriteRegStr HKCU "Software\Classes\.markdown" "" "MarkdownViewer.md"
    WriteRegStr HKCU "Software\Classes\.mdown" "" "MarkdownViewer.md"
    WriteRegStr HKCU "Software\Classes\.mkd" "" "MarkdownViewer.md"

    ; OpenWithProgIDs (taucht in "Öffnen mit"-Liste auf)
    WriteRegStr HKCU "Software\Classes\.md\OpenWithProgids" "MarkdownViewer.md" ""
    WriteRegStr HKCU "Software\Classes\.markdown\OpenWithProgids" "MarkdownViewer.md" ""
    WriteRegStr HKCU "Software\Classes\.mdown\OpenWithProgids" "MarkdownViewer.md" ""
    WriteRegStr HKCU "Software\Classes\.mkd\OpenWithProgids" "MarkdownViewer.md" ""

    ; Marker für sauberes Uninstall
    WriteRegStr HKCU "Software\MarkdownViewer\InstallSettings" "FileAssoc" "1"

    ; Shell-Notification, damit der Explorer die neue Assoziation aufnimmt
    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
  ${Else}
    ; 4T-003017: Abgewählt über eine frühere Fassung heißt, danach besteht
    ; keine Zuordnung dieses Programms mehr (4S-000682 AK14).
    !insertmacro EM4meZuordnungEntfernen
    WriteRegStr HKCU "Software\MarkdownViewer\InstallSettings" "FileAssoc" "0"
  ${EndIf}
!macroend

; --- Beim Deinstallieren: Einträge entfernen, falls sie zu uns gehören ------
!macro customUnInstall
  !insertmacro EM4meZuordnungEntfernen
  ; Eigenen Settings-Pfad entfernen (eigener Key, rekursiv ok)
  DeleteRegKey HKCU "Software\MarkdownViewer"
  ; 4T-003116: eigenen Anzeigenamen entfernen. Nach dem Muster X-04 nur der
  ; eigene Wert und der Schlüssel nur, wenn er danach weder Werte noch
  ; Unterschlüssel enthält: Windows, andere Programme oder der Anwender können
  ; dort eigene Angaben ablegen, etwa einen Unterschlüssel, wenn der Anwender
  ; die Programmdatei über «Öffnen mit» einer weiteren Endung zuweist.
  ; Die Bau-Vorlage ruft dieses Makro auch bei jeder Aktualisierung auf.
  ; 4T-003188: «/ifempty» schützt in der NSIS-Fassung des Bau-Werkzeugs (3.04)
  ; nur die Unterschlüssel, nicht die Werte (in der Prüfmaschine am 2026-12-18
  ; gemessen). Die Werte schützt deshalb die Abfrage davor: Findet
  ; EnumRegValue keinen Wert mehr, setzt es das Fehler-Kennzeichen, und erst
  ; dann wird der Schlüssel entfernt. Geprüft wird das Kennzeichen und nicht
  ; ein leerer Name, weil der Vorgabe-Wert eines Schlüssels keinen Namen hat.
  DeleteRegValue SHELL_CONTEXT "Software\Classes\Applications\${PRODUCT_FILENAME}.exe" "FriendlyAppName"
  Push $0
  ClearErrors
  EnumRegValue $0 SHELL_CONTEXT "Software\Classes\Applications\${PRODUCT_FILENAME}.exe" 0
  ${If} ${Errors}
    DeleteRegKey /ifempty SHELL_CONTEXT "Software\Classes\Applications\${PRODUCT_FILENAME}.exe"
  ${EndIf}
  ClearErrors
  Pop $0
!macroend
