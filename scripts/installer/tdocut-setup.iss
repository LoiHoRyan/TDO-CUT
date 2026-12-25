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
ArchiveExtraction=full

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
Name: "{localappdata}\TDOCUT\UserData\engine"

[Files]
Source: "..\..\dist-desktop\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\EULA.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\THIRD_PARTY_LICENSES.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\public\favicon.ico"; DestDir: "{app}"; Flags: ignoreversion
#ifdef MyEnginePackSha
Source: "{tmp}\TDOCUT-Engine-Pack-win-x64.zip"; DestDir: "{localappdata}\TDOCUT\UserData\engine"; Flags: external extractarchive recursesubdirs ignoreversion; Check: NeedEnginePackInstall
#endif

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
#ifdef MyEnginePackSha
  DownloadPage: TDownloadWizardPage;
  EnginePackDownloaded: Boolean;
#endif

procedure WebsiteLinkClick(Sender: TObject);
var
  ErrorCode: Integer;
begin
  ShellExec('open', '{#MyAppURL}', '', '', SW_SHOWNORMAL, ewNoWait, ErrorCode);
end;

#ifdef MyEnginePackSha
function IsEnginePackUpToDate(): Boolean;
var
  MarkerPath: String;
  ExistingSha: AnsiString;
begin
  Result := False;
  if not FileExists(ExpandConstant('{localappdata}\TDOCUT\UserData\engine\bin\ffmpeg.exe')) then Exit;
  if not FileExists(ExpandConstant('{localappdata}\TDOCUT\UserData\engine\python\python.exe')) then Exit;
  MarkerPath := ExpandConstant('{localappdata}\TDOCUT\UserData\engine\.engine-pack-sha256');
  if not FileExists(MarkerPath) then Exit;
  if LoadStringFromFile(MarkerPath, ExistingSha) then begin
    Result := CompareText(Trim(String(ExistingSha)), Trim('{#MyEnginePackSha}')) = 0;
  end;
end;

function NeedEnginePackInstall(): Boolean;
begin
  Result := not IsEnginePackUpToDate();
end;

function RunEnginePackDownload(ShowProgressPage: Boolean): Boolean;
var
  PackUrl: String;
  ErrMsg: String;
begin
  if EnginePackDownloaded or IsEnginePackUpToDate() then begin
    Result := True;
    Exit;
  end;
  PackUrl := 'https://github.com/LoiHoRyan/TDO-CUT/releases/download/v{#MyAppVersion}/TDOCUT-Engine-Pack-win-x64.zip';
  DownloadPage.Clear;
  DownloadPage.Add(PackUrl, 'TDOCUT-Engine-Pack-win-x64.zip', '{#MyEnginePackSha}');
  if ShowProgressPage then
    DownloadPage.Show;
  try
    try
      DownloadPage.Download;
      EnginePackDownloaded := True;
      Result := True;
    except
      if DownloadPage.AbortedByUser then begin
        Log('Engine pack download aborted by user.');
      end else if ShowProgressPage then begin
        if ActiveLanguage = 'vietnamese' then
          ErrMsg := 'Không thể tải gói công cụ FFmpeg & Python (' + GetExceptionMessage + ').' + #13#10 + #13#10 +
                    'Vui lòng kiểm tra kết nối mạng Internet rồi bấm Install để thử lại, hoặc bấm Cancel để hủy cài đặt.'
        else
          ErrMsg := 'Failed to download the FFmpeg & Python runtime pack (' + GetExceptionMessage + ').' + #13#10 + #13#10 +
                    'Please check your internet connection and click Install to retry, or Cancel to abort setup.';
        SuppressibleMsgBox(ErrMsg, mbCriticalError, MB_OK, IDOK);
      end;
      Result := False;
    end;
  finally
    if ShowProgressPage then
      DownloadPage.Hide;
  end;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
begin
  if (CurPageID = wpReady) and NeedEnginePackInstall() then
    Result := RunEnginePackDownload(True)
  else
    Result := True;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  if WizardSilent and NeedEnginePackInstall() then begin
    if not RunEnginePackDownload(False) then begin
      if ActiveLanguage = 'vietnamese' then
        Result := 'Không thể tải gói FFmpeg & Python khi đang mất mạng. Cài đặt đã dừng để tránh thiếu thành phần.'
      else
        Result := 'Unable to download required FFmpeg & Python engine pack without internet access.';
    end;
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  MarkerPath: String;
begin
  if (CurStep = ssPostInstall) and
     FileExists(ExpandConstant('{localappdata}\TDOCUT\UserData\engine\bin\ffmpeg.exe')) then begin
    MarkerPath := ExpandConstant('{localappdata}\TDOCUT\UserData\engine\.engine-pack-sha256');
    SaveStringToFile(MarkerPath, '{#MyEnginePackSha}', False);
  end;
end;
#endif

procedure InitializeWizard();
begin
#ifdef MyEnginePackSha
  if ActiveLanguage = 'vietnamese' then
    DownloadPage := CreateDownloadPage('Đang tải gói công cụ dựng phim', 'Đang tải FFmpeg & Python và xác thực SHA-256 trước khi cài đặt...', nil)
  else
    DownloadPage := CreateDownloadPage('Downloading Engine Pack', 'Downloading FFmpeg & Python runtime and verifying SHA-256 before install...', nil);
  DownloadPage.ShowBaseNameInsteadOfUrl := True;
  EnginePackDownloaded := False;
#endif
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
