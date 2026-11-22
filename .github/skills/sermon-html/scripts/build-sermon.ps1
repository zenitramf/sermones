#requires -Version 7
<#
.SYNOPSIS
  Builds a phone-friendly pulpit page (yyyy-MM-dd.html) from a dated sermon Word document.

.EXAMPLE
  pwsh -File build-sermon.ps1 -Date 2026-11-22
.EXAMPLE
  pwsh -File build-sermon.ps1 -List        # show which dates have a document and images
#>
[CmdletBinding()]
param(
    [string]$Date,
    [string]$SermonRoot,
    [string]$DocxPath,
    [string]$OutDir,
    [switch]$NoCopyToSermonFolder,
    [switch]$List
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'SermonDocx.ps1')

$skillDir = Split-Path $PSScriptRoot -Parent
$repoRoot = (Resolve-Path (Join-Path $skillDir '..\..\..')).Path
$SermonRoot = Get-SermonRoot -SermonRoot $SermonRoot -RepoRoot $repoRoot
if (-not $OutDir) { $OutDir = $repoRoot }

# ---------- -List: what is available ----------
if ($List) {
    $years = Get-ChildItem -LiteralPath $SermonRoot -Directory | Where-Object Name -match '^\d{4}$' | Sort-Object Name -Descending | Select-Object -First 2
    foreach ($y in $years) {
        Get-ChildItem -LiteralPath $y.FullName -File | Where-Object { $_.Name -match '^(\d{4}-\d{2}-\d{2}).*\.docx$' -and $_.Name -notlike '~$*' } |
            Sort-Object Name -Descending | ForEach-Object {
                $d = $_.Name.Substring(0, 10)
                $imgs = @(Find-SermonImages -SermonRoot $SermonRoot -Date $d)
                $built = Test-Path -LiteralPath (Join-Path $OutDir "$d.html")
                '{0}  images:{1}  page:{2}  {3}' -f $d, $imgs.Count, ($(if ($built) { 'yes' } else { 'no ' })), $_.Name
            }
    }
    return
}

if ($Date -notmatch '^\d{4}-\d{2}-\d{2}$') { throw "Pass -Date as yyyy-MM-dd (for example 2026-11-22). Got '$Date'." }
$when = [datetime]::ParseExact($Date, 'yyyy-MM-dd', [Globalization.CultureInfo]::InvariantCulture)

$docx = if ($DocxPath) { Get-Item -LiteralPath $DocxPath } else { Find-SermonDocx -SermonRoot $SermonRoot -Date $Date }
$paras = Read-SermonDocx $docx.FullName

# ---------- helpers ----------
function Esc([string]$s) { $s.Replace('&', '&amp;').Replace('<', '&lt;').Replace('>', '&gt;').Replace('"', '&quot;') }

function Remove-Accents([string]$s) {
    $n = $s.Normalize([Text.NormalizationForm]::FormD)
    -join ($n.ToCharArray() | Where-Object { [Globalization.CharUnicodeInfo]::GetUnicodeCategory($_) -ne 'NonSpacingMark' })
}
function Get-Key([string]$s) { (Remove-Accents $s).ToLowerInvariant().Trim() }

$script:usedIds = @{}
function New-Id([string]$s) {
    $id = ((Get-Key $s) -replace '[^a-z0-9]+', '-').Trim('-')
    if (-not $id) { $id = 'seccion' }
    $base = $id; $n = 2
    while ($script:usedIds.ContainsKey($id)) { $id = "$base-$n"; $n++ }
    $script:usedIds[$id] = $true
    return $id
}

# Drop the first $n characters across the run segments (used for verse numbers and "Ilustración:").
function Skip-Chars($segs, [int]$n) {
    $out = [System.Collections.Generic.List[object]]::new()
    foreach ($s in $segs) {
        if ($n -ge $s.T.Length) { $n -= $s.T.Length; continue }
        $out.Add([pscustomobject]@{ T = $s.T.Substring($n); B = $s.B; I = $s.I }); $n = 0
    }
    return , $out
}

function Get-SegHtml($segs, [switch]$MarkQuestions) {
    $sb = [Text.StringBuilder]::new()
    foreach ($s in $segs) {
        $h = (Esc $s.T) -replace "`n", '<br>'
        if ($MarkQuestions) { $h = [regex]::Replace($h, '¿[^¿?]*\?', { param($m) '<span class="ask">' + $m.Value + '</span>' }) }
        if ($s.I) { $h = "<em>$h</em>" }
        if ($s.B) { $h = "<strong>$h</strong>" }
        [void]$sb.Append($h)
    }
    return $sb.ToString().Trim()
}

