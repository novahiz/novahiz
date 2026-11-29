#!/usr/bin/env pwsh
<#
  desktop-uia.ps1 - Windows UI Automation driver for Novahiz.

  Why this file exists: the `agent-desktop` native binary is refused on this
  machine by Smart App Control (VerifiedAndReputablePolicyState = 1) because the
  published build is unsigned. This script delivers the same capability using
  only Microsoft in-box assemblies (UIAutomationClient / UIAutomationTypes),
  so nothing has to be installed, signed or allow-listed.

  Contract: one JSON document on stdout. Exit 0 = ok, exit 1 = error.
  Refs are child-index paths from the window root ("3.1.0"). A UI change makes
  them stale; re-run `tree` instead of guessing.

  Commands:
    windows [--app <sel>]
    tree    --app <sel> [--depth N] [--max N] [--filter <regex>]
    find    --app <sel> --text <regex> [--role <role>] [--max N]
    click   --app <sel> (--ref <path> | --text <regex>)
    set     --app <sel> --ref <path> --value <text>
    focus   --app <sel>
    wait    --app <sel> --text <regex> [--timeout <seconds>]

  <sel> is a PID, a process name (OpenCode), or a window-title regex.
#>

[CmdletBinding()]
param(
  [string]$Command,
  [Parameter(ValueFromRemainingArguments = $true)][string[]]$Rest
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Off

Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

# stdout must stay UTF-8: window titles carry accented characters and en dashes.
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)

$script:O = @{}
if ($Rest) {
  for ($i = 0; $i -lt $Rest.Count; $i++) {
    $t = $Rest[$i]
    if ($t -like '--*') {
      $k = $t.Substring(2)
      if (($i + 1) -lt $Rest.Count -and $Rest[$i + 1] -notlike '--*') { $script:O[$k] = $Rest[$i + 1]; $i++ }
      else { $script:O[$k] = $true }
    }
  }
}

function Get-Opt([string]$name, $fallback) {
  if ($script:O.ContainsKey($name)) { return $script:O[$name] }
  return $fallback
}

function Fail([string]$code, [string]$message) {
  [ordered]@{ ok = $false; error = $code; message = $message } | ConvertTo-Json -Depth 6 -Compress
  exit 1
}

function Emit($payload) {
  $payload | ConvertTo-Json -Depth 8 -Compress
  exit 0
}

function Get-Children($el) {
  $out = @()
  try {
    $found = $el.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
    foreach ($x in $found) { $out += $x }
  } catch { }
  return , $out
}

function Get-WindowRecords {
  $root = [System.Windows.Automation.AutomationElement]::RootElement
  $res = @()
  foreach ($w in (Get-Children $root)) {
    $ct = ''
    $title = ''
    $procId = 0
    $class = ''
    $width = 0
    $height = 0
    try { $ct = $w.Current.ControlType.ProgrammaticName } catch { continue }
    if ($ct -ne 'ControlType.Window' -and $ct -ne 'ControlType.Pane') { continue }
    try { $title = $w.Current.Name } catch { }
    try { $procId = [int]$w.Current.ProcessId } catch { }
    try { $class = $w.Current.ClassName } catch { }
    try { $r = $w.Current.BoundingRectangle; $width = [int]$r.Width; $height = [int]$r.Height } catch { }
    $res += [pscustomobject]@{
      el = $w; pid = $procId; title = $title; class = $class
      role = ($ct -replace '^ControlType\.', '').ToLower(); width = $width; height = $height
    }
  }
  return , $res
}

function Resolve-Window([string]$sel) {
  if ([string]::IsNullOrWhiteSpace($sel)) { Fail 'APP_REQUIRED' 'Pass --app <pid|process|title regex>' }
  $all = Get-WindowRecords
  $hits = @()
  if ($sel -match '^\d+$') {
    $hits = @($all | Where-Object { $_.pid -eq [int]$sel })
  } else {
    foreach ($rec in $all) {
      $procName = ''
      try { $procName = (Get-Process -Id $rec.pid -ErrorAction Stop).ProcessName } catch { }
      if (($procName -and $procName -match $sel) -or ($rec.title -and $rec.title -match $sel)) { $hits += $rec }
    }
  }
  if ($hits.Count -eq 0) {
    $seen = ($all | ForEach-Object { "{0}:{1}:[{2}]" -f $_.pid, $_.role, $_.title }) -join ' ; '
    Fail 'APP_NOT_FOUND' "no window matches '$sel'. Open windows: $seen"
  }
  if ($hits.Count -gt 1) {
    $exact = @($hits | Where-Object { $_.title -eq $sel })
    if ($exact.Count -eq 1) { return $exact[0] }
    $seen = ($hits | ForEach-Object { "{0}:[{1}]" -f $_.pid, $_.title }) -join ' ; '
    Fail 'AMBIGUOUS_APP' "selector '$sel' matches $($hits.Count) windows: $seen. Pass a PID."
  }
  return $hits[0]
}

