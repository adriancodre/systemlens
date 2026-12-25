using LibreHardwareMonitor.Hardware;
using System.Text.RegularExpressions;

namespace SystemLens.Monitoring;

/// <summary>
/// Everything that comes from LibreHardwareMonitor. Sensor names differ by vendor and model, so each reading is looked up
/// through a list of candidates and is left empty when none exists.
/// </summary>
internal sealed class HardwareReader : IDisposable
{
    private readonly Computer _computer = new();
    private readonly Computer _storage = new();
    private readonly HashSet<string> _spun = [];
    private readonly object _gate = new();
    private int _tick;

    public static readonly (string Name, Action<Computer> Enable)[] Groups =
    [
        ("Processor", c => c.IsCpuEnabled = true),
        ("Graphics", c => c.IsGpuEnabled = true),
        ("Memory", c => c.IsMemoryEnabled = true),
        ("Motherboard", c => c.IsMotherboardEnabled = true),
        ("Controllers", c => { c.IsControllerEnabled = true; c.IsPsuEnabled = true; c.IsBatteryEnabled = true; }),
    ];

    public void Open() => _computer.Open();

    public List<string> Enable(Action<Computer> enable)
    {
        var before = _computer.Hardware.Select(h => h.Identifier.ToString()).ToHashSet();
        enable(_computer);
        return [.. _computer.Hardware.Where(h => !before.Contains(h.Identifier.ToString())).Select(h => h.Name).Distinct()];
    }

    public void OpenStorage() { _storage.Open(); _storage.IsStorageEnabled = true; }

    private static IEnumerable<ISensor> Sensors(IHardware hardware) => hardware.Sensors.Concat(hardware.SubHardware.SelectMany(Sensors));
    private static bool Ok(ISensor s) => s.Value is { } v && float.IsFinite(v);
    private static Reading ToReading(ISensor s) => new(s.Name, R(s.Value!.Value), s.Min is { } a && float.IsFinite(a) ? R(a) : null, s.Max is { } b && float.IsFinite(b) ? R(b) : null);
    private static float R(float v) => MathF.Round(v, Math.Abs(v) < 10 ? 3 : 1);

    private static float? Pick(IEnumerable<ISensor> sensors, SensorType type, params string[] names)
    {
        var all = sensors.Where(s => s.SensorType == type && Ok(s)).ToList();
        foreach (var name in names)
            if (all.FirstOrDefault(s => Regex.IsMatch(s.Name, name, RegexOptions.IgnoreCase)) is { } hit && !(type is SensorType.Temperature or SensorType.Clock or SensorType.Voltage && hit.Value <= 0))
                return R(hit.Value!.Value);
        return null;
    }

    private static List<Reading> All(IEnumerable<ISensor> sensors, SensorType type, Func<ISensor, bool>? where = null) =>
        [.. sensors.Where(s => s.SensorType == type && Ok(s) && (where?.Invoke(s) ?? true)).Select(ToReading)];

    private static void Update(IHardware hardware)
    {
        try { hardware.Update(); } catch (Exception e) { Log.Once("sensor " + hardware.Name, e); }
        foreach (var sub in hardware.SubHardware) Update(sub);
    }

