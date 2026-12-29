param([Parameter(Mandatory=$true)][string]$PoseFile)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$rows=Get-Content -LiteralPath $PoseFile -Encoding utf8 -Raw|ConvertFrom-Json
$names=@('robot','seed','spirit','ghost','stone','magician','beetle','balloon','bird','machine','dragon','adventurer','builder','dealer')
if($rows.Count -ne $names.Count -or @($rows.skin|Sort-Object -Unique).Count -ne $names.Count){throw 'Expected all fourteen current character definitions'}
$output=Join-Path $root ('docs/.local-history/verification-runs/walk-references-'+[Guid]::NewGuid().ToString('N').Substring(0,8))
[System.IO.Directory]::CreateDirectory($output)|Out-Null
$contact=[System.Drawing.Bitmap]::new(7*160,2*200)
$cg=[System.Drawing.Graphics]::FromImage($contact);$cg.Clear([System.Drawing.Color]::FromArgb(32,48,56))
$font=[System.Drawing.Font]::new('Arial',10);$manifest=@()
try {
    foreach($index in 0..13){
        $row=$rows[$index];if($names -notcontains $row.skin){throw 'Unexpected character'}
        $reference=[System.Drawing.Bitmap]::new(512,512,[System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $g=[System.Drawing.Graphics]::FromImage($reference)
        try {
            $directions=@('down','left','up','right');$sources=@()
            foreach($cell in 0..3){
                $pose=$row.poses.($directions[$cell]);if($pose.img -ne ($row.skin+'_dungeon_walk.png')){throw 'Unexpected source image'}
                $source=Join-Path $root $pose.img;$image=[System.Drawing.Bitmap]::FromFile($source)
                try {
                    if($pose.sx -lt 0 -or $pose.sy -lt 0 -or $pose.sw -le 0 -or $pose.sh -le 0){throw 'Invalid original sprite crop'}
                    $height=[Math]::Min(204,220*$pose.sh/$pose.sw);$width=$height*$pose.sw/$pose.sh
                    $requested=[System.Drawing.Rectangle]::new($pose.sx,$pose.sy,$pose.sw,$pose.sh)
                    $src=[System.Drawing.Rectangle]::Intersect($requested,[System.Drawing.Rectangle]::new(0,0,$image.Width,$image.Height))
                    if($src.Width -le 0 -or $src.Height -le 0){throw 'Original crop has no visible pixels'}
                    # Match canvas source clipping; do not repair the game's definitions.
                    $visibleWidth=$width*$src.Width/$pose.sw;$visibleHeight=$height*$src.Height/$pose.sh
                    $dest=[System.Drawing.Rectangle]::new([int](($cell%2)*256+(256-$width)/2),[int]([Math]::Floor($cell/2)*256+236-$height),[int]$visibleWidth,[int]$visibleHeight)
                    $g.DrawImage($image,$dest,$src,[System.Drawing.GraphicsUnit]::Pixel)
                    if($cell -eq 0){$ch=150;$cw=$ch*$pose.sw/$pose.sh;$cx=($index%7)*160+80-$cw/2;$cy=[Math]::Floor($index/7)*200+165-$ch;$cg.DrawImage($image,[System.Drawing.Rectangle]::new([int]$cx,[int]$cy,[int]($cw*$src.Width/$pose.sw),[int]($ch*$src.Height/$pose.sh)),$src,[System.Drawing.GraphicsUnit]::Pixel)}
                    $sources+=@{direction=$directions[$cell];source=$pose.img;crop=@($pose.sx,$pose.sy,$pose.sw,$pose.sh);visibleCrop=@($src.X,$src.Y,$src.Width,$src.Height);clipped=($src -ne $requested)}
                } finally {$image.Dispose()}
            }
            $file=Join-Path $output ($row.skin+'_walk_reference.png');$reference.Save($file,[System.Drawing.Imaging.ImageFormat]::Png)
            $cg.DrawString($row.skin,$font,[System.Drawing.Brushes]::White,($index%7)*160+8,[int]([Math]::Floor($index/7)*200+180))
            $manifest+=@{character=$row.skin;file=$file;sha256=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash;size=@(512,512);directions=$directions;sources=$sources}
        } finally {$g.Dispose();$reference.Dispose()}
    }
    $contact.Save((Join-Path $output 'all-characters.png'),[System.Drawing.Imaging.ImageFormat]::Png)
    $manifest|ConvertTo-Json -Depth 6|Out-File -LiteralPath (Join-Path $output 'manifest.json') -Encoding utf8
    @{directory=$output;characters=$manifest.Count;originalsModified=$false}|ConvertTo-Json -Compress
} finally {$font.Dispose();$cg.Dispose();$contact.Dispose()}
