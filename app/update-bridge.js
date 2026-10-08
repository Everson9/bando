// Windows: the silent installer needs ~5-15 s to replace Bando, and the app just vanished in
// that gap. Right before quitAndInstall a tiny PowerShell card ("Atualizando o Bando…") shows in the
// bottom-right corner (never on top of other apps, no console window); the updated app removes the
// wait file when its window is ready, which closes it (or it closes itself after 90 s).
// PowerShell + WinForms + Windows Script Host ship with every Windows 10/11.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const WAIT = path.join(os.tmpdir(), 'bando-update-wait');
const SCRIPT = "param([string]$Wait)\n# Bridges the gap while the silent installer replaces Bando: a small \"Atualizando o Bando...\" card\n# in the bottom-right corner until the new version deletes $Wait (or 90 s pass). Never takes focus\n# and never sits on top of other apps (0.2.28 and older kept it TopMost in the middle of the screen).\nAdd-Type -AssemblyName System.Windows.Forms, System.Drawing\nAdd-Type -ReferencedAssemblies System.Windows.Forms -IgnoreWarnings -TypeDefinition @\"\npublic class BridgeForm : System.Windows.Forms.Form {\n  protected override bool ShowWithoutActivation { get { return true; } }\n}\n\"@\n$f = New-Object BridgeForm\n$f.FormBorderStyle = 'None'\n$f.ShowInTaskbar = $true\n$f.TopMost = $false\n$f.Text = 'Bando'\n$f.Size = New-Object System.Drawing.Size(340, 150)\n$f.BackColor = [System.Drawing.Color]::FromArgb(14, 15, 18)\n$wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea\n$f.StartPosition = 'Manual'\n$f.Location = New-Object System.Drawing.Point(($wa.Right - 356), ($wa.Bottom - 166))\n$title = New-Object System.Windows.Forms.Label\n$title.Text = 'BANDO'\n$title.ForeColor = [System.Drawing.Color]::FromArgb(200, 242, 90)\n$title.Font = New-Object System.Drawing.Font('Segoe UI', 11, [System.Drawing.FontStyle]::Bold)\n$title.AutoSize = $false; $title.TextAlign = 'MiddleCenter'\n$title.SetBounds(0, 34, 340, 26)\n$msg = New-Object System.Windows.Forms.Label\n$msg.Text = 'Atualizando o Bando' + [char]0x2026\n$msg.ForeColor = [System.Drawing.Color]::FromArgb(238, 240, 243)\n$msg.Font = New-Object System.Drawing.Font('Segoe UI Semibold', 11)\n$msg.AutoSize = $false; $msg.TextAlign = 'MiddleCenter'\n$msg.SetBounds(0, 64, 340, 26)\n$bar = New-Object System.Windows.Forms.Panel\n$bar.BackColor = [System.Drawing.Color]::FromArgb(28, 31, 38)\n$bar.SetBounds(60, 104, 220, 4)\n$fill = New-Object System.Windows.Forms.Panel\n$fill.BackColor = [System.Drawing.Color]::FromArgb(200, 242, 90)\n$fill.SetBounds(0, 0, 60, 4)\n$bar.Controls.Add($fill)\n$f.Controls.AddRange(@($title, $msg, $bar))\n$start = Get-Date\n$script:pos = 0\n$t = New-Object System.Windows.Forms.Timer\n$t.Interval = 50\n$t.Add_Tick({\n  # Indeterminate bar: a segment sliding across.\n  $script:pos = ($script:pos + 4) % 280; $fill.Left = $script:pos - 60\n  if (-not (Test-Path -LiteralPath $Wait) -or ((Get-Date) - $start).TotalSeconds -gt 90) { $t.Stop(); $f.Close() }\n})\n$t.Start()\n# Show() before Run(): shown without activation (the owner may be in a game).\n$f.Show()\n[System.Windows.Forms.Application]::Run($f)\nif (Test-Path -LiteralPath $Wait) { Remove-Item -LiteralPath $Wait -ErrorAction SilentlyContinue }\n";
// Starts the card's PowerShell with its console hidden (window style 0). PowerShell launched by Node
// either flashed a console window (through cmd 'start', 0.2.28 and older) or died at once (detached:
// no console). wscript has no console of its own and, detached, outlives the app closing.
const LAUNCHER = [
  'var a = WScript.Arguments;',
  "new ActiveXObject('WScript.Shell').Run('powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"' + a(0) + '\" -Wait \"' + a(1) + '\"', 0, false);",
].join('\n');

function start() {
  if (process.platform !== 'win32') return;
  try {
    const file = path.join(os.tmpdir(), 'bando-update-bridge.ps1');
    const launcher = path.join(os.tmpdir(), 'bando-update-bridge.js');
    // BOM: Windows PowerShell 5 reads a BOM-less script as ANSI.
    fs.writeFileSync(file, '﻿' + SCRIPT);
    fs.writeFileSync(launcher, LAUNCHER);
    fs.writeFileSync(WAIT, String(Date.now()));
    // Windows Script Host missing or disabled by policy: the old way (cmd 'start' -> powershell)
    // still shows the card, with a console flash. Without the 'error' listener a missing wscript
    // would throw in the main process right as the installer starts.
    const legacy = () => {
      try {
        spawn('cmd.exe', ['/d', '/c', 'start', '""', 'powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', file, '-Wait', WAIT],
          { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
      } catch {}
    };
    const ws = spawn('wscript.exe', ['//B', '//Nologo', launcher, file, WAIT], { detached: true, stdio: 'ignore', windowsHide: true });
    ws.on('error', legacy);
    ws.on('exit', (code) => { if (code) legacy(); });
    ws.unref();
  } catch {}
}

// Called by every launch once the window is ready: closes a card left by the previous version.
function end() {
  try { fs.unlinkSync(WAIT); } catch {}
}

module.exports = { start, end };
