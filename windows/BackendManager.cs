using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;

namespace TideMusic.Windows
{
    /// <summary>
    /// Finds and starts the local Node backend (127.0.0.1:45800).
    /// The backend is a local sidecar only — no remote traffic except the music APIs themselves.
    /// </summary>
    internal sealed class BackendManager : IDisposable
    {
        public const string BaseUrl = "http://127.0.0.1:45800";
        private static readonly HttpClient Http = new HttpClient { Timeout = TimeSpan.FromMilliseconds(1500) };
        private Process _process;
        private Task _ensureTask;

        public bool Owned { get; private set; }

        private static async Task<bool> HealthyAsync()
        {
            try
            {
                using var cts = new CancellationTokenSource(1000);
                using var r = await Http.GetAsync(BaseUrl + "/api/health", cts.Token).ConfigureAwait(false);
                return r.IsSuccessStatusCode;
            }
            catch { return false; }
        }

        public static string FindProjectRoot()
        {
            var fromEnv = Environment.GetEnvironmentVariable("TIDE_APP_ROOT");
            if (!string.IsNullOrWhiteSpace(fromEnv) && File.Exists(Path.Combine(fromEnv, "server", "standalone.cjs")))
                return Path.GetFullPath(fromEnv);

            var starts = new List<string> { AppContext.BaseDirectory, Environment.CurrentDirectory };
            foreach (var start in starts)
            {
                var d = new DirectoryInfo(start);
                for (var i = 0; i < 8 && d != null; i++, d = d.Parent)
                {
                    if (File.Exists(Path.Combine(d.FullName, "server", "standalone.cjs")))
                        return d.FullName;
                }
            }
            return null;
        }

        public static string FindNode()
        {
            var env = Environment.GetEnvironmentVariable("TIDE_NODE_EXE");
            if (!string.IsNullOrWhiteSpace(env) && File.Exists(env)) return env;

            var root = FindProjectRoot();
            if (root != null)
            {
                foreach (var rel in new[] { "runtime\\node.exe", "node\\node.exe" })
                {
                    var p = Path.Combine(root, rel);
                    if (File.Exists(p)) return p;
                }
            }
            foreach (var c in new[] { @"C:\Program Files\nodejs\node.exe", @"C:\Program Files (x86)\nodejs\node.exe" })
                if (File.Exists(c)) return c;

            var path = Environment.GetEnvironmentVariable("PATH") ?? "";
            foreach (var part in path.Split(';'))
            {
                try
                {
                    var p = Path.Combine(part.Trim(), "node.exe");
                    if (File.Exists(p)) return p;
                }
                catch { }
            }
            return null;
        }

        public Task EnsureStartedAsync()
        {
            return _ensureTask ??= EnsureStartedCoreAsync();
        }

        private async Task EnsureStartedCoreAsync()
        {
            if (await HealthyAsync()) return;

            var root = FindProjectRoot() ?? throw new Exception("找不到 TideMusic 的本地服务文件（server/standalone.cjs）。");
            var node = FindNode() ?? throw new Exception("找不到 Node.js（请安装 Node.js 24+，或把 node.exe 放到 runtime 目录）。");

            var psi = new ProcessStartInfo
            {
                FileName = node,
                WorkingDirectory = root,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
            };
            psi.ArgumentList.Add(Path.Combine(root, "server", "standalone.cjs"));

            var proc = new Process { StartInfo = psi, EnableRaisingEvents = true };
            // Drain pipes so the child can never block on a full pipe.
            proc.OutputDataReceived += (_, __) => { };
            proc.ErrorDataReceived += (_, __) => { };
            if (!proc.Start()) throw new Exception("无法启动 TideMusic 本地服务。");
            _process = proc;
            proc.BeginOutputReadLine();
            proc.BeginErrorReadLine();

            for (var i = 0; i < 140; i++)
            {
                await Task.Delay(250).ConfigureAwait(false);
                if (proc.HasExited) break;
                if (await HealthyAsync().ConfigureAwait(false))
                {
                    Owned = true;
                    return;
                }
            }
            throw new Exception("TideMusic 本地服务启动超时。请确认 Node.js 可用、45800 端口没有被占用。");
        }

        public void StopOwned()
        {
            if (Owned && _process != null)
            {
                try { if (!_process.HasExited) _process.Kill(true); } catch { }
            }
            Owned = false;
            _process = null;
        }

        public void Dispose() => StopOwned();
    }
}
