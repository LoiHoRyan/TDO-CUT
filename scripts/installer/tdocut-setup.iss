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
LicenseFile=..\..\LICENSE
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

[UninstallDelete]
Type: filesandordirs; Name: "{localappdata}\TDOCUT\UserData\engine"

[InstallDelete]
; Clean up legacy unpacked source folders & loose DLLs from older builds on upgrade
Type: filesandordirs; Name: "{app}\dist"
Type: filesandordirs; Name: "{app}\node_modules"
Type: filesandordirs; Name: "{app}\python_src"
Type: filesandordirs; Name: "{app}\runtimes"
Type: files; Name: "{app}\server.mjs"
Type: files; Name: "{app}\package.json"
Type: files; Name: "{app}\package-lock.json"
Type: files; Name: "{app}\TDOCUT.cmd"
Type: files; Name: "{app}\runtime\node.exe"
Type: files; Name: "{app}\*.xml"
Type: files; Name: "{app}\*.pdb"
Type: files; Name: "{app}\*.deps.json"
Type: files; Name: "{app}\*.runtimeconfig.json"
Type: files; Name: "{app}\*.dll"
Type: files; Name: "{app}\createdump.exe"
Type: files; Name: "{app}\TdoCutHost.dll"
Type: files; Name: "{app}\EULA.txt"

[Files]
Source: "..\..\dist-desktop\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\LICENSE"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\THIRD_PARTY_LICENSES.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\public\favicon.ico"; DestDir: "{app}"; Flags: ignoreversion
#ifdef MyEnginePackSha
Source: "{tmp}\tdocut-runtime.zip"; DestDir: "{localappdata}\TDOCUT\UserData\engine"; Flags: external extractarchive recursesubdirs ignoreversion; Check: NeedEnginePackInstall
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
type
  TMsg = record
    hwnd: HWND;
    message: UINT;
    wParam: Longint;
    lParam: Longint;
    time: DWORD;
    pt: TPoint;
  end;

const
  PM_REMOVE = $0001;

function PeekMessageW(var lpMsg: TMsg; hWnd: HWND; wMsgFilterMin, wMsgFilterMax, wRemoveMsg: UINT): BOOL;
  external 'PeekMessageW@user32.dll stdcall';
function TranslateMessage(const lpMsg: TMsg): BOOL;
  external 'TranslateMessage@user32.dll stdcall';
function DispatchMessageW(const lpMsg: TMsg): Longint;
  external 'DispatchMessageW@user32.dll stdcall';
function InternetGetConnectedState(var lpdwFlags: DWORD; dwReserved: DWORD): Longint;
  external 'InternetGetConnectedState@wininet.dll stdcall';

function IsInternetConnected(): Boolean;
var
  NetFlags: DWORD;
begin
  Result := InternetGetConnectedState(NetFlags, 0) <> 0;
end;

var
  WebsiteLinkLabel: TNewStaticText;
#ifdef MyEnginePackSha
  DownloadPage: TDownloadWizardPage;
  EnginePackDownloaded: Boolean;
  WaitLoopCancelled: Boolean;
  HasAttemptFailed: Boolean;
  LastProgressCur: Int64;
  LastProgressMax: Int64;
#endif

procedure WebsiteLinkClick(Sender: TObject);
var
  ErrorCode: Integer;
begin
  ShellExec('open', '{#MyAppURL}', '', '', SW_SHOWNORMAL, ewNoWait, ErrorCode);
end;

#ifdef MyEnginePackSha
procedure PumpSetupMessages;
var
  Msg: TMsg;
begin
  while PeekMessageW(Msg, 0, 0, 0, PM_REMOVE) do begin
    TranslateMessage(Msg);
    DispatchMessageW(Msg);
  end;
end;

procedure OnWaitAbortClick(Sender: TObject);
begin
  WaitLoopCancelled := True;
end;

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

function OnEngineDownloadProgress(const Url, FileName: String; const Progress, ProgressMax: Int64): Boolean;
var
  Pct: Int64;
begin
  if Progress > 0 then begin
    HasAttemptFailed := False;
    LastProgressCur := Progress;
    LastProgressMax := ProgressMax;
  end;
  if HasAttemptFailed and (Progress = 0) then begin
    Result := True;
    Exit;
  end;
  if ActiveLanguage = 'vietnamese' then begin
    if ProgressMax > 0 then begin
      Pct := (Progress * 100) div ProgressMax;
      DownloadPage.SetText('Đang tải gói cài đặt TDOCUT Studio...', 'Tiến độ: ' + IntToStr(Pct) + '%');
    end else
      DownloadPage.SetText('Đang tải gói cài đặt TDOCUT Studio...', 'Đang kết nối máy chủ...');
  end else begin
    if ProgressMax > 0 then begin
      Pct := (Progress * 100) div ProgressMax;
      DownloadPage.SetText('Downloading TDOCUT Studio setup package...', 'Progress: ' + IntToStr(Pct) + '%');
    end else
      DownloadPage.SetText('Downloading TDOCUT Studio setup package...', 'Connecting to server...');
  end;
  Result := True;
end;

