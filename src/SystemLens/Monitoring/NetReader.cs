using System.Diagnostics;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text.RegularExpressions;

namespace SystemLens.Monitoring;

internal sealed class NetReader
{
    private sealed class Adapter
    {
        public required NetworkInterface Interface;
        public required NetSample Facts;
        public long Received, Sent, Stamp;
    }

    private volatile Adapter[] _adapters = [];
    public int TcpConnections { get; private set; }

    public void Refresh()
    {
        var hardware = new Dictionary<string, (bool Physical, string Driver)>(StringComparer.OrdinalIgnoreCase);
        foreach (var row in MachineReader.Query("SELECT DeviceID, HardwareInterface, DriverVersionString FROM MSFT_NetAdapter", @"root\StandardCimv2"))
            hardware[MachineReader.Text(row, "DeviceID")] = (MachineReader.Text(row, "HardwareInterface") == "True", MachineReader.Text(row, "DriverVersionString"));

        var known = _adapters.ToDictionary(a => a.Facts.Id);
        var next = new List<Adapter>();
        foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (nic.OperationalStatus != OperationalStatus.Up || nic.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel) continue;
            var (physical, driver) = hardware.GetValueOrDefault(nic.Id);
            IPInterfaceProperties ip;
            try { ip = nic.GetIPProperties(); } catch (NetworkInformationException) { continue; }
            var gateway = ip.GatewayAddresses.Select(g => g.Address).FirstOrDefault(a => a.AddressFamily == AddressFamily.InterNetwork && !a.Equals(System.Net.IPAddress.Any));
            if (!physical && gateway is null) continue; // host-only switches, idle VPN adapters

            var adapter = known.GetValueOrDefault(nic.Id) ?? new Adapter { Interface = nic, Facts = new NetSample { Id = nic.Id } };
            adapter.Interface = nic;
            var f = adapter.Facts;
            f.Name = nic.Name;
            f.Adapter = Regex.Replace(nic.Description, @"\s*(Family Controller|Network Adapter|\(R\)|\(TM\)|#\d+)", "", RegexOptions.IgnoreCase).Trim();
            f.Kind = nic.NetworkInterfaceType switch { NetworkInterfaceType.Wireless80211 => "wifi", NetworkInterfaceType.Ethernet or NetworkInterfaceType.GigabitEthernet => "ethernet", _ => "other" };
            f.Physical = physical;
            f.Driver = driver;
            f.LinkSpeed = Math.Max(0, nic.Speed);
            f.Ip = ip.UnicastAddresses.FirstOrDefault(a => a.Address.AddressFamily == AddressFamily.InterNetwork)?.Address.ToString();
            f.Ip6 = ip.UnicastAddresses.FirstOrDefault(a => a.Address.AddressFamily == AddressFamily.InterNetworkV6 && !a.Address.IsIPv6LinkLocal)?.Address.ToString();
            f.Gateway = gateway?.ToString();
            f.Dns = string.Join(", ", ip.DnsAddresses.Where(a => a.AddressFamily == AddressFamily.InterNetwork).Take(2));
            f.Mac = string.Join("-", nic.GetPhysicalAddress().GetAddressBytes().Select(b => b.ToString("X2")));
            try { f.Mtu = ip.GetIPv4Properties()?.Mtu ?? 0; } catch (NetworkInformationException) { }
            next.Add(adapter);
        }
        next = [.. next.OrderByDescending(a => a.Facts.Gateway is not null && a.Facts.Physical).ThenByDescending(a => a.Facts.Gateway is not null).ThenByDescending(a => a.Facts.LinkSpeed)];
        for (var i = 0; i < next.Count; i++) next[i].Facts.Primary = i == 0;
        _adapters = [.. next];

        try { TcpConnections = IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpConnections().Length; } catch (NetworkInformationException) { }
        if (next.FirstOrDefault()?.Facts is { Gateway: { } address } primary)
        {
            // Only the local router is ever contacted.
            try
            {
                using var ping = new Ping();
                var watch = Stopwatch.StartNew();
                var reply = ping.Send(address, 800);
                primary.GatewayLatency = reply.Status == IPStatus.Success ? (reply.RoundtripTime > 0 ? reply.RoundtripTime : (float)Math.Min(watch.Elapsed.TotalMilliseconds, .9)) : null;
            }
            catch (Exception e) when (e is PingException or InvalidOperationException) { primary.GatewayLatency = null; }
        }
    }

    public List<NetSample> Read()
    {
        var result = new List<NetSample>();
        foreach (var adapter in _adapters)
        {
            try
            {
                var stats = adapter.Interface.GetIPStatistics();
                var now = Stopwatch.GetTimestamp();
                var f = adapter.Facts;
                if (adapter.Stamp != 0)
                {
                    var seconds = (now - adapter.Stamp) / (double)Stopwatch.Frequency;
                    f.Down = Math.Max(0, (stats.BytesReceived - adapter.Received) / seconds);
                    f.Up = Math.Max(0, (stats.BytesSent - adapter.Sent) / seconds);
                }
                (adapter.Received, adapter.Sent, adapter.Stamp) = (stats.BytesReceived, stats.BytesSent, now);
                (f.Received, f.Sent) = (stats.BytesReceived, stats.BytesSent);
                f.Errors = stats.IncomingPacketsWithErrors + stats.OutgoingPacketsWithErrors;
                f.Discards = stats.IncomingPacketsDiscarded + stats.OutgoingPacketsDiscarded;
                result.Add(f);
            }
            catch (NetworkInformationException) { }
        }
        return result;
    }
}
