@echo off
rem Required: NOTEAPP_KEYSTORE_PATH, NOTEAPP_KEYSTORE_PASSWORD, NOTEAPP_KEY_ALIAS,
rem NOTEAPP_KEY_PASSWORD (optional NOTEAPP_KEYSTORE_TYPE).
node "%~dp0scripts\android\build-release.mjs" --type=apk
exit /b %ERRORLEVEL%
