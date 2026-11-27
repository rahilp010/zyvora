# Automated Diamond Cutting & Polishing System

## Complete Software & Hardware Implementation Specification

**Project Name:** ZYVORA
**Project type:** Industrial desktop machine-control system\
**Primary desktop stack:** Electron.js + React.js + Node.js\
**Initial machine axes:** X, Y, Z\
**Future expansion:** A/B/C rotary axes, vision, additional stations,
remote diagnostics\
**Document status:** Implementation blueprint / engineering
requirements\
**Version:** 1.0\
**Date:** 27 November 2026

------------------------------------------------------------------------

# 1. Executive Summary

The goal is to develop a professional desktop application that
supervises and coordinates an automated diamond cutting and polishing
machine. The application will provide machine monitoring, operator
workflows, job management, diamond geometry/design data, manual setup,
calibration, process execution, alarms, reporting and future
connectivity.

The system must be designed as a **machine-control platform**, not as an
Electron application that directly generates motor pulses or attempts to
perform hard real-time control on Windows.

The recommended separation is:

1.  **Electron + React:** User interface, operator workflows,
    visualization, configuration, job management and reporting.
2.  **Node.js main process:** Hardware communication gateway,
    application services, local database access and event distribution.
3.  **Industrial motion controller / PLC:** Deterministic axis
    interpolation, motion profiles, homing, limits, servo coordination
    and machine sequences.
4.  **Servo drives and feedback devices:** Motor power and closed-loop
    position/current/velocity control.
5.  **Independent safety system:** Emergency stop, guards, interlocks,
    safe torque off and other risk-reduction functions.
6.  **Sensors and vision:** Machine state, workpiece alignment,
    spindle/process monitoring and measurement.

The software must never claim that a motor command proves the physical
machine reached the requested position. It must distinguish commanded
position, controller-reported position, independently measured position
(where available), and verified process result.

## 1.1 Non-negotiable engineering principles

-   Do not promise "100% precision." Define measurable accuracy,
    repeatability, resolution and uncertainty targets.
-   Do not run real-time motor pulse generation, safety logic or servo
    loops inside Electron or Node.js.
-   Do not allow the UI to bypass controller limits, interlocks or
    machine safety.
-   Do not automatically resume cutting after a communication loss,
    power failure, safety trip or uncertain machine state.
-   Do not run production cutting until mechanical, electrical, safety
    and process validation are complete.
-   Treat all motion programs, geometry files and imported data as
    untrusted until validated.
-   Make hardware adapters replaceable so a future controller can be
    integrated without rewriting the application.
-   Preserve an auditable record of jobs, recipes, calibration versions,
    alarms, operator actions and machine results.

------------------------------------------------------------------------

# 2. Goals, Scope and Assumptions

## 2.1 Main goals

-   Connect the desktop application to an industrial motion controller.
-   Monitor and control X, Y and Z axes.
-   Support future rotary axes such as A, B and C.
-   Display commanded and actual axis positions.
-   Provide controlled manual jogging, homing and setup workflows.
-   Manage machine configuration, tools, sensors and calibration.
-   Create and manage diamond jobs and validated process recipes.
-   Support diamond geometry, facet data and process parameters.
-   Simulate and preview programs before execution.
-   Execute validated cutting and polishing sequences through the
    controller.
-   Monitor alarms, interlocks, spindle state, temperature, vibration
    and process data.
-   Provide camera/vision integration for alignment and inspection.
-   Store jobs, events, measurements and reports locally.
-   Support backup, restore, upgrades and service diagnostics.
-   Allow additional machine models and controller vendors in the
    future.

## 2.2 Out of scope until separately engineered

The initial software project must not assume that it can independently
determine safe cutting forces, spindle speeds, polishing pressure,
diamond-specific process recipes or tool geometry. These require
machine-builder, process-engineering and domain-expert input.

The application may store, validate and execute approved recipes, but
the values and process limits must come from qualified testing and
machine-specific engineering.

The software is not a substitute for: - Machine mechanical design. -
Electrical panel design. - Safety risk assessment. - Servo sizing and
drive commissioning. - Tooling and spindle qualification. - Diamond
process research and validation. - Metrology and calibration
certification.

## 2.3 Requirements that must be confirmed

The architecture is deliberately controller-agnostic. Before selecting
actual hardware, collect:

-   Machine mechanical drawings and axis travel.
-   Required accuracy and repeatability for each axis.
-   Payload, moving mass, speed and acceleration requirements.
-   Screw, rail, bearing and transmission specifications.
-   Motor and drive model numbers.
-   Encoder type, resolution and mounting arrangement.
-   Controller model, firmware and supported communication protocols.
-   Spindle model, speed range, feedback and braking requirements.
-   Available sensors and safety devices.
-   Camera type, lens, lighting and required measurement capability.
-   Supported diamond shapes and process operations.
-   Required production throughput and operator workflow.
-   Electrical supply, grounding, enclosure and environmental
    conditions.

------------------------------------------------------------------------

# 3. System Architecture

## 3.1 High-level architecture

``` text
+------------------------------------------------------------+
|                 ELECTRON DESKTOP APPLICATION               |
|                                                            |
| React UI                                                   |
|  - Machine dashboard                                       |
|  - Axis control                                            |
|  - Diamond/job design                                      |
|  - 3D machine visualization                                |
|  - Calibration                                             |
|  - Program simulation                                      |
|  - Production monitoring                                   |
|  - Reports and settings                                    |
+------------------------------+-----------------------------+
                               |
                         Secure IPC
                               |
+------------------------------v-----------------------------+
|                  ELECTRON MAIN PROCESS                     |
|                                                            |
| Application services                                       |
| Hardware gateway                                           |
| Controller adapters                                        |
| Job/program validation                                     |
| Database repository                                        |
| Event and alarm services                                   |
| Logging and diagnostics                                    |
| Backup/update services                                     |
+------------------------------+-----------------------------+
                               |
                USB / Ethernet / Serial / CAN
                Modbus TCP / EtherCAT gateway
                               |
+------------------------------v-----------------------------+
|            INDUSTRIAL MOTION CONTROLLER / PLC               |
|                                                            |
| Deterministic trajectory generation                       |
| Coordinated axis interpolation                            |
| Homing and limit handling                                  |
| Servo command and feedback                                 |
| Machine sequence execution                                 |
| Controller-side program validation                        |
+------------------------------+-----------------------------+
                               |
+------------------------------v-----------------------------+
|                    SERVO DRIVES / MOTORS                    |
|                                                            |
| X axis | Y axis | Z axis | Future A/B/C axes               |
| Encoders / linear scales / drive feedback                  |
+------------------------------+-----------------------------+
                               |
+------------------------------v-----------------------------+
|                MECHANICAL MACHINE & PROCESS                  |
|                                                            |
| Slides, screws, rails, spindle, tooling, polishing unit    |
| Workholding, fixtures, sensors, camera and enclosure       |
+------------------------------------------------------------+

Independent safety chain:
E-stop -> Safety relay / safety PLC -> STO / safe outputs /
guard interlocks / spindle safety functions as engineered.
This chain must not depend on Electron, Node.js or Windows.
```

