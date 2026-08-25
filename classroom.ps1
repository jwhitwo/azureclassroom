param(
    [Parameter(Position = 0)]
    [ValidateSet("validate", "preview", "deploy", "destroy")]
    [string] $Command = "validate",

    [Parameter(Position = 1)]
    [string] $ClassroomFile = "classroom.yaml",

    [switch] $Yes
)

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Node.js 20 or later is required. Download it from https://nodejs.org/"
}

if (-not (Test-Path (Join-Path $root "node_modules\js-yaml"))) {
    Write-Host "Installing the Azure Classroom command dependencies..."
    & npm ci --prefix $root --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) {
        throw "Unable to install the Azure Classroom command dependencies."
    }
}

$arguments = @((Join-Path $root "tools/classroom.mjs"), $Command, $ClassroomFile)
if ($Yes) {
    $arguments += "--yes"
}

& node @arguments
exit $LASTEXITCODE
