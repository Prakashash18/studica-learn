// "Wires to navigation" guide: content + rendering.
import { mountWiring } from './wiring.js';
import { mountNav } from './navsim.js';

const $ = s => document.querySelector(s);
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
let ROBOT = { left: 0, right: 1, back: 2, ldir: 1, rdir: -1, ...store.get('bg_robot', {}) };
let NAV = { speed: .25, turn_speed: .2, stop_distance: .3, turn_angle: 90, ...store.get('bg_nav', {}) };
let DONE = store.get('bg_done', {});
const fx = (v, n = 1) => Number(v).toFixed(n);

/* ------------------------------------------------------------ the files students create */
export const FILES = {
  params: () => `control_server:
  ros__parameters:

    titan:
      enabled: true
      sensors: ["titan0"]
      titan0:
        can_id: 42
        motor_freq: 15600
        m_0:
          encoder_mode: "quadrature"
          dist_per_tick: 0.0006830601
        m_1:
          encoder_mode: "quadrature"
          dist_per_tick: 0.0006830601
        m_2:
          encoder_mode: "quadrature"
          dist_per_tick: 0.0006830601

    ultrasonic:
      enabled: true
      sensors: ["front_sonar"]
      front_sonar:
        ping: 8      # the row TRIG is plugged into
        echo: 9      # the row ECHO is plugged into
        frame_id: "front_sonar_link"

    imu:
      enabled: true
      name: "imu"
      topic: "imu"
      frame_id: "imu_link"
`,
  v1: () => `import rclpy
from rclpy.node import Node
from std_msgs.msg import Float64

LEFT = '/titan0/m_${ROBOT.left}/cmd'      # front-left motor
RIGHT = '/titan0/m_${ROBOT.right}/cmd'     # front-right motor
LEFT_DIR = ${fx(ROBOT.ldir)}               # use -1.0 if this wheel goes the wrong way
RIGHT_DIR = ${fx(ROBOT.rdir)}


class MiniNav(Node):
    def __init__(self):
        super().__init__('mini_nav')
        self.left = self.create_publisher(Float64, LEFT, 10)
        self.right = self.create_publisher(Float64, RIGHT, 10)
        self.ticks = 0
        self.create_timer(0.05, self.tick)      # 20 times a second
        self.get_logger().info('driving forward for 2 seconds')

    def drive(self, power):
        a, b = Float64(), Float64()
        a.data = power * LEFT_DIR
        b.data = power * RIGHT_DIR
        self.left.publish(a)
        self.right.publish(b)

    def tick(self):
        self.ticks += 1
        self.drive(0.2 if self.ticks < 40 else 0.0)   # 40 ticks = 2 s


def main():
    rclpy.init()
    rclpy.spin(MiniNav())
`,
  nav: () => `mini_nav:                  # must match the node name in the code
  ros__parameters:
    left_motor: ${ROBOT.left}          # Titan port of the front-left wheel
    right_motor: ${ROBOT.right}         # Titan port of the front-right wheel
    back_motor: ${ROBOT.back}          # Titan port of the back wheel
    left_dir: ${fx(ROBOT.ldir)}          # 1.0 or -1.0
    right_dir: ${fx(ROBOT.rdir)}
    speed: ${fx(NAV.speed, 2)}            # forward power, 0.0 to 1.0
    turn_speed: ${fx(NAV.turn_speed, 2)}       # turning power
    stop_distance: ${fx(NAV.stop_distance, 2)}    # metres from the wall
    turn_angle: ${fx(NAV.turn_angle, 1)}       # degrees
`,
  node: () => `import math
import rclpy
from rclpy.node import Node
from rclpy.qos import qos_profile_sensor_data as QOS
from std_msgs.msg import Float64
from sensor_msgs.msg import Range, Imu


class MiniNav(Node):
    def __init__(self):
        super().__init__('mini_nav')
        # 1. settings: the values here are only defaults, nav.yaml replaces them
        self.declare_parameter('left_motor', 0)
        self.declare_parameter('right_motor', 1)
        self.declare_parameter('back_motor', 2)
        self.declare_parameter('left_dir', 1.0)
        self.declare_parameter('right_dir', -1.0)
        self.declare_parameter('speed', 0.25)
        self.declare_parameter('turn_speed', 0.20)
        self.declare_parameter('stop_distance', 0.30)
        self.declare_parameter('turn_angle', 90.0)
        get = lambda name: self.get_parameter(name).value
        self.left_dir, self.right_dir = get('left_dir'), get('right_dir')
        self.speed, self.turn_speed = get('speed'), get('turn_speed')
        self.stop_distance, self.turn_angle = get('stop_distance'), get('turn_angle')

        # 2. motors (publish) and sensors (subscribe)
        motor = lambda n: self.create_publisher(Float64, f'/titan0/m_{n}/cmd', 10)
        self.left, self.right, self.back = motor(get('left_motor')), motor(get('right_motor')), motor(get('back_motor'))
        self.create_subscription(Range, '/front_sonar/range', self.on_range, QOS)
        self.create_subscription(Imu, '/imu', self.on_imu, QOS)

        # 3. what the robot knows, and what it is doing
        self.dist = None          # metres to the wall (None = no reading yet)
        self.yaw = None           # heading in degrees
        self.turn_start = None
        self.state = 'DRIVE'      # DRIVE -> TURN -> DRIVE2 -> DONE
        self.create_timer(0.05, self.tick)
        self.get_logger().info('state: DRIVE')

    # ---------- sense ----------
    def on_range(self, m):
        self.dist = m.range

    def on_imu(self, m):
        q = m.orientation
        self.yaw = math.degrees(math.atan2(
            2 * (q.w * q.z + q.x * q.y),
            1 - 2 * (q.y * q.y + q.z * q.z)))

    # ---------- act ----------
    def send(self, left, right, back):
        for pub, value in ((self.left, left), (self.right, right), (self.back, back)):
            msg = Float64()
            msg.data = float(value)
            pub.publish(msg)

    def forward(self, power):
        self.send(power * self.left_dir, power * self.right_dir, 0.0)

    def rotate(self, power):
        self.send(power, power, power)      # same value on all three = spin on the spot

    def stop(self):
        self.send(0.0, 0.0, 0.0)

    def go_to(self, state):
        self.state = state
        self.get_logger().info(f'state: {state}')

    # ---------- decide (runs 20 times a second) ----------
    def tick(self):
        if self.dist is None or self.yaw is None:
            self.stop()                     # wait for both sensors
            return

        if self.state in ('DRIVE', 'DRIVE2'):
            if self.dist > self.stop_distance:
                self.forward(self.speed)
            else:
                self.stop()
                self.get_logger().info(f'wall at {self.dist:.2f} m')
                self.turn_start = self.yaw
                self.go_to('TURN' if self.state == 'DRIVE' else 'DONE')

        elif self.state == 'TURN':
            d = self.yaw - self.turn_start
            turned = abs((d + 180) % 360 - 180)     # copes with the -180/180 jump
            if turned < self.turn_angle:
                self.rotate(self.turn_speed)
            else:
                self.stop()
                self.go_to('DRIVE2')

        else:                               # DONE
            self.stop()


def main():
    rclpy.init()
    rclpy.spin(MiniNav())
`,
};
const STOP_ALL = `for i in 0 1 2; do ros2 topic pub --once /titan0/m_$i/cmd std_msgs/msg/Float64 "{data: 0.0}"; done`;

