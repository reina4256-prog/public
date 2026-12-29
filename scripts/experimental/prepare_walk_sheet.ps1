param(
    [Parameter(Mandatory=$true)][string]$Source,
    [Parameter(Mandatory=$true)][ValidateSet('robot','seed','spirit','ghost','stone','magician','beetle','balloon','bird','machine','dragon','adventurer','builder','dealer')][string]$Character,
    [ValidateRange(3,5)][int]$Frames=4,
    [ValidateRange(64,256)][int]$CellSize=128
)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
if(-not ('WalkSheetPrepare' -as [type])){Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class WalkSheetPrepare {
    // Include faint alpha fringes; the source is never thresholded or repainted.
    public static int[][] Bounds(Bitmap image,int columns) {
        int cw=image.Width/columns,ch=image.Height/8;
        var data=image.LockBits(new Rectangle(0,0,image.Width,image.Height),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
        try {
            var pixels=new byte[data.Stride*image.Height];Marshal.Copy(data.Scan0,pixels,0,pixels.Length);
            var cells=new int[columns*8][];
            for(int row=0;row<8;row++)for(int col=0;col<columns;col++){
                int left=cw,top=ch,right=-1,bottom=-1;
                for(int y=0;y<ch;y++)for(int x=0;x<cw;x++)if(pixels[(row*ch+y)*data.Stride+(col*cw+x)*4+3]!=0){
                    left=Math.Min(left,x);top=Math.Min(top,y);right=Math.Max(right,x);bottom=Math.Max(bottom,y);
                }
                cells[row*columns+col]=new[]{row,col,left,top,right,bottom};
            }
            return cells;
        } finally {image.UnlockBits(data);}
    }
}
'@}
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$sourcePath=(Resolve-Path -LiteralPath $Source).Path
$sourceHash=(Get-FileHash -LiteralPath $sourcePath -Algorithm SHA256).Hash
$inputAudit=& (Join-Path $PSScriptRoot 'audit_walk_sheet.ps1') -Source $sourcePath -Character $Character -Frames $Frames|ConvertFrom-Json
$inputReport=Get-Content -LiteralPath (Join-Path $inputAudit.directory 'report.json') -Encoding utf8 -Raw|ConvertFrom-Json
# Baseline jitter is the one input issue this tool can correct; reject structural damage.
$blocking=@($inputReport.issues|Where-Object {$_ -notlike 'Foot baseline changes*'})
if($blocking.Count){throw ('Source requires structural review: '+($blocking -join '; '))}
$image=[System.Drawing.Bitmap]::FromFile($sourcePath)
try {
    $cw=$image.Width/$Frames;$ch=$image.Height/8
    if($cw -ne $ch -or $cw -ne [Math]::Floor($cw)){throw 'Expected square source cells'}
    $bounds=[WalkSheetPrepare]::Bounds($image,$Frames)
    $baseline=[int][Math]::Floor($CellSize*.875);$margin=[int][Math]::Ceiling($CellSize/16)
    $maxHeight=0;$maxHalfWidth=0
    foreach($b in $bounds){
        if($b[4] -lt $b[2] -or $b[5] -lt $b[3]){throw 'Empty source cell'}
        $maxHeight=[Math]::Max($maxHeight,$b[5]-$b[3]+1)
        $maxHalfWidth=[Math]::Max($maxHalfWidth,[Math]::Max($cw/2-$b[2],$b[4]+1-$cw/2))
    }
    # One scale for the entire sheet. Preserve cell-center X so a swinging arm/foot cannot recenter the torso.
    $scale=[Math]::Min(($baseline-$margin)/$maxHeight,($CellSize/2-$margin)/$maxHalfWidth)
    $atlas=[System.Drawing.Bitmap]::new($Frames*$CellSize,8*$CellSize,[System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    try {
        $g=[System.Drawing.Graphics]::FromImage($atlas)
        try {
            $g.InterpolationMode=[System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
            $g.PixelOffsetMode=[System.Drawing.Drawing2D.PixelOffsetMode]::Half
            $g.CompositingMode=[System.Drawing.Drawing2D.CompositingMode]::SourceCopy
            foreach($b in $bounds){
                $w=[int][Math]::Round(($b[4]-$b[2]+1)*$scale);$h=[int][Math]::Round(($b[5]-$b[3]+1)*$scale)
                $x=[int][Math]::Round($CellSize/2+($b[2]-$cw/2)*$scale)
                $dest=[System.Drawing.Rectangle]::new($b[1]*$CellSize+$x,$b[0]*$CellSize+$baseline-$h,$w,$h)
                $src=[System.Drawing.Rectangle]::new($b[1]*$cw+$b[2],$b[0]*$ch+$b[3],$b[4]-$b[2]+1,$b[5]-$b[3]+1)
                $g.DrawImage($image,$dest,$src,[System.Drawing.GraphicsUnit]::Pixel)
            }
        } finally {$g.Dispose()}
        # Downsampling can omit the final source-alpha row. Translate the sampled cell, without further scaling.
        $sampled=[WalkSheetPrepare]::Bounds($atlas,$Frames);$translations=@()
        foreach($b in $sampled){
            if($b[5] -lt 0){throw 'Resampling erased a character'}
            $shift=$baseline-1-$b[5];$translations+=@{row=$b[0];frame=$b[1];pixels=$shift}
            if($shift -eq 0){continue}
            $rect=[System.Drawing.Rectangle]::new($b[1]*$CellSize,$b[0]*$CellSize,$CellSize,$CellSize)
            $cell=$atlas.Clone($rect,[System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
            $g=[System.Drawing.Graphics]::FromImage($atlas)
            try {
                $g.SetClip($rect);$g.CompositingMode=[System.Drawing.Drawing2D.CompositingMode]::SourceCopy
                $g.FillRectangle([System.Drawing.Brushes]::Transparent,$rect)
                $g.DrawImageUnscaled($cell,$rect.X,$rect.Y+$shift)
            } finally {$g.Dispose();$cell.Dispose()}
        }
        $final=[WalkSheetPrepare]::Bounds($atlas,$Frames)
        foreach($b in $final){if($b[5] -ne $baseline-1 -or $b[2] -lt 1 -or $b[4] -ge $CellSize-1 -or $b[3] -lt 1){throw 'Prepared cell lost its padding or foot anchor'}}
        if((Get-FileHash -LiteralPath $sourcePath -Algorithm SHA256).Hash -ne $sourceHash){throw 'Source changed during preparation'}
        $output=Join-Path $root ('docs/.local-history/verification-runs/walk-prepared-'+$Character+'-'+[Guid]::NewGuid().ToString('N').Substring(0,8))
        [System.IO.Directory]::CreateDirectory($output)|Out-Null
        $png=Join-Path $output 'candidate.png';$atlas.Save($png,[System.Drawing.Imaging.ImageFormat]::Png)
    } finally {$atlas.Dispose()}
    $audit=& (Join-Path $PSScriptRoot 'audit_walk_sheet.ps1') -Source $png -Character $Character -Frames $Frames|ConvertFrom-Json
    $manifest=@{schema=1;character=$Character;source=$sourcePath;sourceSha256=$sourceHash;candidateSha256=(Get-FileHash -LiteralPath $png).Hash;frames=$Frames;directions=@('down','down_left','left','up_left','up','up_right','right','down_right');cellSize=$CellSize;baseline=$baseline;anchorBasis='last nonzero-alpha row is baseline-1; tails/staff are not verified physical feet';physicalFootAnchorVerified=$false;scale=$scale;sourceBounds=$bounds;translations=$translations;preparedBounds=$final;inputAudit=$inputAudit.directory;audit=$audit.directory;approvedForGame=$false;manualReview='required: identity, directions, natural cycle, physical feet and original-reference scale; never auto-register'}
    $manifest|ConvertTo-Json -Depth 6|Out-File -LiteralPath (Join-Path $output 'manifest.json') -Encoding utf8
    @{directory=$output;audit=$audit.directory;cellSize=$CellSize;baseline=$baseline;bytes=(Get-Item -LiteralPath $png).Length;issues=$audit.issues;motionWarnings=$audit.motionWarnings;approvedForGame=$false}|ConvertTo-Json -Compress
} finally {$image.Dispose()}