    public void Fill(Snapshot x)
    {
        lock (_gate)
        {
            foreach (var hardware in _computer.Hardware)
            {
                // Memory module sensors sit on a slow bus and barely move.
                if (hardware.HardwareType is HardwareType.Memory or HardwareType.Battery && _tick % 5 != 0) continue;
                Update(hardware);
            }
            _tick++;
        }

        foreach (var hardware in _computer.Hardware)
        {
            var all = Sensors(hardware).ToList();
            switch (hardware.HardwareType)
            {
                case HardwareType.Cpu: Cpu(x.Cpu, all); break;
                case HardwareType.GpuAmd or HardwareType.GpuNvidia or HardwareType.GpuIntel: x.Gpus.Add(Gpu(hardware, all)); break;
                case HardwareType.Memory: x.Memory.Temps.AddRange(All(all, SensorType.Temperature, s => s.Value is > 1 and < 110 && !Regex.IsMatch(s.Name, "limit|resolution|critical|low|high", RegexOptions.IgnoreCase))); break;
                case HardwareType.Motherboard or HardwareType.SuperIO or HardwareType.EmbeddedController: Board(x.Board, all); break;
                case HardwareType.Cooler or HardwareType.Psu:
                    Board(x.Board, all);
                    break;
                case HardwareType.Battery: x.Battery ??= Battery(all); break;
            }
        }
        // The board measures the voltage that reaches the processor; the processor itself often only knows the one it asked for.
        if (x.Board.Voltages.FirstOrDefault(v => Regex.IsMatch(v.Name, "^(Vcore|CPU Vcore|CPU Core)$", RegexOptions.IgnoreCase)) is { Value: > .3f and < 2.5f } core) x.Cpu.Voltage = core.Value;
        // Discrete cards first; the order must be stable because history keys use the position.
        x.Gpus = [.. x.Gpus.OrderBy(g => g.Integrated)];
    }

    private static void Cpu(CpuSample cpu, List<ISensor> all)
    {
        cpu.Load = Pick(all, SensorType.Load, "^CPU Total$") ?? 0;
        cpu.Threads.AddRange(all.Where(s => s.SensorType == SensorType.Load && Ok(s) && Regex.IsMatch(s.Name, @"^CPU Core #\d+")).Select(s => R(s.Value!.Value)));
        cpu.Clocks.AddRange(all.Where(s => s.SensorType == SensorType.Clock && Ok(s) && Regex.IsMatch(s.Name, @"^(CPU |P-|E-|LP-?E-)?Core #\d+$")).Select(s => R(s.Value!.Value)).Where(v => v > 0));
        if (cpu.Clocks.Count > 0) cpu.Clock = cpu.Clocks.Max();
        cpu.Temp ??= Pick(all, SensorType.Temperature, @"Tctl/Tdie", "^CPU Package", "Tdie", "Tctl", "Core Max", "Core Average", "Core");
        cpu.Power ??= Pick(all, SensorType.Power, "^(CPU )?Package", "CPU");
        // Without the driver these registers read as zero, and the voltage computed from them is nonsense.
        if (cpu.Temp is null && cpu.Power is null or 0) { cpu.Power = null; cpu.Clocks.Clear(); cpu.Clock = null; return; }
        cpu.Voltage ??= Pick(all, SensorType.Voltage, @"^Core \(SVI", "^CPU Core$");
        cpu.Temps.AddRange(All(all, SensorType.Temperature, s => s.Value is > 1 and < 130 && !s.Name.Contains("Distance")));
        cpu.Powers.AddRange(All(all, SensorType.Power));
        cpu.Voltages.AddRange(All(all, SensorType.Voltage, s => s.Value > .05f));
    }

