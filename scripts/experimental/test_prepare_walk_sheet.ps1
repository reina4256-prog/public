$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$output=Join-Path $root ('docs/.local-history/verification-runs/walk-prepare-tests-'+[Guid]::NewGuid().ToString('N').Substring(0,8))
[System.IO.Directory]::CreateDirectory($output)|Out-Null
$names=@('robot','seed','spirit','ghost','stone','magician','beetle','balloon','bird','machine','dragon','adventurer','builder','dealer')
$results=@()
foreach($i in 0..13){
    $frames=3+$i%3;$skin=$names[$i]
    $bitmap=[System.Drawing.Bitmap]::new($frames*80,640,[System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g=[System.Drawing.Graphics]::FromImage($bitmap)
    try {
        foreach($row in 0..7){foreach($col in 0..($frames-1)){
            $x=$col*80+25;$y=$row*80+9+($col+$row)%5
            $g.FillRectangle([System.Drawing.Brushes]::CornflowerBlue,$x,$y,30,34)
            $shift=@(-7,0,7,-3,3)[$col]
            $g.FillRectangle([System.Drawing.Brushes]::Brown,($x+8+$shift),($y+34),12,12)
            # A faint fringe is input data, not a background to remove.
            $brush=[System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(16,40,100,220))
            try{$g.FillRectangle($brush,($x-1),$y,1,34)}finally{$brush.Dispose()}
        }}
        $source=Join-Path $output ($skin+'.png');$bitmap.Save($source,[System.Drawing.Imaging.ImageFormat]::Png)
    } finally {$g.Dispose();$bitmap.Dispose()}
    $hash=(Get-FileHash -LiteralPath $source).Hash
    $receipt=& (Join-Path $PSScriptRoot 'prepare_walk_sheet.ps1') -Source $source -Character $skin -Frames $frames|ConvertFrom-Json
    $manifest=Get-Content -LiteralPath (Join-Path $receipt.directory 'manifest.json') -Raw -Encoding utf8|ConvertFrom-Json
    $report=Get-Content -LiteralPath (Join-Path $receipt.audit 'report.json') -Raw -Encoding utf8|ConvertFrom-Json
    if($manifest.character -ne $skin -or $manifest.frames -ne $frames -or @($manifest.directions).Count -ne 8){throw 'Character/grid metadata lost'}
    if(@($manifest.preparedBounds).Count -ne $frames*8 -or @($manifest.preparedBounds|Where-Object {$_[5] -ne 111}).Count){throw 'Feet were not aligned'}
    if($report.width -ne $frames*128 -or $report.height -ne 1024 -or @($report.issues).Count){throw 'Prepared sheet has geometry/alpha damage'}
    if(@($report.motion|Where-Object {$_.uniqueVisibleFrames -lt 3}).Count){throw 'Preparation erased walking phases'}
    if($manifest.approvedForGame -ne $false -or $receipt.approvedForGame -ne $false){throw 'Candidate was incorrectly approved'}
    if($manifest.physicalFootAnchorVerified -ne $false){throw 'Visual bottom was mistaken for a physical foot anchor'}
    $prepared=[System.Drawing.Bitmap]::FromFile((Join-Path $receipt.directory 'candidate.png'))
    try {
        $fringeFound=$false
        for($y=0;$y -lt 112 -and -not $fringeFound;$y++){for($x=0;$x -lt 128;$x++){if($prepared.GetPixel($x,$y).A -eq 16){$fringeFound=$true;break}}}
        if(-not $fringeFound){throw 'Faint source-alpha fringe was discarded'}
    } finally {$prepared.Dispose()}
    if((Get-FileHash -LiteralPath $source).Hash -ne $hash){throw 'Input original changed'}
    $results+=@{character=$skin;frames=$frames;passed=$true;directory=$receipt.directory}
}
foreach($kind in @('empty','opaque','boundary','nonsquare')){
    $bitmap=[System.Drawing.Bitmap]::new(320,640,[System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g=[System.Drawing.Graphics]::FromImage($bitmap)
    try {
        if($kind -eq 'opaque'){$g.Clear([System.Drawing.Color]::White)}
        if($kind -ne 'empty'){foreach($row in 0..7){foreach($col in 0..3){$g.FillRectangle([System.Drawing.Brushes]::Blue,($col*80+20),($row*80+20),30,40)}}}
        if($kind -eq 'boundary'){$g.FillRectangle([System.Drawing.Brushes]::Blue,0,0,10,10)}
        if($kind -eq 'nonsquare'){$image=[System.Drawing.Bitmap]::new(320,648);$ig=[System.Drawing.Graphics]::FromImage($image);try{$ig.DrawImageUnscaled($bitmap,0,0);$image.Save((Join-Path $output ($kind+'.png')),[System.Drawing.Imaging.ImageFormat]::Png)}finally{$ig.Dispose();$image.Dispose()}}
        else{$bitmap.Save((Join-Path $output ($kind+'.png')),[System.Drawing.Imaging.ImageFormat]::Png)}
    } finally {$g.Dispose();$bitmap.Dispose()}
    $rejected=$false
    try{& (Join-Path $PSScriptRoot 'prepare_walk_sheet.ps1') -Source (Join-Path $output ($kind+'.png')) -Character robot|Out-Null}catch{$rejected=$true}
    if(-not $rejected){throw ('Damaged input accepted: '+$kind)}
    $results+=@{case=$kind;rejected=$true;passed=$true}
}
@{passed=$results.Count;results=$results;gameLaunched=$false;realService=$false}|ConvertTo-Json -Depth 6|Out-File (Join-Path $output 'report.json') -Encoding utf8
@{passed=$results.Count;directory=$output}|ConvertTo-Json -Compress
