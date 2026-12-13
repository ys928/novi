# One-time local setup for Android release signing (Tauri).
# Run: pwsh scripts/android-release-signing.ps1
# You will be prompted by keytool for keystore/key passwords and certificate fields.

$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path -Parent $PSScriptRoot
$AndroidGen = Join-Path $RepoRoot 'src-tauri\gen\android'
$Keystore = Join-Path $env:USERPROFILE 'novi-upload-keystore.jks'
$Props = Join-Path $AndroidGen 'keystore.properties'
$KeyAlias = 'upload'

$keytool = Get-Command keytool -ErrorAction SilentlyContinue
if (-not $keytool) {
	$jbr = 'C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe'
	if (Test-Path $jbr) {
		$keytool = $jbr
	} else {
		Write-Error 'keytool not found. Install JDK 21 or Android Studio, or add keytool to PATH.'
	}
} else {
	$keytool = $keytool.Source
}

if (-not (Test-Path $Keystore)) {
	Write-Host "Creating keystore: $Keystore"
	& $keytool -genkey -v -keystore $Keystore -storetype JKS -keyalg RSA -keysize 2048 -validity 10000 -alias $KeyAlias
} else {
	Write-Host "Keystore already exists: $Keystore"
}

if (Test-Path $Props) {
	Write-Host "keystore.properties already exists; not overwriting: $Props"
} else {
	$pwd = Read-Host 'Keystore password (same as used for keytool)' -AsSecureString
	$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($pwd)
	$plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
	[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
	$storePath = $Keystore -replace '\\', '/'
	@"
password=$plain
keyAlias=$KeyAlias
storeFile=$storePath
"@ | Set-Content -Path $Props -Encoding utf8NoBOM
	Write-Host "Wrote $Props"
}

Write-Host @"

Then build release:

  `$env:NDK_HOME = '<your-ndk>'
  bun run sync:android-icons
  bun run tauri android build --ci --aab --target aarch64

Keep $Keystore private and back it up; losing it complicates Play Store updates.
"@