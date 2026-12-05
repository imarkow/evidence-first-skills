param(
    [Parameter(Mandatory = $true)][string]$Source
)

$ErrorActionPreference = 'Stop'
$nodeCommand = Get-Command node -CommandType Application -ErrorAction Stop
$inventoryScript = Join-Path $PSScriptRoot 'inventory-source.mjs'

# Keep -Source compatibility while using the same no-read policy as Node.js.
# This wrapper never opens or recursively enumerates the supplied source.
& $nodeCommand.Source $inventoryScript --source $Source
exit $LASTEXITCODE
