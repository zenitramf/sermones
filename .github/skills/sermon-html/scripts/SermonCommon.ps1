# Shared helpers for build-sermon.ps1, check-sermon.ps1 and update-shell.ps1. Dot-source this file.

$script:SiteUrl = 'https://zenitramf.github.io/sermones/'
$script:SkillDir = Split-Path $PSScriptRoot -Parent
$script:RepoRoot = (Resolve-Path (Join-Path $script:SkillDir '..\..\..')).Path
$script:Utf8 = [Text.UTF8Encoding]::new($false)

function Get-SermonRoot {
    param([string]$SermonRoot)
    if ($SermonRoot) { return $SermonRoot }
    if ($env:SERMON_ROOT) { return $env:SERMON_ROOT }
    $local = Join-Path $script:RepoRoot 'sermon-root.local.txt'
    if (Test-Path -LiteralPath $local) { return (Get-Content -LiteralPath $local -Raw).Trim() }
    throw "Sermon folder unknown. Pass -SermonRoot '<path to Predicaciones>', set `$env:SERMON_ROOT, or put the path in $local"
}

# <SermonRoot>\<year>\<yyyy-MM-dd>*.md  (files in subfolders such as Notas are not sermons)
function Find-SermonMarkdown {
    param([string]$SermonRoot, [string]$Date)
    $dir = Join-Path $SermonRoot $Date.Substring(0, 4)
    $found = @(Get-ChildItem -LiteralPath $dir -File -Filter "$Date*.md" -ErrorAction SilentlyContinue)
    if (-not $found.Count) { throw "No sermon notes for $Date in $dir (expected a file named $Date-<passage>.md)." }
    if ($found.Count -gt 1) { throw "More than one .md for ${Date}: $($found.Name -join ', '). Pass -MarkdownPath." }
    return $found[0]
}

# Only <yyyy-MM-dd>-cover.png|jpg|jpeg goes on the page. Other images for a date are for the notes.
function Find-SermonImages {
    param([string]$SermonRoot, [string]$Date)
    $dir = Join-Path (Join-Path $SermonRoot $Date.Substring(0, 4)) 'Images'
    if (-not (Test-Path -LiteralPath $dir)) { return @() }
    return @(Get-ChildItem -LiteralPath $dir -File |
        Where-Object { $_.BaseName -eq "$Date-cover" -and $_.Extension -match '^\.(png|jpe?g)$' })
}

function Select-HeroImage {
    param([string]$SermonRoot, [string]$Date)
    Find-SermonImages -SermonRoot $SermonRoot -Date $Date | Sort-Object Length -Descending | Select-Object -First 1
}

function ConvertTo-HtmlText([string]$s) { $s.Replace('&', '&amp;').Replace('<', '&lt;').Replace('>', '&gt;').Replace('"', '&quot;') }

# Resize to at most 1100 px wide and save as JPEG. Returns the size for the <img> tag.
function Save-HeroImage {
    param([IO.FileInfo]$Image, [string]$OutPath)
    Add-Type -AssemblyName System.Drawing
    $fs = [IO.File]::Open($Image.FullName, 'Open', 'Read', 'ReadWrite, Delete')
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
        New-Item -ItemType Directory -Force -Path (Split-Path $OutPath -Parent) | Out-Null
        $bmp.Save($OutPath, $enc, $ep)
        $g.Dispose(); $bmp.Dispose(); $src.Dispose()
    } finally { $fs.Dispose() }
    return @{ Width = $w; Height = $h }
}

function New-HeroHtml([string]$Src, [string]$Alt, [int]$Width, [int]$Height) {
    "<figure class=`"hero`"><img src=`"$Src`" alt=`"$(ConvertTo-HtmlText $Alt)`" width=`"$Width`" height=`"$Height`"></figure>"
}

# ---------- text comparison ----------

