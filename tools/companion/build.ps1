$ErrorActionPreference='Stop'
$root_path=(Resolve-Path "$PSScriptRoot/../..").Path
$state_path=Join-Path $root_path '.local-pob'
$python_path=(Resolve-Path 'C:/Python312/pythonw.exe').Path
$source_path=Join-Path $state_path 'companion.cs'
$output_path=Join-Path $state_path 'AtlasCompanionSetup.exe'
$source_text=(Get-Content "$PSScriptRoot/tray.cs" -Raw -Encoding UTF8).Replace('__ROOT__',$root_path).Replace('__PYTHON__',$python_path)
[IO.File]::WriteAllText($source_path,$source_text,[Text.UTF8Encoding]::new($true))
& "$env:windir/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo /target:winexe /reference:System.Web.Extensions.dll "/out:$output_path" $source_path
if($LASTEXITCODE){throw 'Build failed'}
$shortcut=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $state_path 'Uninstall Companion.lnk'))
$shortcut.TargetPath=$output_path
$shortcut.Arguments='/remove'
$shortcut.Save()