    private static GpuSample Gpu(IHardware hardware, List<ISensor> all)
    {
        const float mb = 1024 * 1024;
        var used = Pick(all, SensorType.SmallData, "^GPU Memory Used", "D3D Dedicated Memory Used", "D3D Shared Memory Used");
        var total = Pick(all, SensorType.SmallData, "^GPU Memory Total", "D3D Dedicated Memory (Total|Limit)", "D3D Shared Memory (Total|Limit)");
        var engines = All(all, SensorType.Load, s => s.Name.StartsWith("D3D ")).Select(r => r with { Name = r.Name[4..] })
            .GroupBy(r => r.Name).Select(g => g.MaxBy(r => r.Value)!).ToList();
        var name = Regex.Replace(hardware.Name, @"\((R|TM)\)", "").Trim();
        var gpu = new GpuSample
        {
            Id = hardware.Identifier.ToString(), Name = name,
            Vendor = hardware.HardwareType switch { HardwareType.GpuAmd => "AMD", HardwareType.GpuNvidia => "NVIDIA", _ => "Intel" },
            Load = Pick(all, SensorType.Load, "^GPU Core$", "^D3D 3D$") ?? engines.FirstOrDefault()?.Value,
            Temp = Pick(all, SensorType.Temperature, "^GPU Core$", "^GPU( Package)?$", "GPU VR SoC"),
            HotSpot = Pick(all, SensorType.Temperature, "Hot ?Spot"),
            MemTemp = Pick(all, SensorType.Temperature, "Memory Junction", "GPU Memory"),
            Clock = Pick(all, SensorType.Clock, "^GPU Core$", "^GPU Core"),
            MemClock = Pick(all, SensorType.Clock, "^GPU Memory$"),
            Power = Pick(all, SensorType.Power, "^GPU Package", "^GPU Total", "^GPU Power", "^GPU Core", "GPU"),
            Voltage = Pick(all, SensorType.Voltage, "^GPU Core$", "GPU"),
            VramUsed = used * mb, VramTotal = total * mb,
            Fps = all.FirstOrDefault(s => s.SensorType == SensorType.Factor && s.Name.Contains("FPS") && s.Value > 0)?.Value,
            PcieRx = Pick(all, SensorType.Throughput, "PCIe Rx"), PcieTx = Pick(all, SensorType.Throughput, "PCIe Tx"),
            Fans = All(all, SensorType.Fan), FanDuty = All(all, SensorType.Control), Engines = engines,
        };
        gpu.Integrated = gpu.Vendor switch
        {
            "NVIDIA" => false,
            "AMD" => Regex.IsMatch(name, @"^AMD Radeon(\s+Graphics|\s+Vega \d+ Graphics|\s+\d{3}M)?$") || (total is { } t && t < 1024),
            _ => !Regex.IsMatch(name, @"Arc.*\b[AB]\d{3}"),
        };
        return gpu;
    }

    /// <summary>
    /// ASUS wires its Nuvoton chips the same way on every recent board, but the sensor library only names the models it knows.
    /// For the others these inputs would be bare numbers. A supply rail is only believed when the result is near its own value.
    /// </summary>
    private static Reading? Asus(ISensor s)
    {
        if (!s.Name.Contains('#') || !Regex.IsMatch(s.Hardware.Name, "NCT67(9[689]|01)") || s.Hardware.Parent?.Name.Contains("ASUS", StringComparison.OrdinalIgnoreCase) != true) return null;
        Reading Scaled(string name, float k) => ToReading(s) is var r ? new(name, R(r.Value * k), r.Min is { } a ? R(a * k) : null, r.Max is { } b ? R(b * k) : null) : null!;
        return (s.SensorType, s.Index) switch
        {
            (SensorType.Voltage, 1) when s.Value * 5 is > 4.4f and < 5.6f => Scaled("+5V", 5),
            (SensorType.Voltage, 4) when s.Value * 12 is > 10.6f and < 13.4f => Scaled("+12V", 12),
            (SensorType.Fan or SensorType.Control, 1) => Scaled("CPU Fan", 1),
            _ => null,
        };
    }

    private void Board(BoardSample board, List<ISensor> all)
    {
        // Unconnected inputs read as fixed nonsense (-60, 0, 127), and every connector without a fan reads 0 rpm.
        board.Temps.AddRange(All(all, SensorType.Temperature, s => s.Value is > 5 and < 120));
        foreach (var fan in all.Where(s => s.SensorType == SensorType.Fan && Ok(s)))
        {
            var id = fan.Identifier.ToString();
            if (fan.Value > 0) _spun.Add(id);
            if (_spun.Contains(id)) board.Fans.Add(Asus(fan) ?? ToReading(fan));
        }
        board.FanDuty.AddRange(all.Where(s => s.SensorType == SensorType.Control && Ok(s)).Select(s => Asus(s) ?? ToReading(s)).Where(c => board.Fans.Any(f => f.Name == c.Name)));
        board.Voltages.AddRange(all.Where(s => s.SensorType == SensorType.Voltage && s.Value > .2f && float.IsFinite(s.Value.Value)).Select(s => Asus(s) ?? ToReading(s)).Where(v => !Regex.IsMatch(v.Name, @"^Voltage #\d+$")));
    }