# Letters and digits only, lower case, superscript digits made plain. Accents are kept.
function Get-Plain([string]$s) {
    $s = [Net.WebUtility]::HtmlDecode($s)
    $s = [regex]::Replace($s, '[⁰¹²³⁴⁵⁶⁷⁸⁹]', { param($m) [string]('⁰¹²³⁴⁵⁶⁷⁸⁹'.IndexOf($m.Value)) })
    return ($s.ToLowerInvariant() -replace '[^\p{L}\p{Nd}]', '')
}

function Get-HtmlPlain([string]$html) {
    $html = [regex]::Replace($html, '(?s)<(script|style)\b.*?</\1>', ' ')
    return Get-Plain ([regex]::Replace($html, '<[^>]+>', ' '))
}

# The words of one Markdown line, without its Markdown syntax.
function Remove-MarkdownSyntax([string]$line) {
    $t = $line -replace '<!--.*?-->', ''
    $t = $t -replace '^\s{0,3}#{1,6}\s+', '' -replace '^\s*(>\s?)+', '' -replace '^\s*([-*+]|\d+[.)])\s+', ''
    $t = $t -replace '!\[[^\]]*\]\([^)]*\)', '' -replace '\[([^\]]*)\]\([^)]*\)', '$1'
    return $t.Trim()
}

function Read-SermonMarkdown {
    param([string]$Path)
    $lines = [IO.File]::ReadAllLines($Path, $script:Utf8)
    $inComment = $false
    $inTitle = $true
    $paras = foreach ($l in $lines) {
        if ($inComment) { if ($l -match '-->') { $inComment = $false }; continue }
        if ($l -match '<!--' -and $l -notmatch '-->') { $inComment = $true; continue }
        if ($l -match '^\s*##') { $inTitle = $false }
        $t = Remove-MarkdownSyntax $l
        if ($l -match '^\s*#\s') { $t = $t -replace '\s*\((Español|Espanol|Spanish)\)\s*$', '' }
        if (Get-Plain $t) { [pscustomobject]@{ Raw = $l; Text = $t; Plain = (Get-Plain $t); InTitle = $inTitle } }
    }
    return @($paras)
}

# Title block: "# English title (Español)" then the first plain line (the Spanish title).
function Get-SermonTitles {
    param([string]$Path)
    $en = ''; $es = ''; $ref = ''
    foreach ($l in [IO.File]::ReadAllLines($Path, $script:Utf8)) {
        if (-not $en -and $l -match '^\s*#\s+(.+)$') { $en = ($Matches[1] -replace '\s*\((Español|Espanol|Spanish)\)\s*$', '').Trim(); continue }
        if ($l -match '^\s*##') { if (-not $es) { $es = '-' } }
        if (-not $es -and $l.Trim() -and $l -notmatch '^\s*[>#-]') { $es = (Remove-MarkdownSyntax $l) -replace '[*_]', '' -replace '\s+', ' ' }
        if (-not $ref -and $l -match '^\s*>\s*(.+?)\s*$') {
            $q = $Matches[1] -replace '[*_]', ''
            if ($q.Length -lt 60 -and $q -match '^\s*([1-3]\s*)?[\p{L}][\p{L}\.\s]*\s\d+(\s*:\s*\d+([\-–,]\s*\d+)*)?\s*$') { $ref = $q.Trim() }
        }
    }
    if ($es -eq '-') { $es = '' }
    $es = $es.Trim().TrimEnd('.')
    [pscustomobject]@{ H1 = $(if ($es) { $es } else { $en }); En = $(if ($es) { $en } else { '' }); FirstRef = $ref }
}

# The text blocks a reader sees in the content (paragraphs, list items, headings, references),
# without the point numbers and box labels the page adds itself.
function Get-ContentBlocks([string]$content) {
    $c = [regex]::Replace($content, '<span class="(num|tag)">.*?</span>', ' ')
    $blocks = foreach ($m in [regex]::Matches($c, '(?s)<(p|h[2-4])\b[^>]*>(.*?)</\1>|<span class="ref">(.*?)</span>|<li\b[^>]*>(.*?)(?=<ul|<ol|<li\b|</li>)')) {
        $inner = ($m.Groups[2].Value, $m.Groups[3].Value, $m.Groups[4].Value) -join ' '
        $text = [Net.WebUtility]::HtmlDecode(([regex]::Replace($inner, '<[^>]+>', ' ') -replace '\s+', ' ').Trim())
        if ((Get-Plain $text).Length -ge 2) { $text }
    }
    return @($blocks)
}

