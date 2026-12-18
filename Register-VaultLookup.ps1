param([Parameter(Mandatory)][string]$VaultExe)
$ErrorActionPreference = "Stop"
$file = Get-Item -LiteralPath $VaultExe
if ($file.Name -ne 'vault.exe' -or $file.PSIsContainer) { throw "Choose the installed Vault.exe" }
$key = 'HKCU:\Software\Classes\vault-lookup'
if (Test-Path -LiteralPath $key) { throw "vault-lookup is already registered. No changes made." }
New-Item -Path $key -Value 'URL:Vault site lookup' | Out-Null
New-ItemProperty -LiteralPath $key -Name 'URL Protocol' -Value '' | Out-Null
New-Item -Path "$key\shell\open\command" -Force -Value ('"' + $file.FullName + '" "%1"') | Out-Null
