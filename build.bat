@echo off
if not exist build\classes mkdir build\classes
dir /s /b src\main\java\*.java > build\sources.txt
javac --release 17 -encoding UTF-8 -d build\classes @build\sources.txt
if errorlevel 1 exit /b 1
xcopy /E /I /Y src\main\resources build\classes >nul
jar --create --file build\ToursIca-Web.jar --main-class com.toursica.web.WebMain -C build\classes .
