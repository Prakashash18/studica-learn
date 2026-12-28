# ROS 2 on the Studica Robot: Step by Step

A slow, swipeable, mobile-friendly mini course for ITE students with no ROS background.

## 📖 The course
**https://prakashash18.github.io/studica-learn/**

It starts at the command line, then covers the ROS idea, the workspace, packages, the Studica driver and topic tools, and ends with coding a sonar that stops a motor.

- 56 tiny steps, each followed by a quick check
- Swipe left/right (or use the buttons / arrow keys)
- Interactive cause-and-effect demos
- Progress is saved on the device

## 🧪 The terminal simulator
**https://prakashash18.github.io/studica-learn/simulator.html**

This is a pretend VMX where students type the real commands and get realistic output and errors:

- Shell commands: `pwd` `ls` `cd` `tree` `cat` `mkdir` `rm` `nano`, plus Tab completion and history
- `ros2 pkg create`, `colcon build` (incl. `--packages-select`, `--symlink-install`), `source`
- `ros2 launch studica_control studica_launch.py params_file:=…`: reads the student's YAML, including indentation mistakes
- `ros2 topic list / echo / pub`, `ros2 run`, a ✋ slider to move a hand in front of the sonar, and a spinning motor
- Several terminal tabs, plus Ctrl+C to stop a running command
- 7 guided missions that check each step, with hints and a "show command" option
- Common mistakes are taught on the spot: building inside `src/`, forgetting to `source`, `~` after `:=`, a missing `super().__init__`, and the motor that keeps spinning after Ctrl+C

## 🗺️ Route navigation simulator
**https://prakashash18.github.io/studica-learn/route-sim/**

Students create a ROS 2 package, write small Python nodes and watch a simulated robot drive a route around a WorldSkills-style hospital court in 3D. Their Python really runs, in the browser, so any working program is accepted and mistakes give real error messages.

| Lesson | They make | New idea |
|---|---|---|
| 1. Make a package | `route_nav` | package, build, source, run |
| 2. Make the robot move | `drive.py` | publish on `/cmd_vel` |
| 3. Stop at the right place | `stop_at.py` | subscribe to `/pose`, `setup.py` |
| 4. Drive to any point | `go_to_goal.py` | a node that waits for `/goal` |
| 5. Follow a route | `route_planner.py` | two nodes working together |
| 6. Plan your own route | their own `ROUTE` | challenge: deliver medicine in the hospital court |

- Only a few commands: `cd`, `ls`, `nano`, `ros2 pkg create`, `colcon build`, `source`, `ros2 run`, `ros2 topic`, `ros2 node`
- Starter code has `____` blanks to fill. Every step has a hint, and command and code steps also have a "Show me" button
- A class can start at any lesson: the files from earlier lessons are added automatically
- Differences from the real robot: the simulated robot already has `/cmd_vel` and `/pose`, which the Studica driver does not provide by itself. `time.sleep()`, launch files and custom messages are not supported

**The court.** Sizes come from Studica's published test projects: a 4 m x 2 m court, 19 mm panels, spaces of 600 mm or more, a 650 mm cleaning pad, a 650 mm dispensary shelf and black tape ([WorldSkills Asia 2022](https://www.studica.co/Images/uploaded/WSA2022_TP23_EN.pdf)), and 400 mm walls ([2023](https://studica.co/images/uploaded/WSA2023_TP23_pre_en.pdf)). The room positions are our own simpler layout. Edit `MAPS` in `route-sim/js/world.js` to change them.

There are three views: 3D, a flat map, and the robot's camera. Without WebGL the page uses the flat map. The 3D view reuses the Sensor Lab's three.js files.

Files: `route-sim/js/` (`lessons.js` holds the steps and starter code, `rclpy_shim.py` is the stand-in for `rclpy`), `route-sim/vendor/` (MicroPython for WebAssembly, MIT). It needs to be served over http.

## 🧭 Wires to navigation
**https://prakashash18.github.io/studica-learn/build/**

One complete build in six chapters, with a tick-box per step, the expected output, and a "Not what you see?" fix list:

1. Wire the Titan and motors (3D, one wire at a time)
2. Wire the ultrasonic sensor (3D)
3. Driver `params.yaml`, launch, test each part alone
4. Create the `my_nav` package and run a first node
5. Move the settings into your own `nav.yaml`
6. Preview the navigation in 3D, then bench test, then floor test

The result is a node with four states (DRIVE → TURN → DRIVE2 → DONE) that drives to a wall, stops, turns 90° and drives to the next wall. Assumes three omni wheels, one front ultrasonic on FlexDIO 8/9, and the driver in `~/studica_ws`.

