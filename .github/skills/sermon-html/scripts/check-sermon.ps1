#requires -Version 7
<#
.SYNOPSIS
  Checks a built sermon page against its notes (.md). Prints PASS or FAIL with the reasons.
  - every line of the notes is on the page, and every text block on the page is in the notes
    (ignoring spaces, punctuation, Markdown and case)
  - the page uses the shared shell (assets/sermon.css, assets/sermon.js) and those files exist
  - the menu starts hidden, index.html links to the page, the image is there when the date has one

.EXAMPLE
  pwsh -File check-sermon.ps1 -Date 2026-11-29
.EXAMPLE
  pwsh -File check-sermon.ps1 -Date 2026-11-22 -ShellOnly   # page built before the .md notes existed
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Date,
    [string]$SermonRoot,
    [string]$MarkdownPath,
    [string]$OutDir,
    [switch]$ShellOnly
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'SermonCommon.ps1')

if (-not $OutDir) { $OutDir = $script:RepoRoot }
$page = Join-Path $OutDir "$Date.html"
if (-not (Test-Path -LiteralPath $page)) { Write-Output "FAIL: page not found: $page"; exit 1 }
$html = [IO.File]::ReadAllText($page, $script:Utf8)
$problems = [System.Collections.Generic.List[string]]::new()
$checked = 0

if (-not $ShellOnly) {
    $SermonRoot = Get-SermonRoot -SermonRoot $SermonRoot
    $md = if ($MarkdownPath) { Get-Item -LiteralPath $MarkdownPath } else { Find-SermonMarkdown -SermonRoot $SermonRoot -Date $Date }
    $parts = Get-SermonPageParts $html
    (Compare-SermonText -MarkdownPath $md.FullName -ReaderHtml (Get-ReaderHtml $html) -ContentHtml $parts.Content) | ForEach-Object { $problems.Add($_) }
    $checked = (Read-SermonMarkdown $md.FullName).Count
    $imgs = @(Find-SermonImages -SermonRoot $SermonRoot -Date $Date)
    if ($imgs.Count -and $html -notmatch 'class="hero"') { $problems.Add('an image exists for this date but the page has none') }
}

if ($html -match '\{\{[A-Z_]+\}\}') { $problems.Add('template placeholder left in the page') }
foreach ($a in 'assets/sermon.css', 'assets/sermon.js') {
    if ($html -notmatch [regex]::Escape($a)) { $problems.Add("page does not use the shared $a") }
    elseif (-not (Test-Path -LiteralPath (Join-Path $OutDir $a))) { $problems.Add("$a is missing") }
}
if ($html -match '(?s)<style>.*</style>|<script>') { $problems.Add('page has its own inline styles or script (should use the shared files)') }
$css = Join-Path $OutDir 'assets/sermon.css'
if ((Test-Path -LiteralPath $css) -and ([IO.File]::ReadAllText($css) -notmatch '\[hidden\]\s*\{\s*display:\s*none')) { $problems.Add('menu would show open: [hidden] rule missing from sermon.css') }
if ($html -notmatch 'id="sheet"[^>]*\shidden') { $problems.Add('menu is not hidden at start') }
foreach ($m in [regex]::Matches($html, '<img\b[^>]*\bsrc="([^"]+)"')) {
    $src = $m.Groups[1].Value
    if ($src -like 'data:*') { $problems.Add('image is embedded in the page (should be a file in img/)') }
    elseif (-not (Test-Path -LiteralPath (Join-Path $OutDir $src))) { $problems.Add("image file missing: $src") }
}
$index = Join-Path $OutDir 'index.html'
if (-not (Test-Path -LiteralPath $index) -or ([IO.File]::ReadAllText($index) -notmatch [regex]::Escape("$Date.html"))) {
    $problems.Add('index.html does not link to the page')
}

$kb = [Math]::Round((Get-Item -LiteralPath $page).Length / 1KB)
if ($problems.Count) {
    Write-Output "FAIL: $($problems.Count) problem(s) in $page"
    $problems | ForEach-Object { Write-Output "  - $_" }
    exit 1
}
$what = if ($ShellOnly) { 'shell OK' } else { "$checked lines of the notes found" }
Write-Output "PASS: $what in $page ($kb KB, image: $(if ($html -match 'class="hero"') { 'yes' } else { 'none' }))"