$refPattern = '^\s*([1-3]\s*)?[\p{L}][\p{L}\.\s]*\s\d+(\s*:\s*\d+([\-–,]\s*\d+)*)?\s*$'
function Test-Ref([string]$t) { $t.Length -lt 60 -and $t -match $refPattern }

$superDigits = @{ [char]'⁰' = '0'; [char]'¹' = '1'; [char]'²' = '2'; [char]'³' = '3'; [char]'⁴' = '4'; [char]'⁵' = '5'; [char]'⁶' = '6'; [char]'⁷' = '7'; [char]'⁸' = '8'; [char]'⁹' = '9' }
function ConvertFrom-Super([string]$s) { -join ($s.ToCharArray() | ForEach-Object { if ($superDigits.ContainsKey($_)) { $superDigits[$_] } else { $_ } }) }

# ---------- title block (everything before the first heading) ----------
$titleEn = ''; $titleEs = ''
$firstHeading = 0
for ($k = 0; $k -lt $paras.Count; $k++) {
    $p = $paras[$k]
    if ($p.Role -in @('h1', 'h2')) { $firstHeading = $k; break }
    $t = $p.Text.Trim()
    if (-not $t) { continue }
    if ($p.Role -eq 'title' -and -not $titleEn) { $titleEn = $t }
    elseif (-not $titleEs) { $titleEs = $t }
}
$titleEn = ($titleEn -replace '\s*\((Español|Espanol|Spanish)\)\s*$', '').Trim()
$h1 = if ($titleEs) { $titleEs.TrimEnd('.') } else { $titleEn }
$en = if ($titleEs -and $titleEn) { $titleEn } else { '' }

# ---------- body ----------
$script:sb = [Text.StringBuilder]::new()
function Emit([string]$s) { [void]$script:sb.AppendLine($s) }

$script:inQuote = $false
$script:listDepth = 0
$script:liOpen = [System.Collections.Generic.List[bool]]::new()
$script:inSection = $false

function Close-Quote { if ($script:inQuote) { Emit '</div>'; $script:inQuote = $false } }
function Close-List {
    while ($script:listDepth -gt 0) {
        if ($script:liOpen[$script:listDepth - 1]) { Emit '</li>' }
        Emit '</ul>'
        $script:liOpen.RemoveAt($script:listDepth - 1)
        $script:listDepth--
    }
}
function Close-Blocks { Close-Quote; Close-List }
function Close-Section { Close-Blocks; if ($script:inSection) { Emit '</section>'; $script:inSection = $false } }

function Add-ListItem([int]$level, [string]$content) {
    $target = [Math]::Min($level, 4) + 1
    if ($script:listDepth -eq 0) { Emit '<ul class="pts">'; $script:listDepth = 1; $script:liOpen.Add($false) }
    while ($script:listDepth -lt $target) {
        if (-not $script:liOpen[$script:listDepth - 1]) { Emit '<li class="nest">'; $script:liOpen[$script:listDepth - 1] = $true }
        Emit '<ul>'; $script:listDepth++; $script:liOpen.Add($false)
    }
    while ($script:listDepth -gt $target) {
        if ($script:liOpen[$script:listDepth - 1]) { Emit '</li>' }
        Emit '</ul>'; $script:liOpen.RemoveAt($script:listDepth - 1); $script:listDepth--
    }
    if ($script:liOpen[$target - 1]) { Emit '</li>' }
    Emit "<li>$content"
    $script:liOpen[$target - 1] = $true
}

$toc = [System.Collections.Generic.List[string]]::new()
$mode = 'normal'          # normal | statement | statementQ
$pointNum = 0
$currentPoint = 0
$firstRef = ''
$stats = [ordered]@{ sections = 0; points = 0; scripture = 0; illustrations = 0; listItems = 0; paragraphs = 0 }