/* ------------------------------------------------------------ chapters */
const CH = [
{ t: 'The plan', icon: '🗺️', intro: `You will build one small thing from the wires up: a robot that <b>drives to a wall, stops, turns 90°, drives to the next wall and stops</b>. Six chapters. Finish and tick each step before moving on.`, steps: [
  { h: 'What you need', p: `<ul><li>Studica robot with three omni wheels, VMX, Titan, 12 V battery</li><li>One ultrasonic sensor (4 pins) on the <b>front</b> of the robot</li><li>A laptop that can log in to the VMX</li><li>The Studica ROS 2 driver already installed and built on the VMX (<code>~/studica_ws</code>)</li></ul>` },
  { h: 'The six chapters', p: `<ol><li><b>Wire</b> the Titan and motors (3D)</li><li><b>Wire</b> the ultrasonic sensor (3D)</li><li><b>Driver YAML</b>: tell the driver what is plugged in, then test each part</li><li><b>Package</b>: create your own ROS 2 package and run a first node</li><li><b>Your YAML</b>: move your settings into a file</li><li><b>Navigate</b>: preview in 3D, test on the bench, test on the floor</li></ol>` },
  { h: 'Two safety rules', p: `<div class="tip">⚠️ <b>Battery off</b> whenever you change a wire.<br>⚠️ <b>Wheels off the table</b> for every first test of anything that moves.</div>` },
]},
{ t: 'Wire the Titan', icon: '⚙️', view: 'titan', intro: `The Titan is the motor controller. It talks to the VMX over two wires called the <b>CAN bus</b>, and switches battery power to the motors. Follow the wires in the 3D view one at a time.`, steps: [
  { h: 'Check before power', p: `<ul><li>CAN: H to H, L to L</li><li>Each motor's power leads and its encoder plug use the <b>same</b> M number</li><li>No bare wire strands touching each other</li></ul>` },
  { h: 'Switch on', p: `Turn the battery switch on. The Titan and the VMX should both light up. Nothing should get hot or smell. If it does, switch off at once and recheck the battery polarity.` },
], note: `The 3D model is simplified. Match wires by the <b>labels printed on your Titan and VMX</b>, not by the exact position in the picture.` },
{ t: 'Wire the sonar', icon: '📡', view: 'sonar', intro: `The ultrasonic sensor has four pins. Two are power, two are signals. The signal pins go to two <b>neighbouring</b> FlexDIO rows on the VMX: 8 and 9.`, steps: [
  { h: 'Why rows 8 and 9', p: `Trigger and echo must be a pair: <code>8, 9</code> or <code>10, 11</code> on this header. The numbers you plug into are the numbers you will type in the YAML in the next chapter.` },
  { h: 'Check before power', p: `<ul><li>VCC is on a <b>+</b> pin, GND on a <b>−</b> pin. Swapping them can destroy the sensor</li><li>TRIG and ECHO are each on an <b>S</b> pin, on rows 8 and 9</li><li>The sensor faces forward with nothing in front of it</li></ul>` },
  { h: 'Mount it', p: `Fix the sensor at the front of the robot, level, about 5 to 10 cm above the floor. If it points down, it will see the floor as a wall.` },
], note: `Each row has three pins: <b>S</b> (signal), <b>+</b> (power), <b>−</b> (ground). Check the pin order printed on your VMX or in Studica's pinout picture before plugging in. The sensor needs <b>5 V</b>; the VMX output-voltage jumper (inside the case) must be on 5 V.` },
{ t: 'Driver YAML', icon: '📝', intro: `The driver starts <b>nothing</b> by default. <code>params.yaml</code> is where you tell it what is plugged in and where. Then you test each part alone before writing any code.`, steps: [
  { h: 'Log in and open the file', p: `Log in to the VMX (SSH or VNC, as in the course). Then open the driver's settings:`, cmd: `nano ~/studica_ws/src/studica_control/config/params.yaml` },
  { h: 'Put this in the file', p: `Replace what is there with this. Read the three blocks: Titan with three motors, the ultrasonic on <b>8 and 9</b> (your wiring from chapter 2), and the IMU (built in, no wires).`, file: 'params', name: 'params.yaml', after: `Indent with <b>spaces</b>, never tabs. Lines at the same level must line up exactly.` },
  { h: 'Save and close', p: `In nano: <code>Ctrl+O</code>, <code>Enter</code> to save, then <code>Ctrl+X</code> to close.` },
  { h: 'Start the driver', p: `No rebuild is needed after editing only the YAML. Start it and <b>leave this terminal open</b>:`, cmd: `ros2 launch studica_control studica_launch.py`, see: `Lines for titan0, front_sonar and imu, and no red <code>[ERROR]</code> lines.`, fix: `<b>YAML error with a line number:</b> a tab or a mis-indented line. Fix that line.<br><b>No response from the Titan:</b> battery off, CAN wires swapped, or <code>can_id</code> is not the ID set on your Titan (42 is the factory value).<br><b>"package not found":</b> the driver has not been built yet. Follow Studica's install steps first.` },
  { h: 'See the topics', p: `Open a <b>second</b> terminal on the VMX:`, cmd: `ros2 topic list`, see: `<code>/titan0/m_0/cmd</code>, <code>/titan0/m_1/cmd</code>, <code>/titan0/m_2/cmd</code>, <code>/front_sonar/range</code> and <code>/imu</code> among others.`, fix: `<b>Only /rosout and /parameter_events:</b> run <code>echo $RMW_IMPLEMENTATION</code>. It must print <code>rmw_cyclonedds_cpp</code>, the same as the driver uses. If it is empty, the shell setup from Studica's install guide is missing in this terminal.` },
  { h: 'Test the sonar alone', p: `Move your hand towards the sensor and away:`, cmd: `ros2 topic echo /front_sonar/range`, see: `The last line, <code>range:</code>, follows your hand in metres. <code>.inf</code> means "nothing within 4 m". Stop with <code>Ctrl+C</code>.`, fix: `<b>Always .inf:</b> TRIG and ECHO swapped, or the sensor has no 5 V.<br><b>Never changes:</b> check that <code>ping</code> and <code>echo</code> in the YAML match the rows you used.` },
  { h: 'Test each motor alone', p: `<b>Wheels off the table.</b> Spin motor 0, watch which wheel turns, then press <code>Ctrl+C</code> and send 0:`, cmd: `ros2 topic pub /titan0/m_0/cmd std_msgs/msg/Float64 "{data: 0.2}"`, cmd2: `ros2 topic pub --once /titan0/m_0/cmd std_msgs/msg/Float64 "{data: 0.0}"`, see: `Exactly one wheel turns. Repeat with <code>m_1</code> and <code>m_2</code>.` },
  { h: 'Write down your robot', p: `Stand behind the robot, looking the way the sonar looks. Fill in what you found. The rest of this guide uses these numbers.`, robot: true, after: `Directions: with the two front wheels turning, the robot should move <b>forward</b>. You will check and fix the two directions in the next chapter.` },
]},
{ t: 'Your package', icon: '📦', intro: `A <b>package</b> is a folder ROS knows how to build and run. You will create one called <code>my_nav</code>, put one node in it, and run it with <code>ros2 run</code>. Keep the driver running in its terminal.`, steps: [
  { h: 'Go to the source folder', p: `Packages live in the <code>src</code> folder of a workspace:`, cmd: `cd ~/studica_ws/src` },
  { h: 'Create the package', p: `One command makes the folder, the build files and an empty node called <code>mini_nav</code>:`, cmd: `ros2 pkg create --build-type ament_python --node-name mini_nav my_nav --dependencies rclpy std_msgs sensor_msgs`, see: `A list of files being created, ending without errors.` },
  { h: 'Look at what you got', p: `Only three things matter today:`, tree: `my_nav/
├── package.xml          ← name of the package and what it depends on
├── setup.py             ← says: the command "mini_nav" runs my_nav/mini_nav.py
└── my_nav/
    └── mini_nav.py      ← your code goes here` },
  { h: 'Write the first node', p: `Empty the file and open it:`, cmd: `> ~/studica_ws/src/my_nav/my_nav/mini_nav.py && nano ~/studica_ws/src/my_nav/my_nav/mini_nav.py`, after2: `Paste this. It only drives forward for 2 seconds: enough to prove the package works and to check your wheel directions.`, file: 'v1', name: 'mini_nav.py' },
  { h: 'Build', p: `Building copies your package to where ROS can find it. Do this again <b>after every change to the code</b>.`, cmd: `cd ~/studica_ws && colcon build --packages-select my_nav`, see: `<code>Finished &lt;&lt;&lt; my_nav</code> and <code>Summary: 1 package finished</code>.`, fix: `<b>SyntaxError or IndentationError:</b> the paste went wrong. Empty the file and paste again.` },
  { h: 'Load the workspace', p: `Tell this terminal about the new package (needed once per terminal after the first build):`, cmd: `source ~/studica_ws/install/setup.bash` },
  { h: 'Run it, wheels up', p: `<b>Wheels off the table.</b>`, cmd: `ros2 run my_nav mini_nav`, see: `The two front wheels turn for 2 seconds and stop. Press <code>Ctrl+C</code> to end the program.`, fix: `<b>Package 'my_nav' not found:</b> you skipped the <code>source</code> step.<br><b>No executable found:</b> open <code>setup.py</code> and check for the line <code>'mini_nav = my_nav.mini_nav:main'</code>.<br><b>Nothing moves:</b> is the driver still running in the other terminal?` },
  { h: 'Run it on the floor', p: `Put the robot down with 1 m of free space and run the same command. It should roll <b>straight forward</b> about 30 to 40 cm.`, fix: `<b>Goes backward:</b> flip both directions in "Write down your robot" (chapter 3, last step), paste the new code, build, run.<br><b>Spins on the spot:</b> flip only one of the two directions.<br><b>Curves:</b> normal at this stage.` },
]},
{ t: 'Your YAML', icon: '🎛️', intro: `Numbers like speed and stop distance will change many times while you tune. Put them in <b>your own YAML file</b> and you can change them without touching the code or rebuilding.`, steps: [
  { h: 'Create the settings file', cmd: `mkdir -p ~/studica_ws/src/my_nav/config && nano ~/studica_ws/src/my_nav/config/nav.yaml`, after2: `Paste this and save. The first line must be the <b>node name</b>, <code>mini_nav</code>.`, file: 'nav', name: 'nav.yaml' },
  { h: 'Upgrade the node', p: `Empty the code file and open it again:`, cmd: `> ~/studica_ws/src/my_nav/my_nav/mini_nav.py && nano ~/studica_ws/src/my_nav/my_nav/mini_nav.py`, after2: `Paste the full program. Find the three parts marked <b>sense</b>, <b>decide</b> and <b>act</b>. Every <code>declare_parameter</code> line has a matching line in <code>nav.yaml</code>.`, file: 'node', name: 'mini_nav.py' },
  { h: 'Build again', p: `The code changed, so:`, cmd: `cd ~/studica_ws && colcon build --packages-select my_nav`, see: `<code>Finished &lt;&lt;&lt; my_nav</code>` },
  { h: 'Run it with your YAML, wheels up', p: `<b>Wheels off the table.</b> The extra words tell ROS which settings file to load:`, cmd: `ros2 run my_nav mini_nav --ros-args --params-file ~/studica_ws/src/my_nav/config/nav.yaml`, see: `<code>state: DRIVE</code> and the front wheels turning.` },
  { h: 'Check the YAML was really read', p: `In another terminal, while it runs:`, cmd: `ros2 param get /mini_nav stop_distance`, see: `<code>Double value is: ${fx(NAV.stop_distance, 2).replace(/0$/, '')}</code> (your number from nav.yaml).`, fix: `<b>It still shows the default 0.3 after you change the file:</b> the first line of <code>nav.yaml</code> is not exactly <code>mini_nav:</code>, so ROS ignored the whole file without any warning. This is the most common YAML mistake.` },
]},
{ t: 'Navigate', icon: '🧭', view: 'nav', intro: `Test in three stages, each safer than the next: <b>preview</b> here, then on the <b>bench</b> with wheels up, then on the <b>floor</b>.`, steps: [
  { h: 'Stage 1: preview', p: `Press <b>Run</b> above. Watch the state change: DRIVE → TURN → DRIVE2 → DONE. Then set <code>speed</code> to 0.60 and run again. Where does it stop now, and why?`, fix: `A moving robot needs distance to stop. Faster means it stops later, or hits the wall. Raise <code>stop_distance</code> or lower <code>speed</code>. The same will happen on the real robot.` },
  { h: 'Stage 2: bench test', p: `Wheels off the table. Run the program (chapter 5, step 4) and act as the world:<ol><li>Front wheels turn. Put your hand 20 cm in front of the sonar → log says <code>wall at 0.2x m</code> and <code>state: TURN</code>, all three wheels turn.</li><li>Rotate the whole robot by hand a quarter turn → <code>state: DRIVE2</code>.</li><li>Hand in front again → <code>state: DONE</code>, everything stops.</li></ol>`, fix: `<b>Stuck with no wheels moving at the start:</b> it is waiting for both sensors. Check <code>/front_sonar/range</code> and <code>/imu</code> with <code>ros2 topic echo</code>.<br><b>Never leaves TURN:</b> the IMU topic is not arriving, or you turned the robot less than the angle.` },
  { h: 'Stage 3: floor test', p: `Put the robot in a corner area, 1 m from a wall, facing it, with another wall to its left. Keep <code>speed</code> at 0.25 or less for the first run. One person holds a hand over the robot, ready to lift it.` },
  { h: 'Emergency stop', p: `If the wheels keep turning after you press <code>Ctrl+C</code>, lift the robot and send zero to every motor:`, cmd: STOP_ALL },
  { h: 'Tune with the YAML only', p: `Change one number in <code>nav.yaml</code>, save, run again. No build. Try to make it stop exactly 30 cm from each wall and turn exactly 90°.`, fix: `<b>Stops too late:</b> raise <code>stop_distance</code> or lower <code>speed</code>.<br><b>Turns too far:</b> lower <code>turn_speed</code>, or set <code>turn_angle</code> a few degrees under 90.<br><b>Turns the wrong way for your arena:</b> use a negative <code>turn_speed</code>.` },
  { h: 'What you built', p: `A package, two YAML files, and a node that senses, decides and acts through four states. Bigger navigation is the same idea with more states and better sensing. Next ideas: use the encoders to drive an exact distance, or add a third leg to make a square.` },
]},
];

