using System.Diagnostics.Eventing.Reader;
using System.Text.RegularExpressions;

namespace SystemLens.Monitoring;

public sealed record History(long[] Times, Dictionary<string, float?[]> Series);

/// <summary>
/// Two loops: a fast one that takes a snapshot every interval, and a slow one for things that cost more or change rarely
/// (SMART, volumes, adapters, the event log).
/// </summary>
internal sealed class Sampler : IDisposable
{
    private const int HistoryLimit = 3600;
    private static readonly string[] Counters =
    [
        @"\System\Context Switches/sec", @"\System\Processor Queue Length", @"\Processor Information(_Total)\% Interrupt Time",
        @"\Processor Information(_Total)\% DPC Time", @"\Processor Information(_Total)\% Processor Performance",
        @"\Processor Information(_Total)\Processor Frequency", @"\Memory\Page Faults/sec", @"\Memory\Pages/sec",
        @"\Memory\Cache Bytes", @"\Memory\Standby Cache Normal Priority Bytes", @"\Memory\Standby Cache Reserve Bytes", @"\Memory\Standby Cache Core Bytes",
        @"\Thermal Zone Information(*)\Temperature",
    ];

    private readonly HardwareReader _hardware = new();
    private readonly DiskReader _disks = new();
    private readonly NetReader _nets = new();
    private readonly ProcessReader _processes = new();
    private readonly List<(long Time, Dictionary<string, float> Values)> _history = [];
    private readonly CancellationTokenSource _stop = new();
    private readonly ManualResetEventSlim _wake = new();
    private readonly FrameCounter _frames = new();
    private PdhQuery? _counters, _gpuCounters;
    private volatile List<EventRow> _events = [];
    private Dictionary<int, float> _gpuByProcess = [];
    private Dictionary<int, double> _vramByProcess = [];
    private int _tick;

    public MachineInfo Machine { get; private set; } = new();
    public volatile int IntervalMs = 1000;
    public volatile bool WantSensors;
    public event Action<string, string>? Progress;   // step, what was found
    public event Action? Ready;
    public event Action<Snapshot>? Sampled;

    public void Start()
    {
        new Thread(Run) { IsBackground = true, Name = "Sampler" }.Start();
    }

    private void Run()
    {
        try
        {
            Step("Windows", () => { Machine = MachineReader.Read(); return Machine.Os; });
            Step("Counters", () => { _counters = new PdhQuery(Counters); _gpuCounters = new PdhQuery(@"\GPU Engine(*)\Utilization Percentage", @"\GPU Process Memory(*)\Dedicated Usage"); return ""; });
            Step("Sensors", () => { _hardware.Open(); return ""; });
            foreach (var (name, enable) in HardwareReader.Groups) Step(name, () => string.Join(", ", _hardware.Enable(enable)));
            Step("Storage", () =>
            {
                _hardware.OpenStorage();
                _disks.Refresh(_hardware.ReadStorage());
                var count = _disks.Read().Count;
                return count == 1 ? "1 drive" : $"{count} drives";
            });
            Step("Network", () => { _nets.Refresh(); return _nets.Read().FirstOrDefault()?.Adapter ?? ""; });
            _frames.Start();
            Take(); // primes every counter that needs two readings
            Thread.Sleep(350);
        }
        catch (Exception e) { Log.Once("start", e); }

        new Thread(RunSlow) { IsBackground = true, Name = "Sampler slow", Priority = ThreadPriority.BelowNormal }.Start();
        var first = Take();
        Ready?.Invoke();
        Sampled?.Invoke(first);

        var watch = System.Diagnostics.Stopwatch.StartNew();
        while (!_stop.IsCancellationRequested)
        {
            var wait = IntervalMs - (int)watch.ElapsedMilliseconds;
            if (wait > 0 && _stop.Token.WaitHandle.WaitOne(wait)) return;
            watch.Restart();
            try { Sampled?.Invoke(Take()); } catch (Exception e) { Log.Once("sample", e); }
        }
    }

    private void Step(string name, Func<string> work)
    {
        Progress?.Invoke(name, "");
        var found = "";
        try { found = work(); } catch (Exception e) { Log.Once("start " + name, e); }
        Progress?.Invoke(name, found.Length == 0 ? "-" : found);
    }