# Compare page text with the .md both ways. $ReaderHtml is everything the reader sees (header and
# content); $ContentHtml is the sermon body only. Returns a list of problems (empty = match).
function Compare-SermonText {
    param([string]$MarkdownPath, [string]$ReaderHtml, [string]$ContentHtml)
    $problems = [System.Collections.Generic.List[string]]::new()
    $paras = Read-SermonMarkdown $MarkdownPath
    $pagePlain = Get-HtmlPlain $ReaderHtml
    $bodyPlain = Get-HtmlPlain $ContentHtml   # order is checked in the body only (the header repeats the first reference)
    $pos = 0
    for ($i = 0; $i -lt $paras.Count; $i++) {
        $p = $paras[$i]
        $short = if ($p.Text.Length -gt 90) { $p.Text.Substring(0, 90) + '…' } else { $p.Text }
        # The page shows the title block in its own order (Spanish title first), so only check it is there.
        if ($p.InTitle) { if (-not $pagePlain.Contains($p.Plain)) { $problems.Add("missing from page: $short") }; continue }
        $at = $bodyPlain.IndexOf($p.Plain, $pos, [StringComparison]::Ordinal)
        # Found, but the next line of the notes comes before it: this line was moved later. Report it alone.
        $next = if ($i + 1 -lt $paras.Count) { $bodyPlain.IndexOf($paras[$i + 1].Plain, $pos, [StringComparison]::Ordinal) } else { -1 }
        if ($at -ge 0 -and $next -ge 0 -and $next -lt $at) { $problems.Add("out of order (moved from where the notes have it): $short") }
        elseif ($at -ge 0) { $pos = $at + $p.Plain.Length }
        elseif ($bodyPlain.Contains($p.Plain)) { $problems.Add("out of order (moved from where the notes have it): $short") }
        else { $problems.Add("missing from page: $short") }
    }
    $mdPlain = -join ($paras | ForEach-Object Plain)
    foreach ($b in (Get-ContentBlocks $ContentHtml)) {
        if (-not $mdPlain.Contains((Get-Plain $b))) {
            $short = if ($b.Length -gt 90) { $b.Substring(0, 90) + '…' } else { $b }
            $problems.Add("not in the notes (changed or added text): $short")
        }
    }
    return , $problems
}

# ---------- page assembly ----------

