; TDOCUT Studio Windows Installer Script (Inno Setup 6)
; Outputs: release/TDOCUT-Setup.exe

#define MyAppName "TDOCUT Studio"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "TDOCUT Studio"
#define MyAppURL "https://tdocut.vercel.app"
#define MyAppExeName "TdoCutHost.exe"
#define MyAppLaunchCmd "TDOCUT.cmd"

[Setup]
AppId={{B4E8F17C-A1A0-417F-AB0A-08EFD6A47FEF}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}/terms
AppUpdatesURL=https://github.com/LoiHoRyan/TDO-CUT
DefaultDirName={autopf}\TDOCUT
DefaultGroupName={#MyAppName}
DisableDirPage=no
DisableProgramGroupPage=yes
AllowNoIcons=yes
LicenseFile=..\..\EULA.txt
InfoAfterFile=..\..\THIRD_PARTY_LICENSES.txt
OutputDir=..\..\release
OutputBaseFilename=TDOCUT-Setup
SetupIconFile=..\..\public\favicon.ico
UninstallDisplayIcon={app}\favicon.ico
UninstallDisplayName={#MyAppName}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=admin
PrivilegesRequiredOverridesAllowed=dialog
ChangesAssociations=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "vietnamese"; MessagesFile: "Vietnamese.isl"

[CustomMessages]
english.ProtocolTaskDesc=Register tdocut:// protocol handler (Google OAuth & Deep Link)
vietnamese.ProtocolTaskDesc=Đăng ký giao thức liên kết tdocut:// (Google OAuth & mở nhanh Desktop)
english.DesktopIntegrationGroup=Windows Integration:
vietnamese.DesktopIntegrationGroup=Tích hợp hệ thống Windows:

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
Name: "protocolhandler"; Description: "{cm:ProtocolTaskDesc}"; GroupDescription: "{cm:DesktopIntegrationGroup}"

[Dirs]
Name: "{localappdata}\TDOCUT\UserData"

[Files]
Source: "..\..\dist-desktop\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\EULA.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\THIRD_PARTY_LICENSES.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\public\favicon.ico"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Parameters: "--launch"; IconFilename: "{app}\favicon.ico"; WorkingDir: "{app}"
Name: "{group}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Parameters: "--launch"; IconFilename: "{app}\favicon.ico"; WorkingDir: "{app}"; Tasks: desktopicon

[Registry]
; Register tdocut:// custom URI protocol for Google OAuth desktop token handoff
Root: HKA; Subkey: "Software\Classes\tdocut"; ValueType: string; ValueName: ""; ValueData: "URL:TDOCUT Protocol"; Flags: uninsdeletekey; Tasks: protocolhandler
Root: HKA; Subkey: "Software\Classes\tdocut"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""; Tasks: protocolhandler
Root: HKA; Subkey: "Software\Classes\tdocut\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\favicon.ico,0"; Tasks: protocolhandler
Root: HKA; Subkey: "Software\Classes\tdocut\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#MyAppExeName}"" --handle-uri ""%1"""; Tasks: protocolhandler

[Run]
Filename: "{app}\{#MyAppExeName}"; Parameters: "--desktop-paths"; Flags: runhidden waituntilterminated
Filename: "{app}\{#MyAppExeName}"; Parameters: "--launch"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent
