using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Media.Imaging;
using Microsoft.Web.WebView2.Core;

namespace TideMusic.Windows
{
    public partial class MainWindow : Window
    {
        private readonly AppController _controller;
        private bool _webReady;
        private Microsoft.Web.WebView2.WinForms.WebView2 _winWebView;
        private CoreWebView2 _core;
        private string _webviewUserData;

        public MainWindow(AppController controller)
        {
            _controller = controller;
            InitializeComponent();
            try
            {
                Icon = BitmapFrame.Create(new Uri("pack://application:,,,/Assets/tide-icon.ico", UriKind.Absolute));
            }
            catch { }

            Loaded += MainWindow_Loaded;
            Closing += MainWindow_Closing;
        }

        private async void MainWindow_Loaded(object sender, RoutedEventArgs e)
        {
            try
            {
                NativeLog.Write("MainWindow.Loaded", "begin");
                LogMem("loaded-begin");
                // Start waiting for the backend but keep building WebView2 in
                // parallel; only await both right before navigating.
                var backendTask = _controller.Backend.EnsureStartedAsync();
                LoadingText.Text = "正在打开听潮…";
                var localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                NativeLog.Write("MainWindow.Loaded", "LocalApplicationData=[" + localAppData + "]");
                // WebView2 / Chromium needs a writable TEMP. On this machine the default
                // %LOCALAPPDATA%\Temp rejects child-process writes (ACL shows allow but the
                // actual process is denied), which makes WebView2 controller creation fail
                // with E_UNEXPECTED. Point TEMP/TMP at our own app data folder. This is also
                // simply better hygiene for a portable app.
                var appTemp = PrepareTempDirectory(localAppData);
                if (appTemp == null)
                    throw new Exception("找不到可写的临时目录（TEMP）。请检查磁盘权限或杀毒软件拦截。");
                Environment.SetEnvironmentVariable("TEMP", appTemp);
                Environment.SetEnvironmentVariable("TMP", appTemp);
                Environment.SetEnvironmentVariable("TMPDIR", appTemp);
                NativeLog.Write("MainWindow.Loaded", "TEMP redirected to " + appTemp);
                var userData = ResolveUserDataDirectory(localAppData);
                _webviewUserData = userData;
                NativeLog.Write("MainWindow.Loaded", "userData created " + userData);

                var browserFolder = Environment.GetEnvironmentVariable("TIDE_WEBVIEW_BROWSER_FOLDER");
                if (string.IsNullOrWhiteSpace(browserFolder)) browserFolder = null;
                var extraArgs = Environment.GetEnvironmentVariable("TIDE_WEBVIEW_ARGS") ?? "";
                // Default is quality (GPU acceleration) because software rendering made
                // scrolling ~10fps with the old glass effects. A user can opt into the
                // low-memory software path from Settings (takes effect next launch).
                var renderMode = ReadRenderMode();
                if (string.IsNullOrWhiteSpace(extraArgs) && renderMode == "memory") extraArgs = "--disable-gpu";
                if (Environment.GetEnvironmentVariable("TIDE_WEBVIEW_DEBUG") == "1")
                    extraArgs = (extraArgs + " --remote-debugging-port=9223").Trim();
                var options = new CoreWebView2EnvironmentOptions(extraArgs);
                NativeLog.Write("MainWindow.Loaded", "renderMode=" + renderMode + " browserFolder=[" + (browserFolder ?? "default") + "] args=[" + extraArgs + "]");

                var env = await CoreWebView2Environment.CreateAsync(browserFolder, userData, options);
                NativeLog.Write("MainWindow.Loaded", "environment created");
                LogMem("environment-created");
                // Let WPF finish layout before hosting the WinForms WebView2 control.
                await Dispatcher.InvokeAsync(() => { }, System.Windows.Threading.DispatcherPriority.ContextIdle);
                NativeLog.Write("MainWindow.Loaded", "creating WinForms-hosted WebView2 controller");
                _winWebView = new Microsoft.Web.WebView2.WinForms.WebView2
                {
                    Dock = System.Windows.Forms.DockStyle.Fill,
                };
                WebHost.Child = _winWebView;
                await _winWebView.EnsureCoreWebView2Async(env);
                NativeLog.Write("MainWindow.Loaded", "EnsureCoreWebView2Async OK");
                LogMem("webview-ready");

                var core = _winWebView.CoreWebView2;
                _core = core;
                try
                {
                    // Official WebView2 API: best-effort memory reduction for a
                    // small local UI that does not need desktop-grade headroom.
                    core.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Low;
                    NativeLog.Write("MainWindow.Loaded", "MemoryUsageTargetLevel=Low");
                }
                catch (Exception mex) { NativeLog.Write("MainWindow.Loaded", "MemoryUsageTargetLevel failed: " + mex.Message); }
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.IsZoomControlEnabled = false;
                core.Settings.AreDevToolsEnabled = Environment.GetEnvironmentVariable("TIDE_DEVTOOLS") == "1";

                core.WebMessageReceived += Core_WebMessageReceived;
                core.NewWindowRequested += Core_NewWindowRequested;
                core.NavigationStarting += Core_NavigationStarting;
                core.NavigationCompleted += Core_NavigationCompleted;

                await backendTask;
                NativeLog.Write("MainWindow.Loaded", "backend ready");
                LogMem("backend-ready");
                core.Navigate(BackendManager.BaseUrl + "/");
                _webReady = true;
                NativeLog.Write("MainWindow.Loaded", "WebView2 ready; navigated " + BackendManager.BaseUrl);
            }
            catch (Exception ex)
            {
                NativeLog.Exception("MainWindow.Loaded", ex);
                LoadingText.Text = "启动失败：" + ex.GetType().Name + " · " + ex.Message;
                MessageBox.Show(this, "听潮启动失败：\n" + ex.Message, "听潮 TideMusic",
                    MessageBoxButton.OK, MessageBoxImage.Error);
            }
        }

