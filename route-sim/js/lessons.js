import { WS, PKG, PY, read, isFile, isDir, makePackage, setupPy, write } from './files.js';

const MAIN = cls => `

def main():
    rclpy.init()
    node = ${cls}()
    rclpy.spin(node)        # keep running until Ctrl+C
`;
// ____ is a blank for the student. fill lists the answers in order.
export const CODE = {
  drive: { fill: ['0.3'], src: `import rclpy
from rclpy.node import Node
from geometry_msgs.msg import Twist


class Drive(Node):
    def __init__(self):
        super().__init__('drive')
        self.pub = self.create_publisher(Twist, '/cmd_vel', 10)
        self.create_timer(0.1, self.tick)      # run tick() 10 times a second

    def tick(self):
        cmd = Twist()
        cmd.linear.x = ____        # forward speed in metres per second
        cmd.angular.z = 0.0        # turning speed
        self.pub.publish(cmd)
${MAIN('Drive')}` },
  stop_at: { fill: ['2.0', '0.0'], src: `import rclpy
from rclpy.node import Node
from geometry_msgs.msg import Pose2D, Twist


class StopAt(Node):
    def __init__(self):
        super().__init__('stop_at')
        self.pub = self.create_publisher(Twist, '/cmd_vel', 10)
        self.create_subscription(Pose2D, '/pose', self.on_pose, 10)

    def on_pose(self, pose):           # runs every time a /pose message arrives
        cmd = Twist()
        if pose.x < ____:              # not there yet (metres)
            cmd.linear.x = 0.3
        else:
            cmd.linear.x = ____        # we are there: what speed?
        self.pub.publish(cmd)
${MAIN('StopAt')}` },
  go_to_goal: { fill: ['msg', '0.1', '0.4'], src: `import math
import rclpy
from rclpy.node import Node
from geometry_msgs.msg import Point, Pose2D, Twist


class GoToGoal(Node):
    def __init__(self):
        super().__init__('go_to_goal')
        self.goal = None
        self.pub = self.create_publisher(Twist, '/cmd_vel', 10)
        self.create_subscription(Point, '/goal', self.on_goal, 10)
        self.create_subscription(Pose2D, '/pose', self.on_pose, 10)

    def on_goal(self, msg):            # a goal arrived
        self.goal = ____               # remember the message

    def on_pose(self, pose):
        if self.goal is None:
            return                     # nowhere to go yet

        # Map maths, already done for you
        dx = self.goal.x - pose.x
        dy = self.goal.y - pose.y
        distance = math.sqrt(dx * dx + dy * dy)
        turn = math.atan2(dy, dx) - pose.theta
        turn = math.atan2(math.sin(turn), math.cos(turn))   # the short way round

        cmd = Twist()                  # a new Twist is all zeros: stopped
        if distance < ____:            # close enough (metres): stay stopped
            pass
        elif abs(turn) > 0.2:          # facing the wrong way: turn first
            cmd.angular.z = 1.0 if turn > 0 else -1.0
        else:                          # facing the goal: drive
            cmd.linear.x = ____        # forward speed
            cmd.angular.z = 2.0 * turn
        self.pub.publish(cmd)
${MAIN('GoToGoal')}` },
  route_planner: { fill: ['(0.35, 1.65)', '1'], src: `import math
import rclpy
from rclpy.node import Node
from geometry_msgs.msg import Point, Pose2D

ROUTE = [
    (3.65, 0.35),    # A
    (3.65, 1.65),    # B
    ____,            # C: read x and y from the map
    (0.35, 0.35),    # home
]


class RoutePlanner(Node):
    def __init__(self):
        super().__init__('route_planner')
        self.step = 0                  # which stop are we driving to?
        self.pub = self.create_publisher(Point, '/goal', 10)
        self.create_subscription(Pose2D, '/pose', self.on_pose, 10)

    def on_pose(self, pose):
        if self.step >= len(ROUTE):
            return                     # route finished

        x, y = ROUTE[self.step]
        self.pub.publish(Point(x=x, y=y))

        dx = x - pose.x
        dy = y - pose.y
        if math.sqrt(dx * dx + dy * dy) < 0.15:      # we have arrived
            self.get_logger().info(f'Reached stop {self.step + 1}')
            self.step = self.step + ____             # go to the next stop
${MAIN('RoutePlanner')}` },
};
export const starter = n => CODE[n].src;
export const finished = n => { let i = 0; return CODE[n].src.replace(/____/g, () => CODE[n].fill[i++]); };
const HOSPITAL_ROUTE = `ROUTE = [
    (0.35, 1.6),     # DISPENSARY: pick up the medicine
    (0.35, 1.0),     # back to the corridor
    (1.65, 1.0),     # along the corridor
    (1.65, 1.65),    # up, to get around the wall
    (2.35, 1.65),    # across
    (2.35, 1.0),     # back down to the corridor
    (3.0, 1.0),      # stop below ROOM 4
    (3.0, 1.65),     # ROOM 4: deliver
]
`;
export const hospitalPlanner = () => finished('route_planner').replace(/ROUTE = \[[\s\S]*?\n\]\n/, HOSPITAL_ROUTE);

