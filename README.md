# ZYVORA Machine Control

ZYVORA is a local-first Electron + React + TypeScript application foundation for an industrial diamond-cutting and polishing system.

## 1. Set up the development environment

1. Install **Node.js 24 or newer** for your operating system. npm is included with Node.
2. Open PowerShell and move to this project folder:

   ```powershell
   cd "D:\Development\Envy Group\zyvora"
   ```

3. Check that the required tools are available:

   ```powershell
   node --version
   npm --version
   ```

4. Install the pinned project dependencies:

   ```powershell
   npm install
   ```

   The post-install step downloads the Electron runtime. A network connection is needed for the initial dependency/runtime download. No controller or machine is needed to run the simulation.

## 2. Start the application

From the project directory, run:

```powershell
npm run dev
```

Wait for the ZYVORA desktop window to open. Keep this PowerShell window open while using the app; Vite and Electron run from it. Close the app window or press `Ctrl+C` in PowerShell to stop the development session.

The app starts with local demonstration records. The simulation badge is always visible; **it is not a connection to a physical machine**.

## 3. Use the application

### Overview

- Check the machine-state panel, simulated X/Y/Z feedback, sample production queue and recent events.
- Values are from the virtual controller or seeded demonstration data. They are not measurements from a real machine.
- Select **Axis controls**, **All jobs** or **Event center** to open the corresponding workflow.

### Machine control (simulation only)

1. Open **Machine control**.
2. Select **Connect simulation**. The state should change to connected/not referenced.
3. Select **Reference axis** for X, Y and Z individually. Referencing sets that virtual axis to zero; it does not home real hardware.
4. Choose a jog increment (0.1, 1 or 5 mm), then use **Jog −** or **Jog +**. Simulation motion is bounded to ±50 mm; each request is additionally limited to 5 mm.
5. **Stop axis** only acknowledges a virtual software stop. It is not an emergency stop.
6. Select **Disconnect simulation** to return the axes to an unknown/offline status.

The UI blocks jogging until the simulation is connected and that axis is referenced. The simulation boundaries are examples, not machine limits. No real controller connection, safety input, spindle command or production motion is available.

### Production jobs

1. Open **Production jobs** and select **New job**.
2. Enter a unique job number, customer reference, shape, operation, priority and operator.
3. Select **Save record**. The job appears in the local register and overview queue.
4. Use the row action to change the workflow label (start, hold or resume); use the delete button to remove a local record after confirmation.

Job status changes are record-keeping only. They do not execute or control a machine program.

### Diamond records

1. Open **Diamond records** and choose **Add diamond**.
2. Enter the internal reference, shape, material type and any measured carat value or notes.
3. Save the record. New records are drafts; sample records may show other review states.

This screen does not yet provide facet geometry authoring, geometry approval, inspection-image capture or toolpath generation. A displayed shape preview is illustrative only.

### Calibration

1. Open **Calibration** and choose **Add record**.
2. Select an axis and enter the method, instrument/certificate reference, operator, next due date and notes.
3. Save the record to the local history.

This records traceability metadata only. It does not measure an axis, certify accuracy, or write compensation values to a controller. Use qualified instruments and approved procedures.

### Events and alarms

- Open **Events & alarms** to search and review local event records.
- Select **Acknowledge** to record that an item was reviewed.
- Acknowledgement does not reset or clear a physical controller fault, interlock or safety trip.

### Reports

- Open **Reports** and choose **Export JSON report**.
- Choose a save location in the Windows file dialog. The report includes local jobs, diamond/calibration records, events and audit activity.
- Treat the export as potentially sensitive: it can contain customer references and operator details.

The JSON export is not a backup/restore workflow.

### Settings

Open **Settings** to review commissioning prerequisites. Items marked required/engineering cannot be satisfied by changing values in the current simulation build.

## 4. Local data and project checks

The app uses SQLite in Electron's main process. On Windows, the database is stored under Electron's per-user application data directory (normally `%APPDATA%\zyvora-machine-control\zyvora.sqlite`). The initial launch seeds demonstration jobs, diamonds and events. Records persist when the app is restarted; they are not automatically backed up.

Run the project checks from PowerShell:

```powershell
npm run typecheck
npm test
npm run build
npm audit
```

Build and package for Windows x64:

```powershell
npm run build:win
```

