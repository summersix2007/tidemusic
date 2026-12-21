using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;

namespace TideMusic.Windows
{
    /// <summary>
    /// A real desktop-lyrics window (transparent, borderless, always on top).
    /// Not a browser / not a Document Picture-in-Picture window.
    /// Locked = WS_EX_TRANSPARENT click-through + dragging disabled (unlock via tray).
    /// </summary>
    public partial class LyricsWindow : Window
    {
        private readonly AppController _controller;
        private readonly string _positionFile;
        private bool _locked;
        private double _fontScale = 1.0;
        private PlayerState _state = new PlayerState();
        private UnlockWindow _unlockWindow;

        private const int GWL_EXSTYLE = -20;
        private const int WS_EX_TRANSPARENT = 0x00000020;
        private const int WS_EX_LAYERED = 0x00080000;

        [DllImport("user32.dll", EntryPoint = "GetWindowLongW", SetLastError = true)]
        private static extern int GetWindowLong32(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", EntryPoint = "SetWindowLongW", SetLastError = true)]
        private static extern int SetWindowLong32(IntPtr hWnd, int nIndex, int dwNewLong);

        public LyricsWindow(AppController controller)
        {
            _controller = controller;
            InitializeComponent();
            _positionFile = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                "TideMusic", "lyrics-window.json");
            LoadPosition();
            CurrentLine.MaxWidth = 764;
            TranslationLine.MaxWidth = 764;
            NextLine.MaxWidth = 764;
            ApplyFontScale();
            IsVisibleChanged += (_, __) => { if (!IsVisible) _unlockWindow?.Hide(); };
        }

        protected override void OnSourceInitialized(EventArgs e)
        {
            base.OnSourceInitialized(e);
            if (_locked) ApplyClickThrough(true);
        }

        // ---------- position ----------
        private void LoadPosition()
        {
            try
            {
                if (File.Exists(_positionFile))
                {
                    var arr = JsonSerializer.Deserialize<double[]>(File.ReadAllText(_positionFile));
                    if (arr != null && arr.Length >= 2)
                    {
                        double l = arr[0], t = arr[1];
                        var vl = SystemParameters.VirtualScreenLeft;
                        var vt = SystemParameters.VirtualScreenTop;
                        var vw = SystemParameters.VirtualScreenWidth;
                        var vh = SystemParameters.VirtualScreenHeight;
                        if (l > vl - 60 && l < vl + vw - 120 && t > vt - 10 && t < vt + vh - 60)
                        {
                            Left = l;
                            Top = t;
                            return;
                        }
                    }
                }
            }
            catch { }

            var wa = SystemParameters.WorkArea;
            Left = wa.Left + (wa.Width - Width) / 2.0;
            Top = wa.Top + wa.Height * 0.10;
        }