/* ------------------------------------------------------------ rendering */
const app = $('#app'); let viewer = null, cur = 0;
function copyBtn(get, label = 'copy') {
  const b = document.createElement('button'); b.className = 'btn ghost sm'; b.textContent = label;
  b.onclick = () => { const text = typeof get === 'function' ? get() : get, ok = () => { b.textContent = 'copied ✓'; setTimeout(() => { b.textContent = label; }, 1400); };
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(ok).catch(() => { const ta = document.createElement('textarea'); ta.value = text; document.body.append(ta); ta.select(); try { document.execCommand('copy'); ok(); } catch (e) {} ta.remove(); }); };
  return b;
}
function cmdBox(cmd) { const d = document.createElement('div'); d.className = 'cmd'; const pre = document.createElement('pre'); pre.textContent = cmd; d.append(pre, copyBtn(cmd)); return d; }
function fileBox(key, name) {
  const d = document.createElement('div'); d.className = 'file'; d.dataset.file = key;
  const head = document.createElement('div'); head.className = 'fh'; head.innerHTML = `<span>📄 ${name}</span>`; head.append(copyBtn(() => FILES[key](), 'copy file'));
  const pre = document.createElement('pre'); pre.textContent = FILES[key](); d.append(head, pre); return d;
}
const refreshFiles = () => document.querySelectorAll('.file').forEach(f => { f.querySelector('pre').textContent = FILES[f.dataset.file](); });