procedure ShowOfflinePausedState;
begin
  if LastProgressMax > 0 then
    DownloadPage.SetProgress(Integer((LastProgressCur * 100) div LastProgressMax), 100)
  else
    DownloadPage.SetProgress(0, 100);

  if ActiveLanguage = 'vietnamese' then
    DownloadPage.SetText(
      'Đang tạm dừng — Vui lòng kiểm tra kết nối Internet',
      'Cần kết nối mạng để tiếp tục cài đặt. Tiến trình sẽ tự động chạy lại khi có mạng...'
    )
  else
    DownloadPage.SetText(
      'Paused — Please connect to the Internet',
      'An Internet connection is required to continue. Installation will resume automatically...'
    );
end;

function WaitForOnlineOrCancel(DelayMs: Integer; AllowEarlyOnlineBreak: Boolean): Boolean;
var
  Elapsed: Integer;
  OrigOnClick: TNotifyEvent;
begin
  Result := True;
  WaitLoopCancelled := False;
  OrigOnClick := DownloadPage.AbortButton.OnClick;
  DownloadPage.AbortButton.OnClick := @OnWaitAbortClick;
  try
    Elapsed := 0;
    while Elapsed < DelayMs do begin
      PumpSetupMessages;
      if WaitLoopCancelled or DownloadPage.AbortedByUser then begin
        Result := False;
        Exit;
      end;
      if AllowEarlyOnlineBreak and (Elapsed >= 600) and IsInternetConnected() then begin
        Result := True;
        Exit;
      end;
      Sleep(80);
      Elapsed := Elapsed + 80;
    end;
  finally
    DownloadPage.AbortButton.OnClick := OrigOnClick;
  end;
end;

function RunEnginePackDownload(ShowProgressPage: Boolean): Boolean;
var
  PackUrl: String;
  WasOfflineBefore: Boolean;
begin
  if EnginePackDownloaded or IsEnginePackUpToDate() then begin
    Result := True;
    Exit;
  end;
  PackUrl := 'https://github.com/LoiHoRyan/TDO-CUT/releases/download/v{#MyAppVersion}/TDOCUT-Engine-Pack-win-x64.zip';
  LastProgressCur := 0;
  LastProgressMax := 0;
  HasAttemptFailed := False;
  if ShowProgressPage then begin
    if ActiveLanguage = 'vietnamese' then
      DownloadPage.SetText('Đang tải gói cài đặt TDOCUT Studio...', 'Đang chuẩn bị kết nối...')
    else
      DownloadPage.SetText('Downloading TDOCUT Studio setup package...', 'Preparing connection...');
    DownloadPage.SetProgress(0, 100);
    DownloadPage.Show;
  end;

  Result := False;
  try
    while not Result do begin
      while ShowProgressPage and (not IsInternetConnected()) do begin
        HasAttemptFailed := True;
        ShowOfflinePausedState;
        if not WaitForOnlineOrCancel(3000, True) then begin
          Result := False;
          Exit;
        end;
        PumpSetupMessages;
      end;

      WasOfflineBefore := not IsInternetConnected();
      DownloadPage.Clear;
      DownloadPage.Add(PackUrl, 'tdocut-runtime.zip', '{#MyEnginePackSha}');
      try
        DownloadPage.Download;
        EnginePackDownloaded := True;
        Result := True;
      except
        if DownloadPage.AbortedByUser or WaitLoopCancelled then begin
          Result := False;
          Exit;
        end;
        if not ShowProgressPage then begin
          Result := False;
          Exit;
        end;
        HasAttemptFailed := True;
        ShowOfflinePausedState;
        if not WaitForOnlineOrCancel(4000, WasOfflineBefore) then begin
          Result := False;
          Exit;
        end;
      end;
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
        Result := 'Vui lòng kết nối Internet để hoàn tất cài đặt TDOCUT Studio.'
      else
        Result := 'Please connect to the Internet to complete TDOCUT Studio setup.';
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
    DownloadPage := CreateDownloadPage('Đang cài đặt TDOCUT Studio', 'Vui lòng đợi trong giây lát...', @OnEngineDownloadProgress)
  else
    DownloadPage := CreateDownloadPage('Installing TDOCUT Studio', 'Please wait while setup completes...', @OnEngineDownloadProgress);
  DownloadPage.ShowBaseNameInsteadOfUrl := False;
  EnginePackDownloaded := False;
#endif
  WebsiteLinkLabel := TNewStaticText.Create(WizardForm);
  WebsiteLinkLabel.Parent := WizardForm.FinishedPage;
  if ActiveLanguage = 'vietnamese' then
    WebsiteLinkLabel.Caption := 'Website chính thức: {#MyAppURL}'
  else
    WebsiteLinkLabel.Caption := 'Official Website: {#MyAppURL}';
  WebsiteLinkLabel.Font.Color := clBlue;
  WebsiteLinkLabel.Font.Style := [fsUnderline];
  WebsiteLinkLabel.Cursor := crHand;
  WebsiteLinkLabel.Left := WizardForm.FinishedLabel.Left;
  WebsiteLinkLabel.Top := WizardForm.FinishedPage.Height - ScaleY(36);
  WebsiteLinkLabel.AutoSize := True;
  WebsiteLinkLabel.OnClick := @WebsiteLinkClick;
end;
