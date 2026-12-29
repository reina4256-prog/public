$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$output=Join-Path $root ('docs/.local-history/verification-runs/walk-sheet-tests-'+[Guid]::NewGuid().ToString('N').Substring(0,8))
[System.IO.Directory]::CreateDirectory($output)|Out-Null
$results=@()
foreach($kind in @('valid3','valid4','valid5','static','tiny','empty','opaque','boundary','feet','dimensions')){
    $frames=if($kind -eq 'valid3'){3}elseif($kind -eq 'valid5'){5}else{4}
    $width=$frames*64;if($kind -eq 'dimensions'){$width++}
    $bitmap=[System.Drawing.Bitmap]::new($width,512,[System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g=[System.Drawing.Graphics]::FromImage($bitmap)
    try {
        if($kind -eq 'opaque'){$g.Clear([System.Drawing.Color]::White)}
        foreach($row in 0..7){foreach($col in 0..($frames-1)){
            if($kind -eq 'empty' -and $row -eq 0 -and $col -eq 0){continue}
            $x=$col*64+17;$y=$row*64+10
            if($kind -eq 'boundary' -and $row -eq 0 -and $col -eq 0){$x=$col*64}
            if($kind -eq 'feet' -and $row -eq 0 -and $col -eq 1){$y+=12}
            $g.FillRectangle([System.Drawing.Brushes]::CornflowerBlue,$x,$y,30,24)
            $shift=if($kind -in @('static','tiny')){0}elseif($frames -eq 3){@(0,-5,5)[$col]}else{@(0,-5,0,5,2)[$col]}
            $g.FillRectangle([System.Drawing.Brushes]::Brown,($x+10+$shift),($y+24),10,10)
            if($kind -eq 'tiny'){$g.FillRectangle([System.Drawing.Brushes]::Yellow,($x+2+$col),($y+2),1,1)}
        }}
        $source=Join-Path $output ($kind+'.png');$bitmap.Save($source,[System.Drawing.Imaging.ImageFormat]::Png)
    } finally {$g.Dispose();$bitmap.Dispose()}
    $receipt=& (Join-Path $PSScriptRoot 'audit_walk_sheet.ps1') -Source $source -Character robot -Frames $frames|ConvertFrom-Json
    $report=Get-Content -LiteralPath (Join-Path $receipt.directory 'report.json') -Encoding utf8 -Raw|ConvertFrom-Json
    if($kind -like 'valid*'){
        if(@($report.issues).Count -or @($report.motionWarnings).Count){throw ('Valid cycle rejected: '+$kind)}
        if(@($report.motion|Where-Object {$_.uniqueVisibleFrames -lt 3 -or $_.maxAdjacentChange -le 0}).Count){throw 'Walking phases were lost'}
    }
    if($kind -eq 'static'){
        if(@($report.motion|Where-Object {$_.uniqueVisibleFrames -ne 1 -or $_.maxAdjacentChange -ne 0}).Count){throw 'Identical frames were missed'}
        if(@($report.motionWarnings).Count -ne 16){throw 'Static directions were not flagged'}
    }
    if($kind -eq 'tiny'){
        if(@($report.motion|Where-Object {$_.uniqueVisibleFrames -ne 4 -or $_.maxAdjacentChange -ge .01}).Count){throw 'Tiny repaint was mistaken for motion'}
        if(@($report.motionWarnings).Count -ne 8){throw 'Tiny change was not flagged'}
    }
    $expected=@{empty='Empty cell';opaque='Insufficient transparent';boundary='boundary';feet='Foot baseline';dimensions='Dimensions'}
    if($expected.ContainsKey($kind) -and -not (@($report.issues)|Where-Object {$_ -like ('*'+$expected[$kind]+'*')})){throw ('Missing diagnostic: '+$kind)}
    if(@($report.motion).Count -ne 8 -or @($report.cells).Count -ne $frames*8){throw 'Missing directions or frames'}
    if($report.approvedForGame -ne $false -or $report.manualReview -notlike 'required*'){throw 'Pixel checks incorrectly approved art'}
    if(-not (Test-Path -LiteralPath (Join-Path $receipt.directory 'preview.html'))){throw 'Missing preview'}
    $results+=@{case=$kind;frames=$frames;issues=@($report.issues).Count;motionWarnings=@($report.motionWarnings).Count;passed=$true;directory=$receipt.directory}
}
@{passed=$results.Count;results=$results;gameLaunch=$false;realService=$false}|ConvertTo-Json -Depth 7|Out-File -LiteralPath (Join-Path $output 'report.json') -Encoding utf8
@{passed=$results.Count;directory=$output}|ConvertTo-Json -Compress
