$ErrorActionPreference = "Stop"
$hostName = "com.bilifocus.helper"
$registryPath = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$hostName"

if (Test-Path -LiteralPath $registryPath) {
    Remove-Item -LiteralPath $registryPath -Force
    Write-Output "Native host registration removed."
} else {
    Write-Output "Native host registration was not present."
}

