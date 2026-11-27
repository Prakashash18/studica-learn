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

Everything is plain HTML files (`index.html`, `simulator.html`) with no build step.
