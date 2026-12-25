namespace SystemLens.Monitoring;

// What the interface receives. Every reading is nullable: a machine without a sensor simply sends nothing for it.

public sealed record Reading(string Name, float Value, float? Min = null, float? Max = null);

public sealed class CpuSample
{
    public float Load { get; set; }
    public List<float> Threads { get; set; } = [];
    public List<float> Clocks { get; set; } = [];
    public float? Clock { get; set; }
    public float? Temp { get; set; }
    public float? Power { get; set; }
    public float? Voltage { get; set; }
    public List<Reading> Temps { get; set; } = [];
    public List<Reading> Powers { get; set; } = [];
    public List<Reading> Voltages { get; set; } = [];
    public float? Queue { get; set; }
    public float? ContextSwitches { get; set; }
    public float? Interrupt { get; set; }
    public float? Dpc { get; set; }
}

public sealed class GpuSample
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Vendor { get; set; } = "";
    public bool Integrated { get; set; }
    public float? Load { get; set; }
    public float? Temp { get; set; }
    public float? HotSpot { get; set; }
    public float? MemTemp { get; set; }
    public float? Clock { get; set; }
    public float? MemClock { get; set; }
    public float? Power { get; set; }
    public float? Voltage { get; set; }
    public float? VramUsed { get; set; }
    public float? VramTotal { get; set; }
    public float? Fps { get; set; }
    public float? PcieRx { get; set; }
    public float? PcieTx { get; set; }
    public List<Reading> Fans { get; set; } = [];
    public List<Reading> FanDuty { get; set; } = [];
    public List<Reading> Engines { get; set; } = [];
}

public sealed class MemorySample
{
    public double Total { get; set; }
    public double Used { get; set; }
    public double Available { get; set; }
    public double Cached { get; set; }
    public double Commit { get; set; }
    public double CommitLimit { get; set; }
    public double Paged { get; set; }
    public double Nonpaged { get; set; }
    public float? PageFaults { get; set; }
    public float? PagesPerSec { get; set; }
    public List<Reading> Temps { get; set; } = [];
}

public sealed class VolumeSample
{
    public string Letter { get; set; } = "";
    public string Label { get; set; } = "";
    public string Format { get; set; } = "";
    public double Size { get; set; }
    public double Free { get; set; }
}

public sealed class DiskSample
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string Kind { get; set; } = "";   // nvme | ssd | hdd | usb | other
    public string Bus { get; set; } = "";
    public string Health { get; set; } = "";
    public double Size { get; set; }
    public double Read { get; set; }
    public double Write { get; set; }
    public double TotalRead { get; set; }
    public double TotalWritten { get; set; }
    public float Active { get; set; }
    public float Queue { get; set; }
    public float ReadOps { get; set; }
    public float WriteOps { get; set; }
    public float? Latency { get; set; }
    public float? Temp { get; set; }
    public float? Life { get; set; }
    public double? Hours { get; set; }
    public double? LifetimeRead { get; set; }
    public double? LifetimeWritten { get; set; }
    public double? MediaErrors { get; set; }
    public double? UnsafeShutdowns { get; set; }
    public List<VolumeSample> Volumes { get; set; } = [];
    public List<SensorRow> Smart { get; set; } = [];
}

public sealed class NetSample
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Adapter { get; set; } = "";
    public string Kind { get; set; } = "";   // ethernet | wifi | other
    public bool Primary { get; set; }
    public bool Physical { get; set; }
    public double Down { get; set; }
    public double Up { get; set; }
    public double Received { get; set; }
    public double Sent { get; set; }
    public double LinkSpeed { get; set; }
    public string? Ip { get; set; }
    public string? Ip6 { get; set; }
    public string? Gateway { get; set; }
    public string? Dns { get; set; }
    public string? Mac { get; set; }
    public string? Driver { get; set; }
    public int Mtu { get; set; }
    public double Errors { get; set; }
    public double Discards { get; set; }
    public float? GatewayLatency { get; set; }
}

