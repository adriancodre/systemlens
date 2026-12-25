using System.Net.Http;
using System.Text.RegularExpressions;

namespace SystemLens;

/// <summary>Asks GitHub for the number of the latest release. It sends nothing about the computer and downloads nothing.</summary>
internal static class Updates
{
    public const string Repository = "https://github.com/adriancodre/systemlens";

    // At sign-in the network is often not up yet, so a failed attempt is repeated a few times before giving up until the next start.
    private static readonly int[] Seconds = [3, 30, 120, 600];

    /// <summary>The latest version when it is newer than this one; null when it is not, or when GitHub cannot be reached.</summary>
    public static async Task<Version?> FindAsync(Version current, CancellationToken stop, int[]? waits = null)
    {
        using var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false }) { Timeout = TimeSpan.FromSeconds(15) };
        client.DefaultRequestHeaders.UserAgent.ParseAdd("SystemLens");
        foreach (var wait in waits ?? Seconds)
        {
            try
            {
                await Task.Delay(TimeSpan.FromSeconds(wait), stop);
                using var request = new HttpRequestMessage(HttpMethod.Head, Repository + "/releases/latest");
                using var reply = await client.SendAsync(request, stop); // answers with a redirect to the page of that release
                if ((int)reply.StatusCode >= 500) continue;
                return Parse(reply.Headers.Location?.OriginalString) is { } latest && latest > current ? latest : null;
            }
            catch (Exception e) when (e is HttpRequestException or OperationCanceledException) { if (stop.IsCancellationRequested) return null; }
        }
        return null;
    }

    public static Version? Parse(string? address) =>
        Regex.Match(address ?? "", @"/releases/tag/v(\d{1,5}\.\d{1,5}\.\d{1,5})$") is { Success: true } m ? Version.Parse(m.Groups[1].Value) : null;
}