        private void Core_NavigationCompleted(object sender, CoreWebView2NavigationCompletedEventArgs e)
        {
            Dispatcher.BeginInvoke(new Action(() =>
            {
                if (e.IsSuccess)
                {
                    LoadingLayer.Visibility = Visibility.Collapsed;
                    NativeLog.Write("NavigationCompleted", "ok");
                    LogMem("navigation-completed");
                }
                else
                {
                    NativeLog.Write("NavigationCompleted", "failed: " + e.WebErrorStatus);
                    LoadingText.Text = "页面加载失败，请检查本地服务后重试。";
                }
            }));
        }

        private void Core_NavigationStarting(object sender, CoreWebView2NavigationStartingEventArgs e)
        {
            if (e.Uri.StartsWith(BackendManager.BaseUrl, StringComparison.OrdinalIgnoreCase)) return;
            e.Cancel = true;
            try
            {
                if (e.Uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || e.Uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                    Process.Start(new ProcessStartInfo(e.Uri) { UseShellExecute = true });
            }
            catch { }
        }

        private void Core_NewWindowRequested(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            e.Handled = true;
            try
            {
                Process.Start(new ProcessStartInfo(e.Uri) { UseShellExecute = true });
            }
            catch { }
        }

        private void Core_WebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            try
            {
                using var doc = JsonDocument.Parse(e.WebMessageAsJson);
                var root = doc.RootElement;
                if (!root.TryGetProperty("type", out var tp)) return;
                var type = tp.GetString();
                switch (type)
                {
                    case "desktopLyrics.toggle":
                        _controller.ToggleLyrics();
                        break;
                    case "playerState":
                        if (root.TryGetProperty("state", out var st))
                            _controller.UpdatePlayerState(st.GetRawText());
                        break;
                    case "hello":
                        _controller.SendLyricsWindowState();
                        break;
                    case "desktopLyrics.setLock":
                        if (root.TryGetProperty("locked", out var lk))
                            _controller.SetLyricsLock(lk.ValueKind == JsonValueKind.True);
                        break;
                    case "desktopLyrics.setStyle":
                        if (root.TryGetProperty("style", out var sty) && sty.ValueKind == JsonValueKind.Object)
                        {
                            string primary = null, next = null;
                            if (sty.TryGetProperty("primary", out var pe) && pe.ValueKind == JsonValueKind.String) primary = pe.GetString();
                            if (sty.TryGetProperty("next", out var ne) && ne.ValueKind == JsonValueKind.String) next = ne.GetString();
                            _controller.SetLyricsStyle(primary, next);
                        }
                        break;
                    case "trayMenu.preview":
                        _controller.ShowTrayMenuPreview();
                        break;
                    case "storage.info":
                        PostToWeb(new { type = "storage.info", webViewBytes = DirectoryBytes(_webviewUserData) });
                        break;
                    case "storage.clearWebView":
                        _ = ClearWebViewCacheAsync();
                        break;
                    case "window.opacity":
                        if (root.TryGetProperty("value", out var opv) && opv.ValueKind == JsonValueKind.Number)
                        {
                            try
                            {
                                this.Opacity = Math.Max(0.2, Math.Min(1, opv.GetDouble()));
                                PostToWeb(new { type = "window.opacity.state", value = this.Opacity });
                            }
                            catch { }
                        }
                        break;
                    case "shell.reveal":
                        if (root.TryGetProperty("path", out var revealPath) && revealPath.ValueKind == JsonValueKind.String)
                        {
                            var path = revealPath.GetString() ?? "";
                            try
                            {
                                if (File.Exists(path))
                                {
                                    Process.Start(new ProcessStartInfo("explorer.exe", "/select,\"" + path + "\"") { UseShellExecute = true });
                                }
                                else if (Directory.Exists(path))
                                {
                                    Process.Start(new ProcessStartInfo("explorer.exe", "\"" + path + "\"") { UseShellExecute = true });
                                }
                                else
                                {
                                    throw new FileNotFoundException("文件夹不存在", path);
                                }
                                PostToWeb(new { type = "shell.reveal.state", ok = true, path });
                            }
                            catch (Exception ex)
                            {
                                PostToWeb(new { type = "shell.reveal.state", ok = false, path, error = ex.Message });
                            }
                        }
                        break;
                }
            }
            catch { }
        }