## 3.2 Control ownership

  Function                                Owner
  --------------------------------------- --------------------------------------------------
  UI and operator workflow                React renderer
  Application state                       React + application services
  Hardware communication                  Electron main process / Node gateway
  Axis trajectory generation              Motion controller
  Servo current/velocity/position loops   Servo drive/controller
  Homing sequence                         Motion controller
  Hardware limit reaction                 Controller and engineered safety system
  Emergency stop                          Independent safety circuit
  Job metadata                            SQLite
  Machine visualization                   Three.js
  Camera image processing                 Vision service
  Process approval                        Qualified process engineer / authorized operator

## 3.3 Communication strategy

Preferred order, subject to the selected controller:

1.  **EtherCAT:** Preferred candidate for synchronized multi-axis servo
    systems when supported by the selected controller and drives.
2.  **Vendor industrial Ethernet API:** Often the most practical option
    when the controller manufacturer provides a documented SDK or
    protocol.
3.  **Modbus TCP:** Suitable for supervisory data, machine status and
    some PLC commands. Do not assume it is suitable for high-rate
    coordinated motion.
4.  **Serial / USB:** Useful for setup, diagnostics or simpler
    controllers. Validate reliability and protocol behavior.
5.  **CAN / CANopen:** Possible for supported devices and architectures;
    assess bandwidth, timing and integration requirements.

Do not assume that a USB cable means a controller exposes a safe or
complete motion API. Obtain the vendor's protocol documentation and
verify supported operations.

### Communication requirements

-   Explicit connection and disconnection states.
-   Heartbeat / watchdog monitoring.
-   Command acknowledgement and correlation IDs.
-   Timeouts and retry policy for non-motion requests.
-   No blind retry of motion commands.
-   Sequence numbers to identify stale or duplicate messages.
-   Controller firmware and capability identification.
-   Typed, versioned protocol messages.
-   Event timestamps and quality indicators.
-   Recovery workflow after communication loss.
-   Clear distinction between requested and confirmed state.

------------------------------------------------------------------------

# 4. Recommended Technology Stack

## 4.1 Desktop application

  -----------------------------------------------------------------------
  Layer                   Technology              Responsibility
  ----------------------- ----------------------- -----------------------
  Desktop shell           Electron.js             Windows desktop
                                                  packaging and lifecycle

  UI                      React.js                Operator interface

  Language                TypeScript preferred    Type-safe application
                                                  and hardware contracts

  Styling                 Tailwind CSS            Consistent responsive
                                                  industrial UI

  State                   Redux Toolkit or        UI/application state
                          Zustand                 

  Forms                   React Hook Form + Zod   Configuration and
                                                  validation

  Charts                  Recharts or ECharts     Trends and production
                                                  charts

  3D                      Three.js / React Three  Machine and toolpath
                          Fiber                   visualization

  Animation               Framer Motion           Restrained UI
                                                  transitions

  Icons                   Lucide React            Consistent iconography

  Database                SQLite                  Local machine and
                                                  production records

  Database library        better-sqlite3 in main  Local persistence
                          process                 

  Logging                 Pino                    Structured logs

  Testing                 Vitest + React Testing  Unit and UI tests
                          Library                 

  End-to-end              Playwright              Desktop workflow tests
                                                  where supported

  Hardware integration    Vendor SDK / documented Controller
                          protocol                communication

  PDF                     PDFKit or HTML print    Reports and job sheets
                          workflow                
  -----------------------------------------------------------------------

Use a supported, pinned dependency set. Verify Electron, Node, native
module and Windows compatibility before upgrading. Do not upgrade all
major dependencies in the middle of controller commissioning.

## 4.2 Process and hardware services

-   **Motion controller:** Industrial CNC/motion controller or PLC with
    coordinated motion features.
-   **Servo motors:** Closed-loop servo system selected through
    mechanical and dynamic sizing.
-   **Feedback:** Motor encoder and, where required, direct linear
    encoder/scale.
-   **Vision:** Industrial camera with appropriate lens, lighting and
    calibration target.
-   **Sensors:** Home/reference, hard limit, door, spindle, temperature,
    vibration and process-specific sensors.
-   **Safety:** Safety relay or safety PLC, E-stop, guard switches, STO
    and engineered safe outputs.

## 4.3 Optional services

-   Local update service or signed offline installer.
-   Encrypted backup export.
-   Optional remote support through a secure, explicitly enabled
    channel.
-   Optional central reporting service.
-   Optional second camera/inspection station.
-   Optional machine telemetry export.

The machine must remain safe and usable when the internet is
unavailable.

------------------------------------------------------------------------

# 5. Hardware Engineering Requirements

## 5.1 X/Y/Z axis assembly

Each axis should be specified independently.

Record: - Axis name and physical direction. - Travel range in
millimetres. - Mechanical transmission type. - Screw lead or belt pitch
where applicable. - Motor and drive model. - Encoder type and
resolution. - Direct linear scale availability. - Maximum engineered
velocity and acceleration. - Soft travel limits. - Hardware limit input
mapping. - Homing sensor type and direction. - Backlash and compensation
strategy. - Permitted following error. - Position tolerance and
repeatability requirement. - Load and thermal conditions.

### Axis configuration model

``` ts
type AxisId = "X" | "Y" | "Z" | "A" | "B" | "C";

interface AxisConfiguration {
  id: AxisId;
  enabled: boolean;
  unit: "mm" | "deg";
  travelMin: number;
  travelMax: number;
  maxVelocity: number;
  maxAcceleration: number;
  maxJerk?: number;
  homeDirection: "positive" | "negative";
  homeOffset: number;
  softLimitEnabled: boolean;
  followingErrorLimit: number;
  feedbackSource: "motorEncoder" | "linearEncoder";
  calibrationVersion: string;
}
```

The values above are configuration data, not universal machine settings.
Production limits must be commissioned and protected against
unauthorized modification.

## 5.2 Motor and drive selection

Do not select motors by encoder counts alone.

