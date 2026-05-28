@echo off
TITLE AutoPlan - Inicializador
SETLOCAL

echo ==========================================
echo       AutoPlan - Gerador de Plantas
echo ==========================================
echo.

:: 1. Verificar se o Node.js está instalado
node -v >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERRO] Node.js nao encontrado! Por favor, instale o Node.js para continuar.
    echo Visite: https://nodejs.org/
    pause
    exit /b 1
)

:: 2. Garantir que o arquivo .env existe
if not exist .env.local (
    if exist .env.example (
        echo [INFO] Criando .env.local a partir do .env.example...
        copy .env.example .env.local >nul
    ) else (
        echo [AVISO] Arquivo .env.example nao encontrado. Pulando criacao do .env.local.
    )
)

:: 3. Verificar dependencias
if not exist node_modules (
    echo [INFO] Pasta node_modules nao encontrada. Instalando dependencias...
    call npm install
)

echo.
echo [SUCESSO] Tudo pronto! Iniciando a aplicacao...
echo A aplicacao sera aberta em: http://localhost:3000
echo.

:: 4. Iniciar a aplicacao
npm run dev

pause
