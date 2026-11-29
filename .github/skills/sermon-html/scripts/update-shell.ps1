#requires -Version 7
<#
.SYNOPSIS
  Puts already-built sermon pages into the current template.html, without the agent and without
  touching their sermon text. Run it after changing template.html markup (the top bar, the menu).
  Changes to assets/sermon.css or assets/sermon.js need no rebuild at all.

  Also moves an image embedded in an old page (data: URL) out to img/<date>.jpg.

.EXAMPLE
  pwsh -File update-shell.ps1             # every yyyy-MM-dd.html page
.EXAMPLE
  pwsh -File update-shell.ps1 -Date 2026-11-22
#>
[CmdletBinding()]
param([string]$Date, [string]$OutDir)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'SermonCommon.ps1')
if (-not $OutDir) { $OutDir = $script:RepoRoot }

$pages = Get-ChildItem -LiteralPath $OutDir -File | Where-Object Name -match '^\d{4}-\d{2}-\d{2}\.html$'
if ($Date) { $pages = $pages | Where-Object BaseName -EQ $Date }
if (-not $pages) { throw "No pages found in $OutDir$(if ($Date) { " for $Date" })." }

foreach ($p in $pages) {
    $parts = Get-SermonPageParts ([IO.File]::ReadAllText($p.FullName, $script:Utf8))
    if (-not $parts.Content) { Write-Output "skipped $($p.Name): could not find the sermon body"; continue }
    $m = [regex]::Match($parts.Hero, 'src="data:image/(jpeg|png);base64,([^"]+)"')
    if ($m.Success) {
        $bytes = [Convert]::FromBase64String($m.Groups[2].Value)
        $rel = "img/$($p.BaseName).$(if ($m.Groups[1].Value -eq 'png') { 'png' } else { 'jpg' })"
        New-Item -ItemType Directory -Force -Path (Join-Path $OutDir 'img') | Out-Null
        [IO.File]::WriteAllBytes((Join-Path $OutDir $rel), $bytes)
        Add-Type -AssemblyName System.Drawing
        $ms = [IO.MemoryStream]::new($bytes); $im = [Drawing.Image]::FromStream($ms)
        $alt = [regex]::Match($parts.Hero, 'alt="([^"]*)"').Groups[1].Value
        $parts.Hero = New-HeroHtml -Src $rel -Alt ([Net.WebUtility]::HtmlDecode($alt)) -Width $im.Width -Height $im.Height
        $im.Dispose(); $ms.Dispose()
    }
    [IO.File]::WriteAllText($p.FullName, (New-SermonPage -Parts $parts -OutDir $OutDir), $script:Utf8)
    Write-Output "updated $($p.Name)$(if ($m.Success) { " (image moved to img/)" })"
}
Write-SermonIndex -OutDir $OutDir
