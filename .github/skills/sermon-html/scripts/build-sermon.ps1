#requires -Version 7
<#
.SYNOPSIS
  Builds a phone-friendly pulpit page (yyyy-MM-dd.html) from a dated sermon notes file
  (<SermonRoot>\<year>\<yyyy-MM-dd>-<passage>.md).

  The sermon body is written by a GitHub Copilot CLI agent (mai-code-2, high reasoning effort)
  following ../build-agent.md. This script supplies everything else (shell, title, menu, image),
  checks the agent's output against the notes word for word, and gives the agent one more try
  with the list of problems if the check fails.

.EXAMPLE
  pwsh -File build-sermon.ps1 -Date 2026-11-29
.EXAMPLE
  pwsh -File build-sermon.ps1 -List        # which dates have notes, images, a page
#>
[CmdletBinding()]
param(
    [string]$Date,
    [string]$SermonRoot,
    [string]$MarkdownPath,
    [string]$OutDir,
    [string]$Model = 'mai-code-2',
    [ValidateSet('low', 'medium', 'high', 'xhigh', 'max')][string]$Effort = 'high',
    [int]$Attempts = 2,
    [switch]$NoCopyToSermonFolder,
    [switch]$List
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'SermonCommon.ps1')

$SermonRoot = Get-SermonRoot -SermonRoot $SermonRoot
if (-not $OutDir) { $OutDir = $script:RepoRoot }

# ---------- -List ----------
if ($List) {
    Get-ChildItem -LiteralPath $SermonRoot -Directory | Where-Object Name -match '^\d{4}$' | Sort-Object Name -Descending | Select-Object -First 2 | ForEach-Object {
        Get-ChildItem -LiteralPath $_.FullName -File -Filter '*.md' | Where-Object Name -match '^\d{4}-\d{2}-\d{2}' | Sort-Object Name -Descending | ForEach-Object {
            $d = $_.Name.Substring(0, 10)
            $imgs = @(Find-SermonImages -SermonRoot $SermonRoot -Date $d)
            $built = Test-Path -LiteralPath (Join-Path $OutDir "$d.html")
            '{0}  images:{1}  page:{2}  {3}' -f $d, $imgs.Count, $(if ($built) { 'yes' } else { 'no ' }), $_.Name
        }
    }
    return
}

if ($Date -notmatch '^\d{4}-\d{2}-\d{2}$') { throw "Pass -Date as yyyy-MM-dd (for example 2026-11-29). Got '$Date'." }
$when = [datetime]::ParseExact($Date, 'yyyy-MM-dd', [Globalization.CultureInfo]::InvariantCulture)
$md = if ($MarkdownPath) { Get-Item -LiteralPath $MarkdownPath } else { Find-SermonMarkdown -SermonRoot $SermonRoot -Date $Date }
if (-not (Get-Command copilot -ErrorAction SilentlyContinue)) { throw 'GitHub Copilot CLI (copilot) is not installed or not on PATH.' }

# ---------- agent: notes -> content.html ----------
$work = Join-Path ([IO.Path]::GetTempPath()) "sermon-build-$Date-$([guid]::NewGuid().ToString('N').Substring(0, 8))"
New-Item -ItemType Directory -Path $work | Out-Null
Copy-Item -LiteralPath $md.FullName -Destination (Join-Path $work 'sermon.md')
Copy-Item -LiteralPath (Join-Path $script:SkillDir 'build-agent.md') -Destination (Join-Path $work 'BUILD.md')
$contentFile = Join-Path $work 'content.html'
$feedbackFile = Join-Path $work 'feedback.txt'
$logFile = Join-Path $work 'agent.log'

