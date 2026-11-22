#requires -Version 7
<#
.SYNOPSIS
  Checks a built sermon page against its Word document. Prints PASS or FAIL with the reasons.
  Every non-empty paragraph of the document must appear in the page (ignoring spaces,
  punctuation and case), the page must link from index.html, and the menu must start hidden.

.EXAMPLE
  pwsh -File check-sermon.ps1 -Date 2026-11-22
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Date,
    [string]$SermonRoot,
    [string]$DocxPath,
    [string]$OutDir
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'SermonDocx.ps1')

$skillDir = Split-Path $PSScriptRoot -Parent
$repoRoot = (Resolve-Path (Join-Path $skillDir '..\..\..')).Path
$SermonRoot = Get-SermonRoot -SermonRoot $SermonRoot -RepoRoot $repoRoot
if (-not $OutDir) { $OutDir = $repoRoot }

$docx = if ($DocxPath) { Get-Item -LiteralPath $DocxPath } else { Find-SermonDocx -SermonRoot $SermonRoot -Date $Date }
$page = Join-Path $OutDir "$Date.html"
$problems = [System.Collections.Generic.List[string]]::new()

if (-not (Test-Path -LiteralPath $page)) { Write-Output "FAIL: page not found: $page"; exit 1 }
$html = Get-Content -LiteralPath $page -Raw -Encoding utf8

function Get-Plain([string]$s) {
    $s = [regex]::Replace($s, '(?s)<(script|style)\b.*?</\1>', ' ')
    $s = [regex]::Replace($s, '<[^>]+>', ' ')
    $s = [Net.WebUtility]::HtmlDecode($s)
    $s = $s -replace '[⁰¹²³⁴⁵⁶⁷⁸⁹]', { [string]('⁰¹²³⁴⁵⁶⁷⁸⁹'.IndexOf($_.Value)) }
    return ($s.ToLowerInvariant() -replace '[^\p{L}\p{Nd}]', '')
}

$plainPage = Get-Plain $html
$paras = Read-SermonDocx $docx.FullName
$checked = 0
foreach ($p in $paras) {
    $t = $p.Text.Trim()
    if ($p.Role -eq 'title') { $t = $t -replace '\s*\((Español|Espanol|Spanish)\)\s*$', '' }
    $n = Get-Plain $t
    if (-not $n) { continue }
    $checked++
    if (-not $plainPage.Contains($n)) {
        $short = if ($t.Length -gt 80) { $t.Substring(0, 80) + '…' } else { $t }
        $problems.Add("missing text: $short")
    }
}

if ($html -match '\{\{[A-Z_]+\}\}') { $problems.Add('template placeholder left in the page') }
if ($html -notmatch '\[hidden\]\s*\{\s*display:\s*none') { $problems.Add('menu would show open: [hidden] rule missing') }
if ($html -notmatch 'id="sheet"[^>]*\shidden') { $problems.Add('menu is not hidden at start') }
$index = Join-Path $OutDir 'index.html'
if (-not (Test-Path -LiteralPath $index) -or (Get-Content -LiteralPath $index -Raw) -notmatch [regex]::Escape("$Date.html")) {
    $problems.Add('index.html does not link to the page')
}
$imgs = @(Find-SermonImages -SermonRoot $SermonRoot -Date $Date)
$hasHero = $html -match 'class="hero"'
if ($imgs.Count -and -not $hasHero) { $problems.Add('an image exists for this date but the page has none') }

$kb = [Math]::Round((Get-Item -LiteralPath $page).Length / 1KB)
if ($problems.Count) {
    Write-Output "FAIL: $($problems.Count) problem(s) in $page"
    $problems | ForEach-Object { Write-Output "  - $_" }
    exit 1
}
Write-Output "PASS: $checked document paragraphs found in $page ($kb KB, image: $(if ($hasHero) { 'yes' } else { 'none for this date' }))"
