# PP-DEV-REMOTE-AUTH-02 - Supervisor frontend VPN DEV (Pedido Prime)
# Origem pública = Tailscale Serve HTTPS :8443 (cert confiável).
# Gateway loopback permanece em 127.0.0.1:5291.
param(
  [ValidateSet('run','status','stop','once')]
  [string]$Action = 'run'
)

$ErrorActionPreference = 'Stop'
$Repo = 'C:\PedidoPrime\Codigo\restaurante-pedidos-central-vercel'
$Runtime = 'C:\PedidoPrime\Preservacao\pp-dev-remote-access-01\runtime'
$Log = Join-Path $Runtime 'supervisor.log'
$Node = 'C:\Program Files\nodejs\node.exe'
$MaxRestarts = 5
$BackoffSeconds = @(5, 15, 30, 60, 120)
$MagicDns = 'srv-prime.tail88c79f.ts.net'
$TailscaleIp = '100.113.39.90'
$Port = 5291
$ServeTlsPort = 8443
$PublicOrigin = "https://${MagicDns}:${ServeTlsPort}"

function Write-Log([string]$Message) {
  New-Item -ItemType Directory -Force -Path $Runtime | Out-Null
  $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-ddTHH:mm:ssK'), $Message
  Add-Content -LiteralPath $Log -Value $line
  Write-Output $line
}

function Wait-Tailscale([int]$Attempts = 60) {
  for ($i = 1; $i -le $Attempts; $i++) {
    $svc = Get-Service -Name 'Tailscale' -ErrorAction SilentlyContinue
    if ($svc -and $svc.Status -eq 'Running') {
      try {
        $ip = & tailscale ip -4 2>$null
        if ("$ip" -match '100\.') { return $true }
      } catch {}
    }
    Write-Log "Waiting Tailscale attempt=$i"
    Start-Sleep -Seconds 5
  }
  return $false
}

function Wait-DevApi([int]$Attempts = 60) {
  for ($i = 1; $i -le $Attempts; $i++) {
    try {
      $r = Invoke-WebRequest -Uri 'http://127.0.0.1:54421/auth/v1/health' -UseBasicParsing -TimeoutSec 3
      if ($r.StatusCode -eq 200) { return $true }
    } catch {}
    Write-Log "Waiting DEV API 54421 attempt=$i"
    Start-Sleep -Seconds 5
  }
  return $false
}

function Test-LoopbackGateway {
  try {
    $r = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/auth/v1/health" -UseBasicParsing -TimeoutSec 5
    return ($r.StatusCode -eq 200)
  } catch { return $false }
}

function Test-ServeHttps {
  # Valida HTTPS Tailscale Serve com cadeia confiável (rejectUnauthorized=true).
  $probe = Join-Path $Repo 'scripts\dev\_tls_probe_trusted.cjs'
  if (-not (Test-Path -LiteralPath $probe)) {
    $probe = Join-Path $Repo 'scripts\dev\_tls_probe.cjs'
  }
  & $Node $probe "https://${MagicDns}:${ServeTlsPort}/auth/v1/health" | Out-Null
  return ($LASTEXITCODE -eq 0)
}

function Ensure-ServeProxy {
  # Garante Serve em :8443 -> loopback 5291 sem Funnel / sem portas públicas novas.
  try {
    $status = & tailscale serve status 2>&1 | Out-String
    if ($status -notmatch ':8443') {
      Write-Log 'Tailscale Serve :8443 missing - configuring proxy to 127.0.0.1:5291'
      & tailscale serve --bg --https=8443 http://127.0.0.1:5291 2>&1 | Out-Null
    } else {
      Write-Log 'Tailscale Serve :8443 present'
    }
  } catch {
    Write-Log ("Serve check warning: {0}" -f $_.Exception.Message)
  }
}

