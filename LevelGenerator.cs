using System.Text.Json.Serialization;

// Builds a level from a seed: the same seed always gives the same level.
// Changing anything here changes past and present daily levels.
public record Peg(double X, double Y, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? A, string Type);
public record Level(string Seed, string Name, string Power, int Balls, List<Peg> Pegs);

// Seeded RNG (mulberry32) seeded from a string hash.
public sealed class Rng
{
    uint a = 2166136261;
    public Rng(string seed) { foreach (var c in seed) a = unchecked((a ^ c) * 16777619); }
    public double Next()
    {
        unchecked
        {
            a += 0x6d2b79f5;
            uint t = (a ^ (a >> 15)) * (1 | a);
            t = (t + (t ^ (t >> 7)) * (61 | t)) ^ t;
            return (t ^ (t >> 14)) / 4294967296.0;
        }
    }
    public double Between(double lo, double hi) => lo + Next() * (hi - lo);
    public int Int(int n) => (int)(Next() * n);
}

public static class LevelGenerator
{
    public const int W = 800, PegR = 10, BrickR = 7, BrickHalf = 10, BallR = 8;
    static readonly string[] Names = ["Ring", "Wave", "Slope", "Grid", "Arc", "Spiral", "Zigzag", "Posts", "Heart", "Diamond", "Scatter", "Chevron", "Sunburst", "Halo"];
    static readonly string[] Powers = ["guide", "multi", "fire", "blast", "ghost", "wide"];

