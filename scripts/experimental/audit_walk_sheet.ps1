param(
    [Parameter(Mandatory=$true)][string]$Source,
    [Parameter(Mandatory=$true)][ValidateSet('robot','seed','spirit','ghost','stone','magician','beetle','balloon','bird','machine','dragon','adventurer','builder','dealer')][string]$Character,
    [ValidateRange(3,5)][int]$Frames=4
)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
if(-not ('WalkSheetAudit' -as [type])){Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class WalkSheetAudit {
    public static int[][] Read(Bitmap image, int columns) {
        int width=image.Width, height=image.Height, cw=width/columns, ch=height/8;
        var locked=image.LockBits(new Rectangle(0,0,width,height),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
        try {
            var pixels=new byte[locked.Stride*height];Marshal.Copy(locked.Scan0,pixels,0,pixels.Length);
            var cells=new int[columns*8][];
            for(int row=0;row<8;row++)for(int col=0;col<columns;col++){
                int left=cw,top=ch,right=-1,bottom=-1,transparent=0,visible=0,edge=0;
                for(int y=0;y<ch;y++)for(int x=0;x<cw;x++){
                    int offset=(row*ch+y)*locked.Stride+(col*cw+x)*4,alpha=pixels[offset+3];
                    if(alpha==0)transparent++;
                    if(alpha<32)continue;
                    visible++;left=Math.Min(left,x);top=Math.Min(top,y);right=Math.Max(right,x);bottom=Math.Max(bottom,y);
                    if(x==0||y==0||x==cw-1||y==ch-1)edge++;
                }
                cells[row*columns+col]=new[]{row,col,left,top,right,bottom,transparent,visible,edge};
            }
            return cells;
        } finally {image.UnlockBits(locked);}
    }
    // Ignore hidden RGB and compare only the visible union, so transparent padding does not dilute motion.
    static double Difference(byte[] pixels,int stride,int cw,int ch,int row,int a,int b,int firstY,int tolerance) {
        int changed=0,visible=0;
        for(int y=firstY;y<ch;y++)for(int x=0;x<cw;x++){
            int pa=(row*ch+y)*stride+(a*cw+x)*4,pb=(row*ch+y)*stride+(b*cw+x)*4;
            if(pixels[pa+3]<32 && pixels[pb+3]<32)continue;
            visible++;
            int delta=0;for(int channel=0;channel<4;channel++)delta+=Math.Abs(pixels[pa+channel]-pixels[pb+channel]);
            if(delta>=tolerance)changed++;
        }
        return visible==0?0:(double)changed/visible;
    }
    public static double[][] Motion(Bitmap image,int columns) {
        int cw=image.Width/columns,ch=image.Height/8;
        var locked=image.LockBits(new Rectangle(0,0,image.Width,image.Height),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
        try {
            var pixels=new byte[locked.Stride*image.Height];Marshal.Copy(locked.Scan0,pixels,0,pixels.Length);
            var rows=new double[8][];
            for(int row=0;row<8;row++){
                int unique=0;double min=1,max=0,lowerMax=0;
                for(int col=0;col<columns;col++){
                    bool duplicate=false;
                    for(int prior=0;prior<col;prior++)if(Difference(pixels,locked.Stride,cw,ch,row,col,prior,0,1)==0){duplicate=true;break;}
                    if(!duplicate)unique++;
                    int next=(col+1)%columns;
                    double difference=Difference(pixels,locked.Stride,cw,ch,row,col,next,0,32);
                    min=Math.Min(min,difference);max=Math.Max(max,difference);
                    lowerMax=Math.Max(lowerMax,Difference(pixels,locked.Stride,cw,ch,row,col,next,ch/2,32));
                }
                rows[row]=new[]{(double)row,unique,min,max,lowerMax};
            }
            return rows;
        } finally {image.UnlockBits(locked);}
    }
}
'@}
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$sourcePath=(Resolve-Path -LiteralPath $Source).Path
$output=Join-Path $root ('docs/.local-history/verification-runs/walk-art-'+$Character+'-'+[Guid]::NewGuid().ToString('N').Substring(0,8))
[System.IO.Directory]::CreateDirectory($output)|Out-Null
$image=[System.Drawing.Bitmap]::FromFile($sourcePath)
try {
    $issues=New-Object 'System.Collections.Generic.List[string]'
    if($image.Width % $Frames -ne 0 -or $image.Height % 8 -ne 0){$issues.Add('Dimensions do not divide exactly into the requested grid')}
    $cw=[int][Math]::Floor($image.Width/$Frames);$ch=[int][Math]::Floor($image.Height/8)
    $directions=@('down','down_left','left','up_left','up','up_right','right','down_right')
    $cells=@();$stats=[WalkSheetAudit]::Read($image,$Frames)
    foreach($s in $stats){
        $row=$s[0];$col=$s[1]
        if($s[7] -lt 20){$issues.Add('Empty cell '+$row+','+$col)}
        if($s[6] -lt $cw*$ch*.1){$issues.Add('Insufficient transparent margin '+$row+','+$col)}
        if($s[8] -gt 0){$issues.Add('Visible pixels touch cell boundary '+$row+','+$col)}
        $cells+=@{direction=$directions[$row];frame=$col;bounds=@($s[2],$s[3],$s[4],$s[5]);transparent=$s[6];visible=$s[7];edge=$s[8]}
    }
    foreach($direction in $directions){
        $feet=@($cells|Where-Object {$_.direction -eq $direction -and $_.visible -ge 20}|ForEach-Object {$_.bounds[3]})
        if($feet.Count -gt 1){$range=$feet|Measure-Object -Minimum -Maximum;if($range.Maximum-$range.Minimum -gt [Math]::Max(2,$ch*.04)){$issues.Add('Foot baseline changes within direction '+$direction)}}
    }
    $motion=@();$motionWarnings=New-Object 'System.Collections.Generic.List[string]'
    foreach($m in [WalkSheetAudit]::Motion($image,$Frames)){
        $direction=$directions[[int]$m[0]];$warnings=@()
        if($m[1] -lt 3){$warnings+='Fewer than three distinct visible frames'}
        if($m[3] -lt .01){$warnings+='Very small adjacent-frame change'}
        foreach($warning in $warnings){$motionWarnings.Add($direction+': '+$warning)}
        $motion+=@{direction=$direction;uniqueVisibleFrames=[int]$m[1];minAdjacentChange=$m[2];maxAdjacentChange=$m[3];maxLowerHalfChange=$m[4];warnings=$warnings}
    }
    # Checkerboard compositing exposes opaque backgrounds and transparent fringes.
    $preview=[System.Drawing.Bitmap]::new(($Frames+1)*160,8*160)
    $graphics=[System.Drawing.Graphics]::FromImage($preview)
    $light=New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(232,232,232))
    $dark=New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(176,176,176))
    $font=New-Object System.Drawing.Font('Arial',10)
    try {
        $graphics.Clear([System.Drawing.Color]::FromArgb(28,42,49))
        for($row=0;$row -lt 8;$row++){
            $graphics.DrawString($directions[$row],$font,[System.Drawing.Brushes]::White,4,$row*160+70)
            for($col=0;$col -lt $Frames;$col++){
                for($y=0;$y -lt 160;$y+=10){for($x=0;$x -lt 160;$x+=10){$brush=if((($x/10+$y/10)%2) -eq 0){$light}else{$dark};$graphics.FillRectangle($brush,($col+1)*160+$x,$row*160+$y,10,10)}}
                $src=[System.Drawing.Rectangle]::new($col*$cw,$row*$ch,$cw,$ch)
                $dest=[System.Drawing.Rectangle]::new(($col+1)*160,$row*160,160,160)
                $graphics.DrawImage($image,$dest,$src,[System.Drawing.GraphicsUnit]::Pixel)
            }
        }
        $preview.Save((Join-Path $output 'contact.png'),[System.Drawing.Imaging.ImageFormat]::Png)
    } finally {$font.Dispose();$light.Dispose();$dark.Dispose();$graphics.Dispose();$preview.Dispose()}
    # Pixel checks never certify direction semantics, identity or a natural cycle.
    $report=@{character=$Character;source=$sourcePath;sha256=(Get-FileHash -LiteralPath $sourcePath -Algorithm SHA256).Hash;width=$image.Width;height=$image.Height;frames=$Frames;rows=8;cell=@($cw,$ch);issues=@($issues.ToArray());cells=$cells;motion=$motion;motionWarnings=@($motionWarnings.ToArray());motionPolicy='advisory only: exact visible uniqueness; adjacent RGBA delta >=32 over visible union; warn below 1% maximum change; manual identity/direction/cycle review required';manualReview='required: all directions, frame differences, identity and feet';approvedForGame=$false}
    $report|ConvertTo-Json -Depth 7|Out-File -LiteralPath (Join-Path $output 'report.json') -Encoding utf8
    $encoded=[Convert]::ToBase64String([System.IO.File]::ReadAllBytes($sourcePath))
    $previewRows=@();foreach($row in 0..7){$previewRows+='<section><h2>'+$directions[$row]+'</h2><div class="pair"><div class="sprite" style="--row:'+$row+'"></div><div class="sprite cycle" style="--row:'+$row+'"></div></div></section>'}
    # Large data URLs must be direct image values; CSS custom-property limits can silently hide them.
    $html=@'
<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Walk sheet review</title>
<style>body{background:#203038;color:white;font:16px system-ui;margin:20px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(330px,1fr));gap:16px}h2{font-size:16px}section{border:1px solid #75909d;padding:10px}.pair{display:flex;background:repeating-conic-gradient(#bbb 0% 25%,#eee 0% 50%) 0/20px 20px}.sprite{width:160px;height:160px;background-image:var(--sheet);background-size:SIZEpx 1280px;background-position:0 calc(var(--row)*-160px)}.cycle{animation:walk .8s steps(FRAMES,end) infinite}body.paused .cycle{animation-play-state:paused}@keyframes walk{to{background-position-x:-SIZEpx}}@media(prefers-reduced-motion:reduce){.cycle{animation:none}}</style>
<h1>CHARACTER: review only</h1><p>Left: idle. Right: cycle. Inspect identity, direction, feet, edges and actual frame differences. Not activated in the game.</p><p>Motion review warnings: WARNINGS. See report.json for direction details. Pixel changes alone never approve a cycle.</p><button id="pause">Pause / play</button><main>ROWS</main><style>.sprite{background-image:url(data:image/png;base64,IMAGE)}</style><script>document.getElementById('pause').onclick=()=>document.body.classList.toggle('paused');</script>
'@
    $html.Replace('SIZE',[string]($Frames*160)).Replace('FRAMES',[string]$Frames).Replace('CHARACTER',$Character).Replace('WARNINGS',[string]$motionWarnings.Count).Replace('ROWS',($previewRows -join '')).Replace('IMAGE',$encoded)|Out-File -LiteralPath (Join-Path $output 'preview.html') -Encoding utf8
    @{directory=$output;issues=$issues.Count;motionWarnings=$motionWarnings.Count;manualReview='required';approvedForGame=$false}|ConvertTo-Json -Compress
} finally {$image.Dispose()}
