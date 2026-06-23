param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern("^[a-p]{32}$")]
    [string]$ExtensionId
)

$ErrorActionPreference = "Stop"
$hostName = "com.bilifocus.helper"
$buildDir = Join-Path $PSScriptRoot "build"
$hostExe = Join-Path $buildDir "BiliFocus.NativeHost.exe"
$manifestPath = Join-Path $buildDir "$hostName.json"
$registryPath = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$hostName"

if (-not (Test-Path -LiteralPath $hostExe)) {
    throw "Native host is not built. Run native-host\build.ps1 first."
}

$manifest = @{
    name = $hostName
    description = "Bili Focus Windows helper"
    path = $hostExe
    type = "stdio"
    allowed_origins = @("chrome-extension://$ExtensionId/")
} | ConvertTo-Json -Depth 3

$utf8WithoutBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($manifestPath, $manifest, $utf8WithoutBom)
New-Item -Path $registryPath -Force | Out-Null
Set-Item -Path $registryPath -Value $manifestPath

Write-Output "Registered native host for Chrome extension $ExtensionId"
Write-Output "Restart Chrome before testing."