The engineering team must calculate: - Moving mass and payload. -
Required linear force. - Friction and process load. - Screw/belt
transmission ratio. - Required velocity and acceleration. - Inertia
reflected to the motor. - Torque-speed curve. - Peak and continuous
torque. - Duty cycle and thermal loading. - Regenerative energy and
braking needs. - Drive and power-supply compatibility. - Encoder and
feedback compatibility.

A qualified motion-control engineer must approve the sizing.

## 5.3 Encoder and measurement architecture

Understand the difference between: - **Resolution:** Smallest reported
increment. - **Accuracy:** Difference between measured and true
position. - **Repeatability:** Ability to return to the same position
under defined conditions. - **Backlash:** Lost movement when direction
reverses. - **Following error:** Difference between commanded and
measured position. - **Measurement uncertainty:** Uncertainty of the
measurement method itself.

A high-count motor encoder does not automatically guarantee high
tool-tip accuracy. Mechanical compliance, screw error, backlash, thermal
expansion, mounting and tool/workpiece deflection matter.

For demanding accuracy, evaluate direct linear scales and a traceable
calibration method.

## 5.4 Homing and limit systems

Each axis should support: - Reference sensor detection. - Controlled
homing direction and speed, configured by the controller. -
Reference/index handling where applicable. - Home offset. - Soft-limit
activation after successful homing. - Independent hard-limit inputs
where engineered. - Fault reporting if the reference sensor is not
found. - Prevention of automatic production motion when position
reference is invalid.

Never assume an axis is homed merely because its displayed position is
zero.

## 5.5 Spindle and polishing hardware

Integrate only after spindle and process engineering defines: - Spindle
model and drive. - Permitted speed range. - Speed feedback. - Run/stop
and direction support. - Temperature and vibration monitoring. - Tool
presence / tool identification where needed. - Guarding and enclosure. -
Overspeed, overload and braking response. - Polishing force/pressure
measurement if the process requires it.

The desktop UI should display requested spindle speed separately from
measured speed.

------------------------------------------------------------------------

# 6. Application Modules

## 6.1 Machine Dashboard

Display: - Machine connection state. - Controller state and firmware. -
Machine mode: offline, setup, ready, running, hold, fault, safety
stop. - X/Y/Z and enabled rotary positions. - Commanded versus actual
position. - Axis homed status. - Servo enable status. - Spindle
requested and measured speed. - Temperature and vibration where
instrumented. - Active job and progress. - Current operation. - Active
alarms and warnings. - Safety status reported by the controller/safety
interface.

Do not use colour as the only indication of machine status. Use text,
icons and accessible contrast.

## 6.2 Manual Axis Control

Features: - Select axis. - Jog positive/negative. - Configurable jog
increment. - Continuous jog only while a supported hold-to-run
interaction is active. - Jog speed selection limited by controller
configuration. - Home axis. - Set work coordinate offset with
authorization. - Display machine coordinates and work coordinates
separately. - Show limit, homed, servo and fault state. - Disable motion
controls when disconnected, unhomed where required, interlocked or in an
incompatible mode.

Manual controls must send bounded commands to the controller. The
controller remains responsible for motion limits and safe stopping.

## 6.3 Diamond Design and Geometry

Create a geometry model independent of the machine motion program.

Store: - Diamond/job identifier. - Shape/family. - Nominal dimensions. -
Table and depth measurements where relevant. -
Girdle/culet/crown/pavilion geometry as applicable. - Facet
identifiers. - Facet angles and orientation. - Measurement source and
confidence. - Geometry revision. - Approval state. - Linked
camera/inspection images.

Support extensible geometry definitions. Do not hard-code one cut style
into the database or toolpath engine.

### Geometry workflow

1.  Create or import a diamond record.
2.  Select a supported geometry template.
3.  Enter or measure dimensions.
4.  Validate units and allowable ranges.
5.  Preview a 3D geometry.
6.  Review facets and process metadata.
7.  Save a versioned geometry revision.
8.  Require authorized approval before it can be used to generate a
    production program.

Geometry preview is not proof that the generated toolpath is safe.

## 6.4 Automatic Cutting Workflow

The application should support a controlled workflow:

1.  Select a job.
2.  Verify the correct workpiece and fixture.
3.  Verify machine configuration and calibration status.
4.  Verify tooling and spindle status.
5.  Confirm required sensors and safety conditions.
6.  Load an approved process recipe.
7.  Generate or import a versioned machine program.
8.  Validate axis ranges, controller capabilities and machine limits.
9.  Simulate the program.
10. Require operator review and approval.
11. Transfer the program to the controller.
12. Verify controller acknowledgement and program identity.
13. Execute through controller-managed state transitions.
14. Monitor position, following error, spindle and sensor feedback.
15. Enter hold or fault handling when required.
16. Complete operation only after controller confirmation.
17. Store measurements, events and operator approval.

Do not implement unverified cutting parameters or automatic toolpath
generation as production-ready features. Initially support reviewed
programs and controlled execution.

## 6.5 Automatic Polishing Workflow

Provide: - Polishing operation templates. - Approved recipe version. -
Tool/pad identification where applicable. - Spindle monitoring. -
Pressure/force monitoring if fitted. - Process duration and operation
history. - Sensor thresholds supplied by qualified process
engineering. - Inspection checkpoints. - Pause/hold and controlled
recovery workflow. - Final measurement and quality record.

Never infer a safe polishing force or speed from a generic software
default.

## 6.6 Program and Recipe Management

Each program/recipe should include: - Unique ID and revision. - Machine
model and controller compatibility. - Supported axis set. - Geometry
revision. - Tool and fixture references. - Approved parameter set. -
Unit system. - Required calibration version. - Author and approver. -
Creation and approval timestamps. - Validation results. - Program
checksum/hash. - Change history.

Approved programs must be immutable. Editing should create a new
revision and require revalidation.

## 6.7 3D Machine Visualization

Use Three.js / React Three Fiber for: - Machine frame and axis
assemblies. - Axis position visualization. - Workpiece and fixture. -
Spindle/tool representation. - Geometry preview. - Toolpath preview. -
Collision-envelope visualization where a validated machine model exists.

The 3D model is a visualization and planning aid. It must not be treated
as a safety-rated collision prevention system.

Show when the model is approximate, stale or not synchronized with
controller data.

## 6.8 Camera and Machine Vision

Potential capabilities: - Workpiece detection. - Diamond orientation
estimation. - Fixture alignment. - Edge/facet inspection. - Before/after
image capture. - Optical dimension measurement. - Inspection record
association with a job.

Required components: - Industrial camera. - Suitable lens and field of
view. - Stable mounting. - Controlled lighting. - Calibration target. -
Lens distortion calibration. - Pixel-to-machine coordinate
calibration. - Camera-to-machine transform. - Repeatability test. -
Confidence score and manual review process.

