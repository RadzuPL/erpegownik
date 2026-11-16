import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';

/**
 * CPU and memory of the container, read from its cgroup, so that the admin page can show them.
 *
 * Docker's own numbers come from the same files. CPU is in percent of one core, as `docker stats` gives it: 100% is
 * one full core, and a busy container with two cores can show 200%. Memory leaves out the page cache that Linux can
 * drop at any time, again as `docker stats` does. Without a readable cgroup (running outside a container) the
 * process's own CPU time and memory are used.
 */

const INTERVAL_MS = 2000;
const WINDOW_SECONDS = 600; // how far back the peak looks
const AVERAGE_SECONDS = 60;
const HISTORY_POINTS = 90; // three minutes at one sample every two seconds

export type LoadSource = 'cgroup2' | 'cgroup1' | 'process';

export interface LoadSnapshot {
  source: LoadSource;
  /** Percent of one core, latest sample; null before the first sample. */
  cpu: number | null;
  cpuAverage: number | null;
  cpuPeak: number | null;
  memoryMb: number;
  cores: number;
  history: { cpu: number[]; memoryMb: number[] };
}

export interface LoadReader {
  kind: LoadSource;
  cpuSeconds(): number;
  memoryBytes(): number;
}

const read = (path: string): string | null => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
};

const digits = (text: string | null): number | null => (text && /^\s*\d+\s*$/.test(text) ? Number(text) : null);

function statValue(text: string | null, key: string): number | null {
  for (const line of (text ?? '').split('\n')) {
    const [name, value] = line.split(' ');
    if (name === key && value !== undefined && /^\d+$/.test(value.trim())) return Number(value);
  }
  return null;
}

const V1_CPU = ['cpuacct', 'cpu,cpuacct', 'cpu/cpuacct'];

/** Picks where the numbers come from: the cgroup v2 or v1 files under `root`, else the process itself. */
export function createReader(root = '/sys/fs/cgroup'): LoadReader {
  const processCpu = (): number => {
    const u = process.cpuUsage();
    return (u.user + u.system) / 1e6;
  };
  const processMemory = (): number => process.memoryUsage().rss;

  if (statValue(read(`${root}/cpu.stat`), 'usage_usec') !== null) {
    return {
      kind: 'cgroup2',
      cpuSeconds: () => (statValue(read(`${root}/cpu.stat`), 'usage_usec') ?? 0) / 1e6,
      memoryBytes: () => {
        const used = digits(read(`${root}/memory.current`));
        if (used === null) return processMemory();
        return Math.max(0, used - (statValue(read(`${root}/memory.stat`), 'inactive_file') ?? 0));
      },
    };
  }
  const v1 = V1_CPU.find((d) => digits(read(`${root}/${d}/cpuacct.usage`)) !== null);
  if (v1) {
    return {
      kind: 'cgroup1',
      cpuSeconds: () => (digits(read(`${root}/${v1}/cpuacct.usage`)) ?? 0) / 1e9,
      memoryBytes: () => {
        const used = digits(read(`${root}/memory/memory.usage_in_bytes`));
        if (used === null) return processMemory();
        return Math.max(0, used - (statValue(read(`${root}/memory/memory.stat`), 'total_inactive_file') ?? 0));
      },
    };
  }
  return { kind: 'process', cpuSeconds: processCpu, memoryBytes: processMemory };
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Samples the CPU every couple of seconds and remembers the last ten minutes. */
export class LoadMonitor {
  private samples: Array<{ at: number; cpu: number; memoryMb: number }> = [];
  private last: { at: number; cpu: number };
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly reader: LoadReader = createReader(),
    private readonly now: () => number = () => performance.now() / 1000,
  ) {
    this.last = { at: this.now(), cpu: reader.cpuSeconds() };
  }

  sample(): void {
    const at = this.now();
    const cpu = this.reader.cpuSeconds();
    const elapsed = at - this.last.at;
    const before = this.last.cpu;
    this.last = { at, cpu };
    if (elapsed <= 0) return;
    this.samples.push({ at, cpu: Math.max(0, ((cpu - before) / elapsed) * 100), memoryMb: Math.round(this.reader.memoryBytes() / 1048576) });
    while (this.samples.length > 0 && at - this.samples[0]!.at > WINDOW_SECONDS) this.samples.shift();
  }

  snapshot(): LoadSnapshot {
    const at = this.now();
    const s = this.samples;
    const recent = s.filter((x) => at - x.at <= AVERAGE_SECONDS);
    const tail = s.slice(-HISTORY_POINTS);
    return {
      source: this.reader.kind,
      cpu: s.length ? round1(s[s.length - 1]!.cpu) : null,
      cpuAverage: recent.length ? round1(recent.reduce((a, x) => a + x.cpu, 0) / recent.length) : null,
      cpuPeak: s.length ? round1(Math.max(...s.map((x) => x.cpu))) : null,
      memoryMb: Math.round(this.reader.memoryBytes() / 1048576),
      cores: availableParallelism(),
      history: { cpu: tail.map((x) => round1(x.cpu)), memoryMb: tail.map((x) => x.memoryMb) },
    };
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      try {
        this.sample();
      } catch {
        /* a failed reading is skipped; the next tick tries again */
      }
    }, INTERVAL_MS);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