    // Points (x, y, tangent angle or null for a round peg) for the left half; Generate mirrors them.
    static List<(double x, double y, double? a)> ShapePoints(Rng r, int kind)
    {
        double cx = r.Between(100, 400), cy = r.Between(150, 440);
        var pts = new List<(double x, double y, double? a)>();
        switch (kind)
        {
            case 0: // ring
            {
                double rad = r.Between(45, 100); int n = (int)(2 * Math.PI * rad / 37);
                for (int i = 0; i < n; i++) { double a = (double)i / n * 2 * Math.PI; pts.Add((cx + rad * Math.Cos(a), cy + rad * Math.Sin(a), a + Math.PI / 2)); }
                break;
            }
            case 1: // wave
            {
                double amp = r.Between(10, 40), f = r.Between(0.015, 0.03);
                for (double x = 55; x <= 400; x += 38) pts.Add((x, cy + amp * Math.Sin(x * f), Math.Atan(amp * f * Math.Cos(x * f))));
                break;
            }
            case 2: // diagonal line
            {
                double a = r.Between(-0.7, 0.7);
                for (int i = -4; i <= 4; i++) pts.Add((cx + i * 37 * Math.Cos(a), cy + i * 37 * Math.Sin(a), a));
                break;
            }
            case 3: // staggered grid, round pegs
            {
                int rows = 2 + r.Int(3), cols = 3 + r.Int(4);
                for (int i = 0; i < rows; i++) for (int c = 0; c < cols; c++) pts.Add((cx + (c - cols / 2.0) * 46 + (i % 2) * 23, cy + i * 40, null));
                break;
            }
            case 4: // arc, bulging up or down
            {
                double rad = r.Between(90, 190); int dir = r.Next() < 0.5 ? -1 : 1, n = (int)(rad * 2.2 / 37);
                for (int i = 0; i <= n; i++)
                {
                    double a = Math.PI / 2 + ((double)i / n - 0.5) * 2.2;
                    pts.Add((cx + rad * Math.Cos(a), cy + dir * (rad * Math.Sin(a) - rad * 0.7), Math.Atan2(dir * Math.Cos(a), -Math.Sin(a))));
                }
                break;
            }
            case 5: // spiral
            {
                double turns = r.Between(1.5, 2.5), r0 = r.Between(15, 30), r1 = r.Between(80, 130);
                int n = (int)((r0 + r1) / 2 * turns * 2 * Math.PI / 37);
                for (int i = 0; i <= n; i++)
                {
                    double t = (double)i / n, a = t * turns * 2 * Math.PI, rad = r0 + (r1 - r0) * t;
                    pts.Add((cx + rad * Math.Cos(a), cy + rad * Math.Sin(a), a + Math.PI / 2));
                }
                break;
            }
            case 6: // zigzag
            {
                double amp = r.Between(15, 35), tilt = Math.Atan2(2 * amp, 40);
                int i = 0;
                for (double x = 55; x <= 400; x += 40, i++) pts.Add((x, cy + (i % 2 == 1 ? amp : -amp), i % 2 == 1 ? -tilt : tilt));
                break;
            }
            case 7: // upright posts
            {
                double gap = r.Between(70, 110), x0 = r.Between(60, 120);
                for (int c = 0; c < 4; c++) for (int k = -1; k <= 1; k++) pts.Add((x0 + c * gap, cy + k * 40, Math.PI / 2));
                break;
            }
            case 8: // heart, centred
            {
                double s = r.Between(5, 9); const int n = 30;
                for (int i = 0; i <= n; i++)
                {
                    double t = Math.PI + (double)i / n * Math.PI;
                    double hy = 13 * Math.Cos(t) - 5 * Math.Cos(2 * t) - 2 * Math.Cos(3 * t) - Math.Cos(4 * t);
                    double dy = 13 * Math.Sin(t) - 10 * Math.Sin(2 * t) - 6 * Math.Sin(3 * t) - 4 * Math.Sin(4 * t);
                    pts.Add((W / 2 + s * 16 * Math.Pow(Math.Sin(t), 3), cy - s * hy, Math.Atan2(dy, 48 * Math.Sin(t) * Math.Sin(t) * Math.Cos(t))));
                }
                break;
            }
            case 9: // diamond
            {
                double d = r.Between(50, 110); int n = (int)(d * Math.Sqrt(2) / 37);
                (double x, double y)[] v = [(cx, cy - d), (cx + d, cy), (cx, cy + d), (cx - d, cy)];
                for (int e = 0; e < 4; e++)
                {
                    var (x1, y1) = v[e]; var (x2, y2) = v[(e + 1) % 4];
                    for (int k = 0; k < n; k++) pts.Add((x1 + (x2 - x1) * k / n, y1 + (y2 - y1) * k / n, Math.Atan2(y2 - y1, x2 - x1)));
                }
                break;
            }
            case 10: // scatter, round pegs
                for (int i = 6 + r.Int(8); i > 0; i--) pts.Add((r.Between(60, 400), r.Between(130, 490), null));
                break;
            case 11: // chevron: one long slope that mirrors into a V or a roof
            {
                double a = r.Between(0.15, 0.5) * (r.Next() < 0.5 ? -1 : 1);
                for (double x = 55; x <= 400; x += 37 / Math.Cos(a)) pts.Add((x, cy + (x - 228) * Math.Tan(a), a));
                break;
            }
            case 12: // sunburst: bricks pointing out from a centre
            {
                int spokes = 6 + r.Int(5); double r0 = r.Between(25, 40);
                for (int s = 0; s < spokes; s++)
                {
                    double a = (double)s / spokes * 2 * Math.PI;
                    for (int k = 0; k < 3; k++) { double rad = r0 + k * 36; pts.Add((cx + rad * Math.Cos(a), cy + rad * Math.Sin(a), a)); }
                }
                break;
            }
            default: // halo: two concentric rings of round pegs
                foreach (var rad in new[] { r.Between(40, 60), r.Between(95, 120) })
                {
                    int n = (int)(2 * Math.PI * rad / 40);
                    for (int i = 0; i < n; i++) { double a = (double)i / n * 2 * Math.PI; pts.Add((cx + rad * Math.Cos(a), cy + rad * Math.Sin(a), null)); }
                }
                break;
        }
        return pts;
    }

    static double Dist(double dx, double dy) => Math.Sqrt(dx * dx + dy * dy);

    // Circles covering a peg: (x, y, radius).
    public static IEnumerable<(double x, double y, double r)> Samples(Peg p)
    {
        if (p.A is not double a) { yield return (p.X, p.Y, PegR); yield break; }
        foreach (var k in new[] { -1, 0, 1 })
            yield return (p.X + k * BrickHalf * Math.Cos(a), p.Y + k * BrickHalf * Math.Sin(a), BrickR);
    }

