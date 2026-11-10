# Instala Párroco Control en el servidor de la parroquia (Windows con Docker Desktop).
#   .\instalar.ps1                     Primera vez: crea .env con claves nuevas, levanta todo y muestra el código.
#   .\instalar.ps1 licencia <archivo>  Carga la licencia; la primera vez crea las parroquias y al titular.
#   .\instalar.ps1 actualizar          Aplica una versión nueva (las migraciones corren solas).
param([string]$Accion = 'instalar', [string]$Archivo = '')
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

function Clave([int]$n) {
  $letras = [char[]]'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  $bytes = New-Object byte[] $n
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  -join ($bytes | ForEach-Object { $letras[$_ % $letras.Length] })
}

switch ($Accion) {
  'instalar' {
    if (-not (Test-Path .env)) {
      $ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1).IPAddress
      if (-not $ip) { $ip = 'localhost' }
      @(
        'POSTGRES_USER=parroco', "POSTGRES_PASSWORD=$(Clave 32)", 'POSTGRES_DB=parroco_control', "DB_APP_PASSWORD=$(Clave 32)",
        "PC_CLAVE_MAESTRA=$(Clave 48)", "JWT_SECRET=$(Clave 48)", "CODIGO_SECRETO=$(Clave 48)", "FRONT_URL=http://$ip", 'PUERTO=80'
      ) | Set-Content -Encoding ascii .env
      Write-Host 'Se creó .env con claves nuevas. Guarde una copia fuera del servidor: sin PC_CLAVE_MAESTRA los datos no se pueden leer.'
    }
    New-Item -ItemType Directory -Force licencia, respaldos | Out-Null
    docker compose up -d --build
    docker compose --profile herramientas run --rm herramientas codigo
  }
  'licencia' {
    if (-not $Archivo) { throw 'Indique el archivo .licencia' }
    New-Item -ItemType Directory -Force licencia | Out-Null
    Copy-Item $Archivo licencia\actual.licencia -Force
    docker compose --profile herramientas run --rm herramientas preparar /licencia/actual.licencia
  }
  'actualizar' { docker compose up -d --build }
  default { Write-Host 'Uso: .\instalar.ps1 [instalar | licencia <archivo> | actualizar]' }
}