$copilotArgs = @(
    '--model', $Model, '--reasoning-effort', $Effort,
    '--allow-tool', 'write', '--deny-tool', 'shell',
    '--no-custom-instructions', '--no-color', '--silent'
)
$problems = $null
$content = ''
for ($try = 1; $try -le $Attempts; $try++) {
    $prompt = if ($try -eq 1) {
        'Read BUILD.md in the current folder and follow it exactly: convert sermon.md into content.html in the current folder. Write only content.html.'
    } else {
        'content.html did not pass the check. The problems are listed in feedback.txt. Following BUILD.md exactly, fix content.html so every line of sermon.md appears word for word and nothing else is added. Write only content.html.'
    }
    Write-Host "Agent ($Model, $Effort) attempt $try of $Attempts ..."
    Push-Location $work
    try { & copilot -p $prompt @copilotArgs *>> $logFile } finally { Pop-Location }
    if ($LASTEXITCODE -ne 0) { Write-Host "copilot exited with code $LASTEXITCODE (log: $logFile)" }
    if (-not (Test-Path -LiteralPath $contentFile)) { $problems = [Collections.Generic.List[string]]@('the agent did not write content.html'); continue }

    $content = ([IO.File]::ReadAllText($contentFile, $script:Utf8) -replace '^\s*```\w*\s*', '' -replace '\s*```\s*$', '').Trim()
    $problems = [Collections.Generic.List[string]]::new()
    if ($content -notmatch '^<section\b') { $problems.Add('content.html must start with <section') }
    if ($content -match '(?i)<(script|style|iframe|img|link|meta)\b|\son\w+\s*=|\sstyle\s*=') { $problems.Add('content.html contains a tag or attribute that is not allowed (script/style/img/on…=/style=)') }
    $toc = Get-SermonToc $content
    if (-not $toc.Count) { $problems.Add('no <section id=… data-label=…><h2|h3> headings found') }
    $titles = Get-SermonTitles $md.FullName
    $reader = "<h1>$(ConvertTo-HtmlText $titles.H1)</h1><p>$(ConvertTo-HtmlText $titles.En)</p>`n$content"
    (Compare-SermonText -MarkdownPath $md.FullName -ReaderHtml $reader -ContentHtml $content) | ForEach-Object { $problems.Add($_) }
    if (-not $problems.Count) { break }
    Write-Host "  check found $($problems.Count) problem(s)"
    [IO.File]::WriteAllLines($feedbackFile, [string[]]$problems, $script:Utf8)
}
if ($problems.Count) {
    Write-Output "FAIL: the agent's page did not match the notes after $Attempts attempt(s). Nothing was written."
    $problems | Select-Object -First 25 | ForEach-Object { Write-Output "  - $_" }
    Write-Output "  (agent output kept in $work)"
    exit 1
}

# ---------- image ----------
$titles = Get-SermonTitles $md.FullName
$hero = ''
$imageUsed = 'none'
$img = Select-HeroImage -SermonRoot $SermonRoot -Date $Date
if ($img) {
    $size = Save-HeroImage -Image $img -OutPath (Join-Path $OutDir "img/$Date.jpg")
    $hero = New-HeroHtml -Src "img/$Date.jpg" -Alt $titles.H1 -Width $size.Width -Height $size.Height
    $imageUsed = $img.Name
}

# ---------- page ----------
$months = 'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
$eyebrow = "$($when.Day) de $($months[$when.Month - 1]) de $($when.Year)"
if ($titles.FirstRef) { $eyebrow += " · $($titles.FirstRef)" }
$parts = @{
    Title   = ConvertTo-HtmlText $titles.H1
    Eyebrow = ConvertTo-HtmlText $eyebrow
    H1      = ConvertTo-HtmlText $titles.H1
    En      = $(if ($titles.En) { "<p class=`"en`">$(ConvertTo-HtmlText $titles.En)</p>" } else { '' })
    Hero    = $hero
    Toc     = Get-SermonToc $content
    Content = $content
}
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$outFile = Join-Path $OutDir "$Date.html"
[IO.File]::WriteAllText($outFile, (New-SermonPage -Parts $parts -OutDir $OutDir), $script:Utf8)

$copy = ''
if (-not $NoCopyToSermonFolder) {
    $copy = Join-Path $md.DirectoryName ($md.BaseName + '.html')
    [IO.File]::WriteAllText($copy, (New-SermonPage -Parts $parts -OutDir $OutDir -Standalone), $script:Utf8)
}
Write-SermonIndex -OutDir $OutDir
Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue

[pscustomobject]@{
    Notes         = $md.FullName
    Title         = $titles.H1
    EnglishTitle  = $titles.En
    Image         = $imageUsed
    Points        = ([regex]::Matches($content, '<span class="num">')).Count
    Sections      = $parts.Toc.Count
    Scripture     = ([regex]::Matches($content, 'class="scripture"')).Count
    Illustrations = ([regex]::Matches($content, 'class="illus"')).Count
    AgentAttempts = $try
    Page          = $outFile
    CopyNextToMd  = $copy
} | Format-List
