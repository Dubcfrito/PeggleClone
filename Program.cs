using System.Globalization;
using System.Text.RegularExpressions;
using System.Text.Json;
using System.Threading.RateLimiting;

if (args.Contains("selftest")) { LevelGenerator.SelfTest(); return; }

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = 429;
    // Behind a Cloudflare tunnel every request comes from localhost, so key on the client IP header.
    o.AddPolicy("post", ctx => RateLimitPartition.GetFixedWindowLimiter(
        ctx.Request.Headers["CF-Connecting-IP"].FirstOrDefault() ?? ctx.Connection.RemoteIpAddress?.ToString() ?? "?",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 30, Window = TimeSpan.FromMinutes(1) }));
});
var store = new ScoreStore(Path.Combine(builder.Configuration["DataDir"] ?? "data", "scores.jsonl"));
// Levels by id, built once (the generator is deterministic): name and the level's own character.
var levels = new System.Collections.Concurrent.ConcurrentDictionary<string, Level>();
Level LevelOf(string id)
{
    if (levels.Count > 5000) levels.Clear(); // anyone can ask for any random seed: keep the cache bounded
    return levels.GetOrAdd(id, b => LevelGenerator.Generate(b, b.StartsWith("challenge-") ? int.Parse(b[10..]) : 0));
}
// The character a score was played with: its own, or (scores from before characters could be picked) the level's.
string PowerOf(Score s) => s.Power ?? LevelOf(s.Board).Power;
var app = builder.Build();

app.UseRateLimiter();
// The page is served with each script's URL stamped with a hash of its contents (game.js?v=...).
// Cloudflare's edge tells browsers to keep .js for hours whatever this app says, so without a new
// URL per deploy, players keep running the old scripts.
var webRoot = app.Environment.WebRootPath;
string Stamp(string html) => Regex.Replace(File.ReadAllText(Path.Combine(webRoot, html)), @"src=""(\w+\.js)""", m =>
{
    var file = m.Groups[1].Value;
    var hash = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(File.ReadAllBytes(Path.Combine(webRoot, file))))[..12];
    return $"src=\"{file}?v={hash.ToLowerInvariant()}\"";
});
var pages = new Dictionary<string, string> { ["/"] = Stamp("index.html"), ["/index.html"] = Stamp("index.html"), ["/levels.html"] = Stamp("levels.html") };
app.Use(async (ctx, next) =>
{
    if (!pages.TryGetValue(ctx.Request.Path.Value ?? "", out var page)) { await next(); return; }
    ctx.Response.ContentType = "text/html; charset=utf-8";
    ctx.Response.Headers.CacheControl = "no-cache";
    await ctx.Response.WriteAsync(page);
});
app.UseStaticFiles(new StaticFileOptions
{
    // no-cache: browsers revalidate, so a deploy reaches players at once.
    OnPrepareResponse = c => c.Context.Response.Headers.CacheControl = "no-cache",
});

// "daily-2026-12-01", "level-abc123" or "challenge-7": the first part picks the rules, the rest seeds the level.
static bool ValidBoard(string b, out string mode, out string seed)
{
    mode = seed = "";
    var m = Regex.Match(b, @"^(daily|level|challenge)[-:]([A-Za-z0-9_-]{1,32})$");
    if (!m.Success) return false;
    (mode, seed) = (m.Groups[1].Value, m.Groups[2].Value);
    if (mode == "daily")
        return DateTime.TryParseExact(seed, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)
            && d <= DateTime.UtcNow.Date; // tomorrow's board stays secret
    return mode != "challenge" || int.TryParse(seed, out var n) && n is >= 1 and <= 9999;
}

app.MapGet("/api/level/{id}", (string id) =>
{
    if (!ValidBoard(id, out var mode, out var seed)) return Results.BadRequest("bad level id");
    return Results.Json(LevelOf(id));
});

// Standings on a board for one character (default: the level's own).
app.MapGet("/api/scores", (string board, string? power) =>
{
    board = board.Replace(':', '-');
    if (!ValidBoard(board, out _, out _)) return Results.BadRequest("bad board");
    var p = power is not null && LevelGenerator.Powers.Contains(power) ? power : LevelOf(board).Power;
    return Results.Json(store.Standings(board, s => PowerOf(s) == p));
});

