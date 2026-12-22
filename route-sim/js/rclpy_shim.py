# A small stand-in for rclpy and the message packages, run by MicroPython in the browser.
# It keeps the same names, and the same strictness about types, as the real rclpy.
import sys, io, json, math
import _host


class _Mod:
    pass


def _module(name, **items):
    m = _Mod()
    m.__name__ = name
    for k in items:
        setattr(m, k, items[k])
    sys.modules[name] = m
    if '.' in name:
        parent, child = name.rsplit('.', 1)
        if parent not in sys.modules:
            _module(parent)
        setattr(sys.modules[parent], child, m)
    return m


# MicroPython's math has no hypot or dist
_math = {}
for _k in dir(math):
    if not _k.startswith('__'):
        _math[_k] = getattr(math, _k)
_math['hypot'] = lambda *v: math.sqrt(sum([x * x for x in v]))
_math['dist'] = lambda a, b: math.sqrt(sum([(x - y) ** 2 for x, y in zip(a, b)]))
_module('math', **_math)


# ---------------------------------------------------------------- messages
class _Msg:
    _fields = {}

    def __init__(self, **kw):
        for k in self._fields:
            t = self._fields[k]
            object.__setattr__(self, k, t())
        for k in kw:
            if k not in self._fields:
                raise AssertionError('Invalid arguments passed to constructor: ' + k)
            setattr(self, k, kw[k])

    def __setattr__(self, k, v):
        cls = type(self).__name__
        if k not in self._fields:
            raise AttributeError("'%s' object has no attribute '%s'" % (cls, k))
        t = self._fields[k]
        if t is float:
            if type(v) is not float:
                raise AssertionError("The '%s' field must be of type 'float'" % k)
        elif not isinstance(v, t):
            raise AssertionError("The '%s' field must be of type '%s'" % (k, t.__name__))
        object.__setattr__(self, k, v)

    def __repr__(self):
        return '%s.msg.%s(%s)' % (self._pkg, type(self).__name__,
                                  ', '.join(['%s=%r' % (k, getattr(self, k)) for k in self._order]))


_types = {}


def _msg(pkg, name, *fields):
    cls = type(name, (_Msg,), {'_pkg': pkg, '_fields': dict(fields), '_order': [f[0] for f in fields]})
    full = pkg + '.msg'
    if full not in sys.modules:
        _module(full)
    setattr(sys.modules[full], name, cls)
    _types[pkg + '/msg/' + name] = cls
    return cls


_V3 = _msg('geometry_msgs', 'Vector3', ('x', float), ('y', float), ('z', float))
_msg('geometry_msgs', 'Point', ('x', float), ('y', float), ('z', float))
_msg('geometry_msgs', 'Pose2D', ('x', float), ('y', float), ('theta', float))
_msg('geometry_msgs', 'Twist', ('linear', _V3), ('angular', _V3))
_msg('std_msgs', 'String', ('data', str))
_msg('std_msgs', 'Bool', ('data', bool))
_msg('std_msgs', 'Int32', ('data', int))
_msg('std_msgs', 'Float64', ('data', float))


def _to(m):
    return {k: (_to(getattr(m, k)) if isinstance(getattr(m, k), _Msg) else getattr(m, k)) for k in m._order}


def _from(cls, d):
    m = cls()
    for k in m._order:
        t = m._fields[k]
        if k in d:
            object.__setattr__(m, k, _from(t, d[k]) if issubclass(t, _Msg) else t(d[k]))
    return m


def _type_name(cls):
    return cls._pkg + '/msg/' + cls.__name__


# ---------------------------------------------------------------- rclpy
_S = {'ok': False, 'nodes': [], 't': 0.0}


class _Logger:
    def __init__(self, name):
        self.name = name

    def _log(self, level, text):
        if not isinstance(text, str):
            raise TypeError('Logger message must be a string')
        _host.log(level, self.name, text)

    def debug(self, text): pass
    def info(self, text, **kw): self._log('INFO', text)
    def warn(self, text, **kw): self._log('WARN', text)
    def warning(self, text, **kw): self._log('WARN', text)
    def error(self, text, **kw): self._log('ERROR', text)
    def fatal(self, text, **kw): self._log('FATAL', text)


class _Publisher:
    def __init__(self, cls, topic):
        self._cls, self.topic_name = cls, topic

    def publish(self, msg):
        if not isinstance(msg, self._cls):
            raise TypeError('Expected %s, got %s' % (self._cls.__name__, type(msg).__name__))
        _host.publish(self.topic_name, _type_name(self._cls), json.dumps(_to(msg)))


class _Timer:
    def __init__(self, period, cb):
        self.period, self.cb, self.next, self.on = float(period), cb, _S['t'] + float(period), True

    def cancel(self): self.on = False
    def reset(self): self.next, self.on = _S['t'] + self.period, True


class _Time:
    def __init__(self, t): self.nanoseconds = int(t * 1000) * 1000000
    def __sub__(self, o): return _Time((self.nanoseconds - o.nanoseconds) / 1e9)


class _Clock:
    def now(self): return _Time(_S['t'])


def _topic(name):
    if not isinstance(name, str):
        raise TypeError('topic name must be a string, for example ' + repr('/pose'))
    return name if name.startswith('/') else '/' + name


def _check_type(cls):
    if not (isinstance(cls, type) and issubclass(cls, _Msg)):
        raise TypeError('the first argument must be a message type, for example Twist')


