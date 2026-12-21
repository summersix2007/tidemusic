using System;
using System.Text.Json;
using System.Windows;
using WinForms = System.Windows.Forms;

namespace TideMusic.Windows
{
    /// <summary>
    /// Native host controller: tray, main window lifetime, the always-on-top lyrics window,
    /// and the WebView2 ↔ native command bridge.
    /// </summary>
    public sealed class AppController : IDisposable
    {
        private readonly BackendManager _backend = new BackendManager();
        private MainWindow _main;
        private LyricsWindow _lyrics;
        private WinForms.NotifyIcon _tray;
        private WinForms.ContextMenuStrip _trayMenu;
        private bool _lyricsVisible;
        private bool _lyricsLocked;
        private bool _exiting;
        private bool _balloonShown;
        private bool _disposed;
        private PlayerState _lastState = new PlayerState();
        private string _lyricsPrimary = "#70E4FF";
        private string _lyricsNext = "#B5DFEE";

        private static readonly JsonSerializerOptions JsonOptions = new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true,
        };

        internal BackendManager Backend => _backend;
        public bool IsExiting => _exiting;

        public void Start()
        {
            // Overlap Node startup (its HTTP port now opens immediately; the heavy
            // music SDKs load lazily after first paint) with WPF window creation.
            _ = _backend.EnsureStartedAsync();
            _main = new MainWindow(this);
            BuildTray();
            _main.Show();
        }

        private void BuildTray()
        {
            _tray = new WinForms.NotifyIcon { Text = "听潮 TideMusic" };
            try
            {
                _tray.Icon = System.Drawing.Icon.ExtractAssociatedIcon(Environment.ProcessPath);
            }
            catch { }
            if (_tray.Icon == null) _tray.Icon = System.Drawing.SystemIcons.Application;

            _trayMenu = new WinForms.ContextMenuStrip
            {
                ShowImageMargin = false,
                ShowCheckMargin = true,
                BackColor = System.Drawing.Color.FromArgb(249, 252, 255),
                ForeColor = System.Drawing.Color.FromArgb(32, 55, 72),
                Font = new System.Drawing.Font("Microsoft YaHei UI", 9.5f),
                MinimumSize = new System.Drawing.Size(286, 0),
                Padding = new WinForms.Padding(1, 3, 1, 4),
            };
            _trayMenu.Opening += (_, __) => RebuildTrayMenu();
            _trayMenu.Opened += (_, __) =>
            {
                try
                {
                    if (_trayMenu.Items.Count > 0
                        && _trayMenu.Items[0] is WinForms.ToolStripControlHost h
                        && h.Control is TrayMenuPanel p)
                        NativeLog.Write("TrayMenu.Opened", "menu=" + _trayMenu.Size + " host=" + h.Size + " panel=" + p.Size + " panelBounds=" + p.Bounds + " dpi=" + _trayMenu.DeviceDpi + "/" + p.DeviceDpi + " visible=" + _trayMenu.Visible + " dims=" + p.AutoScaleDimensions + "/" + p.CurrentAutoScaleDimensions);
                }
                catch { }
            };
            _tray.ContextMenuStrip = _trayMenu;
            _tray.DoubleClick += (_, __) => ShowMain();
            _tray.MouseClick += (_, e) => { if (e.Button == WinForms.MouseButtons.Left) ShowMain(); };
            _tray.Visible = true;
            UpdateTrayState();
        }

        private WinForms.ToolStripMenuItem TrayItem(string text)
        {
            return new WinForms.ToolStripMenuItem(text) { Padding = new WinForms.Padding(2, 3, 2, 3) };
        }

