using System.Text.Json.Serialization;

// Builds a level from a seed: the same seed always gives the same level.
// Changing anything here changes past and present daily levels.
// A = brick direction (null: round peg). C = brick curvature, 1/radius, signed (null: straight);
// the arc's centre lies on the brick's left normal (-sin A, cos A) at distance 1/C.
public record Peg(double X, double Y, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? A, string Type,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? C = null);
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
    // A brick is a square-cornered tile BrickHalf*2 long, BrickR*2 thick (game.js has the same numbers).
    public const int W = 800, PegR = 10, BrickR = 7, BrickHalf = 16, BallR = 8;
    const double MaxCurve = 1 / 24.0, MinCurve = 1 / 400.0;
    static readonly string[] Names = ["Ring", "Wave", "Slope", "Grid", "Arc", "Spiral", "Zigzag", "Posts", "Heart", "Diamond", "Chevron", "Sunburst", "Halo", "Rows",
        "Flower", "Star", "Moon", "Mushroom", "Butterfly", "Cloud", "Pine", "Hourglass", "Infinity", "Fish", "Crown", "Smile"];
    const int Grid = 3, Posts = 7, Heart = 8, Sunburst = 11, Halo = 12, Rows = 13, Flower = 14, Star = 15, Moon = 16, Mushroom = 17, Butterfly = 18, Cloud = 19, Pine = 20,
        Hourglass = 21, Infinity = 22, Fish = 23, Crown = 24, Smile = 25;
    // Shapes 21+ arrived after daily-2026-12-05; dailies up to then draw from the first 21 only, so their boards never change.
    const int OldKinds = 21;
    const string LastOldDaily = "daily-2026-12-05";
    // Shapes that only read well with room to be big, and shapes that need the board's centre line.
    static bool Tall(int k) => k is 0 or 5 or Heart or 9 or Sunburst or Halo or Flower or Star or Moon or Mushroom or Butterfly or Pine
        or Hourglass or Fish or Crown or Smile;
    static bool CentreOnly(int k) => k is Heart or Butterfly or Smile;
    static bool PairOnly(int k) => k is Fish; // faces one way, so it only reads as a mirrored pair

    // Evenly spaced points along any parametric curve f(t), t from t0 to t1.
    static IEnumerable<(double x, double y, double? a)> Curve(Func<double, (double x, double y)> f, double t0, double t1)
    {
        var prev = f(t0);
        double acc = Spacing;
        for (int i = 1; i <= 2000; i++)
        {
            var p = f(t0 + (t1 - t0) * i / 2000);
            acc += Dist(p.x - prev.x, p.y - prev.y);
            if (acc >= Spacing) { acc = 0; yield return (p.x, p.y, Math.Atan2(p.y - prev.y, p.x - prev.x)); }
            prev = p;
        }
    }
    // The last four powers arrived with the shapes after daily-2026-12-05; older dailies keep the first six (OldPowers),
    // so the pick (the last rng call) stays the same for them.
    static readonly string[] Powers = ["guide", "multi", "fire", "blast", "ghost", "wide", "gold", "zap", "spring", "magnet"];
    const int OldPowers = 6;
    const double Spacing = 37; // centre-to-centre along a shape

    // Evenly spaced points along a polyline: (x, y, direction).
    static IEnumerable<(double x, double y, double? a)> Along(params (double x, double y)[] v)
    {
        double carry = 0;
        for (int i = 0; i + 1 < v.Length; i++)
        {
            var (x1, y1) = v[i]; var (x2, y2) = v[i + 1];
            double len = Dist(x2 - x1, y2 - y1), a = Math.Atan2(y2 - y1, x2 - x1);
            for (double d = carry; d <= len; d += Spacing) yield return (x1 + (x2 - x1) * d / len, y1 + (y2 - y1) * d / len, a);
            carry = Spacing - (len - carry) % Spacing;
            if (carry >= Spacing) carry -= Spacing;
        }
    }

    // Evenly spaced points round an ellipse arc from angle t0 to t1.
    static IEnumerable<(double x, double y, double? a)> Ellipse(double cx, double cy, double ex, double ey, double t0, double t1)
    {
        double len = Math.Abs(t1 - t0) * Math.Sqrt((ex * ex + ey * ey) / 2);
        int n = Math.Max(1, (int)(len / Spacing));
        bool closed = Math.Abs(Math.Abs(t1 - t0) - 2 * Math.PI) < 1e-9;
        for (int i = 0; i <= n - (closed ? 1 : 0); i++)
        {
            double t = t0 + (t1 - t0) * i / n;
            yield return (cx + ex * Math.Cos(t), cy + ey * Math.Sin(t), Math.Atan2(ey * Math.Cos(t), -ex * Math.Sin(t)));
        }
    }

    // One whole shape filling the box centred on (cx, cy) with half-size (rx, ry).
    // A null angle means a round peg regardless of style.
    static IEnumerable<(double x, double y, double? a)> Shape(Rng r, int kind, double cx, double cy, double rx, double ry)
    {
        double R = Math.Min(rx, ry);
        switch (kind)
        {
            case 0: return Ellipse(cx, cy, Math.Min(rx, ry * 1.5), ry, 0, 2 * Math.PI); // ring
            case 1: // wave
            {
                double k = 2 * Math.PI / r.Between(rx * 0.7, rx * 1.4), ph = r.Between(0, 2 * Math.PI), amp = ry * 0.75;
                var pts = new List<(double, double, double?)>();
                for (double x = cx - rx; x <= cx + rx; x += Spacing)
                    pts.Add((x, cy + amp * Math.Sin(k * (x - cx) + ph), Math.Atan(amp * k * Math.Cos(k * (x - cx) + ph))));
                return pts;
            }
            case 2: { double s = r.Next() < 0.5 ? -1 : 1; return Along((cx - rx, cy - s * ry), (cx + rx, cy + s * ry)); } // slope
            case Grid: // staggered grid of round pegs
            {
                int cols = Math.Min(8, (int)(2 * rx / 50)) + 1, rows = Math.Min(4, (int)(2 * ry / 42) + 1);
                var pts = new List<(double, double, double?)>();
                for (int i = 0; i < rows; i++)
                    for (int c = 0; c < cols - i % 2; c++)
                        pts.Add((cx + (c - (cols - 1 - i % 2) / 2.0) * 50, cy + (i - (rows - 1) / 2.0) * 42, null));
                return pts;
            }
            case 4: // arc, bulging up or down
            {
                double dir = r.Next() < 0.5 ? -1 : 1;
                return Ellipse(cx, cy + dir * ry, rx, 2 * ry, dir < 0 ? 0 : Math.PI, dir < 0 ? Math.PI : 2 * Math.PI);
            }
            case 5: // spiral
            {
                double turns = r.Between(1.6, 2.4), r0 = R * 0.2;
                var pts = new List<(double, double, double?)>();
                for (double t = 0, rad = r0; t < turns * 2 * Math.PI; t += Spacing / Math.Max(rad, 1), rad = r0 + (R - r0) * t / (turns * 2 * Math.PI))
                    pts.Add((cx + rad * Math.Cos(t), cy + rad * Math.Sin(t), t + Math.PI / 2));
                return pts;
            }
            case 6: // zigzag
            {
                int n = Math.Max(2, (int)(2 * rx / 60));
                return Along(Enumerable.Range(0, n + 1).Select(i => (cx - rx + 2 * rx * i / n, cy + (i % 2 == 0 ? -ry : ry) * 0.7)).ToArray());
            }
            case Posts: // upright posts
            {
                int cols = Math.Max(2, (int)(2 * rx / 80) + 1), tall = Math.Max(1, Math.Min(3, (int)(2 * ry / 36) + 1));
                var pts = new List<(double, double, double?)>();
                for (int c = 0; c < cols; c++)
                    for (int k = 0; k < tall; k++)
                        pts.Add((cx - rx + 2 * rx * c / (cols - 1), cy + (k - (tall - 1) / 2.0) * 36, Math.PI / 2));
                return pts;
            }
            case Heart:
            {
                double s = Math.Min(rx / 16, ry / 15);
                var pts = new List<(double, double, double?)>();
                for (int i = 0; i < 60; i++)
                {
                    double t = i / 60.0 * 2 * Math.PI;
                    double hy = 13 * Math.Cos(t) - 5 * Math.Cos(2 * t) - 2 * Math.Cos(3 * t) - Math.Cos(4 * t);
                    double dy = 13 * Math.Sin(t) - 10 * Math.Sin(2 * t) - 6 * Math.Sin(3 * t) - 4 * Math.Sin(4 * t);
                    pts.Add((cx + s * 16 * Math.Pow(Math.Sin(t), 3), cy - s * hy - s, Math.Atan2(dy, 48 * Math.Sin(t) * Math.Sin(t) * Math.Cos(t))));
                }
                return pts; // dense on purpose: the overlap check thins it out evenly enough
            }
            case 9: { double dx = Math.Min(rx, ry * 1.3); return Along((cx, cy - ry), (cx + dx, cy), (cx, cy + ry), (cx - dx, cy), (cx, cy - ry)); } // diamond
            case 10: { double s = r.Next() < 0.5 ? -1 : 1; return Along((cx - rx, cy - s * ry), (cx, cy + s * ry), (cx + rx, cy - s * ry)); } // chevron
            case Sunburst: // bricks pointing out from a centre
            {
                int spokes = 6 + r.Int(5);
                var pts = new List<(double, double, double?)>();
                for (int sp = 0; sp < spokes; sp++)
                {
                    double t = (sp + 0.5) / spokes * 2 * Math.PI;
                    for (double rad = Math.Max(26, R * 0.3); rad <= R; rad += 36) pts.Add((cx + rad * Math.Cos(t), cy + rad * Math.Sin(t), t));
                }
                return pts;
            }
            case Halo: // two rings of round pegs
            {
                var outer = Ellipse(cx, cy, R, R, 0, 2 * Math.PI).Select(p => (p.x, p.y, (double?)null));
                return R * 0.5 < 30 ? outer : outer.Concat(Ellipse(cx, cy, R * 0.5, R * 0.5, 0, 2 * Math.PI).Select(p => (p.x, p.y, (double?)null)));
            }
            case Flower: // scalloped petals round a small centre of round pegs
            {
                int petals = 5 + r.Int(3);
                var rim = Curve(t => { double rr = R * (0.62 + 0.38 * Math.Cos(petals * t)); return (cx + rr * Math.Cos(t), cy + rr * Math.Sin(t)); }, 0, 2 * Math.PI);
                return rim.Concat(Ellipse(cx, cy, R * 0.22, R * 0.22, 0, 2 * Math.PI).Select(p => (p.x, p.y, (double?)null)));
            }
            case Star:
            {
                var v = Enumerable.Range(0, 11).Select(i => { double t = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 == 0 ? R : R * 0.45; return (cx + rr * Math.Cos(t), cy + rr * Math.Sin(t)); }).ToArray();
                return Along(v);
            }
            case Moon: // crescent opening to one side
            {
                double d = r.Next() < 0.5 ? -1 : 1;
                return Ellipse(cx, cy, R, R, d < 0 ? -0.65 * Math.PI : 0.35 * Math.PI, d < 0 ? 0.65 * Math.PI : 1.65 * Math.PI)
                    .Concat(Ellipse(cx - d * R * 0.42, cy, R * 0.72, R * 0.72, d < 0 ? -0.5 * Math.PI : 0.5 * Math.PI, d < 0 ? 0.5 * Math.PI : 1.5 * Math.PI));
            }
            case Mushroom: // domed cap, flat underside, two-line stem
            {
                double capY = cy - R * 0.15, w = Math.Min(rx, R * 1.3);
                return Ellipse(cx, capY, w, R * 0.75, Math.PI, 2 * Math.PI)
                    .Concat(Along((cx - w * 0.85, capY + 4), (cx + w * 0.85, capY + 4)))
                    .Concat(Along((cx - R * 0.25, capY + 40), (cx - R * 0.25, cy + R)))
                    .Concat(Along((cx + R * 0.25, capY + 40), (cx + R * 0.25, cy + R)));
            }
            case Butterfly: // centred: an upper and a lower wing each side, round-peg body
            {
                var wings = Ellipse(cx - R * 0.55, cy - R * 0.32, R * 0.5, R * 0.42, 0, 2 * Math.PI)
                    .Concat(Ellipse(cx - R * 0.42, cy + R * 0.45, R * 0.36, R * 0.3, 0, 2 * Math.PI));
                return wings.Concat(Enumerable.Range(-1, 3).Select(i => (cx, cy + i * 30.0, (double?)null)));
            }
            case Cloud: // a row of puffs over a flat base
            {
                int puffs = Math.Max(2, (int)(2 * rx / 90));
                double pr = rx / puffs, py = cy + Math.Min(ry, pr) * 0.4;
                var pts = new List<(double, double, double?)>();
                for (int i = 0; i < puffs; i++) pts.AddRange(Ellipse(cx - rx + pr * (2 * i + 1), py, pr, Math.Min(ry, pr) * 0.9, Math.PI, 2 * Math.PI));
                return pts.Concat(Along((cx - rx + pr * 0.3, py + 6), (cx + rx - pr * 0.3, py + 6)));
            }
            case Pine: // three stacked tiers and a trunk
            {
                var pts = new List<(double, double, double?)>();
                for (int i = 0; i < 3; i++)
                {
                    double w = R * (0.5 + 0.25 * i), top = cy - R + i * R * 0.45, bottom = top + R * 0.6;
                    pts.AddRange(Along((cx - w, bottom), (cx, top), (cx + w, bottom)));
                }
                return pts.Concat(Along((cx, cy + R * 0.55), (cx, cy + R)).Select(p => (p.x, p.y, (double?)Math.PI / 2)));
            }
            case Hourglass:
            {
                double w = Math.Min(rx, R * 1.1);
                return Along((cx - w, cy - R), (cx + w, cy - R), (cx + w * 0.12, cy), (cx + w, cy + R), (cx - w, cy + R), (cx - w * 0.12, cy), (cx - w, cy - R));
            }
            case Infinity: // a lemniscate lying on its side
                return Curve(t => { double d = 1 + Math.Sin(t) * Math.Sin(t); return (cx + rx * Math.Cos(t) / d, cy + ry * 2.4 * Math.Sin(t) * Math.Cos(t) / d); }, 0, 2 * Math.PI);
            case Fish: // body, forked tail and an eye, swimming toward the board's centre line
            {
                double d = cx < W / 2 ? 1 : -1, ex = Math.Min(rx * 0.62, R * 1.4), ey = R * 0.62, bx = cx + d * rx * 0.18, tx = bx - d * ex;
                return Ellipse(bx, cy, ex, ey, 0, 2 * Math.PI)
                    .Concat(Along((tx, cy), (tx - d * R * 0.65, cy - R * 0.6), (tx - d * R * 0.65, cy + R * 0.6), (tx, cy)))
                    .Append((bx + d * ex * 0.5, cy - ey * 0.25, (double?)null));
            }
            case Crown: // three points over a band
            {
                double w = Math.Min(rx, R * 1.2), b = cy + R * 0.6;
                return Along((cx - w, b), (cx - w, cy - R * 0.4), (cx - w * 0.5, cy + R * 0.05), (cx, cy - R * 0.85),
                    (cx + w * 0.5, cy + R * 0.05), (cx + w, cy - R * 0.4), (cx + w, b), (cx - w, b));
            }
            case Smile: // a face: ring, two eyes, a grin
                return Ellipse(cx, cy, R, R, 0, 2 * Math.PI)
                    .Concat(new[] { (cx - R * 0.36, cy - R * 0.28, (double?)null), (cx + R * 0.36, cy - R * 0.28, (double?)null) })
                    .Concat(Ellipse(cx, cy + R * 0.02, R * 0.56, R * 0.48, 0.15 * Math.PI, 0.85 * Math.PI));
            default: // rows: two or three staggered rows of flat bricks
            {
                int rows = ry < 40 ? 2 : 3;
                var pts = new List<(double, double, double?)>();
                for (int i = 0; i < rows; i++)
                {
                    double y = cy + (i - (rows - 1) / 2.0) * Math.Min(ry, 50), shift = i % 2 * Spacing / 2;
                    for (double x = cx - rx + shift; x <= cx + rx; x += Spacing + 8) pts.Add((x, y, 0.0));
                }
                return pts;
            }
        }
    }

    static double Dist(double dx, double dy) => Math.Sqrt(dx * dx + dy * dy);

    // Rails: long tracks of curved bricks laid nose to tail round a circle, for the ball to ride.
    // Points (x, y, direction, curvature) on the circle (cx, cy, R) from angle t0 up to t1.
    const double RailSpacing = 33.5; // bricks are 32 long: a 1.5px seam, too small to snag the ball
    static List<(double x, double y, double a, double c)> RailArc(double cx, double cy, double R, double t0, double t1)
    {
        var pts = new List<(double, double, double, double)>();
        double dt = RailSpacing / R;
        for (double t = t0 + dt / 2; t <= t1 - dt / 2 + 1e-9; t += dt)
            pts.Add((cx + R * Math.Cos(t), cy + R * Math.Sin(t), t + Math.PI / 2, 1 / R)); // centre on the left: +1/R
        return pts;
    }
    // Feature tracks (left half; Place mirrors them): 1 bowl, 2 side rails "( )", 3 chutes.
    static readonly string[] RailNames = ["", "Bowl", "Rails", "Chutes"];
    static List<(double x, double y, double a, double c)> Rail(Rng r, int kind)
    {
        switch (kind)
        {
            case 1: // the bottom of a huge circle, open in the middle so the ball drops out
            {
                double R = r.Between(300, 345), cy = 488 - R, gap = r.Between(38, 48);
                return RailArc(W / 2, cy, R, Math.PI / 2, Math.PI).Where(p => p.x < W / 2 - gap).ToList();
            }
            case 2: // a "(" down the left side: the ball rides the inside and is flung back to the middle
            {
                double R = r.Between(140, 175), cy = r.Between(295, 315), span = r.Between(0.3, 0.4) * Math.PI;
                return RailArc(52 + BrickR + R, cy, R, Math.PI - span, Math.PI + span);
            }
            default: // a quarter-pipe from the left wall that turns a falling ball sideways
            {
                double R = r.Between(110, 150), cy = r.Between(140, 230);
                return RailArc(52 + BrickR + R, cy, R, Math.PI / 2, Math.PI);
            }
        }
    }
    // How far in from the sides the bands keep, and where they stop, so they leave a feature room.
    static readonly double[] RailInset = [0, 50, 120, 150], RailBottom = [485, 410, 485, 485];

    // Circles covering a peg: (x, y, radius). Four circles of the brick's half-thickness run end to
    // end along a brick (straight or curved); only the square corners poke out, by under 3px.
    public static IEnumerable<(double x, double y, double r)> Samples(Peg p)
    {
        if (p.A is not double a) { yield return (p.X, p.Y, PegR); yield break; }
        double ux = Math.Cos(a), uy = Math.Sin(a), c = p.C ?? 0;
        foreach (var k in new[] { -9.0, -3, 3, 9 })
        {
            // Point at arc length k along the brick's centre line.
            double along = c == 0 ? k : Math.Sin(k * c) / c, across = c == 0 ? 0 : (1 - Math.Cos(k * c)) / c;
            yield return (p.X + ux * along - uy * across, p.Y + uy * along + ux * across, BrickR);
        }
    }

    // Curvature at point i of a shape: how fast the direction turns per unit length, averaged over
    // neighbours that continue the same stroke (so the jump from one spoke or row to the next is ignored).
    static double? CurveAt(List<(double x, double y, double? a)> pts, int i)
    {
        if (pts[i].a is not double a) return null;
        double sum = 0; int n = 0;
        foreach (var j in new[] { i - 1, i + 1 })
        {
            if (j < 0 || j >= pts.Count || pts[j].a is not double b) continue;
            double dx = pts[j].x - pts[i].x, dy = pts[j].y - pts[i].y, d = Dist(dx, dy), sign = j > i ? 1 : -1;
            if (d < 1 || d > Spacing * 1.6 || sign * (dx * Math.Cos(a) + dy * Math.Sin(a)) / d < 0.85) continue;
            double turn = Math.IEEERemainder(b - a, 2 * Math.PI) * sign;
            sum += turn / d; n++;
        }
        if (n == 0) return null;
        double k = sum / n;
        return Math.Abs(k) < MinCurve ? null : Math.Clamp(k, -MaxCurve, MaxCurve);
    }

    // The board is split into 2-4 horizontal bands with clear lanes between them. Each band holds
    // one centred shape, a mirrored pair, or a small centre piece flanked by a pair. Each shape is
    // all bricks or all round pegs, so the layout reads at a glance.
    // tier 0 = normal; challenge N passes N so levels get more oranges as you climb.
    public static Level Generate(string seed, int tier = 0)
    {
        var rng = new Rng(seed);
        // Rails arrived on 2026-12-03; dailies up to then keep the layouts players already scored on.
        bool railsOk = !(seed.StartsWith("daily-") && string.CompareOrdinal(seed, "daily-2026-12-03") <= 0);
        int feature = railsOk && rng.Next() < 0.5 ? 1 + rng.Int(3) : 0;
        bool oldDaily = seed.StartsWith("daily-") && string.CompareOrdinal(seed, LastOldDaily) <= 0;
        int kinds = oldDaily ? OldKinds : Names.Length;
        var tallKinds = Enumerable.Range(0, kinds).Where(Tall).ToArray();
        double inset = RailInset[feature];
        List<Peg> pegs = [];
        List<int> shapeOf = [];
        List<int> used = [];
        int shape = 0;
        void Add(double x, double y, double? a, double? c)
        {
            var peg = new Peg(Math.Round(x, 2), Math.Round(y, 2), a is double v ? Math.Round(v, 3) : null, "blue", c is double k ? Math.Round(k, 4) : null);
            var mine = Samples(peg).ToList();
            if (mine.Any(m => m.x < 45 || m.x > W - 45 || m.y < 125 || m.y > 495)) return;
            for (int i = 0; i < pegs.Count; i++)
            {
                // Same shape may sit close; different shapes keep a gap the ball fits through.
                double gap = shapeOf[i] != shape ? BallR * 2 + 6 : a != null && pegs[i].A != null ? 1 : 15;
                foreach (var p in Samples(pegs[i]))
                    if (mine.Any(m => Dist(m.x - p.x, m.y - p.y) < m.r + p.r + gap)) return;
            }
            pegs.Add(peg);
            shapeOf.Add(shape);
        }
        // Places one shape; mirrored adds its reflection, centred keeps only the left half and reflects it.
        void Place(int kind, double cx, double cy, double rx, double ry, bool centred)
        {
            shape++;
            used.Add(kind);
            bool bricks = kind is Posts or Sunburst or Rows || kind is not (Grid or Halo) && rng.Next() < 0.6;
            var pts = Shape(rng, kind, cx, cy, rx, ry).ToList();
            for (int i = 0; i < pts.Count; i++)
            {
                var (x, y, a) = pts[i];
                if (centred && x > W / 2 + 1) continue;
                double? angle = bricks ? a : null, curve = bricks ? CurveAt(pts, i) : null;
                Add(x, y, angle, curve);
                Add(W - x, y, angle is double v ? Math.PI - v : null, -curve); // a mirror bends the other way
            }
        }
        void PlaceRail(List<(double x, double y, double a, double c)> rail)
        {
            shape++;
            foreach (var (x, y, a, c) in rail)
            {
                Add(x, y, a, c);
                Add(W - x, y, Math.PI - a, -c);
            }
        }
        // Tall shapes only go in tall bands, or they come out tiny.
        int Pick(bool centred, int avoid, double ry)
        {
            while (true)
            {
                int k = ry >= 42 && rng.Next() < 0.6 ? tallKinds[rng.Int(tallKinds.Length)] : rng.Int(kinds); // tall bands favour pictures
                if (k != avoid && (centred ? !PairOnly(k) : !CentreOnly(k)) && (!Tall(k) || ry >= 42)) return k;
            }
        }

        // Several layouts are tried; the fullest one is kept.
        (List<Peg> pegs, List<int> used) best = ([], []);
        for (int attempt = 0; attempt < 8 && best.pegs.Count < 70; attempt++)
        {
            pegs = []; shapeOf.Clear(); used = [];
            if (feature > 0) PlaceRail(Rail(rng, feature));
            int bands = rng.Next() < 0.15 ? 4 : 2 + rng.Int(2), last = -1;
            double top = 135, bottom = RailBottom[feature], lane = 26, lo = 50 + inset;
            var weights = Enumerable.Range(0, bands).Select(_ => rng.Between(0.7, 1.3)).ToArray();
            double room = bottom - top - lane * (bands - 1), y0 = top;
            for (int b = 0; b < bands; b++)
            {
                double h = room * weights[b] / weights.Sum(), cy = y0 + h / 2, ry = Math.Max(14, h / 2 - 6);
                y0 += h + lane;
                switch (rng.Int(3))
                {
                    case 0: // one centred shape
                        Place(last = Pick(true, last, ry), W / 2, cy, Math.Min(rng.Between(220, 340), W / 2 - lo), ry, true);
                        break;
                    case 1: // a mirrored pair
                    {
                        double cx = inset == 0 ? rng.Between(150, 250) : lo + rng.Between(100, 200) * (W / 2 - lo) / 350;
                        double rx = Math.Min(cx - lo, W / 2 - cx - 20);
                        Place(last = Pick(false, last, ry), cx, cy, rx, ry, false);
                        break;
                    }
                    default: // centre piece flanked by a pair
                    {
                        double rc = Math.Min(rng.Between(60, 100), ry * 1.6), cx = inset == 0 ? rng.Between(130, 170) : lo + rng.Between(80, 120) * (W / 2 - lo) / 350;
                        int k = Pick(true, last, ry);
                        Place(k, W / 2, cy, rc, ry, true);
                        double rx = Math.Min(cx - lo, W / 2 - rc - cx - 30);
                        if (rx > 35) Place(last = Pick(false, k, ry), cx, cy, rx, ry, false);
                        break;
                    }
                }
            }
            if (pegs.Count > best.pegs.Count) best = (pegs, used);
        }
        (pegs, used) = best;

        var order = Enumerable.Range(0, pegs.Count).ToArray();
        for (int i = order.Length - 1; i > 0; i--) { int j = rng.Int(i + 1); (order[i], order[j]) = (order[j], order[i]); }
        int oranges = tier > 0 ? Math.Min(Math.Min(40, 22 + 2 * tier), pegs.Count / 2) : Math.Min(25, pegs.Count / 3);
        for (int i = 0; i < order.Length; i++)
            pegs[order[i]] = pegs[order[i]] with { Type = i < oranges ? "orange" : i < oranges + 2 ? "green" : "blue" };
        var name = string.Join(" · ", (feature > 0 ? [RailNames[feature]] : Array.Empty<string>()).Concat(used.Distinct().Select(k => Names[k])));
        return new Level(seed, name, Powers[rng.Int(oldDaily ? OldPowers : Powers.Length)], 10, pegs);
    }

    public static void SelfTest()
    {
        var tiers = new[] { 0, 5, 30 };
        var used = new HashSet<string>();
        int curved = 0, railed = 0;
        for (int i = 0; i < 300; i++)
        {
            var lv = Generate("seed" + i, tiers[i % 3]);
            used.Add(lv.Power);
            curved += lv.Pegs.Count(p => p.C != null);
            railed += RailNames.Skip(1).Any(n => lv.Name.StartsWith(n + " ·") || lv.Name == n) ? 1 : 0;
            if (lv.Pegs.Count < 45) throw new Exception($"seed{i}: only {lv.Pegs.Count} pegs");
            if (lv.Pegs.Count(p => p.Type == "orange") < 15) throw new Exception($"seed{i}: too few orange");
            if (lv.Pegs.Count(p => p.Type == "green") != 2) throw new Exception($"seed{i}: green count");
            if (lv.Pegs.Any(p => p.C is double c && (p.A == null || Math.Abs(c) > MaxCurve + 1e-4))) throw new Exception($"seed{i}: bad curve");
            for (int a = 0; a < lv.Pegs.Count; a++)
                for (int b = a + 1; b < lv.Pegs.Count; b++)
                    foreach (var s in Samples(lv.Pegs[a])) foreach (var t in Samples(lv.Pegs[b]))
                        if (Dist(s.x - t.x, s.y - t.y) < s.r + t.r) throw new Exception($"seed{i}: overlap");
            if (System.Text.Json.JsonSerializer.Serialize(lv) != System.Text.Json.JsonSerializer.Serialize(Generate("seed" + i, tiers[i % 3])))
                throw new Exception($"seed{i}: not deterministic");
        }
        if (used.Count != Powers.Length) throw new Exception("some character never chosen");
        for (int d = 1; d <= 5; d++)
            if (Array.IndexOf(Powers, Generate($"daily-2026-12-0{d}").Power) >= OldPowers) throw new Exception("an old daily got a new power");
        var names = Enumerable.Range(0, 300).SelectMany(i => Generate("shape" + i).Name.Split(" · ")).ToHashSet();
        foreach (var n in Names.Skip(OldKinds)) if (!names.Contains(n)) throw new Exception($"shape {n} never placed");
        if (railed < 90 || railed > 210) throw new Exception($"{railed} of 300 levels have rails");
        if (curved < 300) throw new Exception($"only {curved} curved bricks in 300 levels");
        Console.WriteLine("selftest ok");
    }
}