    private void RunSlow()
    {
        for (var round = 0; !_stop.IsCancellationRequested; round++)
        {
            try { _nets.Refresh(); } catch (Exception e) { Log.Once("network", e); }
            if (round % 6 == 0) try { _disks.Refresh(_hardware.ReadStorage()); } catch (Exception e) { Log.Once("storage", e); }
            if (round % 12 == 0) try { _events = ReadEvents(); } catch (Exception e) { Log.Once("events", e); }
            if (_stop.Token.WaitHandle.WaitOne(5000)) return;
        }
    }

    private static List<EventRow> ReadEvents()
    {
        // The same failure is often logged dozens of times, so events are grouped by source and number, newest first.
        var rows = new Dictionary<(string, int), EventRow>();
        var query = new EventLogQuery("System", PathType.LogName, "*[System[(Level=1 or Level=2) and TimeCreated[timediff(@SystemTime) <= 604800000]]]") { ReverseDirection = true };
        using var reader = new EventLogReader(query);
        for (var i = 0; i < 1000 && reader.ReadEvent() is { } record; i++)
            using (record)
            {
                var key = (record.ProviderName ?? "", record.Id);
                if (rows.TryGetValue(key, out var known)) { rows[key] = known with { Count = known.Count + 1 }; continue; }
                string? text = null;
                try { text = record.FormatDescription(); } catch (EventLogException) { }
                text = Regex.Replace(text ?? $"Event {record.Id}", @"\s+", " ").Trim();
                rows[key] = new EventRow(new DateTimeOffset(record.TimeCreated ?? DateTime.Now).ToUnixTimeMilliseconds(), key.Item1, record.Id,
                    record.Level == 1 ? "Critical" : "Error", text.Length > 400 ? text[..400] : text, 1);
            }
        return [.. rows.Values.OrderByDescending(r => r.Time)];
    }

    private Snapshot Take()
    {
        var x = new Snapshot { Time = DateTimeOffset.Now.ToUnixTimeMilliseconds() };
        _hardware.Fill(x);
        Counter(x);
        Memory(x.Memory);
        x.Disks = _disks.Read();
        x.Nets = _nets.Read();
        x.Events = _events;
        if (_tick++ % 2 == 0) GpuByProcess(x);
        foreach (var gpu in x.Gpus) gpu.Engines = [.. gpu.Engines.OrderByDescending(e => e.Value).Take(8)];
        x.Game = _frames.Read(x.Gpus.Max(g => g.Load) ?? 0, _gpuByProcess);
        x.Activity.Top = _processes.Read(_gpuByProcess, _vramByProcess, 25);
        (x.Activity.Processes, x.Activity.Threads, x.Activity.Handles) = (_processes.Processes, _processes.Threads, _processes.Handles);
        x.Activity.TcpConnections = _nets.TcpConnections;
        x.Activity.UptimeSeconds = Environment.TickCount64 / 1000.0;
        if (WantSensors) x.Sensors = _hardware.Everything();

        x.Series = Series(x);
        lock (_history)
        {
            _history.Add((x.Time, x.Series));
            if (_history.Count > HistoryLimit + 200) _history.RemoveRange(0, 200);
        }
        return x;
    }

    private void Counter(Snapshot x)
    {
        if (_counters is not { } q || !q.Collect()) return;
        float? F(string path) => q.Value(path) is { } v && double.IsFinite(v) ? MathF.Round((float)v, 2) : null;
        var cpu = x.Cpu;
        cpu.ContextSwitches = F(Counters[0]);
        cpu.Queue = F(Counters[1]);
        cpu.Interrupt = F(Counters[2]);
        cpu.Dpc = F(Counters[3]);
        // Without the sensor driver the clock is still known from the ratio Windows keeps.
        if (cpu.Clock is null && F(Counters[4]) is { } performance && F(Counters[5]) is { } frequency && frequency > 0) cpu.Clock = MathF.Round(performance / 100 * frequency);
        x.Memory.PageFaults = F(Counters[6]);
        x.Memory.PagesPerSec = F(Counters[7]);
        x.Memory.Cached = Enumerable.Range(8, 4).Sum(i => q.Value(Counters[i]) ?? 0);
        // ACPI thermal zones are often fixed values, so they only show when there is nothing better.
        if (x.Board.Temps.Count == 0)
            foreach (var (name, kelvin) in q.Values(Counters[12]))
                if (kelvin - 273.15 is > 10 and < 115 and var c) x.Board.Temps.Add(new Reading("Thermal zone " + name.Split('.')[^1].Trim('\\', '_').ToLowerInvariant(), MathF.Round((float)c, 1)));
    }