# Menu entries from the content's sections: <section id data-label [class="sub"]><h2|h3>…
function Get-SermonToc([string]$content) {
    $toc = [System.Collections.Generic.List[string]]::new()
    foreach ($m in [regex]::Matches($content, '(?s)<section\b([^>]*)>\s*<(h2|h3)>(.*?)</\2>')) {
        $attrs = $m.Groups[1].Value
        $id = [regex]::Match($attrs, '\bid="([^"]+)"').Groups[1].Value
        if (-not $id) { continue }
        $num = [regex]::Match($m.Groups[3].Value, '<span class="num">(\d+)</span>').Groups[1].Value
        $text = ([regex]::Replace(([regex]::Replace($m.Groups[3].Value, '<span class="num">.*?</span>', '')), '<[^>]+>', '') -replace '\s+', ' ').Trim()
        $n = if ($num) { "<span class=`"n`">$num</span>" } else { '' }
        $cls = if ($attrs -match 'class="[^"]*\bsub\b') { ' class="sub"' } else { '' }
        $toc.Add("<li><a$cls href=`"#$id`">$n$text</a></li>")
    }
    return , $toc
}

# Parts are HTML fragments: Title, Eyebrow, H1 (already escaped), En (<p class="en">… or ''), Hero, Toc, Content.
# -Standalone inlines the shared CSS/JS and the image so the file works on its own (copy next to the notes).
function New-SermonPage {
    param([hashtable]$Parts, [string]$OutDir, [switch]$Standalone)
    $template = [IO.File]::ReadAllText((Join-Path $script:SkillDir 'template.html'), $script:Utf8)
    $hero = $Parts.Hero
    if ($Standalone) {
        $css = [IO.File]::ReadAllText((Join-Path $OutDir 'assets/sermon.css'), $script:Utf8) -replace 'url\(fonts/', "url($($script:SiteUrl)assets/fonts/"
        $js = [IO.File]::ReadAllText((Join-Path $OutDir 'assets/sermon.js'), $script:Utf8)
        $styles = "<style>`n$css</style>"
        $scripts = "<script>`n$js</script>"
        $hero = [regex]::Replace($hero, 'src="(img/[^"]+)"', {
                param($m) $f = Join-Path $OutDir $m.Groups[1].Value
                if (Test-Path -LiteralPath $f) { 'src="data:image/jpeg;base64,' + [Convert]::ToBase64String([IO.File]::ReadAllBytes($f)) + '"' } else { $m.Value } })
    } else {
        $styles = @(
            '<link rel="preload" href="assets/fonts/alegreya-sans-400.woff2" as="font" type="font/woff2" crossorigin>'
            '<link rel="preload" href="assets/fonts/alegreya.woff2" as="font" type="font/woff2" crossorigin>'
            '<link rel="stylesheet" href="assets/sermon.css">'
        ) -join "`n"
        $scripts = '<script src="assets/sermon.js"></script>'
    }
    $template.
        Replace('{{STYLES}}', $styles).
        Replace('{{SCRIPTS}}', $scripts).
        Replace('{{PAGE_TITLE}}', $Parts.Title).
        Replace('{{HERO}}', $hero).
        Replace('{{EYEBROW}}', $Parts.Eyebrow).
        Replace('{{H1}}', $Parts.H1).
        Replace('{{EN}}', $Parts.En).
        Replace('{{TOC}}', ($Parts.Toc -join "`n      ")).
        Replace('{{CONTENT}}', $Parts.Content.TrimEnd() + "`n")
}

# Read the parts back out of a built page (used to put existing pages in the current shell).
function Get-SermonPageParts([string]$html) {
    $g = { param($p) [regex]::Match($html, $p).Groups[1].Value }
    @{
        Title   = & $g '<title>(.*?)</title>'
        Hero    = [regex]::Match($html, '(?s)<figure class="hero">.*?</figure>').Value
        Eyebrow = & $g '<div class="eyebrow">(.*?)</div>'
        H1      = & $g '(?s)<h1>(.*?)</h1>'
        En      = [regex]::Match($html, '<p class="en">.*?</p>').Value
        Toc     = @((& $g '(?s)<ol id="toc">\s*(.*?)\s*</ol>') -split '\r?\n\s*' | Where-Object { $_ })
        Content = & $g '(?s)</header>\s*?\n(.*?)\s*(?:<p class="end">.*?</p>\s*)?</main>'
    }
}

function Get-ReaderHtml([string]$html) { [regex]::Match($html, '(?s)<main>(.*?)</main>').Groups[1].Value }

function Write-SermonIndex {
    param([string]$OutDir)
    $items = Get-ChildItem -LiteralPath $OutDir -File | Where-Object Name -match '^\d{4}-\d{2}-\d{2}\.html$' | Sort-Object Name -Descending | ForEach-Object {
        $t = [regex]::Match([IO.File]::ReadAllText($_.FullName, $script:Utf8), '<title>(.*?)</title>').Groups[1].Value
        "  <li><a href=`"$($_.Name)`"><span class=`"d`">$($_.BaseName)</span>$t</a></li>"
    }
    $index = @"
<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Sermones</title>
<link rel="stylesheet" href="assets/sermon.css">
</head>
<body class="list">
<main>
<h1>Sermones</h1>
<ul class="list-items">
$($items -join "`n")
</ul>
</main>
<script src="assets/sermon.js"></script>
</body>
</html>
"@
    [IO.File]::WriteAllText((Join-Path $OutDir 'index.html'), $index, $script:Utf8)
}
