# Sheet Scanner 1.0.0 – Windows test checklist

Tick each line on the Windows PC. Anything that fails: Help > Open log folder, send me app.log.

## Install
- [ ] Run "Sheet Scanner Setup 1.0.0.exe". If SmartScreen says "Windows protected your PC", click More info > Run anyway (the installer is unsigned).
- [ ] No administrator prompt appears (it installs for your account only).
- [ ] Desktop and Start menu shortcuts appear; the app opens from the last installer page.
- [ ] Settings > Apps > Installed apps lists "Sheet Scanner 1.0.0".

## Camera (document camera plugged in)
- [ ] The top-right chip says "Camera ready" with a resolution (1280×720 or higher is best).
- [ ] Settings > Cameras lists the document camera; "Use this camera" switches cameras.
- [ ] Scan > Start camera shows the live view; a printed sheet slid underneath is scored once, with a beep.
- [ ] Unplug the camera while it's on: a red "camera disconnected" banner appears. Plug it back in: scanning resumes without restarting.
- [ ] Start the camera while the Windows Camera app has it open: the app explains it's in use by another app.

## Assessments and printing
- [ ] Build or open an assessment; Print student sheets opens the Windows print dialog with your printer.
- [ ] Student PDF and Instructor key PDF save and open; the student PDF has no answers or notes.
- [ ] Close and reopen the app: assessments, keys and notes are still there.

## Offline
- [ ] Turn off Wi-Fi, open the app, print, scan: everything works.

## Update (run the installer again over the top)
- [ ] Reinstalling keeps every assessment and score.

## Uninstall
- [ ] Settings > Apps > Sheet Scanner > Uninstall. Leave "Also delete my assessments..." unticked.
- [ ] Shortcuts and program folder are gone; %APPDATA%\Sheet Scanner still holds data.json and backups.
- [ ] Reinstall: your data is back. Uninstall again with the box ticked to remove everything.