function robotForm() {
  const d = document.createElement('div'); d.className = 'robot';
  const sel = (k, label) => `<label>${label}<select data-k="${k}">${[0, 1, 2, 3].map(i => `<option value="${i}" ${ROBOT[k] === i ? 'selected' : ''}>M${i}</option>`).join('')}</select></label>`;
  const dir = (k, label) => `<label>${label}<select data-k="${k}"><option value="1" ${ROBOT[k] === 1 ? 'selected' : ''}>+ (1.0)</option><option value="-1" ${ROBOT[k] === -1 ? 'selected' : ''}>− (-1.0)</option></select></label>`;
  d.innerHTML = sel('left', 'Front-left wheel is on') + sel('right', 'Front-right wheel is on') + sel('back', 'Back wheel is on') + dir('ldir', 'Front-left direction') + dir('rdir', 'Front-right direction');
  d.querySelectorAll('select').forEach(s => { s.onchange = () => { ROBOT[s.dataset.k] = +s.value; store.set('bg_robot', ROBOT); refreshFiles(); }; });
  return d;
}

function wiringCard(setName) {
  const card = document.createElement('div'); card.className = 'card view';
  card.innerHTML = `<div class="canvas"><div class="hint">drag to orbit · pinch or scroll to zoom</div></div><div class="pad"><div class="wtitle"></div><p class="wdesc"></p><div class="row"><button class="btn ghost sm" data-a="prev">← Back</button><button class="btn sm" data-a="next">Next wire →</button><button class="btn ghost sm" data-a="all">Show all</button></div><ol class="wlist"></ol></div>`;
  queueMicrotask(() => {
    viewer = mountWiring(card.querySelector('.canvas'), setName, k => {
      const w = viewer ? viewer.wires : []; const done = k >= w.length;
      card.querySelector('.wtitle').textContent = done ? 'All wires connected' : `Wire ${k + 1} of ${w.length}: ${w[k].t}`;
      card.querySelector('.wdesc').textContent = done ? 'Compare your robot with the picture, then continue with the steps below.' : w[k].d;
      card.querySelectorAll('.wlist li').forEach((li, i) => { li.className = i < k ? 'done' : i === k ? 'cur' : ''; });
    });
    const ol = card.querySelector('.wlist'); viewer.wires.forEach((w, i) => { const li = document.createElement('li'); li.innerHTML = `<i style="background:#${w.c.toString(16).padStart(6, '0')}"></i>${w.t}`; li.onclick = () => viewer.setStep(i); ol.append(li); });
    card.querySelector('[data-a=prev]').onclick = () => viewer.setStep(viewer.step - 1);
    card.querySelector('[data-a=next]').onclick = () => viewer.setStep(viewer.step + 1);
    card.querySelector('[data-a=all]').onclick = () => viewer.setStep(viewer.count);
    viewer.setStep(0);
  });
  return card;
}

