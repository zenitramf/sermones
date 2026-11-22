# Shared helpers for the sermon-html skill. Dot-source this file; do not run it directly.
# Reads a sermon .docx (even while it is open in Word) into a flat list of paragraphs.

Add-Type -AssemblyName System.IO.Compression

$script:W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

function Get-SermonRoot {
    param([string]$SermonRoot, [string]$RepoRoot)
    if ($SermonRoot) { return $SermonRoot }
    if ($env:SERMON_ROOT) { return $env:SERMON_ROOT }
    $local = Join-Path $RepoRoot 'sermon-root.local.txt'
    if (Test-Path -LiteralPath $local) { return (Get-Content -LiteralPath $local -Raw).Trim() }
    throw "Sermon folder unknown. Pass -SermonRoot '<path to Predicaciones>', set `$env:SERMON_ROOT, or put the path in $local"
}

function Read-ZipEntry {
    param([string]$Path, [string]$Entry)
    # FileShare.ReadWrite lets us read a document that Word currently has open.
    $fs = [IO.File]::Open($Path, 'Open', 'Read', 'ReadWrite, Delete')
    try {
        $zip = [IO.Compression.ZipArchive]::new($fs, 'Read')
        try {
            $e = $zip.GetEntry($Entry)
            if (-not $e) { return $null }
            $sr = [IO.StreamReader]::new($e.Open())
            try { return $sr.ReadToEnd() } finally { $sr.Dispose() }
        } finally { $zip.Dispose() }
    } finally { $fs.Dispose() }
}

function Test-OnOff {
    param($Node)
    if (-not $Node) { return $false }
    $v = $Node.GetAttribute('val', $script:W)
    return -not ($v -in @('0', 'false', 'off', 'none'))
}

# Returns paragraphs as objects: Role, Level, Text, Segs (each seg: T, B, I)
# Role is one of: title, h1, h2, quote, list, normal
function Read-SermonDocx {
    param([string]$Path)

    $docXml = Read-ZipEntry $Path 'word/document.xml'
    if (-not $docXml) { throw "Not a Word document: $Path" }
    $stylesXml = Read-ZipEntry $Path 'word/styles.xml'

    # Map style IDs to their English names so localized IDs still work.
    $styleNames = @{}
    if ($stylesXml) {
        $sx = [xml]::new(); $sx.LoadXml($stylesXml)
        $sns = [Xml.XmlNamespaceManager]::new($sx.NameTable); $sns.AddNamespace('w', $script:W)
        foreach ($s in $sx.SelectNodes('//w:style', $sns)) {
            $id = $s.GetAttribute('styleId', $script:W)
            $nm = $s.SelectSingleNode('w:name', $sns)
            if ($id -and $nm) { $styleNames[$id] = $nm.GetAttribute('val', $script:W).ToLowerInvariant() }
        }
    }

    $x = [xml]::new()
    $x.PreserveWhitespace = $true   # keeps the spaces between runs
    $x.LoadXml($docXml)
    $ns = [Xml.XmlNamespaceManager]::new($x.NameTable); $ns.AddNamespace('w', $script:W)

    if ($x.SelectNodes('//w:body//w:tbl', $ns).Count -gt 0) {
        Write-Warning 'The document has tables; text inside tables is skipped.'
    }

    $result = [System.Collections.Generic.List[object]]::new()
    foreach ($p in $x.SelectNodes('/w:document/w:body/w:p', $ns)) {
        $sid = $p.SelectSingleNode('w:pPr/w:pStyle', $ns)
        $sid = if ($sid) { $sid.GetAttribute('val', $script:W) } else { '' }
        $sname = if ($styleNames.ContainsKey($sid)) { $styleNames[$sid] } else { $sid.ToLowerInvariant() }
        $numPr = $p.SelectSingleNode('w:pPr/w:numPr', $ns)
        $ilvl = $p.SelectSingleNode('w:pPr/w:numPr/w:ilvl', $ns)
        $level = if ($ilvl) { [int]$ilvl.GetAttribute('val', $script:W) } else { 0 }

        $role = switch -Regex ($sname) {
            '^title$'                      { 'title'; break }
            '^(heading 1|heading1)$'       { 'h1'; break }
            '^(heading [2-9]|heading[2-9])$' { 'h2'; break }
            'quote'                        { 'quote'; break }
            'list'                         { 'list'; break }
            default                        { 'normal' }
        }
        if ($role -eq 'normal' -and $numPr) { $role = 'list' }

        $segs = [System.Collections.Generic.List[object]]::new()
        foreach ($r in $p.SelectNodes('.//w:r[not(ancestor::w:del)]', $ns)) {
            $rPr = $r.SelectSingleNode('w:rPr', $ns)
            $b = $false; $i = $false; $caps = $false
            if ($rPr) {
                $b = Test-OnOff $rPr.SelectSingleNode('w:b', $ns)
                $i = Test-OnOff $rPr.SelectSingleNode('w:i', $ns)
                $caps = Test-OnOff $rPr.SelectSingleNode('w:caps', $ns)
                $rs = $rPr.SelectSingleNode('w:rStyle', $ns)
                if ($rs -and $rs.GetAttribute('val', $script:W) -match '^(Strong|Fuerte)$') { $b = $true }
            }
            $t = ''
            foreach ($c in $r.ChildNodes) {
                switch ($c.LocalName) {
                    't'              { $t += $c.InnerText }
                    'tab'            { $t += ' ' }
                    'br'             { $t += "`n" }
                    'cr'             { $t += "`n" }
                    'noBreakHyphen'  { $t += '-' }
                }
            }
            if ($t -eq '') { continue }
            # w:caps (Word's "All caps" look) is ignored on purpose: the page keeps the typed text.
            $last = if ($segs.Count) { $segs[$segs.Count - 1] } else { $null }
            if ($last -and $last.B -eq $b -and $last.I -eq $i) { $last.T += $t }
            else { $segs.Add([pscustomobject]@{ T = $t; B = $b; I = $i }) }
        }
        $text = (($segs | ForEach-Object T) -join '')
        $result.Add([pscustomobject]@{ Role = $role; Level = $level; Text = $text; Segs = $segs })
    }
    return $result
}

function Find-SermonDocx {
    param([string]$SermonRoot, [string]$Date)
    $year = $Date.Substring(0, 4)
    $dir = Join-Path $SermonRoot $year
    if (-not (Test-Path -LiteralPath $dir)) { throw "Folder not found: $dir" }
    $hits = @(Get-ChildItem -LiteralPath $dir -File | Where-Object { $_.Name -like "$Date*.docx" -and $_.Name -notlike '~$*' })
    if ($hits.Count -eq 0) { throw "No Word document starting with '$Date' in $dir" }
    if ($hits.Count -gt 1) { throw "More than one document for ${Date}: $($hits.Name -join '; '). Pass -DocxPath to choose one." }
    return $hits[0]
}

function Find-SermonImages {
    param([string]$SermonRoot, [string]$Date)
    $dir = Join-Path (Join-Path $SermonRoot $Date.Substring(0, 4)) 'Images'
    if (-not (Test-Path -LiteralPath $dir)) { return @() }
    return @(Get-ChildItem -LiteralPath $dir -File |
        Where-Object { $_.Name -like "$Date*" -and $_.Extension -match '^\.(png|jpe?g)$' })
}
