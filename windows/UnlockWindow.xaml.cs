using System;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media.Animation;
using System.Windows.Threading;

namespace TideMusic.Windows
{
    /// <summary>
    /// An invisible 46x46 hover hotspot centered above the desktop lyrics.
    /// While hidden it is WS_EX_TRANSPARENT, so it never blocks clicks meant for
    /// other windows. A tiny timer reads the global cursor position: when the
    /// cursor enters the hotspot the open-lock icon fades in and becomes
    /// clickable; when it leaves the icon fades out again.
    /// </summary>
    public partial class UnlockWindow : Window
    {
        private readonly Action _onUnlock;
        private readonly DispatcherTimer _hoverTimer;
        private bool _hoverShown;

        private const int GWL_EXSTYLE = -20;
        private const int WS_EX_TRANSPARENT = 0x00000020;

        [DllImport("user32.dll", EntryPoint = "GetWindowLongW", SetLastError = true)]
        private static extern int GetWindowLong32(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", EntryPoint = "SetWindowLongW", SetLastError = true)]
        private static extern int SetWindowLong32(IntPtr hWnd, int nIndex, int dwNewLong);

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT { public int Left, Top, Right, Bottom; }

        [StructLayout(LayoutKind.Sequential)]
        private struct POINT { public int X, Y; }

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);

        [DllImport("user32.dll")]
        private static extern bool GetCursorPos(out POINT point);

        public UnlockWindow(Action onUnlock)
        {
            _onUnlock = onUnlock;
            InitializeComponent();
            Opacity = 0;
            UnlockButton.IsHitTestVisible = false;

            _hoverTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(45) };
            _hoverTimer.Tick += (_, __) => UpdateHover();
            IsVisibleChanged += (_, __) =>
            {
                if (!IsVisible)
                {
                    _hoverTimer.Stop();
                    _hoverShown = false;
                    UnlockButton.IsHitTestVisible = false;
                    BeginAnimation(OpacityProperty, null);
                    Opacity = 0;
                }
            };
        }

        public void ShowNear(Window owner)
        {
            try
            {
                Owner = owner;
                var wa = SystemParameters.WorkArea;
                var centered = owner.Left + (owner.ActualWidth - Width) / 2;
                Left = Math.Max(wa.Left + 4, Math.Min(centered, wa.Right - Width - 4));
                Top = Math.Max(wa.Top + 4, owner.Top + 4);
            }
            catch { }

            BeginAnimation(OpacityProperty, null);
            Opacity = 0;
            _hoverShown = false;
            UnlockButton.IsHitTestVisible = false;
            Show();
            ApplyClickThrough(true);
            _hoverTimer.Start();
            try
            {
                var hwnd = new WindowInteropHelper(this).Handle;
                if (GetWindowRect(hwnd, out var r) && GetCursorPos(out var p))
                    NativeLog.Write("UnlockWindow.ShowNear", "rect=" + r.Left + "," + r.Top + "," + r.Right + "," + r.Bottom + " cursor=" + p.X + "," + p.Y);
            }
            catch { }
        }

        private void UpdateHover()
        {
            if (!IsVisible) return;
            var hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd == IntPtr.Zero) return;
            if (!GetWindowRect(hwnd, out var r) || !GetCursorPos(out var p)) return;
            var inside = p.X >= r.Left && p.X < r.Right && p.Y >= r.Top && p.Y < r.Bottom;
            SetHover(inside);
        }

        private void SetHover(bool on)
        {
            if (on == _hoverShown) return;
            _hoverShown = on;
            UnlockButton.IsHitTestVisible = on;
            ApplyClickThrough(!on);
            NativeLog.Write("UnlockWindow.SetHover", "hover=" + on);
            var anim = new DoubleAnimation(on ? 1.0 : 0.0, TimeSpan.FromMilliseconds(on ? 110 : 160))
            {
                FillBehavior = FillBehavior.HoldEnd,
            };
            BeginAnimation(OpacityProperty, anim);
        }

        private void ApplyClickThrough(bool on)
        {
            try
            {
                var hwnd = new WindowInteropHelper(this).Handle;
                if (hwnd == IntPtr.Zero) return;
                var ex = GetWindowLong32(hwnd, GWL_EXSTYLE);
                if (on) ex |= WS_EX_TRANSPARENT;
                else ex &= ~WS_EX_TRANSPARENT;
                SetWindowLong32(hwnd, GWL_EXSTYLE, ex);
            }
            catch { }
        }

        private void Unlock_Click(object sender, RoutedEventArgs e)
        {
            _onUnlock?.Invoke();
        }
    }
}