        private void RebuildTrayMenu()
        {
            if (_trayMenu == null) return;
            var menu = _trayMenu;
            menu.SuspendLayout();
            var old = new WinForms.ToolStripItem[menu.Items.Count];
            menu.Items.CopyTo(old, 0);
            menu.Items.Clear();
            foreach (var it in old) it.Dispose();

            var panel = new TrayMenuPanel(_lastState);
            panel.PreviousClicked += () => { SendCommand("prev"); menu.Close(); };
            panel.PlayClicked += () => { SendCommand("toggle"); menu.Close(); };
            panel.NextClicked += () => { SendCommand("next"); menu.Close(); };
            panel.FavoriteClicked += () => { SendCommand("favorite"); menu.Close(); };
            var host = new WinForms.ToolStripControlHost(panel)
            {
                AutoSize = false,
                Size = panel.Size,
                Margin = WinForms.Padding.Empty,
                Padding = WinForms.Padding.Empty,
                BackColor = panel.BackColor,
            };
            menu.Items.Add(host);
            menu.Items.Add(new WinForms.ToolStripSeparator());

            var mode = _lastState.PlayMode == "one" ? "one"
                : _lastState.PlayMode == "shuffle" ? "shuffle" : "all";
            var modeLabel = mode == "one" ? "单曲循环" : mode == "shuffle" ? "随机播放" : "列表循环";
            var modeItem = TrayItem("播放模式 · " + modeLabel);
            foreach (var entry in new[] {
                new[] { "one", "单曲循环" }, new[] { "all", "列表循环" }, new[] { "shuffle", "随机播放" },
            })
            {
                var key = entry[0];
                var child = new WinForms.ToolStripMenuItem(entry[1]) { Checked = key == mode };
                child.Click += (_, __) => { SendCommand("setPlayMode", key); menu.Close(); };
                modeItem.DropDownItems.Add(child);
            }
            menu.Items.Add(modeItem);

            var showItem = TrayItem("显示主界面");
            showItem.Click += (_, __) => { ShowMain(); menu.Close(); };
            menu.Items.Add(showItem);
            if (_main != null && _main.IsVisible)
            {
                var hideItem = TrayItem("最小化到托盘");
                hideItem.Click += (_, __) => { _main.Hide(); menu.Close(); };
                menu.Items.Add(hideItem);
            }
            menu.Items.Add(new WinForms.ToolStripSeparator());

            var lyricsItem = TrayItem(_lyricsVisible ? "关闭桌面歌词" : "开启桌面歌词");
            lyricsItem.Click += (_, __) => { ToggleLyrics(); menu.Close(); };
            menu.Items.Add(lyricsItem);

            var lockItem = TrayItem(_lyricsLocked ? "解锁桌面歌词" : "锁定桌面歌词");
            lockItem.Click += (_, __) => { SetLyricsLock(!_lyricsLocked); menu.Close(); };
            menu.Items.Add(lockItem);
            menu.Items.Add(new WinForms.ToolStripSeparator());

            var settingsItem = TrayItem("设置");
            settingsItem.Click += (_, __) => { ShowMain(); SendCommand("openSettings"); menu.Close(); };
            menu.Items.Add(settingsItem);
            menu.Items.Add(new WinForms.ToolStripSeparator());

            var exitItem = TrayItem("退出听潮");
            exitItem.Click += (_, __) => ExitApp();
            menu.Items.Add(exitItem);
            menu.ResumeLayout();
        }

        private void UpdateTrayState()
        {
            if (_tray == null) return;
            var title = _lastState?.Track?.Title;
            var text = string.IsNullOrWhiteSpace(title)
                ? "听潮 TideMusic"
                : "听潮 · " + title + (_lastState.IsPlaying ? " · 正在播放" : " · 已暂停");
            if (text.Length > 60) text = text.Substring(0, 60);
            if (_tray.Text == text) return;
            try { _tray.Text = text; } catch { }
        }

        public void ShowMain()
        {
            if (_main == null) return;
            if (!_main.IsVisible) _main.Show();
            if (_main.WindowState == WindowState.Minimized) _main.WindowState = WindowState.Normal;
            _main.Activate();
            // Used only to pull the window to the front reliably from a tray click.
            _main.Topmost = true;
            _main.Topmost = false;
        }

