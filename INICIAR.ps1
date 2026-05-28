# AutoPlan - Inicializador PowerShell

$Host.UI.RawUI.WindowTitle = "AutoPlan - Inicializador"
Clear-Host

Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "      AutoPlan - Gerador de Plantas" -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host ""

# 1. Verificar Node.js
try {
    $nodeVersion = node -v
    Write-Host "[OK] Node.js detectado: $nodeVersion" -ForegroundColor Green
} catch {
    Write-Host "[ERRO] Node.js nao encontrado! Instale em https://nodejs.org/" -ForegroundColor Red
    Pause
    exit
}

# 2. Verificar .env.local
if (-not (Test-Path ".env.local")) {
    if (Test-Path ".env.example") {
        Write-Host "[INFO] Criando .env.local a partir do .env.example..." -ForegroundColor Yellow
        Copy-Item ".env.example" ".env.local"
    }
}

# 3. Verificar node_modules
if (-not (Test-Path "node_modules")) {
    Write-Host "[INFO] Pasta node_modules nao encontrada. Instalando dependencias..." -ForegroundColor Yellow
    npm install
}

Write-Host ""
Write-Host "[SUCESSO] Tudo pronto! Iniciando a aplicacao..." -ForegroundColor Green
Write-Host "Acesse: http://localhost:3000" -ForegroundColor Cyan
Write-Host ""

# 4. Iniciar App
npm run dev
