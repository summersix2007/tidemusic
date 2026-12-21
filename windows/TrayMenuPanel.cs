using System;
using System.Drawing;
using System.Windows.Forms;

namespace TideMusic.Windows
{
    /// <summary>
    /// Compact now-playing strip hosted at the top of the tray menu:
    /// song line + previous / play-pause / next / like in one row.
    /// </summary>
    public sealed class TrayMenuPanel : UserControl
    {
        public event Action PreviousClicked;
        public event Action PlayClicked;
        public event Action NextClicked;
        public event Action FavoriteClicked;

        private static readonly Color PanelBack = Color.FromArgb(247, 251, 255);
        private static readonly Color Ink = Color.FromArgb(27, 55, 76);
        private static readonly Color Muted = Color.FromArgb(104, 128, 145);
        private static readonly Color Hover = Color.FromArgb(223, 239, 251);
        private static readonly Color Pressed = Color.FromArgb(205, 229, 247);

        private static readonly Font TitleFont = new Font("Microsoft YaHei UI", 10.5f, FontStyle.Bold);
        private static readonly Font EmptyFont = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Regular);
        private static readonly Font GlyphFont = new Font("Segoe MDL2 Assets", 15.5f, FontStyle.Regular);
        private static readonly Font PlayGlyphFont = new Font("Segoe MDL2 Assets", 19f, FontStyle.Regular);
        private static readonly Font HeartFont = new Font("Segoe UI Symbol", 16f, FontStyle.Regular);

        private readonly ToolTip _tips = new ToolTip
        {
            InitialDelay = 450,
            ReshowDelay = 100,
            AutoPopDelay = 5000,
            ShowAlways = true,
        };

        private readonly Button _prev;
        private readonly Button _play;
        private readonly Button _next;
        private readonly Button _fav;

        public TrayMenuPanel(PlayerState state)
        {
            var s = state ?? new PlayerState();
            var track = s.Track;
            var hasTrack = track != null;

            // WinForms sizes are device pixels in this per-monitor-DPI process,
            // while our layout above is designed in 96-DPI (DIP) units.
            float uiScale = 1f;
            try { using (var g = CreateGraphics()) uiScale = g.DpiX / 96f; } catch { }
            if (uiScale < 0.5f || uiScale > 6f) uiScale = 1f;
            int Px(int v) => (int)Math.Round(v * uiScale);

            Width = Px(286);
            Height = Px(84);
            BackColor = PanelBack;
            Margin = Padding.Empty;
            Padding = Padding.Empty;
            DoubleBuffered = true;

            var fullTitle = hasTrack
                ? "♪ " + track.Title + (string.IsNullOrWhiteSpace(track.ArtistText) ? "" : " — " + track.ArtistText)
                : "♪ 还没有在播放的歌";
            var title = new Label
            {
                AutoSize = false,
                AutoEllipsis = true,
                UseMnemonic = false,
                Text = fullTitle,
                Font = hasTrack ? TitleFont : EmptyFont,
                ForeColor = hasTrack ? Ink : Muted,
                BackColor = PanelBack,
                Location = new Point(Px(15), Px(8)),
                Size = new Size(Width - Px(30), Px(25)),
                AccessibleName = fullTitle,
            };
            _tips.SetToolTip(title, fullTitle);
            Controls.Add(title);

            var buttonWidth = Px(42);
            var buttonHeight = Px(38);
            var gap = Px(10);
            var startX = (Width - (buttonWidth * 4 + gap * 3)) / 2;

            _prev = MakeButton("\uE892", "上一首", hasTrack, GlyphFont, buttonWidth, buttonHeight);
            _play = MakeButton(s.IsPlaying ? "\uE769" : "\uE768", s.IsPlaying ? "暂停" : "播放", hasTrack, PlayGlyphFont, buttonWidth, buttonHeight);
            _next = MakeButton("\uE893", "下一首", hasTrack, GlyphFont, buttonWidth, buttonHeight);
            _fav = MakeButton(s.Favorite ? "\u2665" : "\u2661", s.Favorite ? "取消喜欢" : "喜欢", hasTrack, HeartFont, buttonWidth, buttonHeight);
            if (s.Favorite) _fav.ForeColor = Color.FromArgb(226, 96, 137);

            _prev.SetBounds(startX, Px(34), buttonWidth, buttonHeight);
            _play.SetBounds(startX + (buttonWidth + gap), Px(34), buttonWidth, buttonHeight);
            _next.SetBounds(startX + (buttonWidth + gap) * 2, Px(34), buttonWidth, buttonHeight);
            _fav.SetBounds(startX + (buttonWidth + gap) * 3, Px(34), buttonWidth, buttonHeight);

            Controls.AddRange(new Control[] { _prev, _play, _next, _fav });

            _prev.Click += (_, __) => PreviousClicked?.Invoke();
            _play.Click += (_, __) => PlayClicked?.Invoke();
            _next.Click += (_, __) => NextClicked?.Invoke();
            _fav.Click += (_, __) => FavoriteClicked?.Invoke();

            EnabledChanged += (_, __) => UpdateButtonColors(hasTrack);
            UpdateButtonColors(hasTrack);
        }

        private Button MakeButton(string glyph, string tip, bool enabled, Font font, int width, int height)
        {
            var b = new Button
            {
                Text = glyph,
                Font = font,
                FlatStyle = FlatStyle.Flat,
                BackColor = PanelBack,
                ForeColor = enabled ? Color.FromArgb(55, 80, 99) : Color.FromArgb(172, 190, 204),
                Enabled = enabled,
                TabStop = false,
                UseVisualStyleBackColor = false,
                Margin = Padding.Empty,
                Padding = Padding.Empty,
                Size = new Size(width, height),
                Cursor = enabled ? Cursors.Hand : Cursors.Default,
                AccessibleName = tip,
            };
            b.FlatAppearance.BorderSize = 0;
            b.FlatAppearance.MouseOverBackColor = Hover;
            b.FlatAppearance.MouseDownBackColor = Pressed;
            _tips.SetToolTip(b, tip);
            return b;
        }

        private void UpdateButtonColors(bool hasTrack)
        {
            // WinForms paints disabled buttons itself; this just keeps the
            // enabled glyph palette cohesive with the menu background.
            foreach (var b in new[] { _prev, _play, _next, _fav })
                if (b != null && b.Enabled) b.BackColor = PanelBack;
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing) _tips.Dispose();
            base.Dispose(disposing);
        }
    }
}