        public void OnMainHidden()
        {
            if (_balloonShown) return;
            _balloonShown = true;
            try
            {
                _tray.ShowBalloonTip(1800, "听潮仍在后台运行",
                    "双击托盘图标可打开主窗口；右键可控制播放、切换桌面歌词、设置或退出听潮。",
                    WinForms.ToolTipIcon.Info);
            }
            catch { }
        }

        public void ToggleLyrics()
        {
            if (_lyricsVisible) HideLyrics(); else ShowLyrics();
        }

        public void ShowLyrics()
        {
            if (_lyricsVisible) return;
            if (_lyrics == null) _lyrics = new LyricsWindow(this);
            _lyrics.SetStyle(_lyricsPrimary, _lyricsNext);
            _lyrics.ApplyState(_lastState);
            _lyrics.Show();           // ShowActivated="False" in XAML: never steals input focus
            _lyricsVisible = true;
            _lyrics.SetLocked(_lyricsLocked);
            UpdateTrayState();
            SendLyricsWindowState();
        }

        public void HideLyrics()
        {
            if (_lyrics == null) return;
            _lyrics.Hide();
            if (!_lyricsVisible) return;
            _lyricsVisible = false;
            UpdateTrayState();
            SendLyricsWindowState();
        }

        public void SetLyricsLock(bool locked)
        {
            _lyricsLocked = locked;
            if (_lyrics != null) _lyrics.SetLocked(locked);
            UpdateTrayState();
            SendLyricsWindowState();
        }

        public void SendLyricsWindowState()
        {
            _main?.PostToWeb(new
            {
                type = "lyricsWindowState",
                visible = _lyricsVisible,
                locked = _lyricsLocked,
            });
        }

        public void SendCommand(string action, double? value = null)
        {
            _main?.PostToWeb(new { type = "command", action, value });
        }

        public void SendCommand(string action, string value)
        {
            _main?.PostToWeb(new { type = "command", action, value });
        }

        public void SetLyricsStyle(string primary, string next)
        {
            if (!string.IsNullOrWhiteSpace(primary)) _lyricsPrimary = primary.Trim();
            if (!string.IsNullOrWhiteSpace(next)) _lyricsNext = next.Trim();
            _lyrics?.SetStyle(_lyricsPrimary, _lyricsNext);
        }

        public void UpdatePlayerState(string rawJson)
        {
            try
            {
                var s = JsonSerializer.Deserialize<PlayerState>(rawJson, JsonOptions);
                if (s == null) return;
                _lastState = s;
                _lyrics?.ApplyState(s);
                UpdateTrayState();
            }
            catch { }
        }

        /// <summary>Used only by the automated tray-menu preview via the web bridge.</summary>
        public void ShowTrayMenuPreview()
        {
            try
            {
                NativeLog.Write("TrayMenu.Preview", "enter menu=" + (_trayMenu != null) + " visible=" + (_trayMenu?.Visible.ToString() ?? "null") + " mainVisible=" + (_main?.IsVisible.ToString() ?? "null"));
                _trayMenu?.Show(new System.Drawing.Point(360, 220));
                NativeLog.Write("TrayMenu.Preview", "after Show visible=" + (_trayMenu?.Visible.ToString() ?? "null"));
            }
            catch (Exception ex)
            {
                NativeLog.Write("TrayMenu.Preview", "err " + ex.GetType().Name + ": " + ex.Message);
            }
        }

        public void ExitApp()
        {
            if (_exiting) return;
            _exiting = true;
            try { _lyrics?.Hide(); } catch { }
            try { _main?.Close(); } catch { }
            try
            {
                if (_tray != null)
                {
                    _tray.Visible = false;
                    _tray.Dispose();
                }
            }
            catch { }
            try { _backend.StopOwned(); } catch { }
            try { Application.Current.Shutdown(); } catch { }
        }

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            try
            {
                if (_tray != null)
                {
                    _tray.Visible = false;
                    _tray.Dispose();
                }
            }
            catch { }
            try { _backend.Dispose(); } catch { }
        }
    }
}
