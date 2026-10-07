// Windows: the silent installer needs ~5-15 s to replace Bando, and the app just vanished in
// that gap. Right before quitAndInstall a tiny PowerShell card ("Atualizando o Bando…") takes the
// window's place; the updated app removes the wait file when its window is ready, which closes it
// (or it closes itself after 90 s). PowerShell + WinForms ship with every Windows 10/11.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const WAIT = path.join(os.tmpdir(), 'bando-update-wait');
const SCRIPT = "param([string]$Wait, [int]$X = -1, [int]$Y = -1)\n# Bridges the gap while the silent installer replaces Bando: a small \"Atualizando o Bando...\" card\n# that stays until the new version deletes $Wait (or 90 s pass). Never takes focus.\nAdd-Type -AssemblyName System.Windows.Forms, System.Drawing\nAdd-Type -ReferencedAssemblies System.Windows.Forms -IgnoreWarnings -TypeDefinition @\"\npublic class BridgeForm : System.Windows.Forms.Form {\n  protected override bool ShowWithoutActivation { get { return true; } }\n}\n\"@\n$f = New-Object BridgeForm\n$f.FormBorderStyle = 'None'\n$f.ShowInTaskbar = $true\n$f.TopMost = $true\n$f.Text = 'Bando'\n$f.Size = New-Object System.Drawing.Size(340, 150)\n$f.BackColor = [System.Drawing.Color]::FromArgb(14, 15, 18)\nif ($X -ge 0 -and $Y -ge 0) { $f.StartPosition = 'Manual'; $f.Location = New-Object System.Drawing.Point($X, $Y) } else { $f.StartPosition = 'CenterScreen' }\n$title = New-Object System.Windows.Forms.Label\n$title.Text = 'BANDO'\n$title.ForeColor = [System.Drawing.Color]::FromArgb(200, 242, 90)\n$title.Font = New-Object System.Drawing.Font('Segoe UI', 11, [System.Drawing.FontStyle]::Bold)\n$title.AutoSize = $false; $title.TextAlign = 'MiddleCenter'\n$title.SetBounds(0, 34, 340, 26)\n$msg = New-Object System.Windows.Forms.Label\n$msg.Text = 'Atualizando o Bando' + [char]0x2026\n$msg.ForeColor = [System.Drawing.Color]::FromArgb(238, 240, 243)\n$msg.Font = New-Object System.Drawing.Font('Segoe UI Semibold', 11)\n$msg.AutoSize = $false; $msg.TextAlign = 'MiddleCenter'\n$msg.SetBounds(0, 64, 340, 26)\n$bar = New-Object System.Windows.Forms.Panel\n$bar.BackColor = [System.Drawing.Color]::FromArgb(28, 31, 38)\n$bar.SetBounds(60, 104, 220, 4)\n$fill = New-Object System.Windows.Forms.Panel\n$fill.BackColor = [System.Drawing.Color]::FromArgb(200, 242, 90)\n$fill.SetBounds(0, 0, 60, 4)\n$bar.Controls.Add($fill)\n$f.Controls.AddRange(@($title, $msg, $bar))\n$start = Get-Date\n$script:pos = 0\n$t = New-Object System.Windows.Forms.Timer\n$t.Interval = 50\n$t.Add_Tick({\n  # Indeterminate bar: a segment sliding across.\n  $script:pos = ($script:pos + 4) % 280; $fill.Left = $script:pos - 60\n  if (-not (Test-Path -LiteralPath $Wait) -or ((Get-Date) - $start).TotalSeconds -gt 90) { $t.Stop(); $f.Close() }\n})\n$t.Start()\n# Show() before Run(): shown without activation (the owner may be in a game).\n$f.Show()\n[System.Windows.Forms.Application]::Run($f)\nif (Test-Path -LiteralPath $Wait) { Remove-Item -LiteralPath $Wait -ErrorAction SilentlyContinue }\n";

// bounds: where the card goes (centered on it); defaults to the screen center.
function start(bounds) {
  if (process.platform !== 'win32') return;
  try {
    const file = path.join(os.tmpdir(), 'bando-update-bridge.ps1');
    // BOM: Windows PowerShell 5 reads a BOM-less script as ANSI.
    fs.writeFileSync(file, '﻿' + SCRIPT);
    fs.writeFileSync(WAIT, String(Date.now()));
    const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', file, '-Wait', WAIT];
    if (bounds) args.push('-X', String(Math.round(bounds.x + bounds.width / 2 - 170)), '-Y', String(Math.round(bounds.y + bounds.height / 2 - 75)));
    // Through 'start': a powershell spawned straight from Node keeps an invisible window (its start
    // flags hide the form), while 'start' launches it like Explorer would.
    spawn('cmd.exe', ['/d', '/c', 'start', '""', 'powershell.exe', ...args], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } catch {}
}

// Called by every launch once the window is ready: closes a card left by the previous version.
function end() {
  try { fs.unlinkSync(WAIT); } catch {}
}

module.exports = { start, end };