Vision output must include calibration version and confidence. Never
send a camera-derived coordinate directly to production motion without
bounds checking and an approved workflow.

## 6.9 Calibration Module

Calibration records should include: - Axis. - Calibration method. -
Reference instrument. - Instrument serial number and certificate where
applicable. - Environmental conditions. - Measurement points. - Measured
errors. - Compensation table/version. - Technician. - Approval. - Date
and due date. - Before/after results.

Calibration must be versioned. A program should record which calibration
version was active when it ran.

## 6.10 Alarm and Event Center

Alarm categories: - Communication. - Controller. - Servo/drive. - Axis
following error. - Homing/reference. - Soft/hard limit. - Spindle. -
Sensor. - Vision. - Process. - Database/storage. - Safety system status.

Each alarm should have: - Unique code. - Severity. - Source. -
Timestamp. - Description. - Machine state at occurrence. - Recommended
operator action from approved documentation. - Acknowledgement status. -
Reset eligibility. - Resolution record.

Do not let the application clear a safety fault merely by hiding an
alarm. Reset must follow the engineered machine procedure.

------------------------------------------------------------------------

# 7. Motion-Control Software Contract

## 7.1 Hardware abstraction

Create a provider interface so the application is not tied to a single
controller vendor.

``` ts
interface MotionController {
  connect(config: ControllerConfig): Promise<ConnectionResult>;
  disconnect(): Promise<void>;

  getCapabilities(): Promise<ControllerCapabilities>;
  getMachineStatus(): Promise<MachineStatus>;
  getAxisStatus(axis: AxisId): Promise<AxisStatus>;

  homeAxis(axis: AxisId): Promise<CommandResult>;
  homeAll(): Promise<CommandResult>;

  jog(request: JogRequest): Promise<CommandResult>;
  stopAxis(axis: AxisId): Promise<CommandResult>;
  controlledStop(): Promise<CommandResult>;

  loadProgram(program: ValidatedProgram): Promise<CommandResult>;
  validateProgram(program: ValidatedProgram): Promise<ValidationResult>;
  startProgram(programId: string): Promise<CommandResult>;
  holdProgram(): Promise<CommandResult>;
  resumeProgram(): Promise<CommandResult>;
  abortProgram(): Promise<CommandResult>;

  subscribe(listener: (event: ControllerEvent) => void): () => void;
}
```

This is an application contract, not a claim that every controller
exposes these exact operations. Each adapter must map to the documented
vendor API and reject unsupported capabilities.

## 7.2 Controller adapter structure

``` text
src/
  main/
    hardware/
      contracts/
        MotionController.ts
        ControllerEvents.ts
        MachineStatus.ts
      adapters/
        MockMotionController.ts
        VendorControllerAdapter.ts
        ModbusPlcAdapter.ts
        SerialControllerAdapter.ts
      services/
        HardwareGateway.ts
        ConnectionManager.ts
        AlarmManager.ts
        MachineStateManager.ts
      validation/
        MotionRequestValidator.ts
        ProgramValidator.ts
```

Use a mock adapter for UI development and automated tests. A mock must
be visually and technically identified as simulation mode and must never
be mistaken for a connected physical machine.

## 7.3 State machine

Define explicit machine states:

``` text
OFFLINE
  -> CONNECTING
  -> CONNECTED_NOT_REFERENCED
  -> REFERENCING
  -> READY
  -> RUNNING
  -> HOLDING
  -> HELD
  -> STOPPING
  -> READY

Any relevant fault:
  -> FAULT

Safety system trip:
  -> SAFETY_STOP

Communication lost:
  -> COMMUNICATION_LOST
```

Transitions must be controller-confirmed. The UI must not set `READY`
because a button was clicked.

A communication loss during motion must invoke the controller's
configured watchdog/fault response. The UI should show unknown/stale
status until fresh controller data is received.

## 7.4 Position data model

``` ts
interface AxisStatus {
  axis: AxisId;
  unit: "mm" | "deg";

  commandedPosition: number | null;
  actualPosition: number | null;
  followingError: number | null;

  velocity: number | null;
  homed: boolean;
  servoEnabled: boolean;
  positiveLimit: boolean;
  negativeLimit: boolean;

  statusQuality: "valid" | "stale" | "unknown";
  timestamp: string;
}
```

Do not display a stale value as if it were live. Show timestamp and
stale status.

## 7.5 Motion request validation

Before sending a request: - Validate axis is enabled. - Validate machine
is connected. - Validate mode permits the operation. - Validate position
and units. - Validate configured software bounds. - Validate command is
within authorized jog/velocity limits. - Validate required homing
state. - Validate no known blocking fault. - Validate request ID and
expiry. - Confirm controller capability.

The controller must independently enforce its configured limits.
Application-side validation is defense in depth, not the final safety
boundary.

## 7.6 Stop semantics

Define and document: - Controlled stop. - Feed hold / program hold. -
Axis stop. - Program abort. - Emergency stop (physical, independent
safety circuit).

These are not interchangeable. The UI must use precise labels and must
not represent a normal software stop as an emergency stop.

------------------------------------------------------------------------

# 8. Electron Security and Process Design

## 8.1 Process responsibilities

**Renderer** - UI only. - No direct serial, filesystem, database or
unrestricted Node access. - No direct access to controller SDKs.

**Preload** - Expose a small, typed, allowlisted API. - Validate message
shape and allowed channels. - Never expose `ipcRenderer` directly.

**Main** - Own hardware connections. - Own database access. - Own
filesystem operations. - Own logging and app lifecycle. - Validate every
request from renderer.

## 8.2 Recommended Electron settings

-   `contextIsolation: true`.
-   `nodeIntegration: false`.
-   `sandbox: true` where compatible with the selected architecture.
-   Restrictive Content Security Policy.
-   Validate IPC sender/frame.
-   Allowlist IPC channels.
-   No arbitrary shell execution from renderer.
-   No arbitrary file path access from renderer.
-   Signed production builds and controlled update channel.
-   Keep developer tools disabled or access-controlled in production.

If a vendor SDK requires native Node integration, isolate it in the main
process or a dedicated service process. Do not weaken the renderer
security model to make hardware access convenient.

## 8.3 Example preload API