function New-Node($el, [string]$ref, [int]$depth) {
  $name = ''; $id = ''; $role = '?'; $offscreen = $false; $enabled = $false; $width = 0; $height = 0
  try { $name = [string]$el.Current.Name } catch { }
  try { $id = [string]$el.Current.AutomationId } catch { }
  try { $role = ($el.Current.ControlType.ProgrammaticName -replace '^ControlType\.', '').ToLower() } catch { }
  try { $offscreen = [bool]$el.Current.IsOffscreen } catch { }
  try { $enabled = [bool]$el.Current.IsEnabled } catch { }
  try { $r = $el.Current.BoundingRectangle; $width = [int]$r.Width; $height = [int]$r.Height } catch { }
  [pscustomobject]@{
    ref = $ref; depth = $depth; role = $role; name = $name; id = $id
    offscreen = $offscreen; enabled = $enabled; width = $width; height = $height
  }
}

function Invoke-Tree($winEl, [int]$maxDepth, [int]$maxNodes, [string]$filter) {
  $out = [System.Collections.Generic.List[object]]::new()
  $queue = [System.Collections.Generic.Queue[object]]::new()
  $queue.Enqueue([pscustomobject]@{ el = $winEl; ref = ''; depth = 0 })
  while ($queue.Count -gt 0 -and $out.Count -lt $maxNodes) {
    $cur = $queue.Dequeue()
    $node = New-Node $cur.el $cur.ref $cur.depth
    $keep = $true
    if ($filter) { $keep = ($node.name -match $filter) -or ($node.id -match $filter) }
    if ($keep) { $out.Add($node) }
    if ($cur.depth -lt $maxDepth) {
      $children = Get-Children $cur.el
      for ($i = 0; $i -lt $children.Count; $i++) {
        $childRef = if ($cur.ref -eq '') { "$i" } else { "$($cur.ref).$i" }
        $queue.Enqueue([pscustomobject]@{ el = $children[$i]; ref = $childRef; depth = $cur.depth + 1 })
      }
    }
  }
  return , $out
}

function Resolve-Ref($winEl, [string]$ref) {
  $cur = $winEl
  if ([string]::IsNullOrWhiteSpace($ref)) { return $cur }
  foreach ($seg in $ref.Split('.')) {
    $idx = 0
    if (-not [int]::TryParse($seg, [ref]$idx)) { Fail 'BAD_REF' "ref segment '$seg' is not a number" }
    $children = Get-Children $cur
    if ($idx -lt 0 -or $idx -ge $children.Count) {
      Fail 'STALE_REF' "no child '$seg' under the current element (has $($children.Count)). Re-run tree."
    }
    $cur = $children[$idx]
  }
  return $cur
}

function Get-Center($el) {
  $r = $el.Current.BoundingRectangle
  if ($r.Width -le 0 -or $r.Height -le 0) { Fail 'NOT_VISIBLE' 'element has no accessible bounding box' }
  return @{ x = [int]($r.X + $r.Width / 2); y = [int]($r.Y + $r.Height / 2) }
}