    // tier 0 = normal; challenge N passes N so levels get more oranges as you climb.
    public static Level Generate(string seed, int tier = 0)
    {
        var rng = new Rng(seed);
        var pegs = new List<Peg>();
        var shapeOf = new List<int>();
        int shape = 0;
        void Add(double x, double y, double? a)
        {
            var peg = new Peg(Math.Round(x, 2), Math.Round(y, 2), a is double v ? Math.Round(v, 3) : null, "blue");
            var mine = Samples(peg).ToList();
            if (mine.Any(m => m.x < 40 || m.x > W - 40 || m.y < 120 || m.y > 500)) return;
            for (int i = 0; i < pegs.Count; i++)
            {
                // Same shape may sit close; different shapes keep a gap the ball fits through.
                double gap = shapeOf[i] != shape ? BallR * 2 + 2 : a != null && pegs[i].A != null ? 1 : 15;
                foreach (var p in Samples(pegs[i]))
                    if (mine.Any(m => Dist(m.x - p.x, m.y - p.y) < m.r + p.r + gap)) return;
            }
            pegs.Add(peg);
            shapeOf.Add(shape);
        }
        var kinds = Enumerable.Range(0, 3).Select(_ => rng.Int(Names.Length)).ToArray();
        for (int i = 0; i < 160 && pegs.Count < 90; i++)
        {
            bool bricks = rng.Next() < 0.65;
            shape++;
            foreach (var (x, y, a) in ShapePoints(rng, kinds[rng.Int(3)]))
            {
                double? angle = bricks ? a : null;
                Add(x, y, angle);
                Add(W - x, y, angle is double v ? Math.PI - v : null);
            }
        }
        var order = Enumerable.Range(0, pegs.Count).ToArray();
        for (int i = order.Length - 1; i > 0; i--) { int j = rng.Int(i + 1); (order[i], order[j]) = (order[j], order[i]); }
        int oranges = tier > 0 ? Math.Min(Math.Min(40, 22 + 2 * tier), pegs.Count / 2) : Math.Min(25, pegs.Count / 3);
        for (int i = 0; i < order.Length; i++)
            pegs[order[i]] = pegs[order[i]] with { Type = i < oranges ? "orange" : i < oranges + 2 ? "green" : "blue" };
        var name = string.Join(" · ", kinds.Distinct().Select(k => Names[k]));
        return new Level(seed, name, Powers[rng.Int(Powers.Length)], 10, pegs);
    }

    public static void SelfTest()
    {
        var tiers = new[] { 0, 5, 30 };
        var used = new HashSet<string>();
        for (int i = 0; i < 300; i++)
        {
            var lv = Generate("seed" + i, tiers[i % 3]);
            used.Add(lv.Power);
            if (lv.Pegs.Count < 45) throw new Exception($"seed{i}: only {lv.Pegs.Count} pegs");
            if (lv.Pegs.Count(p => p.Type == "orange") < 15) throw new Exception($"seed{i}: too few orange");
            if (lv.Pegs.Count(p => p.Type == "green") != 2) throw new Exception($"seed{i}: green count");
            for (int a = 0; a < lv.Pegs.Count; a++)
                for (int b = a + 1; b < lv.Pegs.Count; b++)
                    foreach (var s in Samples(lv.Pegs[a])) foreach (var t in Samples(lv.Pegs[b]))
                        if (Dist(s.x - t.x, s.y - t.y) < s.r + t.r) throw new Exception($"seed{i}: overlap");
            if (System.Text.Json.JsonSerializer.Serialize(lv) != System.Text.Json.JsonSerializer.Serialize(Generate("seed" + i, tiers[i % 3])))
                throw new Exception($"seed{i}: not deterministic");
        }
        if (used.Count != Powers.Length) throw new Exception("some character never chosen");
        Console.WriteLine("selftest ok");
    }
}