function Open-Section([string]$heading, [string]$tag, [int]$num, [string]$label, [switch]$Sub) {
    Close-Section
    $id = New-Id $heading
    Emit "<section id=`"$id`" data-label=`"$(Esc $label)`">"
    $script:inSection = $true
    if ($tag -eq 'h2' -and $num -gt 0) { Emit "<h2><span class=`"num`">$num</span>$(Esc $heading)</h2>" }
    elseif ($tag -eq 'h2') { Emit "<h2>$(Esc $heading)</h2>" }
    else { Emit "<h3>$(Esc $heading)</h3>" }
    $n = if ($num -gt 0) { "<span class=`"n`">$num</span>" } else { '' }
    $cls = if ($Sub) { ' class="sub"' } else { '' }
    $toc.Add("<li><a$cls href=`"#$id`">$n$(Esc $heading)</a></li>")
    $stats.sections++
}

for ($k = $firstHeading; $k -lt $paras.Count; $k++) {
    $p = $paras[$k]
    $text = $p.Text.Trim()

    if ($p.Role -eq 'h1') {
        if (-not $text) { continue }
        $key = Get-Key $text
        $currentPoint = 0
        if ($key.StartsWith('texto')) { Open-Section $text 'h3' 0 $text; $mode = 'normal' }
        elseif ($key.StartsWith('declaracion')) { Open-Section $text 'h3' 0 $text; $mode = 'statement' }
        elseif ($key.StartsWith('telos') -or $key.StartsWith('proposicion')) { Open-Section $text 'h3' 0 $text; $mode = 'statementQ' }
        elseif ($key.StartsWith('transicion')) { Open-Section $text 'h3' 0 $text; $mode = 'normal' }
        elseif ($key -match '^(introduccion|conclusion|invitacion|aplicacion|oracion|bosquejo)') { Open-Section $text 'h2' 0 $text; $mode = 'normal' }
        else {
            $pointNum++; $currentPoint = $pointNum; $stats.points++
            Open-Section $text 'h2' $pointNum "$pointNum · $text"; $mode = 'normal'
        }
        continue
    }
    if ($p.Role -eq 'h2') {
        if (-not $text) { continue }
        $label = if ($currentPoint) { "$currentPoint · $text" } else { $text }
        Open-Section $text 'h3' 0 $label -Sub
        $mode = 'normal'
        continue
    }
    if (-not $script:inSection) { Open-Section 'Notas' 'h3' 0 'Notas' }

    if (-not $text) { Close-Blocks; continue }

    if ($p.Role -eq 'quote') {
        Close-List
        $isRef = Test-Ref $text
        if (-not $script:inQuote -or $isRef) {
            Close-Quote
            Emit '<div class="scripture">'; $script:inQuote = $true; $stats.scripture++
        }
        if ($isRef) {
            if (-not $firstRef) { $firstRef = $text }
            Emit "<span class=`"ref`">$(Esc $text)</span>"
            continue
        }
        $m = [regex]::Match($p.Text, '^\s*([0-9]+|[⁰¹²³⁴⁵⁶⁷⁸⁹]+)\s*(?=\D)')
        if ($m.Success) {
            $v = ConvertFrom-Super $m.Groups[1].Value
            Emit "<p><sup>$v</sup>$(Get-SegHtml (Skip-Chars $p.Segs $m.Length))</p>"
        } else {
            Emit "<p>$(Get-SegHtml $p.Segs)</p>"
        }
        continue
    }
    Close-Quote

    $illus = [regex]::Match($p.Text, '^\s*Ilustraci[oó]n\s*:?\s*', 'IgnoreCase')
    if ($illus.Success) {
        Close-List
        Emit '<div class="illus"><span class="tag">Ilustración</span>'
        Emit "<p>$(Get-SegHtml (Skip-Chars $p.Segs $illus.Length) -MarkQuestions)</p></div>"
        $stats.illustrations++
        continue
    }

    if ($p.Role -eq 'list') {
        Add-ListItem $p.Level (Get-SegHtml $p.Segs -MarkQuestions)
        $stats.listItems++
        continue
    }

    Close-List
    $stats.paragraphs++
    if ($mode -eq 'statement') { Emit "<p class=`"statement`">$(Get-SegHtml $p.Segs)</p>"; continue }
    if ($mode -eq 'statementQ') { Emit "<p class=`"statement q`">$(Get-SegHtml $p.Segs)</p>"; continue }
    Emit "<p>$(Get-SegHtml $p.Segs -MarkQuestions)</p>"
}
Close-Section

# ---------- image ----------
$images = @(Find-SermonImages -SermonRoot $SermonRoot -Date $Date |
    Sort-Object @{ Expression = { $_.Name -match 'header|side|sketch|thumb' } }, @{ Expression = 'Length'; Descending = $true })
$heroHtml = ''
$imageUsed = 'none'
if ($images.Count) {
    $img = $images[0]
    Add-Type -AssemblyName System.Drawing
    $fs = [IO.File]::Open($img.FullName, 'Open', 'Read', 'ReadWrite, Delete')
    try {
        $src = [Drawing.Image]::FromStream($fs)
        $w = [Math]::Min(1100, $src.Width); $h = [int]($src.Height * $w / $src.Width)
        $bmp = [Drawing.Bitmap]::new($w, $h)
        $g = [Drawing.Graphics]::FromImage($bmp)
        $g.InterpolationMode = 'HighQualityBicubic'
        $g.DrawImage($src, 0, 0, $w, $h)
        $enc = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -EQ 'image/jpeg'
        $ep = [Drawing.Imaging.EncoderParameters]::new(1)
        $ep.Param[0] = [Drawing.Imaging.EncoderParameter]::new([Drawing.Imaging.Encoder]::Quality, [long]72)
        $ms = [IO.MemoryStream]::new()
        $bmp.Save($ms, $enc, $ep)
        $b64 = [Convert]::ToBase64String($ms.ToArray())
        $g.Dispose(); $bmp.Dispose(); $src.Dispose(); $ms.Dispose()
    } finally { $fs.Dispose() }
    $alt = ([IO.Path]::GetFileNameWithoutExtension($img.Name).Substring(10) -replace '[-_]+', ' ').Trim()
    $heroHtml = "<figure class=`"hero`"><img src=`"data:image/jpeg;base64,$b64`" alt=`"$(Esc $alt)`"></figure>"
    $imageUsed = $img.Name
}

# ---------- fill template ----------
$months = 'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
$eyebrow = "$($when.Day) de $($months[$when.Month - 1]) de $($when.Year)"
if ($firstRef) { $eyebrow += " · $firstRef" }

$template = Get-Content -LiteralPath (Join-Path $skillDir 'template.html') -Raw -Encoding utf8
$html = $template.
    Replace('{{PAGE_TITLE}}', (Esc $h1)).
    Replace('{{HERO}}', $heroHtml).
    Replace('{{EYEBROW}}', (Esc $eyebrow)).
    Replace('{{H1}}', (Esc $h1)).
    Replace('{{EN}}', $(if ($en) { "<p class=`"en`">$(Esc $en)</p>" } else { '' })).
    Replace('{{TOC}}', ($toc -join "`n      ")).
    Replace('{{CONTENT}}', $script:sb.ToString())

$utf8 = [Text.UTF8Encoding]::new($false)
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$outFile = Join-Path $OutDir "$Date.html"
[IO.File]::WriteAllText($outFile, $html, $utf8)

$copy = ''
if (-not $NoCopyToSermonFolder) {
    $copy = Join-Path $docx.DirectoryName ($docx.BaseName + '.html')
    [IO.File]::WriteAllText($copy, $html, $utf8)
}

# ---------- index.html: list every dated page in OutDir ----------
$items = Get-ChildItem -LiteralPath $OutDir -File | Where-Object Name -match '^\d{4}-\d{2}-\d{2}\.html$' | Sort-Object Name -Descending | ForEach-Object {
    $t = [regex]::Match((Get-Content -LiteralPath $_.FullName -TotalCount 12 -Encoding utf8) -join "`n", '<title>(.*?)</title>').Groups[1].Value
    "<li><a href=`"$($_.Name)`"><span>$($_.BaseName)</span>$t</a></li>"
}
$index = @"
<!doctype html>
<html lang="es">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sermones</title>
<style>
:root { --bg:#f6f1e4; --ink:#2a2a20; --muted:#6b6852; --line:#d6cbb0; --date:#a46a12; }
@media (prefers-color-scheme: dark) { :root { --bg:#15140f; --ink:#ece4cf; --muted:#a39d84; --line:#36332a; --date:#e2a54a; color-scheme: dark; } }
body { margin:0; background:var(--bg); color:var(--ink); font:19px/1.5 "Segoe UI", system-ui, sans-serif; padding:24px max(18px, env(safe-area-inset-left)); max-width:640px; margin-inline:auto; }
h1 { font-family: Georgia, serif; }
ul { list-style:none; padding:0; margin:0; }
a { display:block; padding:14px 0; border-bottom:1px solid var(--line); color:inherit; text-decoration:none; }
a span { display:block; font-size:13px; letter-spacing:.1em; color:var(--date); font-variant-numeric:tabular-nums; }
</style>
<h1>Sermones</h1>
<ul>
$($items -join "`n")
</ul>
</html>
"@
[IO.File]::WriteAllText((Join-Path $OutDir 'index.html'), $index, $utf8)

# ---------- summary ----------
[pscustomobject]@{
    Document      = $docx.FullName
    Title         = $h1
    EnglishTitle  = $en
    Image         = $imageUsed
    Points        = $stats.points
    Sections      = $stats.sections
    Scripture     = $stats.scripture
    Illustrations = $stats.illustrations
    ListItems     = $stats.listItems
    Page          = $outFile
    CopyNextToDoc = $copy
} | Format-List