        public void PostToWeb(object payload)
        {
            if (!_webReady || _core == null) return;
            try { _core.PostWebMessageAsJson(JsonSerializer.Serialize(payload)); } catch { }
        }

        private static long DirectoryBytes(string dir)
        {
            if (string.IsNullOrWhiteSpace(dir) || !Directory.Exists(dir)) return 0;
            long total = 0;
            try
            {
                foreach (var f in Directory.EnumerateFiles(dir, "*", SearchOption.AllDirectories))
                {
                    try { total += new FileInfo(f).Length; } catch { }
                }
            }
            catch { }
            return total;
        }

        private async Task ClearWebViewCacheAsync()
        {
            try
            {
                if (_core != null)
                    await _core.CallDevToolsProtocolMethodAsync("Network.clearBrowserCache", "{}");
                PostToWeb(new { type = "storage.cleared", ok = true, webViewBytes = DirectoryBytes(_webviewUserData) });
            }
            catch (Exception ex)
            {
                PostToWeb(new { type = "storage.cleared", ok = false, error = ex.Message });
            }
        }

        private static void LogMem(string label)
        {
            try
            {
                var p = Process.GetCurrentProcess();
                NativeLog.Write("MEM", label + " ws=" + Math.Round(p.WorkingSet64 / 1048576.0, 1)
                    + " priv=" + Math.Round(p.PrivateMemorySize64 / 1048576.0, 1));
            }
            catch { }
        }

        private static string ReadRenderMode()
        {
            try
            {
                var root = BackendManager.FindProjectRoot() ?? AppContext.BaseDirectory;
                var file = Path.Combine(root, ".tidemusic-render-mode.json");
                if (File.Exists(file))
                {
                    using var doc = JsonDocument.Parse(File.ReadAllText(file));
                    if (doc.RootElement.TryGetProperty("mode", out var m)
                        && m.ValueKind == JsonValueKind.String && m.GetString() == "memory")
                        return "memory";
                }
            }
            catch { }
            return "quality";
        }

        private static string PrepareWritableDirectory(string desired)
        {
            if (string.IsNullOrWhiteSpace(desired)) return null;
            try
            {
                Directory.CreateDirectory(desired);
                var probe = Path.Combine(desired, ".tide-write-test-" + Guid.NewGuid().ToString("N"));
                File.WriteAllText(probe, "ok");
                File.Delete(probe);
                return desired;
            }
            catch (Exception ex)
            {
                NativeLog.Write("PrepareWritableDirectory", desired + " :: " + ex.Message);
                return null;
            }
        }

        private static string PrepareTempDirectory(string localAppData)
        {
            var candidates = new System.Collections.Generic.List<string>();
            candidates.Add(Environment.GetEnvironmentVariable("TIDE_APP_TEMP"));
            candidates.Add(Path.Combine(localAppData, "TideMusic", "temp"));
            var root = BackendManager.FindProjectRoot();
            if (!string.IsNullOrEmpty(root)) candidates.Add(Path.Combine(root, ".tidemusic-temp"));
            candidates.Add(Path.Combine(AppContext.BaseDirectory, "temp"));
            foreach (var candidate in candidates)
            {
                var dir = PrepareWritableDirectory(candidate);
                if (dir != null) return dir;
            }
            return null;
        }

        private static string ResolveUserDataDirectory(string localAppData)
        {
            var explicitPath = Environment.GetEnvironmentVariable("TIDE_WEBVIEW_USERDATA");
            if (!string.IsNullOrWhiteSpace(explicitPath))
            {
                var explicitDir = PrepareWritableDirectory(explicitPath);
                if (explicitDir != null) return explicitDir;
            }

            var candidates = new System.Collections.Generic.List<string>();
            var root = BackendManager.FindProjectRoot();
            if (!string.IsNullOrEmpty(root)) candidates.Add(Path.Combine(root, ".tidemusic-webview2"));
            candidates.Add(Path.Combine(localAppData, "TideMusic", "WebView2"));
            candidates.Add(Path.Combine(AppContext.BaseDirectory, "webview2-data"));

            foreach (var candidate in candidates)
            {
                var dir = PrepareWritableDirectory(candidate);
                if (dir != null) return dir;
            }
            throw new Exception("找不到可写的 WebView2 数据目录。请检查磁盘权限或杀毒软件拦截。");
        }

        private void MainWindow_Closing(object sender, CancelEventArgs e)
        {
            if (_controller.IsExiting) return;
            e.Cancel = true;
            Hide();
            _controller.OnMainHidden();
        }
    }
}