The NSIS installer is written to `dist\` (for example, `ZYVORA-0.1.0-setup.exe`). It uses 7-Zip LZMA compression to reduce the distributed size, so packaging can take several minutes. For faster local builds, run `npm run build:win:unpacked` (the legacy alias `npm run build:win:dir` also works). It creates `dist\win-unpacked\ZYVORA.exe` and its runtime files without creating an installer or compressing the application payload. Run `npm run build:win:portable` for a portable executable. `npm run build` alone creates app bundles in `out\`; `npm run preview` launches the built app for local verification.

The Windows directory build is mostly the Electron runtime; avoid deleting runtime or Chromium files to chase smaller output because that can break rendering or remove required notices. Renderer dependencies already bundled into the UI are not copied again into the app archive.

The renderer libraries and `zod` validation code are bundled into the application outputs and kept out of packaged `node_modules`. The `afterPack` hook writes their license texts to `resources\THIRD-PARTY-NOTICES.txt`; Electron and Chromium notices remain in the packaged application. If another library is bundled into the main or renderer process, include its package name in `BUNDLED_APP_PACKAGES` in `scripts\after-pack.cjs` so its license is collected. The hook preserves existing license files.

The Windows app starts maximized with the native File/Edit menu removed. The ZYVORA diamond mark is shared by the app icon, titlebar, favicon, navigation, status bar and installer. Its SVG source is `src\renderer\public\zyvora-mark.svg`; regenerate the Windows icon after changing the mark with `powershell -ExecutionPolicy Bypass -File scripts\generate-brand-icon.ps1`.

The installer is **unsigned** unless a valid Windows code-signing certificate is configured. A Windows security warning may appear for an unsigned development build; do not treat this build as production-distributed software. Signing, update delivery and production acceptance are not configured.

## 5. Troubleshooting

- **`node` or `npm` is not recognized:** install Node.js 24+, then close and reopen PowerShell.
- **Electron fails to launch after install:** ensure the initial install completed with internet access, then run `npm install` again. The project post-install step installs Electron.
- **Port 5173 is already in use:** close the other local development server, then rerun `npm run dev`.
- **App does not show the latest code:** stop the development process with `Ctrl+C`, then run `npm run dev` again.
- **Records are missing:** confirm you are using the same Windows account/application-data directory. Avoid deleting the SQLite file; doing so removes the local records.
- **Database/validation error:** keep the full error output and report it rather than editing the database directly.

## 6. Before real-machine integration

Do not connect this application to production equipment. Before implementing a real adapter, collect and have qualified engineers approve:

1. New-machine/retrofit decision, mechanical drawings and axis travel.
2. Accuracy, repeatability, speed, acceleration and following-error targets for each axis.
3. Controller make/model, firmware, vendor API/protocol and documented capabilities.
4. Motor, drive, encoder, spindle, sensor and camera specifications.
5. Machine-specific limits and approved process parameters.
6. Independent safety risk assessment, safety hardware design and validation plan.
7. Controller simulator or non-production test rig and hardware-in-the-loop tests.

Then implement read-only controller communication and verify stale-data/fault behavior first. Manual movement, program transfer and production execution require their own controller-side limits, commissioning and qualified acceptance. The independent safety system must remain effective without this PC or application.

## 7. Current implementation boundary

This is a **simulation-only development build**. The virtual controller has bounded illustrative axis values and cannot connect to, move, home or stop physical equipment. Simulation values are not machine specifications. The UI explicitly reports safety status as unknown and does not provide production program execution, spindle control, safety resets or automatic recovery.

Implemented: secure Electron renderer boundary, schema-validated IPC, mock motion-controller contract, transactional local database migrations, demonstration workflows, job/diamond/calibration/event records and local JSON report export.

Not implemented: real controller adapters, user login/role enforcement, recipe and program approval, production toolpath generation/execution, camera/vision, spindle/sensor integration, backup/restore, signed installer/update workflow or safety-rated functions.

## Architecture

- `src/main`: Electron lifecycle, validated IPC, simulation controller and SQLite persistence.
- `src/preload`: typed allowlisted API; no raw IPC interface is exposed.
- `src/renderer`: operator UI and workflow screens.
- `src/shared`: versionable cross-process data contracts.
- `tests`: database and simulation-controller tests.
