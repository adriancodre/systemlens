using System.Text.RegularExpressions;
using Microsoft.Win32.SafeHandles;

namespace SystemLens.Monitoring;

/// <summary>Per-drive throughput straight from the storage stack. Needs no administrator and no sensor driver.</summary>
internal sealed class DiskReader : IDisposable
{
    private sealed class Drive
    {
        public required DiskSample Facts;
        public required SafeFileHandle Handle;
        public Native.DiskPerformance Last;
        public bool Primed;
    }

    private volatile Drive[] _drives = [];

    /// <summary>Slow part: which drives exist, their volumes, health and temperature. Called from the background loop.</summary>
    public void Refresh(IReadOnlyDictionary<int, (float? Temp, float? Life, List<SensorRow> Smart)> smart)
    {
        var volumes = new Dictionary<int, List<VolumeSample>>();
        foreach (var volume in DriveInfo.GetDrives())
        {
            try
            {
                if (volume.DriveType is not (DriveType.Fixed or DriveType.Removable) || !volume.IsReady) continue;
                var letter = volume.Name.TrimEnd('\\');
                var sample = new VolumeSample { Letter = letter, Label = volume.VolumeLabel, Format = volume.DriveFormat, Size = volume.TotalSize, Free = volume.TotalFreeSpace };
                foreach (var disk in Native.DisksOfVolume(letter).Distinct())
                    (volumes.TryGetValue(disk, out var list) ? list : volumes[disk] = []).Add(sample);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }

        var known = _drives.ToDictionary(d => d.Facts.Id);
        var next = new List<Drive>();
        foreach (var row in MachineReader.Query("SELECT DeviceId, FriendlyName, MediaType, BusType, Size, HealthStatus FROM MSFT_PhysicalDisk", @"root\Microsoft\Windows\Storage"))
        {
            if (!int.TryParse(MachineReader.Text(row, "DeviceId"), out var id)) continue;
            var bus = (int)MachineReader.Number(row, "BusType");
            if (bus is 14 or 15 or 16) continue; // virtual disks, mounted images, storage spaces
            if (!known.TryGetValue(id, out var drive))
            {
                var handle = Native.OpenDevice($@"\\.\PhysicalDrive{id}");
                drive = new Drive { Handle = handle, Facts = new DiskSample { Id = id } };
            }
            var facts = drive.Facts;
            facts.Name = Regex.Replace(MachineReader.Text(row, "FriendlyName"), @"\s+", " ");
            facts.Bus = bus switch { 7 => "USB", 8 => "RAID", 10 => "SAS", 11 => "SATA", 12 => "SD", 13 => "MMC", 17 => "NVMe", 19 => "UFS", _ => "" };
            var media = (int)MachineReader.Number(row, "MediaType");
            facts.Kind = bus == 17 ? "nvme" : bus is 7 or 12 ? "usb" : media == 3 ? "hdd" : "ssd";
            facts.Size = MachineReader.Number(row, "Size");
            facts.Health = (int)MachineReader.Number(row, "HealthStatus") switch { 0 => "Healthy", 1 => "Warning", 2 => "Unhealthy", _ => "Unknown" };
            facts.Volumes = volumes.GetValueOrDefault(id) ?? [];
            var extra = smart.GetValueOrDefault(id);
            var health = bus == 17 && !drive.Handle.IsInvalid ? Native.ReadNvmeHealth(drive.Handle) : null;
            facts.Temp = extra.Temp ?? health?.Temp ?? (drive.Handle.IsInvalid ? null : Native.DiskTemperature(drive.Handle));
            facts.Life = extra.Life ?? (health is null ? null : Math.Max(0, 100 - health.Used));
            facts.Hours = health?.Hours;
            facts.LifetimeRead = health?.Read;
            facts.LifetimeWritten = health?.Written;
            facts.MediaErrors = health?.MediaErrors;
            facts.UnsafeShutdowns = health?.UnsafeShutdowns;
            facts.Smart = extra.Smart ?? [];
            // SATA drives have no health log of the NVMe kind; the same facts come from their SMART attributes.
            double? Smart(string name, double scale) => facts.Smart.FirstOrDefault(s => s.Name == name)?.Value * scale;
            facts.Hours ??= Smart("Power On Hours", 1);
            facts.LifetimeWritten ??= Smart("Data Written", 1073741824);
            facts.LifetimeRead ??= Smart("Data Read", 1073741824);
            next.Add(drive);
            known.Remove(id);
        }
        _drives = [.. next.OrderBy(d => d.Facts.Kind switch { "nvme" => 0, "ssd" => 1, "hdd" => 2, _ => 3 })
            .ThenBy(d => d.Facts.Volumes.Count == 0).ThenBy(d => d.Facts.Volumes.FirstOrDefault()?.Letter).ThenBy(d => d.Facts.Id)];
        foreach (var gone in known.Values) gone.Handle.Dispose();
    }

    public List<DiskSample> Read()
    {
        var result = new List<DiskSample>();
        foreach (var drive in _drives)
        {
            var f = drive.Facts;
            try
            {
                if (!drive.Handle.IsInvalid && Native.TryDiskPerformance(drive.Handle, out var now))
                {
                    var last = drive.Last;
                    var time = now.QueryTime - last.QueryTime;
                    if (drive.Primed && time > 0)
                    {
                        var seconds = time / 1e7;
                        uint reads = now.ReadCount - last.ReadCount, writes = now.WriteCount - last.WriteCount;
                        f.Read = Math.Max(0, (now.BytesRead - last.BytesRead) / seconds);
                        f.Write = Math.Max(0, (now.BytesWritten - last.BytesWritten) / seconds);
                        f.ReadOps = (float)(reads / seconds);
                        f.WriteOps = (float)(writes / seconds);
                        f.Active = (float)Math.Clamp(100 - (now.IdleTime - last.IdleTime) * 100.0 / time, 0, 100);
                        f.Latency = reads + writes > 0 ? (float)((now.ReadTime - last.ReadTime + now.WriteTime - last.WriteTime) / 1e4 / (reads + writes)) : null;
                    }
                    f.TotalRead = now.BytesRead;
                    f.TotalWritten = now.BytesWritten;
                    f.Queue = now.QueueDepth;
                    drive.Last = now;
                    drive.Primed = true;
                }
            }
            catch (ObjectDisposedException) { continue; }
            result.Add(f);
        }
        return result;
    }

    public void Dispose() { foreach (var drive in _drives) drive.Handle.Dispose(); }
}
