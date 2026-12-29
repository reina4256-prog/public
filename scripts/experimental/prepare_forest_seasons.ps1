param([Parameter(Mandatory=$true)][string]$Source)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$sourcePath=(Resolve-Path -LiteralPath $Source).Path
$rootPath=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$bitmap=[System.Drawing.Bitmap]::FromFile($sourcePath)
try {
    if($bitmap.Width -ne $bitmap.Height -or $bitmap.Width % 2 -ne 0){throw 'Expected a square 2 by 2 seasonal atlas'}
    $cell=[int]($bitmap.Width/2)
    $bounds=New-Object System.Drawing.Rectangle(0,0,$bitmap.Width,$bitmap.Height)
    $locked=$bitmap.LockBits($bounds,[System.Drawing.Imaging.ImageLockMode]::ReadOnly,[System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    try {
        $pixels=New-Object byte[] ($locked.Stride*$bitmap.Height)
        [System.Runtime.InteropServices.Marshal]::Copy($locked.Scan0,$pixels,0,$pixels.Length)
        $stats=@();$unionLeft=$cell;$unionTop=$cell;$unionRight=0;$unionBottom=0
        foreach($index in 0..3){
            $left=$cell;$top=$cell;$right=0;$bottom=0;$transparent=0;$opaque=0
            $ox=($index%2)*$cell;$oy=[int][Math]::Floor($index/2)*$cell
            for($y=0;$y -lt $cell;$y++){for($x=0;$x -lt $cell;$x++){
                $alpha=$pixels[($oy+$y)*$locked.Stride+($ox+$x)*4+3]
                if($alpha -eq 0){$transparent++}
                if($alpha -ge 16){$opaque++;$left=[Math]::Min($left,$x);$top=[Math]::Min($top,$y);$right=[Math]::Max($right,$x);$bottom=[Math]::Max($bottom,$y)}
            }}
            if($opaque -lt 100 -or $transparent -lt $cell*$cell/10){throw 'Missing tree or transparent background'}
            $stats+=@{season=@('spring','summer','autumn','winter')[$index];left=$left;top=$top;right=$right;bottom=$bottom;transparent=$transparent;visible=$opaque}
            $unionLeft=[Math]::Min($unionLeft,$left);$unionTop=[Math]::Min($unionTop,$top);$unionRight=[Math]::Max($unionRight,$right);$unionBottom=[Math]::Max($unionBottom,$bottom)
        }
    } finally {$bitmap.UnlockBits($locked)}
    # Every season uses the same crop and scale, preserving tree/foot alignment.
    $unionLeft=[Math]::Max(0,$unionLeft-12);$unionTop=[Math]::Max(0,$unionTop-12)
    $cropWidth=[Math]::Min($cell-$unionLeft,$unionRight-$unionLeft+13)
    $cropHeight=[Math]::Min($cell-$unionTop,$unionBottom-$unionTop+13)
    $outputWidth=512;$outputHeight=[int][Math]::Ceiling(512*$cropHeight/$cropWidth)
    foreach($index in 0..3){
        $output=New-Object System.Drawing.Bitmap($outputWidth,$outputHeight,[System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $graphics=[System.Drawing.Graphics]::FromImage($output)
        try {
            $graphics.CompositingMode=[System.Drawing.Drawing2D.CompositingMode]::SourceCopy
            $graphics.InterpolationMode=[System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $src=New-Object System.Drawing.Rectangle((($index%2)*$cell+$unionLeft),([int][Math]::Floor($index/2)*$cell+$unionTop),$cropWidth,$cropHeight)
            $dest=New-Object System.Drawing.Rectangle(0,0,$outputWidth,$outputHeight)
            $graphics.DrawImage($bitmap,$dest,$src,[System.Drawing.GraphicsUnit]::Pixel)
            $output.Save((Join-Path $rootPath ('forest_'+$stats[$index].season+'.png')),[System.Drawing.Imaging.ImageFormat]::Png)
        } finally {$graphics.Dispose();$output.Dispose()}
    }
    @{source=$sourcePath;sourceSha256=(Get-FileHash -LiteralPath $sourcePath -Algorithm SHA256).Hash;crop=@($unionLeft,$unionTop,$cropWidth,$cropHeight);output=@($outputWidth,$outputHeight);seasons=$stats}|ConvertTo-Json -Depth 5
} finally {$bitmap.Dispose()}