``` ts
contextBridge.exposeInMainWorld("machineApi", {
  getStatus: () => ipcRenderer.invoke("machine:get-status"),
  connect: (config) => ipcRenderer.invoke("machine:connect", config),
  disconnect: () => ipcRenderer.invoke("machine:disconnect"),
  homeAxis: (axis) => ipcRenderer.invoke("machine:home-axis", axis),
  jog: (request) => ipcRenderer.invoke("machine:jog", request),
  stopAxis: (axis) => ipcRenderer.invoke("machine:stop-axis", axis),
  onStatus: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("machine:status", listener);
    return () => ipcRenderer.removeListener("machine:status", listener);
  }
});
```

This is illustrative. Every handler must validate arguments,
authorization, state and controller capabilities. Do not expose
arbitrary command strings.

------------------------------------------------------------------------

# 9. Database Design

Use SQLite for local-first operation. Keep database access in the
Electron main process.

## 9.1 Main tables

### machine_profiles

-   id
-   name
-   machine_model
-   controller_vendor
-   controller_model
-   firmware_version
-   configuration_json
-   created_at
-   updated_at
-   active

### axis_configurations

-   id
-   machine_profile_id
-   axis_name
-   unit
-   enabled
-   travel_min
-   travel_max
-   max_velocity
-   max_acceleration
-   home_direction
-   home_offset
-   following_error_limit
-   feedback_source
-   calibration_version

### controller_connections

-   id
-   machine_profile_id
-   connection_type
-   endpoint
-   protocol_version
-   last_connected_at
-   status

Do not store passwords or private keys in plaintext. Prefer OS-protected
credential storage.

### diamonds

-   id
-   job_id
-   internal_reference
-   shape
-   material_type
-   nominal_dimensions_json
-   notes
-   created_at

### diamond_geometries

-   id
-   diamond_id
-   revision
-   geometry_json
-   measurement_source
-   approval_status
-   approved_by
-   approved_at

### jobs

-   id
-   job_number
-   customer_reference
-   diamond_id
-   machine_profile_id
-   status
-   priority
-   assigned_operator
-   created_at
-   started_at
-   completed_at

### process_recipes

-   id
-   name
-   operation_type
-   revision
-   recipe_json
-   approval_status
-   approved_by
-   approved_at

### machine_programs

-   id
-   job_id
-   recipe_id
-   program_revision
-   program_content
-   program_hash
-   machine_profile_id
-   calibration_version
-   validation_status
-   approved_by
-   approved_at

### execution_runs

-   id
-   job_id
-   program_id
-   controller_program_id
-   status
-   started_at
-   ended_at
-   operator_id
-   result_summary_json

### axis_telemetry

-   id
-   execution_run_id
-   axis_name
-   commanded_position
-   actual_position
-   following_error
-   velocity
-   timestamp

For high-frequency telemetry, use buffered/batched writes and retention
rules. Do not synchronously write every high-rate servo sample through
the UI thread.

### machine_events

-   id
-   event_code
-   severity
-   source
-   message
-   metadata_json
-   timestamp
-   acknowledged_by
-   acknowledged_at

### calibration_records

-   id
-   machine_profile_id
-   axis_name
-   calibration_revision
-   method
-   instrument_reference
-   results_json
-   approved_by
-   performed_at
-   next_due_at

### inspections

-   id
-   job_id
-   execution_run_id
-   inspection_type
-   measurements_json
-   image_path
-   result
-   inspected_by
-   created_at

### users and roles

-   id
-   username
-   password_hash or external identity reference
-   role
-   active
-   created_at

### audit_logs

-   id
-   user_id
-   action
-   entity_type
-   entity_id
-   before_json
-   after_json
-   timestamp

### application_settings

-   key
-   value_json
-   updated_at

## 9.2 Database requirements

-   Use migrations with explicit schema versions.
-   Enable foreign keys.
-   Use transactions for multi-table changes.
-   Use prepared statements.
-   Back up before migrations and upgrades.
-   Use integrity checks.
-   Store images and large files outside SQLite, referenced by stable
    paths.
-   Keep backups separate from the active database.
-   Implement retention and export policies.
-   Do not silently discard records on storage errors.
-   Consider database encryption only after evaluating key management,
    recovery and performance. Encryption without recoverable key
    management can permanently destroy access to production records.

------------------------------------------------------------------------

# 10. UI / UX Structure

## 10.1 Main navigation

``` text
Dashboard
Machine Control
  - Live Status
  - Axis Control
  - Homing
  - Spindle / Tooling
  - Sensors
Diamond Management
  - Diamond Records
  - Geometry Designer
  - Inspection
Production
  - Jobs
  - Recipes
  - Programs
  - Simulation
  - Execution Monitor
Calibration
  - Axis Calibration
  - Camera Calibration
  - Measurement History
Reports
  - Production
  - Quality
  - Machine Utilization
  - Alarm History
Settings
  - Machine Profiles
  - Controller
  - Axis Configuration
  - Users and Roles
  - Backup and Restore
  - Diagnostics
```

## 10.2 Dashboard layout

Recommended panels: - Large machine state indicator. - X/Y/Z live
position cards. - Axis homing and servo status. - Spindle state. -
Current job and operation. - Alarm panel. - Recent events. - Production
progress. - Sensor health. - Controller connection details.

Avoid decorative motion that distracts the operator. Industrial UI
should prioritize legibility, predictable behavior and clear state.

## 10.3 Axis control screen

Each axis card should show: - Axis name. - Machine coordinate. - Work
coordinate. - Actual position. - Commanded position. - Following
error. - Homed status. - Servo state. - Limit state. - Jog increment. -
Jog speed selection. - Positive/negative jog controls. - Home and stop
controls.

Require a deliberate setup mode and appropriate authorization for manual
movement.

## 10.4 Operator experience

-   Large controls suitable for touch screens.
-   Clear confirmation for consequential actions.
-   No ambiguous labels.
-   Consistent units.
-   Clear warning and fault language.
-   Stale data indication.
-   Role-based controls.
-   Keyboard shortcuts disabled for dangerous operations unless
    deliberately designed and tested.
-   Accessibility and high-contrast modes.
-   Language/localization support for future operators.

------------------------------------------------------------------------

# 11. Security, Roles and Audit

## 11.1 Suggested roles

  Role               Permissions
  ------------------ -------------------------------------------------
  Viewer             Read-only dashboard and reports
  Operator           Run approved jobs and normal operator workflows
  Setup technician   Homing, setup and approved manual controls
  Maintenance        Diagnostics and maintenance workflows
  Process engineer   Geometry, recipe and program authoring
  Approver           Approve validated revisions
  Administrator      Users, machine profiles and system settings

Separate the ability to edit a recipe from the ability to approve and
execute it.

## 11.2 Audit requirements

