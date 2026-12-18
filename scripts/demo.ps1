param([ValidateSet('Start','Stop')] [string]$Action = 'Start', [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)

function New-PasSecret {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return [BitConverter]::ToString($bytes).Replace('-', '')
}

try {
    $env:Path += ";$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin;$env:ProgramFiles\Docker\Docker\resources\bin"
    if (!(Get-Command docker.exe -ErrorAction SilentlyContinue)) {
        throw 'Установите Docker Desktop с поддержкой Linux-контейнеров.'
    }
    Write-Host 'Проверяю Docker Desktop...'
    docker.exe info --format '{{.ServerVersion}}' | Out-Null
    if ($LASTEXITCODE -ne 0) {
        if ($Action -eq 'Stop') { throw 'Docker недоступен. Проверьте Docker Desktop.' }
        docker.exe desktop start --timeout 120
        if ($LASTEXITCODE -ne 0) { throw 'Откройте Docker Desktop и повторите запуск.' }
    }
    if (!(Test-Path .env)) {
        if ($Action -eq 'Stop') { throw 'Файл .env отсутствует. Восстановите его из своей копии.' }
        $config = Get-Content .env.example
        foreach ($key in 'POSTGRES_PASSWORD','JWT_SECRET') {
            $config = $config -replace "^$key=$", "$key=$(New-PasSecret)"
        }
        $config | Out-File .env -Encoding ascii -NoClobber
    }
    $env:DEMO_JWT_SECRET = New-PasSecret
    $compose = @('compose','-p','pas-demo','-f','docker-compose.yml','-f','docker-compose.demo.yml')
    if ($Action -eq 'Stop') {
        docker.exe @compose stop
        if ($LASTEXITCODE -ne 0) { throw 'Не удалось остановить демоверсию.' }
        exit 0
    }
    Write-Host 'Запускаю PAS. Первая сборка может занять несколько минут...'
    docker.exe @compose up --build -d --wait
    if ($LASTEXITCODE -ne 0) { throw 'Проверьте настройки .env, Docker Compose и порты 15173 и 18003.' }

    docker.exe @compose exec -T backend python -m app.seed_demo
    if ($LASTEXITCODE -eq 2) {
        do {
            $secret = Read-Host 'Придумайте общий пароль учебных аккаунтов (12–128 символов)' -AsSecureString
            $env:DEMO_PASSWORD = [Net.NetworkCredential]::new('', $secret).Password
        } until ($env:DEMO_PASSWORD.Length -in 12..128 -and $env:DEMO_PASSWORD.Trim())
        try {
            docker.exe @compose exec -T -e DEMO_PASSWORD backend python -m app.seed_demo
        } finally {
            Remove-Item Env:DEMO_PASSWORD -ErrorAction SilentlyContinue
            $secret.Dispose()
        }
    }
    if ($LASTEXITCODE -ne 0) { throw 'Не удалось подготовить учебные данные.' }
    $url = 'http://localhost:15173'
    Write-Host "PAS готов. Откройте $url"
    Write-Host 'buyer1@example.com  maker1@example.com  admin@example.com'
    if (!$NoBrowser) { Start-Process $url }
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
