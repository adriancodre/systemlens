// Made-up machines, used when the page is opened in a normal browser and for the screenshots in the README.
const GB = 1024 ** 3, wob = (a, b, t, p, k = 0) => a + (b - a) * (.5 + .5 * Math.sin(t / p + k)) * (.75 + .25 * Math.sin(t / 3.1 + k * 7));
const noise = (t, k) => { const v = Math.sin(t * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
const burst = (t, k, every, len) => ((t + k * 37) % every) < len ? .4 + .6 * noise(t, k) : 0;

const MACHINES = {
  desktop: {
    host: 'WORKSTATION', os: 'Windows 11 Pro', osBuild: '26H2', cpuName: 'AMD Ryzen 5 9600X', cpuSocket: 'AM5', cpuCores: 6, cpuThreads: 12, cpuBaseMhz: 3900, cpuL2: 6 * 1048576, cpuL3: 32 * 1048576,
    boardMaker: 'ASUS', boardModel: 'TUF GAMING B650-PLUS', boardVersion: 'Rev 1.xx', boardChip: 'B650', systemMaker: 'ASUS', systemModel: '', laptop: false, biosVendor: 'American Megatrends', biosVersion: '3287', biosDate: '2026-05-12', secureBoot: true, coreIsolation: true,
    dimmSlots: 4, dimms: ['A', 'B'].map(c => ({ slot: 'DIMM 1', bank: 'P0 CHANNEL ' + c, maker: 'Corsair', part: 'CMK32GX5M2B6000Z30', size: 16 * GB, speed: 6000, type: 'DDR5', voltage: 1.35 })),
    expansionSlots: ['PCIEX16_1', 'PCIEX16_2', 'PCIEX1_1', 'PCIEX1_2', 'M.2_1(SOCKET3)', 'M.2_2(SOCKET3)', 'M.2_3(SOCKET3)'], usedSlots: ['PCIEX16_1', 'M.2_1(SOCKET3)', 'M.2_2(SOCKET3)'],
    displays: [{ id: 'a', name: 'Ultrawide', width: 3440, height: 1440, hz: 165, primary: true }, { id: 'b', name: 'Full HD', width: 1920, height: 1080, hz: 60 }], gpuDrivers: { 'AMD Radeon RX 9070': '32.0.32031.5009' }, elevated: true, sensorDriver: true,
  },
  laptop: {
    host: 'NOTEBOOK', os: 'Windows 11 Home', osBuild: '25H2', cpuName: 'Intel Core Ultra 7 155H', cpuSocket: 'BGA2049', cpuCores: 16, cpuThreads: 22, cpuBaseMhz: 3800, cpuL2: 18 * 1048576, cpuL3: 24 * 1048576,
    boardMaker: 'Lenovo', boardModel: '21KS0013', boardVersion: '', boardChip: '', systemMaker: 'Lenovo', systemModel: 'ThinkPad P1', laptop: true, biosVendor: 'Lenovo', biosVersion: 'N48ET23W', biosDate: '2026-02-03', secureBoot: true, coreIsolation: true,
    dimmSlots: 2, dimms: [{ slot: 'Controller0-DIMM0', bank: 'BANK 0', maker: 'SK Hynix', part: 'HMCG88', size: 32 * GB, speed: 5600, type: 'DDR5' }], expansionSlots: [], usedSlots: [], displays: [{ id: 'a', name: 'Built-in', width: 2560, height: 1600, hz: 165, primary: true }], gpuDrivers: {}, elevated: false, sensorDriver: false,
  },
};
export const machine = kind => MACHINES[kind] ?? MACHINES.desktop;

export function sample(kind, now) {
  const t = now / 1000, m = machine(kind), lap = kind === 'laptop', load = Math.min(100, Math.max(3, wob(14, 52, t, 21) + 9 * noise(Math.floor(t), 1) + 34 * burst(Math.floor(t), 2, 70, 12))), gl = Math.min(100, Math.max(0, wob(38, 78, t, 33, 2) + 12 * noise(Math.floor(t), 3)));
  const threads = Array.from({ length: m.cpuThreads }, (_, i) => Math.min(100, Math.max(0, load * (.45 + 1.1 * noise(Math.floor(t), i + 9)))));
  const disk = (id, name, k, bus, size, free, letters, r, w, tp) => { const a = burst(Math.floor(t), id + 4, 40, 11) * r, b = burst(Math.floor(t), id + 9, 26, 8) * w; return { id, name, kind: k, bus, health: 'Healthy', size, read: a, write: b, totalRead: 41e12, totalWritten: 28e12, active: Math.min(100, (a / r + b / w) * 60), queue: .2, readOps: a / 65536, writeOps: b / 65536, latency: a + b ? .12 : 0, temp: tp + 3 * Math.sin(t / 60), life: 94, volumes: letters.map(l => ({ letter: l, label: '', format: 'NTFS', size: size / letters.length * .93, free: free / letters.length })), smart: [] }; };
  const disks = lap ? [disk(0, 'Samsung PM9A1 1TB', 'nvme', 'NVMe', 1024e9, 310 * GB, ['C:'], 9e8, 4e8, 41)] : [disk(0, 'KINGSTON SNV3S1000G', 'nvme', 'NVMe', 1e12, 286 * GB, ['C:'], 14e8, 5e8, 47), disk(1, 'KINGSTON SNV2S1000G', 'nvme', 'NVMe', 1e12, 122 * GB, ['D:'], 6e8, 3e8, 43), disk(2, 'Samsung SSD 860 EVO 500GB', 'ssd', 'SATA', 5e11, 204 * GB, ['E:'], 3e8, 1e8, 34), disk(3, 'WDC WDS500G2B0A', 'ssd', 'SATA', 5e11, 61 * GB, ['F:'], 2e8, 2e8, 36)];
  const total = m.dimms.reduce((a, d) => a + d.size, 0), used = total * wob(.48, .57, t, 90), down = 2.4e6 * wob(.05, 1, t, 9) + 4.2e7 * burst(Math.floor(t), 5, 60, 22), up = 3.1e5 * wob(.1, 1, t, 7) + 3e6 * burst(Math.floor(t), 6, 45, 9);
  const cpuT = lap ? null : 46 + load * .36, f = (n, v) => ({ name: n, value: Math.round(v), max: v * 1.3 });
  const gpus = [lap ? { id: 'i', name: 'Intel Arc Graphics', vendor: 'Intel', integrated: true, load: gl * .4, clock: 1250, vramUsed: 1.4 * GB, vramTotal: 16 * GB, fans: [], fanDuty: [], engines: [] }
    : { id: 'g', name: 'AMD Radeon RX 9070', vendor: 'AMD', load: gl, temp: 38 + gl * .28, hotSpot: 44 + gl * .42, memTemp: 62 + gl * .2, clock: 1180 + gl * 16, memClock: 2518, power: 28 + gl * 1.9, voltage: .92, vramUsed: (4.1 + gl * .05) * GB, vramTotal: 16 * GB, pcieRx: 1e8, pcieTx: 4e7, fans: [f('GPU Fan', 620 + gl * 9)], fanDuty: [{ name: 'GPU Fan', value: 20 + gl * .3 }], engines: [['3D', gl], ['Copy', 3], ['Video Decode', 11], ['Video Encode', 0]].map(([name, value]) => ({ name, value })) }];
  const P = (name, count, cpu, mem, io, gpu) => ({ name, count, cpu: Math.max(0, cpu * (.6 + .8 * noise(Math.floor(t), name.length))), memory: mem * GB, io: io * noise(Math.floor(t), name.length + 3), gpu, vram: 0, threads: count * 21, handles: count * 510 });
  const x = {
    time: now, cpu: { load, threads, clocks: lap ? [] : Array.from({ length: m.cpuCores }, (_, i) => 4650 + 760 * noise(Math.floor(t), i + 40)), clock: 4980 + 300 * noise(Math.floor(t), 8), temp: cpuT, power: lap ? null : 24 + load * .62, voltage: lap ? null : 1.18 + load * .0012, temps: [], powers: [], voltages: [], queue: 1, contextSwitches: 24000, interrupt: .3, dpc: .4 },
    gpus, memory: { total, used, available: total - used, cached: 9.8 * GB, commit: used * 1.3, commitLimit: total * 1.5, paged: 1.1 * GB, nonpaged: .9 * GB, pageFaults: 9000, pagesPerSec: 12, temps: [] },
    disks, nets: [{ id: 'n', name: lap ? 'Wi-Fi' : 'Ethernet', adapter: lap ? 'Intel Wi-Fi 7 BE200' : 'Realtek Gaming 2.5GbE', kind: lap ? 'wifi' : 'ethernet', primary: true, physical: true, down, up, received: 84 * GB, sent: 11 * GB, linkSpeed: lap ? 1.2e9 : 1e9, ip: '192.168.1.24', gateway: '192.168.1.1', dns: '192.168.1.1', mac: '00-00-5E-00-53-01', driver: '', mtu: 1500, errors: 0, discards: 0, gatewayLatency: .6 }],
    board: lap ? { temps: [], fans: [], fanDuty: [], voltages: [], liquid: [] } : { temps: [{ name: 'Motherboard', value: 36 }, { name: 'VRM', value: 44 + load * .16 }, { name: 'Chipset', value: 53 }], fans: [f('CPU Fan', 760 + load * 11), f('Chassis Fan #1', 640 + load * 4), f('Chassis Fan #2', 655 + load * 4), f('Chassis Fan #3', 702 + load * 3)], fanDuty: [{ name: 'CPU Fan', value: 34 + load * .4 }], voltages: [{ name: '+12V', value: 12.096 }, { name: '+5V', value: 5.02 }, { name: '+3.3V', value: 3.328 }, { name: 'CMOS Battery', value: 3.1 }], liquid: [] },
    battery: lap ? { charge: 71, pluggedIn: false, rate: -18.4, voltage: 15.4, wear: 6, minutesLeft: 164 } : null,
    activity: { processes: 312, threads: 5184, handles: 158200, tcpConnections: 146, uptimeSeconds: 214000 + t % 1e5, top: [P('blender', 1, 11.8, 3.1, 2e6, 41), P('chrome', 28, 4.2, 3.6, 9e5, 6), P('Code', 14, 2.1, 1.9, 4e5, 2), P('dwm', 1, 1.3, .21, 0, 5), P('claude', 9, 1.2, 1.1, 2e5, 1), P('docker', 6, .9, 1.4, 1e6, 0), P('Spotify', 5, .5, .42, 5e4, 1), P('steam', 7, .3, .38, 3e5, 0), P('MsMpEng', 1, .3, .31, 7e5, 0), P('explorer', 2, .2, .28, 0, 0), P('SystemLens', 6, .3, .19, 0, 1), P('OneDrive', 1, .1, .16, 2e4, 0), P('System', 1, .4, .02, 6e5, 0), P('postgres', 8, .1, .24, 1e5, 0)] },
    events: [{ time: now - 3.1e6, source: 'Disk', id: 51, level: 'Error', count: 1, message: 'An error was detected on device during a paging operation.' }, { time: now - 5.2e7, source: 'Service Control Manager', id: 7031, level: 'Error', count: 3, message: 'The Print Spooler service terminated unexpectedly.' }, { time: now - 9.6e7, source: 'Microsoft-Windows-DNS-Client', id: 1014, level: 'Error', count: 12, message: 'Name resolution timed out after none of the configured servers responded.' }, { time: now - 2.6e8, source: 'Microsoft-Windows-Kernel-Power', id: 41, level: 'Critical', count: 1, message: 'The system rebooted without cleanly shutting down first.' }],
  };
  x.series = { cpu: load, mem: used / total * 100, g0: gpus[0].load, 'n:n:d': down, 'n:n:u': up, ...(cpuT ? { cpuT, cpuP: x.cpu.power, cpuC: x.cpu.clock, g0T: gpus[0].temp, g0P: gpus[0].power, g0V: gpus[0].vramUsed } : {}) };
  for (const d of disks) { x.series[`d${d.id}r`] = d.read; x.series[`d${d.id}w`] = d.write; x.series[`d${d.id}T`] = d.temp; }
  x.gpus.forEach((g, i) => g.fans.forEach((f, j) => { x.series[`g${i}F${j}`] = f.value; }));
  for (const q of x.board.fans) x.series['f:' + q.name] = q.value;
  for (const q of x.board.temps) x.series['t:' + q.name] = q.value;
  return x;
}