    private void GpuByProcess(Snapshot x)
    {
        if (_gpuCounters is not { } q || !q.Collect()) return;
        var engines = new Dictionary<(int Pid, string Type), double>();
        foreach (var (name, value) in q.Values(@"\GPU Engine(*)\Utilization Percentage"))
        {
            if (value <= 0 || Pid(name) is not { } pid) continue;
            var type = name[(name.IndexOf("engtype_", StringComparison.Ordinal) + 8)..];
            engines[(pid, type)] = engines.GetValueOrDefault((pid, type)) + value;
        }
        // Same rule as Task Manager: a program's graphics load is its busiest engine, not the sum of them.
        _gpuByProcess = engines.GroupBy(e => e.Key.Pid).ToDictionary(g => g.Key, g => (float)g.Max(e => e.Value));
        var memory = new Dictionary<int, double>();
        foreach (var (name, value) in q.Values(@"\GPU Process Memory(*)\Dedicated Usage"))
            if (value > 0 && Pid(name) is { } pid) memory[pid] = memory.GetValueOrDefault(pid) + value;
        _vramByProcess = memory;

        if (x.Gpus.Count == 1 && x.Gpus[0].Load is null && engines.Count > 0)
            x.Gpus[0].Load = (float)Math.Min(100, engines.GroupBy(e => e.Key.Type).Max(g => g.Sum(e => e.Value)));
    }

    private static int? Pid(string instance)
    {
        if (!instance.StartsWith("pid_", StringComparison.Ordinal)) return null;
        var end = instance.IndexOf('_', 4);
        return end > 0 && int.TryParse(instance.AsSpan(4, end - 4), out var pid) ? pid : null;
    }

    private static unsafe void Memory(MemorySample m)
    {
        var status = new Native.MemoryStatusEx { Length = (uint)sizeof(Native.MemoryStatusEx) };
        if (Native.GlobalMemoryStatusEx(ref status)) (m.Total, m.Available, m.Used) = (status.TotalPhys, status.AvailPhys, status.TotalPhys - status.AvailPhys);
        if (!Native.GetPerformanceInfo(out var info, (uint)sizeof(Native.PerformanceInformation))) return;
        double page = info.PageSize;
        (m.Commit, m.CommitLimit, m.Paged, m.Nonpaged) = (info.CommitTotal * page, info.CommitLimit * page, info.KernelPaged * page, info.KernelNonpaged * page);
    }

    private static Dictionary<string, float> Series(Snapshot x)
    {
        var s = new Dictionary<string, float>();
        void Add(string key, double? value) { if (value is { } v && double.IsFinite(v)) s[key] = MathF.Round((float)v, 1); }
        Add("cpu", x.Cpu.Load); Add("cpuT", x.Cpu.Temp); Add("cpuP", x.Cpu.Power); Add("cpuC", x.Cpu.Clock);
        Add("fps", x.Game?.Fps);
        if (x.Memory.Total > 0) Add("mem", x.Memory.Used / x.Memory.Total * 100);
        for (var i = 0; i < x.Gpus.Count; i++)
        {
            var g = x.Gpus[i];
            Add($"g{i}", g.Load); Add($"g{i}T", g.Temp); Add($"g{i}P", g.Power); Add($"g{i}V", g.VramUsed);
            for (var j = 0; j < g.Fans.Count; j++) Add($"g{i}F{j}", g.Fans[j].Value);
        }
        foreach (var d in x.Disks) { Add($"d{d.Id}r", d.Read); Add($"d{d.Id}w", d.Write); Add($"d{d.Id}T", d.Temp); }
        for (var i = 0; i < x.Nets.Count; i++) { Add($"n:{x.Nets[i].Id}:d", x.Nets[i].Down); Add($"n:{x.Nets[i].Id}:u", x.Nets[i].Up); }
        foreach (var fan in x.Board.Fans) Add("f:" + fan.Name, fan.Value);
        foreach (var temp in x.Board.Temps) Add("t:" + temp.Name, temp.Value);
        return s;
    }

    public History ReadHistory()
    {
        lock (_history)
        {
            var keys = _history.SelectMany(h => h.Values.Keys).Distinct().ToList();
            return new History([.. _history.Select(h => h.Time)],
                keys.ToDictionary(k => k, k => _history.Select(h => h.Values.TryGetValue(k, out var v) ? v : (float?)null).ToArray()));
        }
    }

    public void Dispose()
    {
        _stop.Cancel();
        _frames.Dispose();
        _hardware.Dispose();
        _disks.Dispose();
        _counters?.Dispose();
        _gpuCounters?.Dispose();
    }
}