function navCard() {
  const card = document.createElement('div'); card.className = 'card view';
  const fields = [['speed', 0, 1, .05, 2], ['turn_speed', -.6, .6, .05, 2], ['stop_distance', .1, 1, .05, 2], ['turn_angle', 30, 120, 5, 0]];
  card.innerHTML = `<div class="canvas"><div class="hint">drag to orbit · orange line = stop_distance</div><div class="hud"></div></div><div class="pad">
    <div class="row"><button class="btn sm" data-a="run">▶ Run</button><button class="btn ghost sm" data-a="reset">Reset</button><span class="state"></span></div>
    <div class="sliders">${fields.map(([k, a, b, s]) => `<label><span><code>${k}</code><b data-v="${k}"></b></span><input type="range" data-k="${k}" min="${a}" max="${b}" step="${s}" value="${NAV[k]}" aria-label="${k}"></label>`).join('')}</div>
    <pre class="log" aria-label="program log"></pre></div>`;
  const show = () => fields.forEach(([k, , , , n]) => { card.querySelector(`[data-v=${k}]`).textContent = fx(NAV[k], n); });
  card.querySelectorAll('input[type=range]').forEach(i => { i.oninput = () => { NAV[i.dataset.k] = +i.value; store.set('bg_nav', NAV); show(); refreshFiles(); }; });
  show();
  queueMicrotask(() => {
    viewer = mountNav(card.querySelector('.canvas'), () => NAV, (S, running) => {
      card.querySelector('.state').textContent = `state: ${S.state}`;
      card.querySelector('.hud').textContent = `sonar ${S.dist === null ? '--' : Number.isFinite(S.dist) ? S.dist.toFixed(2) + ' m' : '.inf'}\nyaw   ${(S.th * 180 / Math.PI).toFixed(0)}°`;
      const res = []; if (S.stop1 !== null) res.push(`first stop: ${(S.stop1 * 100).toFixed(0)} cm from the wall (asked for ${(NAV.stop_distance * 100).toFixed(0)})`);
      if (S.stop2 !== null) res.push(`turn error: ${S.turnErr >= 0 ? '+' : ''}${S.turnErr.toFixed(0)}°`, `second stop: ${(S.stop2 * 100).toFixed(0)} cm from the wall`);
      card.querySelector('.log').textContent = S.log.map(l => '[mini_nav]: ' + l).concat(res.map(r => '→ ' + r)).join('\n');
    });
    card.querySelector('[data-a=run]').onclick = () => viewer.run();
    card.querySelector('[data-a=reset]').onclick = () => viewer.reset();
  });
  const yaml = document.createElement('div'); yaml.className = 'pad'; yaml.style.paddingTop = '0'; yaml.append(fileBox('nav', 'nav.yaml (follows the sliders)')); card.append(yaml);
  return card;
}

