@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js bulunamadi. Lutfen Node.js 20.19 veya uzeri surumu kurun.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo npm bulunamadi. Node.js kurulumunuzu kontrol edin.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Proje bagimliliklari kuruluyor...
  call npm install
  if errorlevel 1 (
    echo Bagimliliklar kurulamadi.
    pause
    exit /b 1
  )
)

echo Ev Kutuphanem baslatiliyor...
echo Bilgisayarda: http://localhost:3000
echo Telefon icin ayni Wi-Fi aginda bilgisayarinizin IPv4 adresini kullanin.
echo Durdurmak icin bu pencerede Ctrl+C tuslarina basin.
call npm run dev
if errorlevel 1 (
  echo Uygulama baslatilirken bir hata olustu.
  pause
  exit /b 1
)

endlocal
