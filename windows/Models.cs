namespace TideMusic.Windows
{
    /// <summary>Snapshot pushed by the web UI on every meaningful player update.</summary>
    public sealed class PlayerState
    {
        public TrackInfo Track { get; set; }
        public double Progress { get; set; }
        public double Duration { get; set; }
        public bool IsPlaying { get; set; }
        public bool Loading { get; set; }
        public bool HasLyrics { get; set; }
        public bool LyricLoading { get; set; }
        public bool Timed { get; set; }
        public string Current { get; set; } = "";
        public string Translation { get; set; } = "";
        public string Next { get; set; } = "";
        public string Quality { get; set; } = "";
        public bool Trial { get; set; }
        public bool Favorite { get; set; }
        public string PlayMode { get; set; } = "all";
    }

    public sealed class TrackInfo
    {
        public string Id { get; set; }
        public string Title { get; set; }
        public string ArtistText { get; set; }
        public string Album { get; set; }
        public string Source { get; set; }
        public double DurationMs { get; set; }
        public bool Vip { get; set; }
    }
}
