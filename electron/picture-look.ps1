# Finds printed words and faces in pictures with what Windows already has built in.
# Nothing is downloaded and nothing leaves this computer. One line of JSON per picture.
param([string]$List)
try { [Diagnostics.Process]::GetCurrentProcess().PriorityClass = "BelowNormal" } catch {}
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=New-Object Text.UTF8Encoding $false
[void][System.Reflection.Assembly]::LoadWithPartialName('System.Runtime.WindowsRuntime')
[void][Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
[void][Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
[void][Windows.Media.FaceAnalysis.FaceDetector,Windows.Foundation,ContentType=WindowsRuntime]
[void][Windows.Graphics.Imaging.BitmapDecoder,Windows.Foundation,ContentType=WindowsRuntime]
$m=[System.WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'}|select -First 1
function Await($op,$t){$x=$m.MakeGenericMethod($t).Invoke($null,@($op));$x.Wait();$x.Result}
$ocr=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
$fd=if([Windows.Media.FaceAnalysis.FaceDetector]::IsSupported){Await ([Windows.Media.FaceAnalysis.FaceDetector]::CreateAsync()) ([Windows.Media.FaceAnalysis.FaceDetector])}
foreach($p in [IO.File]::ReadAllLines($List)){
 try{
  $f=Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($p)) ([Windows.Storage.StorageFile])
  $s=Await ($f.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $d=Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($s)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $w=$d.OrientedPixelWidth;$h=$d.OrientedPixelHeight
  $k=[Math]::Min(1,2400/[Math]::Max($w,$h)); if([Math]::Max($w,$h) -lt 1200){$k=[Math]::Min(3,1200/[Math]::Max($w,$h))}
  $t=New-Object Windows.Graphics.Imaging.BitmapTransform; $t.ScaledWidth=[uint32]($d.PixelWidth*$k);$t.ScaledHeight=[uint32]($d.PixelHeight*$k);$t.InterpolationMode='Fant'
  $b=Await ($d.GetSoftwareBitmapAsync('Bgra8','Premultiplied',$t,'RespectExifOrientation','DoNotColorManage')) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $W=$b.PixelWidth;$H=$b.PixelHeight
  $r=Await ($ocr.RecognizeAsync($b)) ([Windows.Media.Ocr.OcrResult])
  $lines=@(foreach($l in $r.Lines){$x0=1e9;$y0=1e9;$x1=0;$y1=0;foreach($q in $l.Words){$c=$q.BoundingRect;$x0=[Math]::Min($x0,$c.X);$y0=[Math]::Min($y0,$c.Y);$x1=[Math]::Max($x1,$c.X+$c.Width);$y1=[Math]::Max($y1,$c.Y+$c.Height)};@{t=[string]$l.Text;b=@([Math]::Round($x0/$W,4),[Math]::Round($y0/$H,4),[Math]::Round(($x1-$x0)/$W,4),[Math]::Round(($y1-$y0)/$H,4))}})
  $faces=@()
  if($fd){$g=[Windows.Graphics.Imaging.SoftwareBitmap]::Convert($b,'Gray8');$fs=Await ($fd.DetectFacesAsync($g)) ([System.Collections.Generic.IList[Windows.Media.FaceAnalysis.DetectedFace]]);
    if($fs.Count){
      $gb=New-Object Windows.Storage.Streams.Buffer ([uint32]($W*$H)); $g2=$g; $g2.CopyToBuffer($gb)
      $px=[System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions]::ToArray($gb); $row=[int]($px.Length/$H)
      $faces=@(foreach($q in $fs){$c=$q.FaceBox;$flat=0;$best=0
        for($i=0;$i -lt 18;$i++){$y=[int]($c.Y+$c.Height*(0.24+0.34*$i/17)); if($y -ge $H){break}; $n=0;$a=0.0;$z=0.0
          for($j=0;$j -lt 26;$j++){$x=[int]($c.X+$c.Width*(0.2+0.6*$j/25)); if($x -ge $W){break}; $v=[double]$px[$y*$row+$x];$n++;$a+=$v;$z+=$v*$v}
          $sd=[Math]::Sqrt([Math]::Max(0,$z/$n-($a/$n)*($a/$n))); if($sd -lt 7){$flat++;$best=[Math]::Max($best,$flat)}else{$flat=0}}
        ,@([Math]::Round($c.X/$W,4),[Math]::Round($c.Y/$H,4),[Math]::Round($c.Width/$W,4),[Math]::Round($c.Height/$H,4),$best)})
    }
  }
  $s.Dispose()
  [Console]::Out.WriteLine((@{p=$p;lines=$lines;faces=$faces}|ConvertTo-Json -Compress -Depth 6))
 }catch{[Console]::Out.WriteLine((@{p=$p;e="$($_.Exception.InnerException.Message) $($_.Exception.Message)"}|ConvertTo-Json -Compress))}
}
