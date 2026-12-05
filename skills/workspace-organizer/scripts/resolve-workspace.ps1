param([string]$HintPath = (Get-Location).Path)
$ErrorActionPreference = 'Stop'
$nodeCommand = Get-Command node -CommandType Application -ErrorAction Stop
$script = Join-Path $PSScriptRoot 'resolve-workspace.mjs'
& $nodeCommand.Source $script --hint $HintPath
exit $LASTEXITCODE
