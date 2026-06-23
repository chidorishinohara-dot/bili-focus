$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$buildDir = Join-Path $PSScriptRoot "build"
$sourceFile = Join-Path $PSScriptRoot "Program.cs"
$outputFile = Join-Path $buildDir "BiliFocus.NativeHost.exe"
$compilerCandidates = @(
    "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe",
    "$env:WINDIR\Microsoft.NET\Framework\v4.0.30319\csc.exe"
)
$compiler = $compilerCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1

if (-not $compiler) {
    throw "Windows C# compiler was not found. Install .NET Framework 4.x developer tools."
}

New-Item -ItemType Directory -Path $buildDir -Force | Out-Null

& $compiler `
    /nologo `
    /target:exe `
    /optimize+ `
    /platform:anycpu `
    /reference:System.dll `
    /reference:System.Web.Extensions.dll `
    /out:$outputFile `
    $sourceFile

if ($LASTEXITCODE -ne 0) {
    throw "Native host compilation failed with exit code $LASTEXITCODE."
}

Write-Output "Built: $outputFile"