    private static BatterySample? Battery(List<ISensor> all)
    {
        if (Pick(all, SensorType.Level, "Charge") is not { } charge) return null;
        var status = System.Windows.Forms.SystemInformation.PowerStatus;
        var rate = Pick(all, SensorType.Power, "Discharge Rate", "Charge Rate", "Rate");
        return new BatterySample
        {
            Charge = charge, PluggedIn = status.PowerLineStatus == PowerLineStatus.Online, Rate = rate,
            Voltage = Pick(all, SensorType.Voltage, "Voltage"), Wear = Pick(all, SensorType.Level, "Degradation", "Wear"),
            MinutesLeft = status.BatteryLifeRemaining > 0 ? status.BatteryLifeRemaining / 60 : null,
        };
    }

    /// <summary>SMART readings keyed by physical drive number. Slow, so only the background loop calls it.</summary>
    public Dictionary<int, (float? Temp, float? Life, List<SensorRow> Smart)> ReadStorage()
    {
        var result = new Dictionary<int, (float?, float?, List<SensorRow>)>();
        foreach (var hardware in _storage.Hardware)
        {
            Update(hardware);
            if (DriveNumber(hardware) is not { } number) continue;
            var all = Sensors(hardware).ToList();
            var temp = Pick(all, SensorType.Temperature, "^(Composite )?Temperature$", "Composite", "^Temperature");
            var life = Pick(all, SensorType.Level, "Remaining Life|^Life$") ?? (Pick(all, SensorType.Level, "Percentage Used") is { } usedUp ? Math.Max(0, 100 - usedUp) : null);
            result[number] = (temp is > 0 and < 120 ? temp : null, life,
                [.. all.Where(s => Ok(s) && s.SensorType is SensorType.Temperature or SensorType.Level or SensorType.Data or SensorType.Factor or SensorType.TimeSpan && Ok(s)).Select(Row)]);
        }
        return result;
    }

    private static int? DriveNumber(IHardware hardware)
    {
        // The drive number is exposed under different names across library versions.
        var inner = hardware.GetType().GetProperty("Storage")?.GetValue(hardware) ?? hardware;
        foreach (var source in new[] { inner, hardware })
            foreach (var name in new[] { "DriveNumber", "Index", "DeviceNumber" })
                if (source.GetType().GetProperty(name)?.GetValue(source) is { } value && int.TryParse(value.ToString(), out var number)) return number;
        return int.TryParse(hardware.Identifier.ToString().Split('/')[^1], out var last) ? last : null;
    }

    private static SensorRow Row(ISensor s) => new(s.Hardware.Name, s.SensorType.ToString(), s.Name, R(s.Value!.Value), s.Min is { } a && float.IsFinite(a) ? R(a) : null, s.Max is { } b && float.IsFinite(b) ? R(b) : null);

    public List<SensorRow> Everything() =>
        [.. _computer.Hardware.Concat(_storage.Hardware).SelectMany(Sensors).Where(s => Ok(s) && !Unreadable(s)).Select(Row)];

    /// <summary>Processor registers cannot be read without administrator rights; the library then reports zeros and made-up voltages.</summary>
    private static bool Unreadable(ISensor s) => !MachineReader.IsElevated && s.Hardware.HardwareType == HardwareType.Cpu && s.SensorType != SensorType.Load;

    public void Dispose()
    {
        lock (_gate)
        {
            try { _computer.Close(); _storage.Close(); } catch (Exception e) { Log.Once("close", e); }
        }
    }
}