function render(i) {
  if (viewer) { viewer.dispose(); viewer = null; }
  cur = Math.max(0, Math.min(CH.length - 1, i)); const c = CH[cur];
  document.title = `${cur ? cur + '. ' : ''}${c.t} · Wires to navigation`;
  app.innerHTML = `<div class="top"><a href="../">← Course</a><span class="sp"></span><a href="../tutorials.html">🧩 Mini tutorials</a><a href="../sensors/">🔬 Sensor Lab</a></div>
    <h1>Wires to <span>navigation</span></h1>
    <nav class="chips">${CH.map((x, k) => `<button class="${k === cur ? 'on' : ''} ${x.steps.every((_, s) => DONE[k + '.' + s]) ? 'done' : ''}" data-i="${k}">${x.icon} ${k ? k + '. ' : ''}${x.t}</button>`).join('')}</nav>
    <div class="card intro"><h2>${c.icon} ${cur ? 'Chapter ' + cur + ': ' : ''}${c.t}</h2><p>${c.intro}</p></div><div id="view"></div>${c.note ? `<div class="tip">${c.note}</div>` : ''}<div id="steps"></div>
    <div class="nav"><button class="btn ghost" id="prev" ${cur ? '' : 'disabled'}>← Back</button><button class="btn" id="next" ${cur < CH.length - 1 ? '' : 'disabled'}>Next chapter →</button></div>
    <footer>Parameter names follow Studica-Robotics/ROS2. The 3D views are simplified teaching models.</footer>`;
  app.querySelectorAll('.chips button').forEach(b => { b.onclick = () => { location.hash = 'c' + b.dataset.i; }; });
  $('#prev').onclick = () => { location.hash = 'c' + (cur - 1); }; $('#next').onclick = () => { location.hash = 'c' + (cur + 1); };
  if (c.view === 'nav') $('#view').append(navCard()); else if (c.view) $('#view').append(wiringCard(c.view));
  const host = $('#steps');
  c.steps.forEach((s, k) => {
    const key = cur + '.' + k, el = document.createElement('div'); el.className = 'card step' + (DONE[key] ? ' ok' : '');
    const head = document.createElement('label'); head.className = 'sh'; head.innerHTML = `<input type="checkbox" ${DONE[key] ? 'checked' : ''} aria-label="done: ${esc(s.h)}"><span class="n">${k + 1}</span><b>${s.h}</b>`;
    head.querySelector('input').onchange = e => { DONE[key] = e.target.checked; store.set('bg_done', DONE); el.classList.toggle('ok', e.target.checked); const chip = app.querySelector(`.chips button[data-i="${cur}"]`); chip.classList.toggle('done', c.steps.every((_, x) => DONE[cur + '.' + x])); };
    el.append(head); const body = document.createElement('div'); body.className = 'sb'; el.append(body);
    const html = t => { const d = document.createElement('div'); d.innerHTML = t; body.append(d); };
    if (s.p) html(s.p);
    if (s.cmd) body.append(cmdBox(s.cmd));
    if (s.after2) html(`<p>${s.after2}</p>`);
    if (s.tree) { const pre = document.createElement('pre'); pre.textContent = s.tree; body.append(pre); }
    if (s.file) body.append(fileBox(s.file, s.name));
    if (s.robot) body.append(robotForm());
    if (s.see) html(`<div class="see"><b>You should see:</b> ${s.see}</div>`);
    if (s.cmd2) body.append(cmdBox(s.cmd2));
    if (s.after) html(`<p class="muted">${s.after}</p>`);
    if (s.fix) { const d = document.createElement('details'); d.className = 'fix'; d.innerHTML = `<summary>Not what you see?</summary><div>${s.fix}</div>`; body.append(d); }
    host.append(el);
  });
  const chip = app.querySelector('.chips button.on'); chip && chip.scrollIntoView({ block: 'nearest', inline: 'center' });
  window.scrollTo(0, 0);
}
const route = () => { const m = location.hash.match(/^#c(\d+)$/); render(m ? +m[1] : 0); };
window.addEventListener('hashchange', route);
window.__guide = { FILES, CH, get viewer() { return viewer; } };
route();
