; TDOCUT Studio Windows Installer Script (Inno Setup 6)
; Outputs: release/TDOCUT_Setup.exe
; Supports overriding version via command line: ISCC.exe /DMyAppVersion=1.0.1 tdocut-setup.iss

#define MyAppName "TDOCUT"
#ifndef MyAppVersion
  #define MyAppVersion "1.0.0"
#endif
#define MyAppPublisher "TDOCUT Studio"
#define MyAppURL "https://tdocut.vercel.app"
#define MyAppExeName "TdoCutHost.exe"

[Setup]
AppId={{B4E8F17C-A1A0-417F-AB0A-08EFD6A47FEF}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName=TDOCUT Studio {#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}/terms
AppUpdatesURL={#MyAppURL}
VersionInfoVersion={#MyAppVersion}.0
VersionInfoCompany={#MyAppPublisher}
VersionInfoProductName=TDOCUT Studio
VersionInfoProductVersion={#MyAppVersion}.0
VersionInfoDescription=TDOCUT Studio Windows Installer
DefaultDirName={autopf}\TDOCUT
DefaultGroupName={#MyAppName}
DisableDirPage=no
DisableProgramGroupPage=yes
AllowNoIcons=yes
LicenseFile=..\..\EULA.txt
InfoAfterFile=..\..\THIRD_PARTY_LICENSES.txt
OutputDir=..\..\release
OutputBaseFilename=TDOCUT_Setup
SetupIconFile=..\..\native\csharp\app.ico
WizardImageFile=wizard-large.bmp
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallDisplayName=TDOCUT Studio
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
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
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\favicon.ico"; WorkingDir: "{app}"
Name: "{group}\{cm:UninstallProgram,TDOCUT Studio}"; Filename: "{uninstallexe}"; IconFilename: "{app}\favicon.ico"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\favicon.ico"; WorkingDir: "{app}"; Tasks: desktopicon

[Registry]
; Register tdocut:// custom URI protocol for Google OAuth desktop token handoff
Root: HKA; Subkey: "Software\Classes\tdocut"; ValueType: string; ValueName: ""; ValueData: "URL:TDOCUT Protocol"; Flags: uninsdeletekey; Tasks: protocolhandler
Root: HKA; Subkey: "Software\Classes\tdocut"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""; Tasks: protocolhandler
Root: HKA; Subkey: "Software\Classes\tdocut\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\favicon.ico,0"; Tasks: protocolhandler
Root: HKA; Subkey: "Software\Classes\tdocut\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#MyAppExeName}"" --handle-uri ""%1"""; Tasks: protocolhandler

[Run]
Filename: "{app}\{#MyAppExeName}"; Parameters: "--desktop-paths"; Flags: runhidden waituntilterminated
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

[Code]
var
  WebsiteLinkLabel: TNewStaticText;

procedure WebsiteLinkClick(Sender: TObject);
var
  ErrorCode: Integer;
begin
  ShellExec('open', '{#MyAppURL}', '', '', SW_SHOWNORMAL, ewNoWait, ErrorCode);
end;

procedure InitializeWizard();
begin
  WebsiteLinkLabel := TNewStaticText.Create(WizardForm);
  WebsiteLinkLabel.Parent := WizardForm.FinishedPage;
  WebsiteLinkLabel.Caption := 'Website chính thức / Official Website: {#MyAppURL}';
  WebsiteLinkLabel.Font.Color := clBlue;
  WebsiteLinkLabel.Font.Style := [fsUnderline];
  WebsiteLinkLabel.Cursor := crHand;
  WebsiteLinkLabel.Left := WizardForm.FinishedLabel.Left;
  WebsiteLinkLabel.Top := WizardForm.FinishedPage.Height - ScaleY(36);
  WebsiteLinkLabel.AutoSize := True;
  WebsiteLinkLabel.OnClick := @WebsiteLinkClick;
end;