function Stop-Stack {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object {
      $_.CommandLine -match 'vite\.vpn\.config\.js' -or
      $_.CommandLine -match 'vpn-gateway\.mjs' -or
      $_.CommandLine -match 'vpn-tls-terminator\.mjs'
    } |
    ForEach-Object {
      try {
        Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
        Write-Log "Stopped pid=$($_.ProcessId)"
      } catch {}
    }
  & $Node (Join-Path $Repo 'scripts\dev\vpn-gateway.mjs') stop 2>$null | Out-Null
  if (Test-Path -LiteralPath (Join-Path $Repo 'scripts\dev\vpn-tls-terminator.mjs')) {
    & $Node (Join-Path $Repo 'scripts\dev\vpn-tls-terminator.mjs') stop 2>$null | Out-Null
  }
  Start-Sleep -Seconds 1
}

function Start-Stack {
  $env:PP_VPN_MAGICDNS = $MagicDns
  $env:PP_VPN_TAILSCALE_IP = $TailscaleIp
  $env:PP_VPN_PORT = "$Port"
  $env:PP_VPN_PUBLIC_ORIGIN = $PublicOrigin

  Write-Log "Starting vpn-gateway.mjs publicOrigin=$PublicOrigin"
  Start-Process -FilePath $Node -ArgumentList @(
    (Join-Path $Repo 'scripts\dev\vpn-gateway.mjs'), 'start'
  ) -WorkingDirectory $Repo -WindowStyle Hidden | Out-Null

  $ok = $false
  for ($i = 1; $i -le 90; $i++) {
    if (Test-LoopbackGateway) { $ok = $true; break }
    Start-Sleep -Seconds 2
  }
  if (-not $ok) { throw 'GATEWAY_START_FAILED' }

  Ensure-ServeProxy

  $tlsOk = $false
  for ($i = 1; $i -le 30; $i++) {
    if (Test-ServeHttps) { $tlsOk = $true; break }
    Start-Sleep -Seconds 2
  }
  if (-not $tlsOk) { throw 'SERVE_HTTPS_8443_FAILED' }
  Write-Log "Stack healthy origin=$PublicOrigin"
}

if ($Action -eq 'status') {
  Write-Output ("loopback={0} serve8443={1} origin={2}" -f (Test-LoopbackGateway), (Test-ServeHttps), $PublicOrigin)
  & $Node (Join-Path $Repo 'scripts\dev\vpn-gateway.mjs') status
  Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalPort -in $Port,$ServeTlsPort } |
    Select-Object LocalAddress,LocalPort,OwningProcess |
    Format-Table -AutoSize
  exit 0
}

if ($Action -eq 'stop') {
  Stop-Stack
  exit 0
}

Write-Log "Supervisor start Action=$Action"
if (-not (Test-Path -LiteralPath $Node)) { Write-Log 'NODE_MISSING'; exit 1 }
if (-not (Wait-Tailscale)) { Write-Log 'TAILSCALE_TIMEOUT'; exit 2 }
if (-not (Wait-DevApi)) { Write-Log 'DEV_API_TIMEOUT - not restarting Docker/WSL'; exit 3 }

$restarts = 0
do {
  if ((Test-LoopbackGateway) -and (Test-ServeHttps)) {
    Write-Log 'Stack already healthy'
    Ensure-ServeProxy
    if ($Action -eq 'once') { exit 0 }
    while ($true) {
      Start-Sleep -Seconds 20
      if (-not ((Test-LoopbackGateway) -and (Test-ServeHttps))) {
        Write-Log 'Health lost - recovery'
        break
      }
    }
  }

  if ($restarts -ge $MaxRestarts) {
    Write-Log "PERMANENT_FAILURE after $MaxRestarts restarts"
    exit 4
  }

  if ($restarts -gt 0) {
    $delay = $BackoffSeconds[[Math]::Min($restarts, $BackoffSeconds.Length - 1)]
    Write-Log "Backoff ${delay}s"
    Start-Sleep -Seconds $delay
  }

  try {
    Stop-Stack
    Start-Stack
    $restarts = 0
    if ($Action -eq 'once') { exit 0 }
    while ($true) {
      Start-Sleep -Seconds 20
      if (-not ((Test-LoopbackGateway) -and (Test-ServeHttps))) {
        Write-Log 'Health lost'
        $restarts++
        break
      }
    }
  } catch {
    Write-Log ("Start error: {0}" -f $_.Exception.Message)
    $restarts++
  }
} while ($Action -eq 'run')

exit 0