Record: - Login/logout. - Machine connection/disconnection. - Mode
changes. - Homing. - Manual motion requests. - Program
load/start/hold/resume/abort. - Recipe and geometry revisions. -
Calibration changes. - Alarm acknowledgement. - Safety-system status
changes reported to the application. - User and permission changes. -
Backup/restore. - Software update.

Audit records should be append-only from normal UI workflows. Restrict
database/file access and protect backups.

------------------------------------------------------------------------

# 12. Safety and Risk Management

This is a critical section. The software is not a safety-rated
controller.

## 12.1 Independent safety hardware

A qualified machine safety engineer must design and validate the safety
system. It may include: - Physical emergency-stop devices. - Safety
relay or safety PLC. - Guard/door interlocks. - Safe torque off (STO)
for drives. - Spindle safe-stop functions as applicable. - Overtravel
protection. - Protective enclosure. - Electrical isolation and lockout
provisions. - Safety-rated reset and restart prevention. -
Risk-appropriate safety performance level.

The required safety architecture and performance level must come from
the machine risk assessment, not from a software preference.

## 12.2 Software safety behavior

The application must: - Display safety status received from the
safety/control system. - Never bypass interlocks. - Never automatically
reset a safety trip. - Never automatically restart motion after an
application crash. - Require fresh controller state after reconnect. -
Treat unknown safety status as not cleared. - Block production start if
required conditions are unknown or invalid. - Distinguish hold,
controlled stop, abort and emergency stop. - Preserve fault history. -
Provide a controlled recovery checklist.

The independent safety circuit must remain effective if the PC is off,
Windows crashes, Electron closes, the network is disconnected or the
database is unavailable.

## 12.3 Standards to review with qualified engineers

Applicable standards depend on machine classification, jurisdiction and
design. Review current editions and applicability, including: - IEC
60204-1: Electrical equipment of machines. - ISO 12100: Risk assessment
and risk reduction. - ISO 13849-1: Safety-related parts of control
systems. - IEC 62061: Functional safety of machinery control systems. -
IEC 61800-5-2: Functional safety for adjustable speed electrical power
drive systems. - Relevant laser, guarding, electrical and EMC standards
if those technologies are present.

Do not claim compliance solely because the software includes an E-stop
button or an alarm screen.

------------------------------------------------------------------------

# 13. Reliability and Failure Scenarios

Every scenario below needs a defined expected response and a test.

  -----------------------------------------------------------------------
  Scenario                            Required response
  ----------------------------------- -----------------------------------
  USB/Ethernet disconnected           Controller watchdog handles motion
                                      response; UI marks data stale and
                                      enters communication-lost state

  Electron crashes                    Independent controller/safety
                                      behavior remains active; no
                                      automatic restart from UI

  Windows restarts                    Reconnect into unknown/not-ready
                                      state; require state verification

  Power failure                       Machine hardware follows engineered
                                      power-loss response; job marked
                                      interrupted

  Servo fault                         Controller enters configured fault
                                      response; alarm recorded

  Following error exceeded            Controller handles configured
                                      fault/stop; production cannot
                                      continue blindly

  Limit switch activated              Controller and hardware protection
                                      respond according to design

  Home sensor missing                 Homing fails; production motion
                                      blocked

  E-stop pressed                      Independent safety circuit
                                      responds; UI reports status if
                                      communication remains

  Door opens                          Guard safety function responds
                                      according to risk assessment

  Spindle feedback lost               Controller-defined safe response;
                                      process execution blocked

  Camera unavailable                  Vision-dependent step blocked or
                                      explicitly moved to approved manual
                                      inspection

  Camera calibration expired          Vision coordinate output blocked
                                      until recalibration/approval

  Database unavailable                Do not start a new job if required
                                      audit/recipe data cannot be
                                      verified; preserve safe machine
                                      behavior

  Disk full                           Alert, stop new records/jobs as
                                      policy requires, never silently
                                      lose critical audit data

  Corrupt program file                Hash/validation failure; do not
                                      load

  Wrong machine profile               Controller identity/capability
                                      mismatch blocks program transfer

  Wrong units                         Validation error; no motion command

  Duplicate command                   Idempotency/sequence handling
                                      prevents unintended repeated action

  Stale telemetry                     UI displays stale/unknown; no false
                                      live indication

  Application update during job       Update blocked/deferred; never
                                      interrupt an active machine process

  Backup restore                      Restore into controlled maintenance
                                      mode; validate database and
                                      configuration
  -----------------------------------------------------------------------

## 13.1 Recovery policy

After any unexpected stop: 1. Capture last known controller and
application state. 2. Preserve alarms and telemetry. 3. Identify whether
the controller still has a valid program state. 4. Require operator
inspection of the physical machine and workpiece. 5. Reconcile
controller state with job state. 6. Require explicit authorization for
any recovery operation. 7. Never infer that the machine can safely
continue from the last displayed coordinate alone.

------------------------------------------------------------------------

# 14. Testing and Validation Strategy

## 14.1 Software tests

-   Unit tests for validation, state transitions and calculations.
-   Contract tests for controller adapters.
-   IPC security tests.
-   Database migration tests.
-   UI component tests.
-   End-to-end workflow tests.
-   Backup/restore tests.
-   Upgrade/rollback tests.
-   Long-running soak tests.
-   Fault-injection tests.

## 14.2 Hardware-in-the-loop testing

Use a controller simulator or non-production test rig first.

Test: - Connect/disconnect. - Axis status. - Homing. - Jog commands. -
Limit events. - Servo faults. - Following error. - Communication loss. -
Controller restart. - Program loading and checksum. - Hold/resume/abort
semantics. - Stale and out-of-order messages. - Sensor failure. -
Safety-state reporting.

Do not use a real diamond or production cutting tool during initial
communication and motion tests.

## 14.3 Metrology and motion acceptance

Define measurable acceptance tests for each axis: - Positioning accuracy
across travel. - Bidirectional repeatability. - Backlash. - Straightness
and squareness where relevant. - Thermal drift. - Settling behavior. -
Load-dependent error. - Tool-tip/workpiece relative accuracy. -
Measurement uncertainty.

Use suitable calibrated instruments and a documented procedure. The test
method must match the actual required tolerance.

A sample target table must be completed by engineering before
commissioning:

  Metric                      X     Y     Z   Rotary
  ----------------------- ----- ----- ----- --------
  Travel                    TBD   TBD   TBD      TBD
  Resolution                TBD   TBD   TBD      TBD
  Accuracy                  TBD   TBD   TBD      TBD
  Repeatability             TBD   TBD   TBD      TBD
  Maximum velocity          TBD   TBD   TBD      TBD
  Following-error limit     TBD   TBD   TBD      TBD
  Calibration interval      TBD   TBD   TBD      TBD