/* ---------- checks ---------- */
export const file = n => `${PY}/${n}.py`;
const codeOnly = s => s.replace(/#.*$/gm, '');
export const blanks = s => (codeOnly(s || '').match(/____/g) || []).length;
/** Names registered in setup.py, or a reason why the list is broken. */
export function entries(src) {
  const block = (codeOnly(src || '').match(/console_scripts['"]\s*:\s*\[([\s\S]*?)\]/) || [])[1];
  if (block === undefined) return { bad: 'The console_scripts list is missing.' };
  if (/['"][ \t]*\n\s*['"]/.test(block)) return { bad: 'A comma is missing between two lines in console_scripts.' };
  return { names: [...block.matchAll(/['"]\s*(\w+)\s*=\s*route_nav\.(\w+):main\s*['"]/g)].filter(m => m[1] === m[2]).map(m => m[1]) };
}
const codeReady = n => { const s = read(file(n)); return !!s && s.includes('rclpy') && blanks(s) === 0; };
const registered = n => { const e = entries(read(PKG + '/setup.py')); return !!e.names && e.names.includes(n); };

/* ---------- step builders ---------- */
const edit = (n, txt, hint) => ({
  txt, hint, cmd: `nano src/route_nav/route_nav/${n}.py`, edit: file(n),
  ok: ev => (ev.type === 'save' || ev.type === 'enter') && codeReady(n),
  why: ev => { if (ev.path !== file(n)) return null; const s = read(file(n)), b = blanks(s); return b ? `Saved. ${b} blank${b > 1 ? 's' : ''} still to fill: look for ____` : !s.includes('rclpy') ? 'Saved, but this is still the example code. Open it again and tap "Insert starter code".' : null; },
});
const register = (n, prev) => ({
  txt: `Tell ROS about the new program. Open <code>setup.py</code>, put a <b>comma</b> after the <code>${prev}</code> line, and add this line under it:<pre>'${n} = route_nav.${n}:main'</pre>`,
  hint: `It goes inside <code>console_scripts</code>, near the bottom. Every line except the last needs a comma at the end.`,
  cmd: 'nano src/route_nav/setup.py', edit: PKG + '/setup.py', ok: ev => (ev.type === 'save' || ev.type === 'enter') && registered(n),
  why: ev => { if (ev.path !== PKG + '/setup.py') return null; const e = entries(read(PKG + '/setup.py')); return e.bad || (e.names.includes(n) ? null : `Saved, but there is no correct line for ${n} yet. Check the spelling.`); },
});
const build = (n, txt) => ({ txt: txt || 'Build again. You do this after <b>every</b> change to your code.', hint: 'Run it from <code>~/studica_ws</code>, never from inside <code>src</code>.', cmd: 'colcon build', ok: (ev, S) => (ev.type === 'build' || ev.type === 'enter') && S.upToDate(n) });
const stopIt = (n, txt) => ({ txt, hint: 'Tap the red <b>Ctrl+C</b> key above the typing box. Make sure you are on the right terminal tab.', ok: (ev, S) => !S.running(n) });
const at = (w, x, y) => Math.hypot(w.x - x, w.y - y) < 0.2;

export const LESSONS = [
  { name: 'Make a package', map: 'practice', steps: [
    { txt: 'A <b>package</b> is a folder that holds your robot programs. Go to the folder where packages live.', hint: '<code>cd</code> means "change directory" (go to a folder).', cmd: 'cd ~/studica_ws/src', ok: (ev, S) => S.tab.cwd === WS + '/src' },
    { txt: 'Create a Python package called <code>route_nav</code>, with one program in it called <code>drive</code>.', hint: 'The pattern is: ros2 pkg create --build-type ament_python --node-name PROGRAM PACKAGE', cmd: 'ros2 pkg create --build-type ament_python --node-name drive route_nav', ok: () => isFile(PKG + '/package.xml') && isFile(PKG + '/setup.py') && registered('drive') && isDir(PY) },
    { txt: 'Go back to the workspace folder. You will stay here from now on.', hint: 'The workspace is <code>~/studica_ws</code>, one folder above <code>src</code>.', cmd: 'cd ~/studica_ws', ok: (ev, S) => S.tab.cwd === WS },
    { txt: 'Build it. This gets your package ready for ROS to run.', hint: 'Two words. The first is <code>colcon</code>.', cmd: 'colcon build', ok: (ev, S) => (ev.type === 'build' || ev.type === 'enter') && S.built('drive') },
    { txt: 'Tell this terminal about the package you just built.', hint: '<code>source</code> reads a file into this terminal.', cmd: 'source install/setup.bash', ok: (ev, S) => S.tab.pkgs.includes('route_nav') },
    { txt: 'Run your program. It should say hello.', hint: 'The pattern is: ros2 run PACKAGE PROGRAM', cmd: 'ros2 run route_nav drive', ok: ev => ev.type === 'exit' && ev.name === 'drive' && !ev.err },
  ] },
  { name: 'Make the robot move', map: 'practice', needs: 1, steps: [
    { txt: 'Programs talk by sending messages on <b>topics</b>. See which topics this robot has.', hint: 'ros2 topic …', cmd: 'ros2 topic list', ok: ev => ev.type === 'cmd' && /^ros2\s+topic\s+list/.test(ev.line) },
    edit('drive', 'The robot listens for speeds on <code>/cmd_vel</code>. Open <code>drive.py</code>, tap <b>Insert starter code</b>, and replace <code>____</code> with a forward speed. Then save.', 'Try <code>0.3</code>, which is 30 cm every second. It must have a decimal point.'),
    build('drive', 'You changed the code, so build again.'),
    { reset: true, txt: 'Run it and watch the map.', hint: 'Same command as in lesson 1.', cmd: 'ros2 run route_nav drive', ok: (ev, S) => S.running('drive') && S.world.dist > 0.6 },
    stopIt('drive', 'It never stops by itself! Press <b>Ctrl+C</b> to stop your program.'),
  ] },
  { name: 'Stop at the right place', map: 'practice', needs: 2, steps: [
    { txt: 'The robot reports where it is on <code>/pose</code>. Look at the messages.', hint: '<code>echo</code> prints every message on a topic.', cmd: 'ros2 topic echo /pose', ok: ev => ev.type === 'echo' && ev.topic === '/pose' },
    { txt: '<code>x</code> and <code>y</code> are metres on the map. <code>theta</code> is the direction it faces. Press <b>Ctrl+C</b> to stop.', hint: 'Tap the red Ctrl+C key.', ok: (ev, S) => !S.tab.proc },
    edit('stop_at', 'Make a new program that <b>listens</b> and then <b>acts</b>. Open <code>stop_at.py</code>, insert the starter code, and fill the 2 blanks so the robot stops at <b>x = 2.0</b>.', 'First blank: how far to go, <code>2.0</code>. Second blank: the speed when it is there, <code>0.0</code>.'),
    register('stop_at', 'drive'),
    build('stop_at'),
    { reset: true, txt: 'Run <code>stop_at</code>. Does it stop at x = 2.0?', hint: 'ros2 run PACKAGE PROGRAM. If it went too far, press "Robot to start" under the map and try again.', cmd: 'ros2 run route_nav stop_at', ok: (ev, S) => S.running('stop_at') && S.world.still && !S.world.crashed && Math.abs(S.world.x - 2) < 0.15 },
    stopIt('stop_at', 'Stopped by its own code. Now press <b>Ctrl+C</b> to end the program.'),
  ] },
  { name: 'Drive to any point', map: 'practice', needs: 3, steps: [
    edit('go_to_goal', 'This program waits for a point on <code>/goal</code>, turns to face it, drives there and stops. Open <code>go_to_goal.py</code>, insert the starter code, and fill the 3 blanks.', 'In order: <code>msg</code>, then <code>0.1</code> (stop within 10 cm), then <code>0.4</code> (forward speed).'),
    register('go_to_goal', 'stop_at'),
    build('go_to_goal'),
    { reset: true, txt: 'Run it. Nothing moves yet, because nobody has sent a goal.', hint: 'ros2 run PACKAGE PROGRAM', cmd: 'ros2 run route_nav go_to_goal', ok: (ev, S) => S.running('go_to_goal') },
    { txt: 'Leave it running and open a <b>second terminal</b> with <b>+</b>.', hint: 'The + is next to the Terminal 1 tab.', ok: (ev, S) => S.running('go_to_goal') && !S.tab.proc },
    { txt: 'Send the robot to station <b>A</b>, at x = 3.65, y = 0.35.', hint: 'Keep the quotes, and the space after each colon.', cmd: 'ros2 topic pub --once /goal geometry_msgs/msg/Point "{x: 3.65, y: 0.35}"', ok: (ev, S) => S.world.still && at(S.world, 3.65, 0.35) },
    { txt: 'Now send it to station <b>B</b>. Tap the map to read its x and y.', hint: 'Press the up arrow to get your last command back, then change the numbers. B is at x = 3.65, y = 1.65.', cmd: 'ros2 topic pub --once /goal geometry_msgs/msg/Point "{x: 3.65, y: 1.65}"', ok: (ev, S) => S.world.still && at(S.world, 3.65, 1.65) },
    stopIt('go_to_goal', 'Go back to the first terminal and stop <code>go_to_goal</code> with <b>Ctrl+C</b>.'),
  ] },
  { name: 'Follow a route', map: 'practice', needs: 4, steps: [
    edit('route_planner', 'A second program will send the goals for you, one after another. Open <code>route_planner.py</code>, insert the starter code, and fill the 2 blanks.', 'C is <code>(0.35, 1.65)</code>, with the brackets. To go to the next stop, add <code>1</code>.'),
    register('route_planner', 'go_to_goal'),
    build('route_planner'),
    { reset: true, txt: 'In one terminal, run <code>go_to_goal</code>. This is the driver.', hint: 'You need two terminals: one for each program.', cmd: 'ros2 run route_nav go_to_goal', ok: (ev, S) => S.running('go_to_goal') },
    { txt: 'In <b>another</b> terminal, run <code>route_planner</code>. Watch it visit A, B, C and home.', hint: 'Use the other terminal tab, or open one with +.', cmd: 'ros2 run route_nav route_planner', ok: (ev, S) => S.running('route_planner') && S.running('go_to_goal') && !S.world.crashed && S.visited('A', 'B', 'C', 'HOME') && S.world.still },
    { txt: 'Two programs working together! See which nodes are running. Use a free terminal, or open another with <b>+</b>.', hint: 'ros2 node …', cmd: 'ros2 node list', ok: ev => ev.type === 'cmd' && /^ros2\s+node\s+list/.test(ev.line) },
    { txt: 'Stop both programs with <b>Ctrl+C</b>, one in each terminal.', hint: 'A yellow dot on a tab means something is still running there.', ok: (ev, S) => !S.running('go_to_goal') && !S.running('route_planner') },
  ] },
  { name: 'Plan your own route', map: 'hospital', needs: 5, challenge: true, steps: [
    { txt: '<b>Challenge: hospital delivery.</b> Pick up medicine at the <b>DISPENSARY</b>, then deliver it to <b>ROOM 4</b> without touching a wall. Change only the <code>ROUTE</code> list in <code>route_planner.py</code>. Tap the floor to read points.', hint: 'The robot drives in straight lines. Add a point at every corner. The corridor is blocked in the middle, so go around that wall through the space above it. The black tape shows a safe way.', cmd: 'nano src/route_nav/route_nav/route_planner.py', edit: file('route_planner'), answer: hospitalPlanner, ok: ev => ev.type === 'save' && ev.path === file('route_planner') && ev.changed && codeReady('route_planner'), why: () => null },
    { ...build('route_planner', 'Build it.') },
    { reset: true, txt: 'Run both programs, one in each terminal. If it crashes, press <b>Robot to start</b>, change <code>ROUTE</code>, build, and run again.', hint: 'Stop route_planner with Ctrl+C before you edit. Start <code>go_to_goal</code> first, then <code>route_planner</code>. Keep points in the middle of each space, about 0.3 m from the walls.', cmd: 'ros2 run route_nav route_planner', ok: (ev, S) => S.running('route_planner') && S.running('go_to_goal') && !S.world.crashed && S.world.still && S.visited('DISPENSARY', 'ROOM 4') && at(S.world, 3, 1.65) },
  ] },
];
const ORDER = ['drive', 'stop_at', 'go_to_goal', 'route_planner'];
/** Make sure the work from earlier lessons exists, so a class can start at any lesson. */
export function prepare(i, inst) {
  const need = ORDER.slice(0, Math.max(0, i - 1)); let made = false;
  if (i >= 1 && !(isFile(PKG + '/package.xml') && isFile(PKG + '/setup.py') && isDir(PY))) { makePackage(PKG, 'route_nav', 'drive'); made = true; }
  for (const n of need) if (!codeReady(n)) { write(file(n), finished(n)); made = true; }
  const all = i >= 1 ? [...new Set(['drive', ...need])] : [];
  if (all.some(n => !registered(n))) { write(PKG + '/setup.py', setupPy('route_nav', all)); made = true; }
  const stale = all.filter(n => !(inst.route_nav && inst.route_nav[n]));
  return { made, stale };
}