if (-not ('NTUser' -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class NTUser {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, uint dwData, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
}
'@
}

switch ($Command) {

  'windows' {
    $sel = [string](Get-Opt 'app' '')
    $recs = Get-WindowRecords
    if ($sel) {
      $recs = @($recs | Where-Object {
        $procName = ''
        try { $procName = (Get-Process -Id $_.pid -ErrorAction Stop).ProcessName } catch { }
        ($_.pid -eq $sel) -or ($procName -and $procName -match $sel) -or ($_.title -and $_.title -match $sel)
      })
    }
    $view = @($recs | ForEach-Object {
        [ordered]@{ pid = $_.pid; title = $_.title; class = $_.class; width = $_.width; height = $_.height }
      })
    Emit ([ordered]@{ ok = $true; count = $view.Count; windows = $view })
  }

  'tree' {
    $win = Resolve-Window ([string](Get-Opt 'app' ''))
    $depth = [int](Get-Opt 'depth' 3)
    $max = [int](Get-Opt 'max' 400)
    $filter = [string](Get-Opt 'filter' '')
    $nodes = Invoke-Tree $win.el $depth $max $filter
    Emit ([ordered]@{
        ok = $true; app = [ordered]@{ pid = $win.pid; title = $win.title }
        depth = $depth; count = $nodes.Count; nodes = $nodes
      })
  }

  'find' {
    $win = Resolve-Window ([string](Get-Opt 'app' ''))
    $text = [string](Get-Opt 'text' '')
    if (-not $text) { Fail 'TEXT_REQUIRED' 'Pass --text <regex>' }
    $roleFilter = [string](Get-Opt 'role' '')
    $max = [int](Get-Opt 'max' 30)
    $nodes = Invoke-Tree $win.el 30 8000 ''
    $hits = @($nodes | Where-Object {
        ($_.name -match $text) -and (-not $roleFilter -or $_.role -eq $roleFilter)
      })
    $view = @($hits | Select-Object -First $max)
    Emit ([ordered]@{
        ok = $true; app = [ordered]@{ pid = $win.pid; title = $win.title }
        matches = $hits.Count; returned = $view.Count; nodes = $view
      })
  }

  'click' {
    $win = Resolve-Window ([string](Get-Opt 'app' ''))
    $ref = [string](Get-Opt 'ref' '')
    $text = [string](Get-Opt 'text' '')
    $el = $null
    $matchRef = $ref
    if ($ref) {
      $el = Resolve-Ref $win.el $ref
    } elseif ($text) {
      $nodes = Invoke-Tree $win.el 30 8000 ''
      $hit = @($nodes | Where-Object { $_.name -match $text }) | Select-Object -First 1
      if (-not $hit) { Fail 'TARGET_NOT_FOUND' "no element named like '$text'. Re-run find." }
      $el = Resolve-Ref $win.el $hit.ref
      $matchRef = $hit.ref
    } else { Fail 'TARGET_REQUIRED' 'Pass --ref <path> or --text <regex>' }

    $pattern = $null
    $how = ''
    if ($el.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) {
      ([System.Windows.Automation.InvokePattern]$pattern).Invoke()
      $how = 'invoke'
    } elseif ($el.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$pattern)) {
      ([System.Windows.Automation.SelectionItemPattern]$pattern).Select()
      $how = 'select'
    } else {
      $legacyDone = $false
      try {
        if ($el.TryGetCurrentPattern([System.Windows.Automation.LegacyIAccessiblePattern]::Pattern, [ref]$pattern)) {
          ([System.Windows.Automation.LegacyIAccessiblePattern]$pattern).DoDefaultAction()
          $how = 'default-action'
          $legacyDone = $true
        }
      } catch { }
      if (-not $legacyDone) {
        try {
          $handle = [IntPtr]$win.el.Current.NativeWindowHandle
          if ($handle -ne [IntPtr]::Zero) {
            [NTUser]::ShowWindow($handle, 9) | Out-Null
            [NTUser]::SetForegroundWindow($handle) | Out-Null
            Start-Sleep -Milliseconds 150
          }
        } catch { }
        $pt = Get-Center $el
        [NTUser]::SetCursorPos($pt.x, $pt.y) | Out-Null
        Start-Sleep -Milliseconds 60
        [NTUser]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
        [NTUser]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
        $how = 'mouse'
      }
    }
    $node = New-Node $el $matchRef 0
    Emit ([ordered]@{ ok = $true; how = $how; target = $node })
  }

  'set' {
    $win = Resolve-Window ([string](Get-Opt 'app' ''))
    $ref = [string](Get-Opt 'ref' '')
    if (-not $ref) { Fail 'REF_REQUIRED' 'Pass --ref <path>' }
    $value = [string](Get-Opt 'value' '')
    $el = Resolve-Ref $win.el $ref
    $pattern = $null
    if (-not $el.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$pattern)) {
      Fail 'NO_VALUE_PATTERN' 'element does not expose ValuePattern'
    }
    ([System.Windows.Automation.ValuePattern]$pattern).SetValue($value)
    Emit ([ordered]@{ ok = $true; ref = $ref; value = $value })
  }

  'focus' {
    $win = Resolve-Window ([string](Get-Opt 'app' ''))
    $handle = [IntPtr]$win.el.Current.NativeWindowHandle
    if ($handle -eq [IntPtr]::Zero) { Fail 'NO_HANDLE' 'window exposes no native handle' }
    [NTUser]::ShowWindow($handle, 9) | Out-Null
    $raised = [NTUser]::SetForegroundWindow($handle)
    Emit ([ordered]@{ ok = $true; pid = $win.pid; title = $win.title; foreground = $raised })
  }

  'wait' {
    $win = Resolve-Window ([string](Get-Opt 'app' ''))
    $text = [string](Get-Opt 'text' '')
    if (-not $text) { Fail 'TEXT_REQUIRED' 'Pass --text <regex>' }
    $timeout = [double](Get-Opt 'timeout' 10)
    $deadline = (Get-Date).AddSeconds($timeout)
    do {
      $nodes = Invoke-Tree $win.el 30 8000 ''
      $hit = @($nodes | Where-Object { $_.name -match $text }) | Select-Object -First 1
      if ($hit) { Emit ([ordered]@{ ok = $true; found = $true; waited = [math]::Round($timeout - ($deadline - (Get-Date)).TotalSeconds, 2); node = $hit }) }
      Start-Sleep -Milliseconds 250
    } while ((Get-Date) -lt $deadline)
    Fail 'TIMEOUT' "no element named like '$text' within ${timeout}s"
  }

  default {
    Fail 'UNKNOWN_COMMAND' "unknown command '$Command'. Use: windows, tree, find, click, set, focus, wait"
  }
}