Do not fill TBD values with arbitrary assumptions.

## 14.4 Process validation

After motion acceptance: - Validate fixture and workpiece alignment. -
Validate tool and spindle setup. - Validate recipe revision and
traceability. - Run approved test material and controlled trials. -
Inspect output using qualified measurement methods. - Compare expected
and measured geometry. - Record quality, repeatability and process
variation. - Approve production parameters only after
process-engineering sign-off.

------------------------------------------------------------------------

# 15. Development Roadmap

## Phase 0 --- Requirements and engineering discovery

Deliverables: - Machine requirement specification. - Mechanical axis
drawings. - Controller shortlist. - Motor/drive/encoder shortlist. -
Safety risk assessment plan. - Communication protocol decision. -
Accuracy and repeatability targets. - Initial test plan.

**Exit criteria:** Hardware and measurable acceptance requirements are
approved.

## Phase 1 --- Application foundation

Build: - Electron + React + TypeScript. - Secure preload and IPC. -
Navigation and dashboard shell. - SQLite schema and migrations. -
Structured logging. - User roles. - Mock controller adapter. - Machine
state model.

**Exit criteria:** Application can run in clearly marked simulation mode
and pass baseline tests.

## Phase 2 --- Controller communication

Build: - Controller discovery/configuration. - Vendor adapter. -
Connect/disconnect. - Status subscription. - Axis status cards. -
Heartbeat and stale-data handling. - Diagnostics.

**Exit criteria:** Read-only controller integration is stable on the
test rig.

## Phase 3 --- Safe manual motion commissioning

Build: - Homing UI. - Axis jog workflow. - Soft-limit display and
validation. - Position feedback. - Controlled stop. - Fault and
communication-loss handling.

**Exit criteria:** Qualified engineers validate manual movement and
machine safety on a non-production setup.

## Phase 4 --- Calibration and metrology

Build: - Calibration records. - Measurement import. - Axis error
reports. - Calibration versioning. - Camera calibration support. -
Calibration due alerts.

**Exit criteria:** Repeatability and accuracy are measured against
approved machine requirements.

## Phase 5 --- Diamond data and geometry

Build: - Diamond records. - Geometry templates. - 3D geometry preview. -
Facet metadata. - Geometry revision and approval. - Inspection image
attachment.

**Exit criteria:** Geometry records are versioned and validated by
domain experts.

## Phase 6 --- Program simulation and execution framework

Build: - Program format abstraction. - Controller capability
validation. - Axis range checks. - Tool/fixture references. - Program
hashing. - Simulation. - Approval workflow. - Controller program
transfer. - Execution monitoring.

**Exit criteria:** Validated test programs can be executed under
supervised test conditions.

## Phase 7 --- Polishing and vision integration

Build: - Spindle integration. - Process sensor integration. - Vision
capture and calibration. - Alignment workflow. - Inspection
checkpoints. - Quality history.

**Exit criteria:** Vision and process results are repeatable and
accepted by qualified process engineers.

## Phase 8 --- Production readiness

Build: - Alarm and recovery workflows. - Signed installer and update
strategy. - Backup/restore. - Long-run stability monitoring. - Operator
training. - Maintenance documentation. - Production acceptance reports.

**Exit criteria:** Formal safety, process, quality and software
acceptance is signed off.

------------------------------------------------------------------------

# 16. Suggested Project Folder Structure

``` text
diamond-machine-control/
|
|-- electron.vite.config.ts
|-- package.json
|-- tsconfig.json
|-- README.md
|
|-- src/
|   |-- main/
|   |   |-- index.ts
|   |   |-- app/
|   |   |-- ipc/
|   |   |-- hardware/
|   |   |   |-- contracts/
|   |   |   |-- adapters/
|   |   |   |-- services/
|   |   |   |-- validation/
|   |   |-- machine/
|   |   |-- jobs/
|   |   |-- programs/
|   |   |-- calibration/
|   |   |-- vision/
|   |   |-- database/
|   |   |   |-- migrations/
|   |   |   |-- repositories/
|   |   |-- logging/
|   |   |-- backup/
|   |   |-- security/
|   |
|   |-- preload/
|   |   |-- index.ts
|   |   |-- machine-api.ts
|   |
|   |-- renderer/
|       |-- src/
|       |   |-- app/
|       |   |-- components/
|       |   |-- features/
|       |   |   |-- dashboard/
|       |   |   |-- machine-control/
|       |   |   |-- diamond-management/
|       |   |   |-- geometry/
|       |   |   |-- production/
|       |   |   |-- simulation/
|       |   |   |-- calibration/
|       |   |   |-- vision/
|       |   |   |-- alarms/
|       |   |   |-- reports/
|       |   |   |-- settings/
|       |   |-- hooks/
|       |   |-- services/
|       |   |-- store/
|       |   |-- types/
|       |   |-- utils/
|       |   |-- styles/
|
|-- shared/
|   |-- contracts/
|   |-- schemas/
|   |-- constants/
|   |-- types/
|
|-- tests/
|   |-- unit/
|   |-- integration/
|   |-- hardware-in-loop/
|   |-- e2e/
|
|-- docs/
|   |-- architecture/
|   |-- hardware/
|   |-- protocols/
|   |-- safety/
|   |-- calibration/
|   |-- commissioning/
|   |-- operations/
|
|-- scripts/
|-- build/
```

------------------------------------------------------------------------

# 17. API and Event Design

Use versioned, typed IPC and hardware events.

## 17.1 Application command example

``` ts
interface JogRequest {
  requestId: string;
  axis: AxisId;
  direction: -1 | 1;
  mode: "incremental" | "continuous";
  distance?: number;
  speedProfileId: string;
  issuedAt: string;
}
```

A production implementation must also define hold-to-run behavior,
command expiry, operator authorization, controller-side limits and stop
semantics. Do not treat this illustrative type as a complete safety
design.

## 17.2 Controller events

``` ts
type ControllerEvent =
  | { type: "connection.changed"; connected: boolean; timestamp: string }
  | { type: "machine.status"; status: MachineStatus; timestamp: string }
  | { type: "axis.status"; axis: AxisStatus; timestamp: string }
  | { type: "alarm.raised"; alarm: MachineAlarm; timestamp: string }
  | { type: "program.progress"; programId: string; progress: number; timestamp: string }
  | { type: "program.completed"; programId: string; result: string; timestamp: string };
```

Validate every event and reject malformed or unsupported protocol
versions.

## 17.3 Data frequency

Do not send every raw servo sample to React.

