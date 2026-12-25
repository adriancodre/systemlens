using System.Diagnostics;

namespace SystemLens.Monitoring;

/// <summary>Reads every process with a single system call, then groups them by program name.</summary>
internal sealed unsafe class ProcessReader
{
    private const int SystemProcessInformation = 5;
    private byte[] _buffer = new byte[1024 * 1024];
    private Dictionary<(int, long), (long Cpu, long Io)> _previous = [];
    private long _previousTime;

    public int Processes { get; private set; }
    public int Threads { get; private set; }
    public int Handles { get; private set; }

    public List<ProcessRow> Read(IReadOnlyDictionary<int, float> gpu, IReadOnlyDictionary<int, double> vram, int limit)
    {
        int status;
        while (true)
        {
            fixed (byte* p = _buffer) status = Native.NtQuerySystemInformation(SystemProcessInformation, p, _buffer.Length, out var needed);
            if (status != unchecked((int)0xC0000004)) break;
            _buffer = new byte[_buffer.Length * 2];
        }
        if (status != 0) return [];

        var now = Stopwatch.GetTimestamp();
        var elapsed = _previousTime == 0 ? 0 : (now - _previousTime) / (double)Stopwatch.Frequency;
        _previousTime = now;

        var current = new Dictionary<(int, long), (long, long)>(_previous.Count + 16);
        var groups = new Dictionary<string, ProcessRow>(StringComparer.OrdinalIgnoreCase);
        int processes = 0, threads = 0, handles = 0;

        fixed (byte* start = _buffer)
        {
            var p = start;
            while (true)
            {
                var pid = (int)*(long*)(p + 80);
                var threadCount = *(int*)(p + 4);
                var handleCount = *(int*)(p + 96);
                processes++; threads += threadCount; handles += handleCount;

                if (pid != 0)
                {
                    var key = (pid, *(long*)(p + 32));
                    var cpu = *(long*)(p + 40) + *(long*)(p + 48);
                    var io = *(long*)(p + 232) + *(long*)(p + 240);
                    current[key] = (cpu, io);

                    var length = *(ushort*)(p + 56) / 2;
                    var name = length > 0 ? new string(*(char**)(p + 64), 0, length) : "System";
                    if (name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) name = name[..^4];

                    if (!groups.TryGetValue(name, out var row)) groups[name] = row = new ProcessRow { Name = name };
                    row.Count++;
                    row.Threads += threadCount;
                    row.Handles += handleCount;
                    row.Memory += *(long*)(p + 8);
                    if (elapsed > 0 && _previous.TryGetValue(key, out var before))
                    {
                        row.Cpu += (float)((cpu - before.Cpu) / 1e7 / elapsed / Environment.ProcessorCount * 100);
                        row.Io += Math.Max(0, io - before.Io) / elapsed;
                    }
                    if (gpu.TryGetValue(pid, out var g)) row.Gpu += g;
                    if (vram.TryGetValue(pid, out var v)) row.Vram += v;
                }

                var next = *(int*)p;
                if (next == 0) break;
                p += next;
            }
        }

        _previous = current;
        (Processes, Threads, Handles) = (processes, threads, handles);

        // Keep whatever ranks high on any of the columns, so each sort order in the interface has its real leaders.
        var keep = new HashSet<ProcessRow>();
        foreach (var order in new Func<ProcessRow, double>[] { r => r.Cpu, r => r.Memory, r => r.Io, r => r.Gpu })
            keep.UnionWith(groups.Values.OrderByDescending(order).Take(limit));
        foreach (var row in keep)
        {
            row.Cpu = MathF.Round(Math.Clamp(row.Cpu, 0, 100), 1);
            row.Gpu = MathF.Round(Math.Clamp(row.Gpu, 0, 100), 1);
            row.Io = Math.Round(row.Io);
        }
        return [.. keep.OrderByDescending(r => r.Cpu).ThenByDescending(r => r.Memory)];
    }
}