class Node:
    def __init__(self, name, **kw):
        if not _S['ok']:
            raise RuntimeError('rclpy.init() has not been called')
        self._name, self._subs, self._timers = name, [], []
        self._params = {}
        _S['nodes'].append(self)
        _host.node(name)

    def _ready(self):
        if not hasattr(self, '_subs'):
            raise AttributeError("'%s' object has no attribute '_default_callback_group'" % type(self).__name__)

    def create_publisher(self, msg_type, topic, qos_profile, **kw):
        self._ready(); _check_type(msg_type)
        _host.advertise(_topic(topic), _type_name(msg_type))
        return _Publisher(msg_type, _topic(topic))

    def create_subscription(self, msg_type, topic, callback, qos_profile, **kw):
        self._ready(); _check_type(msg_type)
        if not callable(callback):
            raise TypeError('callback must be a function. Write self.name without brackets ()')
        _host.subscribe(_topic(topic), _type_name(msg_type))
        s = (_topic(topic), msg_type, callback)
        self._subs.append(s)
        return s

    def create_timer(self, period, callback, **kw):
        self._ready()
        if not callable(callback):
            raise TypeError('callback must be a function. Write self.name without brackets ()')
        t = _Timer(period, callback)
        self._timers.append(t)
        return t

    def get_logger(self): return _Logger(self._name)
    def get_name(self): return self._name
    def get_clock(self): return _Clock()

    def declare_parameter(self, name, value=None):
        self._params[name] = value
        return self.get_parameter(name)

    def get_parameter(self, name):
        p = _Mod()
        p.value = self._params[name]
        return p

    def destroy_node(self):
        if self in _S['nodes']:
            _S['nodes'].remove(self)


def _init(args=None, **kw): _S['ok'] = True
def _shutdown(**kw): _S['ok'] = False


def _wrong_spin(*a, **kw):
    raise RuntimeError('(simulator) call rclpy.spin() inside main(), on its own line')


def _sleep(s):
    raise RuntimeError('(simulator) time.sleep() would freeze a node. Use self.create_timer() instead')


class ExternalShutdownException(Exception):
    pass


_module('rclpy', init=_init, shutdown=_shutdown, ok=lambda **kw: _S['ok'], spin=_wrong_spin, spin_once=_wrong_spin,
        _spin=lambda n: ('spin', n), _spin_once=lambda n, **kw: ('once', n),
        create_node=lambda name, **kw: Node(name))
_module('rclpy.node', Node=Node)
_module('rclpy.executors', ExternalShutdownException=ExternalShutdownException)
_module('rclpy.qos', qos_profile_sensor_data=10)
_module('time', sleep=_sleep, time=lambda: _S['t'], monotonic=lambda: _S['t'])


# ---------------------------------------------------------------- running a program
_run = {'gen': None, 'mode': None, 'node': None}


def _trace(e):
    s = io.StringIO()
    sys.print_exception(e, s)
    return s.getvalue()


def _exit(err=''):
    _S['ok'] = False
    _run['gen'] = None
    _host.exited(err)


def _advance(value=None, exc=None, trace=None):
    """Carry on with main() until it spins again or ends."""
    try:
        r = _run['gen'].throw(exc) if exc is not None else next(_run['gen'])
        _run['mode'], _run['node'] = r
        if not isinstance(_run['node'], Node):
            raise TypeError('rclpy.spin() needs a node object')
    except StopIteration:
        _exit()
    except KeyboardInterrupt:
        _exit()
    except SystemExit:
        _exit()
    except BaseException as e:
        _exit(trace if (trace and e is exc) else _trace(e))


def _start(src, path, module, func, t):
    _S['t'] = t
    g = {'__name__': module, '__file__': path}
    try:
        exec(compile(src, path, 'exec'), g)
        if func not in g:
            raise AttributeError("module '%s' has no attribute '%s'" % (module, func))
        r = g[func]()
    except SystemExit:
        return _exit()
    except BaseException as e:
        return _exit(_trace(e))
    if not hasattr(r, 'throw'):         # main() never spins: it ran to the end
        return _exit()
    _run['gen'] = r
    _advance()


def _step(t, inbox):
    _S['t'] = t
    if not _run['gen']:
        return
    node = _run['node']
    try:
        for m in json.loads(inbox):
            for topic, cls, cb in list(node._subs):
                if topic == m['topic'] and m['type'] == _type_name(cls):
                    cb(_from(cls, m['data']))
        for tm in list(node._timers):
            if tm.on and t + 1e-6 >= tm.next:
                tm.next = max(tm.next + tm.period, t)
                tm.cb()
    except BaseException as e:
        return _advance(exc=e, trace=_trace(e))
    if _run['mode'] == 'once' or not _S['ok']:
        _advance()


def _interrupt():
    if _run['gen']:
        _advance(exc=KeyboardInterrupt())


def _setup(src, path):
    """Run setup.py and hand back what it passed to setup()."""
    got = {}
    _module('setuptools', setup=lambda **kw: got.update(kw), find_packages=lambda **kw: [])
    _module('glob', glob=lambda *a: [])
    try:
        exec(compile(src, path, 'exec'), {'__name__': '__main__', '__file__': path})
        ep = got.get('entry_points') or {}
        _host.setup_done('', json.dumps({'name': got.get('name'), 'scripts': list(ep.get('console_scripts', []))}))
    except BaseException as e:
        _host.setup_done(_trace(e), '{}')