-   Use controller-defined update rates.
-   Keep high-frequency loops inside controller/drive.
-   Use an appropriate telemetry acquisition layer.
-   Aggregate or throttle UI updates.
-   Store high-rate data in batches where required.
-   Preserve fault-triggered snapshots at higher detail.
-   Show data timestamps and quality.

------------------------------------------------------------------------

# 18. Backup, Updates and Deployment

## 18.1 Local-first operation

The application should work offline: - No internet requirement for
machine motion. - Local database. - Local job/program files. - Local
machine profiles. - Local logs. - Optional encrypted export/backup. - No
mandatory cloud dependency.

## 18.2 Backup strategy

-   Automatic scheduled backup when machine state permits.
-   Manual backup.
-   Database integrity check.
-   Configuration export.
-   Program and recipe export.
-   Calibration export.
-   Optional encrypted archive.
-   Restore preview and validation.
-   Backup retention policy.
-   Recovery test documented and repeated.

## 18.3 Update strategy

-   Signed and versioned application packages.
-   Verify installer/update integrity.
-   Do not update during an active production operation.
-   Require machine in an approved idle/maintenance state.
-   Back up database and configuration first.
-   Run migrations transactionally.
-   Provide rollback/recovery plan.
-   Keep controller firmware updates separate from desktop updates.
-   Log update outcome.

## 18.4 Deployment

Initial target: - Windows 10/11 industrial PC, subject to vendor and
lifecycle support. - Electron packaged desktop application. - Local
SQLite database. - Controller connected through the approved
interface. - Dedicated industrial network where applicable. - UPS and
power conditioning as machine engineering requires.

Do not assume a consumer PC, USB hub or unmanaged network is suitable
for a production motion-control installation.

------------------------------------------------------------------------

# 19. Future Expansion

Design the architecture to support these without major rewrites.

## 19.1 Additional axes

-   A/B/C rotary axes.
-   Multi-head or multi-station machines.
-   Tool changer.
-   Additional linear slides.
-   Independent spindle or polishing heads.

Use a capability-driven axis registry rather than hard-coding exactly
three axes.

## 19.2 Advanced vision

-   Multiple cameras.
-   3D optical measurement.
-   Automated defect classification.
-   Orientation and facet recognition.
-   Measurement trend analysis.
-   Confidence-aware operator approval.

AI predictions must not directly control production motion without
validated bounds, independent checks and an approved process.

## 19.3 Analytics

-   Cycle-time analysis.
-   Machine utilization.
-   Tool life.
-   Calibration drift.
-   Process variation.
-   Quality yield.
-   Maintenance prediction.
-   Production planning.

## 19.4 Multi-machine support

-   Multiple machine profiles.
-   Machine-specific controller adapters.
-   Central read-only production reporting.
-   Shared job library with controlled synchronization.
-   Role and audit management.
-   Per-machine calibration and recipe versions.

## 19.5 Remote support

If introduced: - Disabled by default. - Explicit operator/admin
consent. - Strong authentication. - Encrypted transport. - Auditable
sessions. - No unrestricted remote motion commands. - Separate
maintenance authorization. - Network segmentation. - No reliance on
cloud connectivity for safety.

------------------------------------------------------------------------

# 20. Definition of Done

The project is not production-ready merely because the dashboard works
or an axis moves.

Production acceptance requires all of the following:

-   [ ] Hardware and software requirements approved.
-   [ ] Motion controller and servo compatibility verified.
-   [ ] Axis sizing approved.
-   [ ] Controller adapter passes contract tests.
-   [ ] Homing and limits validated.
-   [ ] Accuracy and repeatability measured.
-   [ ] Safety risk assessment completed.
-   [ ] Independent safety functions validated.
-   [ ] Communication-loss behavior tested.
-   [ ] Power-loss and restart behavior tested.
-   [ ] Program validation and revision control implemented.
-   [ ] Geometry and recipe approval process implemented.
-   [ ] Calibration traceability implemented.
-   [ ] Vision calibration validated if used.
-   [ ] Cutting and polishing process validated by domain experts.
-   [ ] Backup and restore tested.
-   [ ] Security and role permissions tested.
-   [ ] Operator and maintenance documentation completed.
-   [ ] Production acceptance signed by responsible engineers.

------------------------------------------------------------------------

# 21. Immediate Next Actions

Before writing production motion code, complete these actions in order:

1.  Identify whether this is a new machine or an existing machine
    retrofit.
2.  Collect mechanical drawings and axis specifications.
3.  Identify available motors, drives, encoders and controller.
4.  Obtain controller API/protocol documentation.
5.  Define the required accuracy and repeatability numerically for X, Y
    and Z.
6.  Define future rotary-axis requirements.
7.  Have a qualified engineer assess the safety architecture.
8.  Build the Electron application shell and mock controller.
9.  Connect read-only to the real controller.
10. Commission manual movement on a safe test rig.
11. Validate metrology and calibration.
12. Only then implement approved production program execution.

## Hardware discovery worksheet

Complete this worksheet before final hardware selection.

  Question                                     Answer
  -------------------------------------------- --------
  New machine or existing machine?             TBD
  Machine manufacturer/model                   TBD
  Controller manufacturer/model                TBD
  Controller communication protocol            TBD
  X motor/drive                                TBD
  Y motor/drive                                TBD
  Z motor/drive                                TBD
  Encoder/linear scale                         TBD
  X/Y/Z travel                                 TBD
  Required accuracy                            TBD
  Required repeatability                       TBD
  Rotary axis required?                        TBD
  Spindle manufacturer/model                   TBD
  Camera/vision hardware                       TBD
  Available sensors                            TBD
  Safety PLC/relay and STO                     TBD
  Windows industrial PC specification          TBD
  Diamond cut types                            TBD
  Cutting and polishing process requirements   TBD

------------------------------------------------------------------------

# 22. Final Engineering Recommendation

Build the system in this order:

**First:** Electron application foundation + secure hardware
abstraction + simulated controller.

**Second:** Real controller read-only integration + live axis
monitoring.

**Third:** Homing, manual movement, limits, feedback and commissioning.

**Fourth:** Calibration, geometry, 3D visualization and inspection.

**Fifth:** Validated program simulation and supervised execution.

**Sixth:** Automatic cutting/polishing process integration and
production acceptance.

The most important long-term design decision is to keep the application
independent of the controller vendor. A well-defined `MotionController`
interface, machine capability model, versioned recipes and independent
safety architecture will make it possible to change hardware, add axes
and introduce new machine models without rebuilding the entire product.

**Final principle:** Electron is the operator's control and monitoring
platform. The industrial controller is the motion authority. The
independent safety system is the safety authority. Metrology and process
validation determine whether the machine actually meets its precision
and quality requirements.