public sealed class BoardSample
{
    public List<Reading> Temps { get; set; } = [];
    public List<Reading> Fans { get; set; } = [];
    public List<Reading> FanDuty { get; set; } = [];
    public List<Reading> Voltages { get; set; } = [];
    public List<Reading> Liquid { get; set; } = [];
}

public sealed class BatterySample
{
    public float Charge { get; set; }
    public bool PluggedIn { get; set; }
    public float? Rate { get; set; }
    public float? Voltage { get; set; }
    public float? Wear { get; set; }
    public int? MinutesLeft { get; set; }
}

public sealed class ProcessRow
{
    public string Name { get; set; } = "";
    public int Count { get; set; }
    public float Cpu { get; set; }
    public double Memory { get; set; }
    public double Io { get; set; }
    public float Gpu { get; set; }
    public double Vram { get; set; }
    public int Threads { get; set; }
    public int Handles { get; set; }
}

public sealed class ActivitySample
{
    public int Processes { get; set; }
    public int Threads { get; set; }
    public int Handles { get; set; }
    public int TcpConnections { get; set; }
    public double UptimeSeconds { get; set; }
    public List<ProcessRow> Top { get; set; } = [];
}

public sealed record EventRow(long Time, string Source, int Id, string Level, string Message, int Count);
public sealed record SensorRow(string Hardware, string Type, string Name, float Value, float? Min, float? Max);

public sealed class Snapshot
{
    public long Time { get; set; }
    public CpuSample Cpu { get; set; } = new();
    public List<GpuSample> Gpus { get; set; } = [];
    public MemorySample Memory { get; set; } = new();
    public List<DiskSample> Disks { get; set; } = [];
    public List<NetSample> Nets { get; set; } = [];
    public BoardSample Board { get; set; } = new();
    public BatterySample? Battery { get; set; }
    public GameSample? Game { get; set; }
    public ActivitySample Activity { get; set; } = new();
    public List<EventRow> Events { get; set; } = [];
    public Dictionary<string, float> Series { get; set; } = [];
    public List<SensorRow>? Sensors { get; set; }
}

public sealed class DimmInfo
{
    public string Slot { get; set; } = "";
    public string Bank { get; set; } = "";
    public string Maker { get; set; } = "";
    public string Part { get; set; } = "";
    public double Size { get; set; }
    public int Speed { get; set; }
    public string Type { get; set; } = "";
    public float? Voltage { get; set; }
}

public sealed class DisplayInfo
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public int Width { get; set; }
    public int Height { get; set; }
    public int Hz { get; set; }
    public bool Primary { get; set; }
}

public sealed class MachineInfo
{
    public string Host { get; set; } = "";
    public string Os { get; set; } = "";
    public string OsBuild { get; set; } = "";
    public string CpuName { get; set; } = "";
    public string CpuSocket { get; set; } = "";
    public int CpuCores { get; set; }
    public int CpuThreads { get; set; }
    public int CpuBaseMhz { get; set; }
    public double CpuL2 { get; set; }
    public double CpuL3 { get; set; }
    public string BoardMaker { get; set; } = "";
    public string BoardModel { get; set; } = "";
    public string BoardVersion { get; set; } = "";
    public string BoardChip { get; set; } = "";
    public string SystemMaker { get; set; } = "";
    public string SystemModel { get; set; } = "";
    public bool Laptop { get; set; }
    public string BiosVendor { get; set; } = "";
    public string BiosVersion { get; set; } = "";
    public string BiosDate { get; set; } = "";
    public bool? SecureBoot { get; set; }
    public bool? CoreIsolation { get; set; }
    public int DimmSlots { get; set; }
    public List<DimmInfo> Dimms { get; set; } = [];
    public List<string> ExpansionSlots { get; set; } = [];
    public List<string> UsedSlots { get; set; } = [];
    public List<DisplayInfo> Displays { get; set; } = [];
    public Dictionary<string, string> GpuDrivers { get; set; } = [];
    public bool Elevated { get; set; }
    public bool SensorDriver { get; set; }
}