// Every level (every daily so far, the challenges up to one past the furthest anyone has scored on,
// and every random level someone has scored on) with the best score for each character.
app.MapGet("/api/levels", () =>
{
    var scores = store.All();
    var ids = new List<string>();
    for (var d = new DateTime(2026, 12, 1); d <= DateTime.UtcNow.Date; d = d.AddDays(1)) ids.Add($"daily-{d:yyyy-MM-dd}");
    ids.Reverse(); // newest first
    int top = scores.Select(s => s.Board.StartsWith("challenge-") && int.TryParse(s.Board[10..], out var n) ? n : 0).DefaultIfEmpty(0).Max();
    for (int n = 1; n <= Math.Max(10, top + 1); n++) ids.Add($"challenge-{n}");
    ids.AddRange(scores.Where(s => s.Board.StartsWith("level-")).GroupBy(s => s.Board)
        .OrderByDescending(g => g.Max(s => s.At)).Select(g => g.Key));
    var byBoard = scores.ToLookup(s => s.Board);
    return Results.Json(new
    {
        powers = LevelGenerator.Powers,
        levels = ids.Where(id => ValidBoard(id, out _, out _)).Select(id => new
        {
            id,
            name = LevelOf(id).Name,
            power = LevelOf(id).Power,
            best = byBoard[id].GroupBy(PowerOf).ToDictionary(g => g.Key, g =>
            {
                var b = g.OrderByDescending(s => s.Value).ThenBy(s => s.At).First();
                return new { player = b.Player, score = b.Value, baby = b.Baby };
            }),
        }),
    });
});

app.MapPost("/api/scores", (ScoreIn s) =>
{
    var board = s.Board?.Replace(':', '-') ?? "";
    var player = (s.Player ?? "").Trim();
    if (!ValidBoard(board, out _, out _) || player.Length is 0 or > 14 || player.Any(char.IsControl) || s.Score is < 0 or > 100_000_000
        || s.Power is not null && !LevelGenerator.Powers.Contains(s.Power))
        return Results.BadRequest("bad score");
    // Scores are not verified: the game runs in the browser. This only stops junk input.
    var power = s.Power ?? LevelOf(board).Power;
    store.Add(new Score(player, board, s.Score, s.Won, DateTime.UtcNow, power, s.Baby));
    return Results.Json(store.Standings(board, x => PowerOf(x) == power));
}).RequireRateLimiting("post");

app.Run();

record ScoreIn(string? Player, string? Board, int Score, bool Won, string? Power = null, bool Baby = false);
// Power: the character played (null on scores saved before characters could be picked).
// Baby: played with Baby Mode on (the full-length aim guide) for at least one shot; boards show a 👶.
record Score(string Player, string Board, int Value, bool Won, DateTime At, string? Power = null, bool Baby = false);

// Scores kept in memory and appended to a JSON-lines file, so a restart loses nothing.
class ScoreStore
{
    readonly List<Score> all = [];
    readonly string path;
    readonly object gate = new();

    public ScoreStore(string path)
    {
        this.path = path;
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path))!);
        if (File.Exists(path))
            foreach (var line in File.ReadLines(path))
                try { all.Add(JsonSerializer.Deserialize<Score>(line)!); } catch { }
    }

    public void Add(Score s)
    {
        lock (gate) { all.Add(s); File.AppendAllText(path, JsonSerializer.Serialize(s) + "\n"); }
    }

    public List<Score> All() { lock (gate) return [.. all]; }

    // Best score per player on this board (with this character), plus the top 10 plays on any board.
    public object Standings(string board, Func<Score, bool> mine)
    {
        lock (gate)
            return new
            {
                level = all.Where(s => s.Board == board && mine(s)).GroupBy(s => s.Player)
                    .Select(g => g.OrderByDescending(s => s.Value).ThenBy(s => s.At).First())
                    .Select(s => new { player = s.Player, score = s.Value, baby = s.Baby })
                    .OrderByDescending(x => x.score).Take(20).ToList(),
                allTime = all.OrderByDescending(s => s.Value).Take(10)
                    .Select(s => new { player = s.Player, board = s.Board, score = s.Value, baby = s.Baby }).ToList(),
            };
    }
}