## 🧩 Mini tutorials
**https://prakashash18.github.io/studica-learn/tutorials.html**

Ten short, scaffolded tutorials for the real robot, one device at a time. Each is about five steps and mixes terminal commands, fill-the-gap Python, predict-then-try questions, fix-the-bug and a small challenge with a hidden hint.

- **Level 1, one motor:** spin a wheel from the terminal, from Python, for a set time, for a set distance (encoder)
- **Level 2, one sensor:** ultrasonic, IMU heading, push button
- **Level 3, sensor + motor:** hand near → wheel stops, turn exactly 90°, drive and stop before a wall

Topic names are filled in from "My robot's names" on the page. Level 3 assumes three omni wheels. The programs are plain `python3 file.py` scripts, not ROS packages.

## 📦 Simple navigation package
**https://prakashash18.github.io/studica-learn/simple-nav/**

11 steps to create a ROS 2 package that drives to a wall, stops, turns and drives again. Each project keeps its own `config/driver.yaml` (hardware, passed to the driver with `params_file:=`) and `config/wander.yaml` (tuning, passed to the node with `--params-file`). A "Your robot" form updates every file and command to match the student's labels, ports and settings; Copy buttons and step checkboxes are saved on the device.

## 📡 VMX Wi-Fi modes
**https://prakashash18.github.io/studica-learn/wifi-modes/**

Access point (AP) mode against infrastructure mode (Studica calls it Client mode), for the Ubuntu VMX image: a picture that switches between the two, a comparison table, 10 steps with expected output, a fix list and 5 quick questions. A "Your network names" form fills in the team number, Wi-Fi name and address in every command. The Wi-Fi password typed there is never saved.

The mode switch is done over Ethernet (`172.22.11.2`), so students can't lock themselves out. Defaults, addresses, `toggleNetMode` and `setupHotspot` come from [Studica's networking page](https://learn.studica.com/docs/ws/vmx/networking). The `nmcli` and `iw` commands are standard Ubuntu.

## 📝 Quick quiz
**https://prakashash18.github.io/studica-learn/quiz/**

13 short questions in two sets, each with a 3D model students can turn:

- **Sensor basics (7):** ultrasonic echo timing and the `inf` reading, quadrature A/B and direction, ticks × `dist_per_tick`, absolute vs quadrature at power-on, IMU yaw, Titan `can_id`
- **Terminal (6):** `ros2 topic list` and `ros2 topic pub` (typed, with hints for common mistakes), `echo`, where to run `colcon build`, `source`, and why the motor keeps spinning after Ctrl+C

Students can take one set or all of them, retry only the ones they missed, and the best score is saved on the device. It reuses the Sensor Lab's three.js files, so it also needs to be served over http.

## 🔬 The Sensor Lab
**https://prakashash18.github.io/studica-learn/sensors/**

One interactive 3D simulator for every component of the Studica ROS 2 driver. Each page has the same four parts:

1. **The real world**: sliders for the things you would change with your hands (obstacle distance, shaft speed, battery voltage…)
2. **The signal**: what is on the wire (echo pulse, quadrature A/B, PWM, voltage curve…)
3. **params.yaml**: the real YAML block, editable, with quick-edit controls. Mistakes (tabs, bad indentation, wrong pin, `enabled: false`) produce the kind of error the driver would give
4. **ros2 topic echo**: the live message, at the real publish rate, with topic names that follow the YAML

| Group | Simulators |
|---|---|
| Distance | Ultrasonic, Sharp IR, Parsec (multi-zone ToF) |
| Vision | Lidar, Depth camera (separate drivers, typical parameters) |
| Motion | Titan motor controller (CAN), Encoder, Absolute (duty-cycle) encoder, Servo, IMU |
| Floor & colour | Cobra line sensor, Colore colour sensor |
| Switches & lights | Digital I/O, Light tower, Battery monitor, Gamepad |

Parameter names and defaults follow `params_template.yaml` in [Studica-Robotics/ROS2](https://github.com/Studica-Robotics/ROS2). The physics is a teaching model: realistic, simplified, not a datasheet.

Files: `sensors/index.html`, `sensors/js/*.js` (ES modules, no build step), `sensors/vendor/` (three.js, MIT). Because it uses ES modules it needs to be served over http (GitHub Pages, or `python3 -m http.server` locally); opening the file directly will not work.

Everything else is plain HTML files (`index.html`, `simulator.html`) with no build step.
