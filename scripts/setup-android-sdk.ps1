# Bootstrap Android SDK + JDK (user-local, no admin) for Tauri Android builds.
$ErrorActionPreference = 'Stop'

$SdkRoot = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$BuildRoot = Join-Path $env:LOCALAPPDATA 'novi-build'
$JdkRoot = Join-Path $BuildRoot 'jdk-17'

New-Item -ItemType Directory -Force -Path $SdkRoot, $BuildRoot | Out-Null

$systemJdk = [System.Environment]::GetEnvironmentVariable('JAVA_HOME', 'User')
if (-not $systemJdk) {
	$systemJdk = (Get-ChildItem 'C:\Program Files\Microsoft' -Directory -ErrorAction SilentlyContinue |
		Where-Object { $_.Name -like 'jdk-17*' } | Select-Object -First 1).FullName
}
if ($systemJdk -and (Test-Path (Join-Path $systemJdk 'bin\java.exe'))) {
	$JdkRoot = $systemJdk
	Write-Host "Using system JDK: $JdkRoot"
} elseif (-not (Test-Path (Join-Path $JdkRoot 'bin\java.exe'))) {
	Write-Host 'Downloading Microsoft OpenJDK 17 (zip)...'
	$jdkZip = Join-Path $BuildRoot 'microsoft-jdk-17.zip'
	$jdkUrl = 'https://aka.ms/download-jdk/microsoft-jdk-17.0.21.1-1-windows-x64.zip'
	Invoke-WebRequest -Uri $jdkUrl -OutFile $jdkZip -UseBasicParsing
	Expand-Archive -Path $jdkZip -DestinationPath $BuildRoot -Force
	$extracted = Get-ChildItem $BuildRoot -Directory | Where-Object { $_.Name -like 'jdk-17*' } | Select-Object -First 1
	if (-not $extracted) { throw 'JDK extract failed' }
	Rename-Item $extracted.FullName $JdkRoot -Force
}

$CmdlineRoot = Join-Path $SdkRoot 'cmdline-tools\latest'
if (-not (Test-Path (Join-Path $CmdlineRoot 'bin\sdkmanager.bat'))) {
	Write-Host 'Downloading Android command-line tools...'
	$toolsZip = Join-Path $BuildRoot 'cmdline-tools.zip'
	$toolsUrl = 'https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip'
	Invoke-WebRequest -Uri $toolsUrl -OutFile $toolsZip -UseBasicParsing
	$tmpTools = Join-Path $BuildRoot 'cmdline-tools-tmp'
	if (Test-Path $tmpTools) { Remove-Item $tmpTools -Recurse -Force }
	Expand-Archive -Path $toolsZip -DestinationPath $tmpTools -Force
	New-Item -ItemType Directory -Force -Path (Split-Path $CmdlineRoot) | Out-Null
	if (Test-Path $CmdlineRoot) { Remove-Item $CmdlineRoot -Recurse -Force }
	Move-Item (Join-Path $tmpTools 'cmdline-tools') $CmdlineRoot
}

$env:JAVA_HOME = $JdkRoot
$env:ANDROID_HOME = $SdkRoot
$env:ANDROID_SDK_ROOT = $SdkRoot
$env:PATH = "$env:JAVA_HOME\bin;$SdkRoot\platform-tools;$CmdlineRoot\bin;$env:PATH"

Write-Host "JAVA_HOME=$env:JAVA_HOME"
Write-Host "ANDROID_HOME=$env:ANDROID_HOME"

$sdkmanager = Join-Path $CmdlineRoot 'bin\sdkmanager.bat'
$packages = @(
	'platform-tools',
	'platforms;android-34',
	'build-tools;34.0.0',
	'ndk;26.1.10909125'
)
foreach ($p in $packages) {
	Write-Host "sdkmanager: $p"
	& $sdkmanager --sdk_root=$SdkRoot $p
}

$ndkDir = Get-ChildItem (Join-Path $SdkRoot 'ndk') -Directory | Sort-Object Name -Descending | Select-Object -First 1
if (-not $ndkDir) { throw 'NDK not installed' }
$env:NDK_HOME = $ndkDir.FullName
Write-Host "NDK_HOME=$env:NDK_HOME"

[System.Environment]::SetEnvironmentVariable('JAVA_HOME', $env:JAVA_HOME, 'User')
[System.Environment]::SetEnvironmentVariable('ANDROID_HOME', $env:ANDROID_HOME, 'User')
[System.Environment]::SetEnvironmentVariable('ANDROID_SDK_ROOT', $env:ANDROID_SDK_ROOT, 'User')
[System.Environment]::SetEnvironmentVariable('NDK_HOME', $env:NDK_HOME, 'User')

rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android

Write-Host 'Android SDK setup complete.'