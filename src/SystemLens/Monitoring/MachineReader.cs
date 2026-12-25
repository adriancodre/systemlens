using System.Management;
using System.Security.Principal;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace SystemLens.Monitoring;

/// <summary>Facts that do not change while the app runs. Serial numbers are deliberately not read.</summary>
internal static class MachineReader
{
    public static bool IsElevated { get; } = new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator);

    public static IEnumerable<ManagementObject> Query(string query, string scope = @"root\cimv2")
    {
        var rows = new List<ManagementObject>();
        try
        {
            using var searcher = new ManagementObjectSearcher(scope, query);
            using var results = searcher.Get();
            foreach (ManagementObject row in results) rows.Add(row);
        }
        catch (Exception e) when (e is ManagementException or UnauthorizedAccessException or System.Runtime.InteropServices.COMException) { }
        return rows;
    }

    public static string Text(ManagementBaseObject row, string name)
    {
        try { return Convert.ToString(row[name])?.Trim() ?? ""; } catch (ManagementException) { return ""; }
    }

    public static double Number(ManagementBaseObject row, string name)
    {
        try { return row[name] is { } v ? Convert.ToDouble(v) : 0; } catch (Exception e) when (e is ManagementException or FormatException or InvalidCastException) { return 0; }
    }

    private static string Clean(string value)
    {
        string[] junk = ["To Be Filled By O.E.M.", "System manufacturer", "System Product Name", "Default string", "Not Applicable", "Unknown", "O.E.M."];
        value = Regex.Replace(value, @"\s+", " ").Trim();
        return junk.Any(j => value.Equals(j, StringComparison.OrdinalIgnoreCase)) ? "" : value;
    }

    private static string Maker(string value)
    {
        value = Clean(value);
        if (value.StartsWith("ASUSTeK", StringComparison.OrdinalIgnoreCase)) return "ASUS";
        if (value.StartsWith("Micro-Star", StringComparison.OrdinalIgnoreCase)) return "MSI";
        if (value.StartsWith("Gigabyte", StringComparison.OrdinalIgnoreCase)) return "Gigabyte";
        return Regex.Replace(value, @",?\s*(Inc\.?|Corporation|Corp\.?|Co\.,?\s*Ltd\.?|Ltd\.?)$", "", RegexOptions.IgnoreCase).Trim();
    }

    public static MachineInfo Read()
    {
        var info = new MachineInfo { Host = Environment.MachineName, Elevated = IsElevated, SensorDriver = SensorDriverInstalled() };

        if (Query("SELECT Caption, BuildNumber FROM Win32_OperatingSystem").FirstOrDefault() is { } os)
        {
            info.Os = Text(os, "Caption").Replace("Microsoft ", "");
            using var key = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion");
            info.OsBuild = $"{key?.GetValue("DisplayVersion")} build {Text(os, "BuildNumber")}.{key?.GetValue("UBR")}".Trim();
        }
        foreach (var cpu in Query("SELECT Name, SocketDesignation, NumberOfCores, NumberOfLogicalProcessors, MaxClockSpeed, L2CacheSize, L3CacheSize FROM Win32_Processor"))
        {
            info.CpuName = Regex.Replace(Clean(Text(cpu, "Name")), @"\((R|TM)\)|\bCPU\b|@.*$|\d+-Core Processor|\bProcessor\b", "", RegexOptions.IgnoreCase);
            info.CpuName = Regex.Replace(info.CpuName, @"\s+", " ").Trim();
            info.CpuSocket = Clean(Text(cpu, "SocketDesignation"));
            info.CpuCores += (int)Number(cpu, "NumberOfCores");
            info.CpuThreads += (int)Number(cpu, "NumberOfLogicalProcessors");
            info.CpuBaseMhz = (int)Number(cpu, "MaxClockSpeed");
            info.CpuL2 += Number(cpu, "L2CacheSize") * 1024;
            info.CpuL3 += Number(cpu, "L3CacheSize") * 1024;
        }
        if (Query("SELECT Manufacturer, Product, Version FROM Win32_BaseBoard").FirstOrDefault() is { } board)
        {
            info.BoardMaker = Maker(Text(board, "Manufacturer"));
            info.BoardModel = Clean(Text(board, "Product"));
            info.BoardVersion = Clean(Text(board, "Version"));
            info.BoardChip = Regex.Match(info.BoardModel, @"\b(TRX\d{2}|WRX\d{2}|[ABHQWXZ]\d{2,3}[EM]?)(?=[\s\-_]|[A-Z]?\b)").Groups[1].Value.TrimEnd('M');
        }
        if (Query("SELECT Manufacturer, Model, PCSystemType FROM Win32_ComputerSystem").FirstOrDefault() is { } system)
        {
            info.SystemMaker = Maker(Text(system, "Manufacturer"));
            info.SystemModel = Clean(Text(system, "Model"));
            info.Laptop = (int)Number(system, "PCSystemType") == 2;
        }
        if (Query("SELECT Manufacturer, SMBIOSBIOSVersion, ReleaseDate FROM Win32_BIOS").FirstOrDefault() is { } bios)
        {
            info.BiosVendor = Maker(Text(bios, "Manufacturer"));
            info.BiosVersion = Clean(Text(bios, "SMBIOSBIOSVersion"));
            if (Text(bios, "ReleaseDate") is { Length: >= 8 } date) info.BiosDate = $"{date[..4]}-{date[4..6]}-{date[6..8]}";
        }
        using (var key = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\SecureBoot\State"))
            if (key?.GetValue("UEFISecureBootEnabled") is int secure) info.SecureBoot = secure == 1;
        if (Query("SELECT SecurityServicesRunning FROM Win32_DeviceGuard", @"root\Microsoft\Windows\DeviceGuard").FirstOrDefault() is { } guard
            && guard["SecurityServicesRunning"] is uint[] services) info.CoreIsolation = services.Contains(2u);

        info.DimmSlots = (int)Query("SELECT MemoryDevices FROM Win32_PhysicalMemoryArray").Sum(a => Number(a, "MemoryDevices"));
        foreach (var dimm in Query("SELECT * FROM Win32_PhysicalMemory"))
        {
            info.Dimms.Add(new DimmInfo
            {
                Slot = Clean(Text(dimm, "DeviceLocator")), Bank = Clean(Text(dimm, "BankLabel")),
                Maker = Maker(Text(dimm, "Manufacturer")), Part = Clean(Text(dimm, "PartNumber")),
                Size = Number(dimm, "Capacity"),
                Speed = (int)(Number(dimm, "ConfiguredClockSpeed") is > 0 and var speed ? speed : Number(dimm, "Speed")),
                Voltage = Number(dimm, "ConfiguredVoltage") is > 0 and var mv ? (float)(mv / 1000) : null,
                Type = (int)Number(dimm, "SMBIOSMemoryType") switch { 24 => "DDR3", 26 => "DDR4", 27 or 29 => "LPDDR3", 30 => "LPDDR4", 34 => "DDR5", 35 => "LPDDR5", _ => "RAM" }
            });
        }
        foreach (var slot in Query("SELECT SlotDesignation, CurrentUsage FROM Win32_SystemSlot"))
        {
            info.ExpansionSlots.Add(Text(slot, "SlotDesignation"));
            if ((int)Number(slot, "CurrentUsage") == 4) info.UsedSlots.Add(Text(slot, "SlotDesignation"));
        }
        foreach (var gpu in Query("SELECT Name, DriverVersion FROM Win32_VideoController"))
            info.GpuDrivers[Text(gpu, "Name")] = Text(gpu, "DriverVersion");
        info.Displays = Displays();
        return info;
    }

    public static bool SensorDriverInstalled()
    {
        using var key = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\PawnIO");
        return key is not null;
    }

    public static List<DisplayInfo> Displays()
    {
        var names = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var monitor in Query("SELECT InstanceName, UserFriendlyName FROM WmiMonitorID", @"root\wmi"))
            if (monitor["UserFriendlyName"] is ushort[] chars)
                names[Regex.Replace(Text(monitor, "InstanceName"), @"_\d+$", "")] = new string([.. chars.TakeWhile(c => c != 0).Select(c => (char)c)]);

        return [.. Screen.AllScreens.Select(screen =>
        {
            var id = StableId(screen.DeviceName);
            var mode = new Native.DevMode { Size = (ushort)System.Runtime.InteropServices.Marshal.SizeOf<Native.DevMode>() };
            Native.EnumDisplaySettingsW(screen.DeviceName, -1, ref mode);
            return new DisplayInfo
            {
                Id = id, Name = names.GetValueOrDefault(id) is { Length: > 0 } name ? name : screen.DeviceName.TrimStart('\\', '.'),
                Width = (int)mode.PelsWidth, Height = (int)mode.PelsHeight, Hz = (int)mode.DisplayFrequency, Primary = screen.Primary
            };
        })];
    }

    /// <summary>
    /// The monitor's own identity (model and connector). \\.\DISPLAY2 is reshuffled when a cable moves or a driver updates.
    /// </summary>
    public static string StableId(string deviceName)
    {
        var device = new Native.DisplayDevice { Size = System.Runtime.InteropServices.Marshal.SizeOf<Native.DisplayDevice>() };
        if (!Native.EnumDisplayDevicesW(deviceName, 0, ref device, 1)) return deviceName;
        var parts = device.DeviceId.Replace(@"\\?\", "").Split('#');
        return parts.Length >= 3 ? $@"{parts[0]}\{parts[1]}\{parts[2]}" : deviceName;
    }
}
