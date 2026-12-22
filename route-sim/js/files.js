// A tiny pretend disk for the VMX.
export const HOME = '/home/vmx', WS = HOME + '/studica_ws', PKG = WS + '/src/route_nav', PY = PKG + '/route_nav';
const D = (c = {}) => ({ t: 'd', c }), F = (s = '') => ({ t: 'f', s });
export const disk = { root: null };
export const fresh = () => D({
  home: D({ vmx: D({ '.bashrc': F('source /opt/ros/humble/setup.bash\n[ -f ~/studica_ws/install/setup.bash ] && source ~/studica_ws/install/setup.bash\n'), studica_ws: D({ src: D() }) }) }),
  opt: D({ ros: D({ humble: D({ 'setup.bash': F('# ROS 2 Humble\n') }) }) }), tmp: D(),
});
export function resolve(p, cwd = HOME) {
  if (!p) return cwd;
  if (p === '~' || p.startsWith('~/')) p = HOME + p.slice(1);
  if (!p.startsWith('/')) p = cwd + '/' + p;
  const out = [];
  for (const s of p.split('/')) { if (!s || s === '.') continue; if (s === '..') out.pop(); else out.push(s); }
  return '/' + out.join('/');
}
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
export function get(abs) { let n = disk.root; if (abs === '/') return n; for (const s of abs.slice(1).split('/')) { if (!n || n.t !== 'd' || !has(n.c, s)) return null; n = n.c[s]; } return n; }
export const split = abs => { const i = abs.lastIndexOf('/'); return [abs.slice(0, i) || '/', abs.slice(i + 1)]; };
/** Returns false if a file is in the way. */
export function mkdirp(abs) { let n = disk.root; if (abs === '/') return true; for (const s of abs.slice(1).split('/')) { if (!has(n.c, s)) n.c[s] = D(); n = n.c[s]; if (n.t !== 'd') return false; } return true; }
export function write(abs, s) { const [d, name] = split(abs), dn = get(d); if (!dn || dn.t !== 'd' || (has(dn.c, name) && dn.c[name].t === 'd')) return false; dn.c[name] = F(s); return true; }
export const isDir = a => { const n = get(a); return !!n && n.t === 'd'; }, isFile = a => { const n = get(a); return !!n && n.t === 'f'; };
export const read = a => isFile(a) ? get(a).s : null;
export const short = a => a === HOME ? '~' : a.startsWith(HOME + '/') ? '~' + a.slice(HOME.length) : a;

export const setupPy = (name, entries) => `from setuptools import find_packages, setup

package_name = '${name}'

setup(
    name=package_name,
    version='0.0.0',
    packages=find_packages(exclude=['test']),
    data_files=[
        ('share/ament_index/resource_index/packages',
            ['resource/' + package_name]),
        ('share/' + package_name, ['package.xml']),
    ],
    install_requires=['setuptools'],
    zip_safe=True,
    maintainer='vmx',
    maintainer_email='vmx@todo.todo',
    description='TODO: Package description',
    license='TODO: License declaration',
    tests_require=['pytest'],
    entry_points={
        'console_scripts': [${entries.map(e => `\n            '${e} = ${name}.${e}:main'`).join(',')}
        ],
    },
)
`;
export function makePackage(dir, name, node, deps = []) {
  mkdirp(dir + '/' + name); mkdirp(dir + '/resource'); mkdirp(dir + '/test');
  write(dir + '/package.xml', `<?xml version="1.0"?>
<package format="3">
  <name>${name}</name>
  <version>0.0.0</version>
  <description>TODO: Package description</description>
  <maintainer email="vmx@todo.todo">vmx</maintainer>
  <license>TODO: License declaration</license>

${deps.map(d => `  <depend>${d}</depend>\n`).join('')}
  <export>
    <build_type>ament_python</build_type>
  </export>
</package>
`);
  write(dir + '/setup.py', setupPy(name, node ? [node] : []));
  write(dir + '/setup.cfg', `[develop]\nscript_dir=$base/lib/${name}\n[install]\ninstall_scripts=$base/lib/${name}\n`);
  write(dir + '/resource/' + name, ''); write(dir + '/' + name + '/__init__.py', '');
  if (node) write(`${dir}/${name}/${node}.py`, `def main():\n    print('Hi from ${name}.')\n\n\nif __name__ == '__main__':\n    main()\n`);
}