        private void SavePosition()
        {
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(_positionFile));
                File.WriteAllText(_positionFile, JsonSerializer.Serialize(new[] { Math.Round(Left), Math.Round(Top) }));
            }
            catch { }
        }

        // ---------- state rendering ----------
        public void ApplyState(PlayerState state)
        {
            if (!Dispatcher.CheckAccess())
            {
                Dispatcher.BeginInvoke(new Action(() => ApplyState(state)));
                return;
            }
            _state = state ?? new PlayerState();
            Render();
        }

        private void Render()
        {
            var s = _state;
            var t = s.Track;
            if (t == null || string.IsNullOrWhiteSpace(t.Title))
            {
                CurrentLine.Text = "先播放一首歌吧";
                TranslationLine.Visibility = Visibility.Collapsed;
                NextLine.Text = "";
                BarTrack.Text = "听潮 · 桌面歌词";
                BtnPlay.Content = "\uE768";
                return;
            }

            BarTrack.Text = string.IsNullOrWhiteSpace(t.ArtistText) ? t.Title : t.Title + " — " + t.ArtistText;

            string current;
            if (!s.HasLyrics)
                current = s.LyricLoading ? "正在取歌词…" : "这首歌还没有歌词";
            else
                current = string.IsNullOrWhiteSpace(s.Current) ? "···" : s.Current;

            CurrentLine.Text = current;
            if (!string.IsNullOrWhiteSpace(s.Translation))
            {
                TranslationLine.Text = s.Translation;
                TranslationLine.Visibility = Visibility.Visible;
            }
            else
            {
                TranslationLine.Visibility = Visibility.Collapsed;
                TranslationLine.Text = "";
            }
            NextLine.Text = s.HasLyrics ? (s.Next ?? "") : "";
            BtnPlay.Content = s.IsPlaying ? "\uE769" : "\uE768";
        }

        // ---------- lock / click-through ----------
        public void SetStyle(string primaryHex, string nextHex)
        {
            NativeLog.Write("LyricsWindow.SetStyle", primaryHex + "/" + nextHex);
            var primary = ParseColor(primaryHex, Color.FromRgb(112, 228, 255));
            var next = ParseColor(nextHex, Color.FromRgb(181, 223, 238));
            var start = MixColor(Colors.White, primary, 0.18);
            var end = MixColor(primary, Color.FromRgb(35, 120, 180), 0.38);
            var brush = new LinearGradientBrush { StartPoint = new Point(0, 0), EndPoint = new Point(1, 0) };
            brush.GradientStops.Add(new GradientStop(start, 0));
            brush.GradientStops.Add(new GradientStop(primary, 0.56));
            brush.GradientStops.Add(new GradientStop(end, 1));
            CurrentLine.Foreground = brush;
            NextLine.Foreground = new SolidColorBrush(next);
            TranslationLine.Foreground = new SolidColorBrush(MixColor(Colors.White, primary, 0.55));
        }

        private static Color ParseColor(string hex, Color fallback)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(hex)) return fallback;
                var c = ColorConverter.ConvertFromString(hex.Trim());
                return c is Color cc ? cc : fallback;
            }
            catch { return fallback; }
        }

        private static Color MixColor(Color a, Color b, double t)
        {
            t = Math.Max(0, Math.Min(1, t));
            return Color.FromRgb(
                (byte)Math.Round(a.R + (b.R - a.R) * t),
                (byte)Math.Round(a.G + (b.G - a.G) * t),
                (byte)Math.Round(a.B + (b.B - a.B) * t));
        }

        public void SetLocked(bool locked)
        {
            _locked = locked;
            ApplyClickThrough(locked);
            NativeLog.Write("LyricsWindow.SetLocked", "locked=" + locked);
            if (locked)
            {
                ControlBar.Visibility = Visibility.Collapsed;
                if (_unlockWindow == null)
                    _unlockWindow = new UnlockWindow(() => _controller.SetLyricsLock(false));
                _unlockWindow.ShowNear(this);
            }
            else
            {
                _unlockWindow?.Hide();
                if (IsMouseOver) ControlBar.Visibility = Visibility.Visible;
            }
        }

        private void ApplyClickThrough(bool on)
        {
            try
            {
                var hwnd = new WindowInteropHelper(this).Handle;
                if (hwnd == IntPtr.Zero) return;
                var ex = GetWindowLong32(hwnd, GWL_EXSTYLE);
                if (on) ex |= WS_EX_TRANSPARENT | WS_EX_LAYERED;
                else ex &= ~WS_EX_TRANSPARENT;
                SetWindowLong32(hwnd, GWL_EXSTYLE, ex);
                NativeLog.Write("LyricsWindow.ApplyClickThrough", "on=" + on + " exStyle=0x" + ex.ToString("X") + " transparent=" + ((ex & WS_EX_TRANSPARENT) != 0));
            }
            catch { }
        }

        // ---------- hover bar / drag / wheel ----------
        private void Window_MouseEnter(object sender, MouseEventArgs e)
        {
            if (!_locked) ControlBar.Visibility = Visibility.Visible;
        }

        private void Window_MouseLeave(object sender, MouseEventArgs e)
        {
            ControlBar.Visibility = Visibility.Collapsed;
        }

        private static bool IsInsideButtonOrInput(DependencyObject d)
        {
            while (d != null)
            {
                if (d is Button) return true;
                d = VisualTreeHelper.GetParent(d);
            }
            return false;
        }

        private void Window_MouseLeftButtonDown(object sender, MouseButtonEventArgs e)
        {
            if (_locked) return;
            if (IsInsideButtonOrInput(e.OriginalSource as DependencyObject)) return;
            try
            {
                DragMove();
                SavePosition();
            }
            catch { }
        }

        private void Window_PreviewMouseWheel(object sender, MouseWheelEventArgs e)
        {
            if ((Keyboard.Modifiers & ModifierKeys.Control) == 0) return;
            _fontScale = Math.Clamp(_fontScale + (e.Delta > 0 ? 0.06 : -0.06), 0.68, 1.75);
            ApplyFontScale();
            e.Handled = true;
        }

        private void ApplyFontScale()
        {
            CurrentLine.FontSize = 34 * _fontScale;
            NextLine.FontSize = 19 * _fontScale;
            TranslationLine.FontSize = 16 * _fontScale;
        }

        // ---------- command buttons ----------
        private void Prev_Click(object sender, RoutedEventArgs e) => _controller.SendCommand("prev");
        private void Play_Click(object sender, RoutedEventArgs e) => _controller.SendCommand("toggle");
        private void Next_Click(object sender, RoutedEventArgs e) => _controller.SendCommand("next");
        private void Rewind_Click(object sender, RoutedEventArgs e) => _controller.SendCommand("seekBy", -10);
        private void Forward_Click(object sender, RoutedEventArgs e) => _controller.SendCommand("seekBy", 10);
        private void Lock_Click(object sender, RoutedEventArgs e) => _controller.SetLyricsLock(true);
        private void Close_Click(object sender, RoutedEventArgs e) => _controller.HideLyrics();
    }
}
