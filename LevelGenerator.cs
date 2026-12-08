using System.Text.Json.Serialization;

// Builds a level from a seed: the same seed always gives the same level.
// Changing anything here changes past and present daily levels.
// A = brick direction (null: round peg). C = brick curvature, 1/radius, signed (null: straight);
// the arc's centre lies on the brick's left normal (-sin A, cos A) at distance 1/C.
public record Peg(double X, double Y, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? A, string Type,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? C = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Motion? M = null);

// How a moving peg travels. X, Y is where it sits at rest; t is the game clock, th = W*t + Ph.
// Every peg of a moving shape carries the same Motion, so the shape travels as one piece and the
// gaps inside it never change. game.js has the same three formulas.
//   orbit: circles an ellipse Ax by Ay around its rest point
//   sweep: slides back and forth along the vector (Ax, Ay)
//   drift: slides at Ax px/s and comes back on the other edge, having left the board completely
public record Motion(string K, double Ax, double Ay, double W, double Ph);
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
    // Moving pegs (and the Conveyor feature) arrived after daily-2026-12-06; dailies up to then draw
    // no motion at all, so their boards are exactly the ones players already scored on.
    const string LastStillDaily = "daily-2026-12-06";
    // Peg fields (a whole board of round pegs, Peggle style) arrived after daily-2026-12-08. Whether a
    // board is a field is rolled on its own rng stream (seed + "#field"), so every board that isn't a
    // field comes out exactly as before, dailies, challenges and random levels alike.
    const string LastNoFieldDaily = "daily-2026-12-08";
    static readonly string[] FieldNames = ["Peg Field", "Rolling Field", "Clearings"];
    const double FieldChance = 0.2, FieldGap = 2 * BallR + 26; // centre-to-centre floor: 42, the ball always fits between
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
    public static readonly string[] Powers = ["guide", "multi", "fire", "blast", "ghost", "wide", "gold", "zap", "spring", "magnet"];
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
    // 4 is not a track at all: it is the Conveyor, a drifting row laid in the lane it frees below the bands.
    static readonly string[] RailNames = ["", "Bowl", "Rails", "Chutes", "Conveyor"];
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
    static readonly double[] RailInset = [0, 50, 120, 150, 0], RailBottom = [485, 410, 485, 485, 409];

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


    // A brick's two short edges: the centre of each and the direction the brick runs there.
    static IEnumerable<(double x, double y, double t)> Ends(Peg p)
    {
        if (p.A is not double a) yield break;
        double c = p.C ?? 0;
        foreach (var k in new[] { -(double)BrickHalf, BrickHalf })
        {
            double along = c == 0 ? k : Math.Sin(k * c) / c, across = c == 0 ? 0 : (1 - Math.Cos(k * c)) / c;
            yield return (p.X + Math.Cos(a) * along - Math.Sin(a) * across, p.Y + Math.Sin(a) * along + Math.Cos(a) * across, a + c * k);
        }
    }
    // Two short edges touching (within 4px) must be in line: same direction either way round, within 0.1 rad.
    static bool Crooked(Peg p, Peg q)
    {
        if (p.C == null && q.C == null) return false; // two plain bricks may meet at a corner
        foreach (var e in Ends(p)) foreach (var f in Ends(q))
            if (Dist(e.x - f.x, e.y - f.y) <= 4 && Math.Abs(Math.IEEERemainder(e.t - f.t, Math.PI)) > 0.1) return true;
        return false;
    }

    // ---- Strokes: bricks laid nose to tail, so each one's short edge meets the next one's flush ----
    // A shape's brick points are grouped into strokes (runs of neighbouring points that continue one
    // line), split at sharp corners. Each stroke is then re-laid as a chain: every brick starts where
    // the last one ended (plus a 1.5px seam), pointing the way the last one finished, and bends just
    // enough to keep to the stroke's line. Straight runs come out as straight bricks.
    const double Seam = 1.5, BrickLen = 2 * BrickHalf;

    // A dense polyline with arc length, for walking along a stroke.
    sealed class PathLine
    {
        readonly List<(double x, double y)> p; readonly List<double> s = [0];
        public readonly bool Closed;
        public double Length => s[^1];
        public PathLine(List<(double x, double y)> pts, bool closed)
        {
            p = [.. pts];
            if (closed) p.Add(pts[0]);
            Closed = closed;
            for (int i = 1; i < p.Count; i++) s.Add(s[^1] + Dist(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y));
        }
        public (double x, double y) At(double d)
        {
            if (Closed) d = ((d % Length) + Length) % Length; else d = Math.Clamp(d, 0, Length);
            int lo = 0, hi = s.Count - 1;
            while (hi - lo > 1) { int m = (lo + hi) / 2; if (s[m] <= d) lo = m; else hi = m; }
            double seg = s[hi] - s[lo], t = seg < 1e-9 ? 0 : (d - s[lo]) / seg;
            return (p[lo].x + (p[hi].x - p[lo].x) * t, p[lo].y + (p[hi].y - p[lo].y) * t);
        }
        public double Heading(double d)
        {
            double a = Closed ? d - 0.5 : Math.Max(0, d - 0.5), b = Closed ? d + 0.5 : Math.Min(Length, d + 0.5);
            var (x1, y1) = At(a); var (x2, y2) = At(b);
            return Math.Atan2(y2 - y1, x2 - x1);
        }
    }

    // Catmull-Rom through the stroke's points, 8 steps a span, so curves are smooth to walk.
    static List<(double x, double y)> Smooth(List<(double x, double y)> pts, bool closed)
    {
        var o = new List<(double x, double y)>();
        int n = pts.Count;
        (double x, double y) P(int i) => closed ? pts[((i % n) + n) % n] : pts[Math.Clamp(i, 0, n - 1)];
        int spans = closed ? n : n - 1;
        for (int i = 0; i < spans; i++)
            for (int k = 0; k < 8; k++)
            {
                double t = k / 8.0, t2 = t * t, t3 = t2 * t;
                var (a, b, c, d) = (P(i - 1), P(i), P(i + 1), P(i + 2));
                o.Add((0.5 * (2 * b.x + (-a.x + c.x) * t + (2 * a.x - 5 * b.x + 4 * c.x - d.x) * t2 + (-a.x + 3 * b.x - 3 * c.x + d.x) * t3),
                       0.5 * (2 * b.y + (-a.y + c.y) * t + (2 * a.y - 5 * b.y + 4 * c.y - d.y) * t2 + (-a.y + 3 * b.y - 3 * c.y + d.y) * t3)));
            }
        if (!closed) o.Add(pts[^1]);
        return o;
    }

    // Lays bricks along a path. Closed paths, and paths anchored at both ends (to the centre line), share
    // their slack out as slightly wider seams; one anchored end starts the chain there; free ends centre it.
    // heading: forces the first brick's direction (a chain starting on the centre line points straight across it).
    static List<(double x, double y, double a, double? c)> LayChain(PathLine path, bool anchorStart, bool anchorEnd, double? heading = null)
    {
        var o = new List<(double, double, double, double?)>();
        double L = path.Length, seam = Seam, start;
        int n;
        if (path.Closed || (anchorStart && anchorEnd))
        {
            n = (int)(L / (BrickLen + Seam));
            if (n < 1) return o;
            seam = L / n - BrickLen;
            start = path.Closed ? 0 : seam / 2;
        }
        else
        {
            n = Math.Max(L >= 20 ? 1 : 0, (int)((L + Seam) / (BrickLen + Seam)));
            double run = n * BrickLen + (n - 1) * Seam;
            start = anchorStart ? Seam / 2 : anchorEnd ? L - Seam / 2 - run : (L - run) / 2;
        }
        double x = path.At(start).x, y = path.At(start).y, th = heading ?? path.Heading(start + 1), d = start;
        for (int i = 0; i < n; i++)
        {
            // Bend so the brick finishes pointing the way the stroke does at its far end, nudged back
            // toward the line if the chain has drifted off it; within the tightest bend allowed.
            var (px, py) = path.At(d); double h = path.Heading(d);
            double drift = -(x - px) * Math.Sin(h) + (y - py) * Math.Cos(h); // + = off to the left
            double k = Math.Clamp((Math.IEEERemainder(path.Heading(d + BrickLen) - th, 2 * Math.PI) - 0.03 * drift) / BrickLen, -MaxCurve, MaxCurve);
            if (Math.Abs(k) < MinCurve) k = 0;
            (double x, double y) Walk(double len) => k == 0
                ? (x + len * Math.Cos(th), y + len * Math.Sin(th))
                : (x + (Math.Sin(th + k * len) - Math.Sin(th)) / k, y - (Math.Cos(th + k * len) - Math.Cos(th)) / k);
            var mid = Walk(BrickHalf);
            o.Add((mid.x, mid.y, th + k * BrickHalf, k == 0 ? null : k));
            var end = Walk(BrickLen);
            th += k * BrickLen;
            x = end.x + seam * Math.Cos(th); y = end.y + seam * Math.Sin(th);
            d += BrickLen + seam;
        }
        return o;
    }

    // Turns a shape's points into chains of bricks (and leaves round pegs as they are). centred: the
    // shape has been cut to its left half; strokes that reach the centre line are carried to it, so the
    // mirrored half meets them edge to edge.
    static List<(double x, double y, double? a, double? c)> Chains(List<(double x, double y, double? a)> pts, bool centred)
    {
        var o = new List<(double x, double y, double? a, double? c)>();
        bool Near((double x, double y, double? a) p, (double x, double y, double? a) q) => Dist(q.x - p.x, q.y - p.y) <= Spacing * 1.6;
        bool Joins((double x, double y, double? a) p, (double x, double y, double? a) q)
        {
            if (!Near(p, q) || Math.Abs(Math.IEEERemainder(q.a!.Value - p.a!.Value, 2 * Math.PI)) > 0.5) return false;
            double d = Dist(q.x - p.x, q.y - p.y);
            return d < 1 || Math.Abs(Math.IEEERemainder(Math.Atan2(q.y - p.y, q.x - p.x) - p.a.Value, 2 * Math.PI)) < 0.6;
        }
        // Runs of neighbouring brick points.
        var runs = new List<List<(double x, double y, double? a)>>();
        foreach (var p in pts)
        {
            if (p.a == null) { o.Add((p.x, p.y, null, null)); continue; }
            if (runs.Count > 0 && runs[^1].Count > 0 && Near(runs[^1][^1], p)) runs[^1].Add(p); else runs.Add([p]);
        }
        foreach (var run0 in runs)
        {
            var run = run0;
            if (run.Count == 1) { o.Add((run[0].x, run[0].y, run[0].a, null)); continue; }
            bool loop = run.Count >= 5 && Near(run[^1], run[0]);
            if (loop && Dist(run[^1].x - run[0].x, run[^1].y - run[0].y) < 5) run = run.Take(run.Count - 1).ToList(); // repeated start
            var breaks = Enumerable.Range(1, run.Count - 1).Where(i => !Joins(run[i - 1], run[i])).ToList();
            if (loop && !Joins(run[^1], run[0])) breaks.Insert(0, 0);
            if (loop && breaks.Count == 0) { o.AddRange(LayChain(new PathLine(Smooth(run.Select(p => (p.x, p.y)).ToList(), true), true), false, false).Select(b => (b.x, b.y, (double?)b.a, b.c))); continue; }
            if (loop) { int b0 = breaks[0]; run = run.Skip(b0).Concat(run.Take(b0)).ToList(); breaks = breaks.Select(b => (b - b0 + run.Count) % run.Count).Where(b => b > 0).ToList(); }
            var cuts = new List<int> { 0 }; cuts.AddRange(breaks); cuts.Add(run.Count);
            var segs = Enumerable.Range(0, cuts.Count - 1).Select(i => run.GetRange(cuts[i], cuts[i + 1] - cuts[i])).Where(g => g.Count > 0).ToList();
            bool Straight(List<(double x, double y, double? a)> g) => g.All(p => Math.Abs(Math.IEEERemainder(p.a!.Value - g[0].a!.Value, 2 * Math.PI)) < 1e-3);
            // Where two straight sides' lines cross: the corner they share.
            (double x, double y)? Corner(List<(double x, double y, double? a)> g, List<(double x, double y, double? a)> h)
            {
                double a1 = g[0].a!.Value, a2 = h[0].a!.Value, den = Math.Cos(a1) * Math.Sin(a2) - Math.Sin(a1) * Math.Cos(a2);
                if (Math.Abs(den) < 0.05) return null;
                double t = ((h[0].x - g[0].x) * Math.Sin(a2) - (h[0].y - g[0].y) * Math.Cos(a2)) / den;
                var c = (x: g[0].x + t * Math.Cos(a1), y: g[0].y + t * Math.Sin(a1));
                return Dist(c.x - g[^1].x, c.y - g[^1].y) < Spacing * 1.2 && Dist(c.x - h[0].x, c.y - h[0].y) < Spacing * 1.2 ? c : null;
            }
            for (int si = 0; si < segs.Count; si++)
            {
                var g = segs[si];
                var prev = si > 0 ? segs[si - 1] : loop ? segs[^1] : null;
                var next = si + 1 < segs.Count ? segs[si + 1] : loop ? segs[0] : null;
                var line = g.Select(p => (p.x, p.y)).ToList();
                bool straight = Straight(g);
                bool anchorS = false, anchorE = false;
                if (straight)
                {
                    // Carry straight sides out to their corners, less a brick's half-thickness so neighbours don't collide.
                    double ux = Math.Cos(g[0].a!.Value), uy = Math.Sin(g[0].a!.Value);
                    if (prev != null && Straight(prev) && Corner(prev, g) is var (cx0, cy0)) line[0] = (cx0 + ux * (BrickR + 1), cy0 + uy * (BrickR + 1));
                    if (next != null && Straight(next) && Corner(g, next) is var (cx1, cy1)) line[^1] = (cx1 - ux * (BrickR + 1), cy1 - uy * (BrickR + 1));
                    if (line.Count == 1) line.Add((line[0].x + ux * 0.01, line[0].y + uy * 0.01));
                    line = [line[0], line[^1]];
                }
                if (centred)
                {
                    // Ends near the centre line, heading across it, are carried to it and anchored there.
                    for (int end = 0; end < 2; end++)
                    {
                        if ((end == 0 ? prev : next) != null) continue;
                        var (ex, ey) = end == 0 ? line[0] : line[^1];
                        var (ox, oy) = end == 0 ? line[Math.Min(1, line.Count - 1)] : line[Math.Max(0, line.Count - 2)];
                        double dx = ex - ox, dy = ey - oy, dl = Dist(dx, dy);
                        // Only ends crossing it squarely (within 20 degrees); oblique ends (a V or an X) stay free.
                        if (dl < 1e-6 || ex < W / 2 - Spacing * 1.6 || dx / dl < 0.94) continue;
                        double t = (W / 2 - ex) / (dx / dl);
                        var to = (ex + dx / dl * t, ey + dy / dl * t);
                        if (end == 0) { line.Insert(0, to); anchorS = true; } else { line.Add(to); anchorE = true; }
                    }
                }
                var dense = straight ? line : Smooth(line, false);
                if (new PathLine(dense, false).Length < 20) { foreach (var p in g) o.Add((p.x, p.y, p.a, null)); continue; }
                // Chains on the centre line start there, pointing straight across it (away from the middle), so
                // the mirrored half continues them flush. Anchored at both ends: two chains meeting halfway.
                var halves = new List<List<(double x, double y)>>();
                if (anchorS && anchorE)
                {
                    var whole = new PathLine(dense, false);
                    var a = new List<(double x, double y)>(); double acc = 0; int cut = 0;
                    for (int i = 0; i < dense.Count; i++) { if (i > 0) acc += Dist(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y); if (acc <= whole.Length / 2) cut = i; }
                    halves.Add(dense.Take(cut + 1).Append(whole.At(whole.Length / 2)).ToList());
                    halves.Add(dense.Skip(cut + 1).Prepend(whole.At(whole.Length / 2)).Reverse().ToList());
                }
                else halves.Add(anchorE ? Enumerable.Reverse(dense).ToList() : dense);
                foreach (var h in halves)
                {
                    bool anchored = anchorS || anchorE;
                    o.AddRange(LayChain(new PathLine(h, false), anchored, anchorS && anchorE, anchored ? Math.PI : null).Select(b => (b.x, b.y, (double?)b.a, b.c)));
                }
            }
        }
        return o;
    }

    // ---- Moving pegs ----
    // Pegs move a whole shape at a time, so only the shape's clearance from everything else has to
    // be checked. A moving peg keeps a ball's width clear of every other peg right through its
    // cycle, so it can never crush the ball or close a gap the board needs.
    public const double MoveGap = 2 * BallR;
    // A drifting peg is off the board entirely between leaving one edge and arriving at the other.
    public const double DriftPad = PegR + 16, DriftSpan = W + 2 * DriftPad;
    const int RowPegs = 11; // pegs in a Conveyor row, evenly spaced round the whole drift span
    public static double WrapX(double x) => ((x + DriftPad) % DriftSpan + DriftSpan) % DriftSpan - DriftPad;

    // Where a peg is at time t.
    public static (double x, double y) PegAt(Peg p, double t)
    {
        if (p.M is not Motion m) return (p.X, p.Y);
        double th = m.W * t + m.Ph;
        return m.K switch
        {
            "drift" => (WrapX(p.X + m.Ax * t), p.Y),
            "orbit" => (p.X + m.Ax * Math.Cos(th), p.Y + m.Ay * Math.Sin(th)),
            _ => (p.X + m.Ax * Math.Sin(th), p.Y + m.Ay * Math.Sin(th)),
        };
    }

    // A peg's circles grown to cover everywhere its own motion takes it, so one moving shape can be
    // checked against another without pairing up their cycles. A drifting peg reaches every x, so
    // it answers with a band: only its y means anything.
    static IEnumerable<(double x, double y, double r, bool band)> Envelope(Peg p)
    {
        bool band = p.M is Motion d && d.K == "drift";
        double grow = p.M is Motion m && !band ? Math.Max(Math.Abs(m.Ax), Math.Abs(m.Ay)) : 0;
        foreach (var s in Samples(p)) yield return (s.x, s.y, s.r + grow, band);
    }

    // True when `group` moving as `m` stays on the board and MoveGap clear of every peg outside it.
    static bool Fits(List<Peg> pegs, List<int> group, Motion m)
    {
        bool band = m.K == "drift"; // reaches every x, so one sample of the cycle settles it
        var others = Enumerable.Range(0, pegs.Count).Where(i => !group.Contains(i)).SelectMany(i => Envelope(pegs[i])).ToList();
        double period = band ? 1 : 2 * Math.PI / Math.Abs(m.W);
        int steps = band ? 1 : 48;
        for (int k = 0; k < steps; k++)
            foreach (var i in group)
            {
                var (x, y) = PegAt(pegs[i] with { M = m }, period * k / steps);
                foreach (var q in Samples(pegs[i] with { X = x, Y = y }))
                {
                    if (!band && (q.x < 30 || q.x > W - 30)) return false; // never squeeze the ball against a wall
                    if (q.y < 110 || q.y > 510) return false;              // clear of the launcher and the bucket
                    foreach (var o in others)
                        if ((band || o.band) ? Math.Abs(q.y - o.y) < q.r + o.r + MoveGap
                                             : Dist(q.x - o.x, q.y - o.y) < q.r + o.r + MoveGap) return false;
                }
            }
        return true;
    }

    // Sets the Conveyor row drifting and, on about a third of boards, one or two more shapes
    // circling or sliding back and forth. Most boards stand still, so a moving one is a change of
    // pace rather than the norm. Every candidate is drawn whether or not it is kept, so the draw
    // sequence does not depend on what fits; a motion that does not fit is dropped and that shape
    // stands still.
    static void Animate(Rng r, List<Peg> pegs, List<int> shapes, int row)
    {
        void Apply(List<int> group, Motion m) { foreach (var i in group) pegs[i] = pegs[i] with { M = m }; }
        var byShape = Enumerable.Range(0, pegs.Count).GroupBy(i => shapes[i]).ToDictionary(g => g.Key, g => g.ToList());
        if (row >= 0 && byShape.TryGetValue(row, out var conveyor))
        {
            var m = new Motion("drift", Math.Round(r.Between(44, 86) * (r.Next() < 0.5 ? -1 : 1), 2), 0, 0, 0);
            if (Fits(pegs, conveyor, m)) Apply(conveyor, m);
        }
        // How many shapes move on this board: usually none, sometimes one, now and then two.
        int want = r.Next() < 0.3 ? (r.Next() < 0.3 ? 2 : 1) : 0;
        // Shapes big enough for the movement to read, tried in a random order.
        var pick = byShape.Where(kv => kv.Key != row && kv.Value.Count >= 4).Select(kv => kv.Value).ToList();
        for (int i = pick.Count - 1; i > 0; i--) { int j = r.Int(i + 1); (pick[i], pick[j]) = (pick[j], pick[i]); }
        int moving = 0;
        foreach (var group in pick)
        {
            if (moving == want) break;
            bool orbit = r.Next() < 0.45, across = r.Next() < 0.6;
            double amp = orbit ? r.Between(9, 17) : r.Between(18, 46);
            double w = Math.Round(r.Between(0.7, 1.7) * (r.Next() < 0.5 ? -1 : 1), 3), ph = Math.Round(r.Between(0, 2 * Math.PI), 3);
            // The full amplitude first, then smaller tries: a shape with a close neighbour still wobbles.
            foreach (var scale in new[] { 1.0, 0.6, 0.35 })
            {
                double a = Math.Round(amp * scale, 2);
                var m = orbit ? new Motion("orbit", a, a, w, ph)
                    : new Motion("sweep", across ? a : 0, across ? 0 : a, w, ph);
                if (!Fits(pegs, group, m)) continue;
                Apply(group, m);
                moving++;
                break;
            }
        }
    }

    // The board is split into 2-4 horizontal bands with clear lanes between them. Each band holds
    // one centred shape, a mirrored pair, or a small centre piece flanked by a pair. Each shape is
    // all bricks or all round pegs, so the layout reads at a glance.
    // tier 0 = normal; challenge N passes N so levels get more oranges as you climb.
    public static Level Generate(string seed, int tier = 0)
    {
        if (PegField(seed, tier) is Level field) return field;
        var rng = new Rng(seed);
        // Rails arrived on 2026-12-03; dailies up to then keep the layouts players already scored on.
        bool railsOk = !(seed.StartsWith("daily-") && string.CompareOrdinal(seed, "daily-2026-12-03") <= 0);
        bool still = seed.StartsWith("daily-") && string.CompareOrdinal(seed, LastStillDaily) <= 0;
        // One draw either way, so a still daily picks the feature it always picked.
        int feature = railsOk && rng.Next() < 0.5 ? 1 + rng.Int(still ? 3 : 4) : 0;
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
            if (!oldDaily && peg.A != null && pegs.Any(q => q.A != null && Crooked(peg, q))) return; // edges that don't line up: leave a gap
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
            // Since daily-2026-12-06 brick shapes are laid as flush chains; older dailies keep the old layout.
            if (bricks && !oldDaily && kind is not (Posts or Sunburst or Rows))
            {
                foreach (var (x, y, a, c) in Chains(centred ? pts.Where(p => p.x <= W / 2 + 1).ToList() : pts, centred))
                {
                    Add(x, y, a, c);
                    Add(W - x, y, a is double v ? Math.PI - v : null, -c);
                }
                return;
            }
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
        // The Conveyor feature: one row of pegs right across the board, in the clear lane the bands
        // leave below them, which Animate then sets sliding. It is laid straight into the list, not
        // through Add: it runs past both side walls on purpose, and its lane is clear by construction.
        // Returns its shape id, or -1 when the bands came out too deep to leave it room.
        int AddRow()
        {
            double deepest = pegs.SelectMany(Samples).Select(s => s.y + s.r).DefaultIfEmpty(0).Max();
            double y = deepest + PegR + MoveGap + 2;
            if (y > 470) return -1;
            shape++;
            for (int i = 0; i < RowPegs; i++)
            {
                pegs.Add(new Peg(Math.Round(DriftSpan * i / RowPegs - DriftPad, 2), y, null, "blue"));
                shapeOf.Add(shape);
            }
            return shape;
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
        (List<Peg> pegs, List<int> used, List<int> shapes, int row) best = ([], [], [], -1);
        for (int attempt = 0; attempt < 8 && best.pegs.Count < 70; attempt++)
        {
            pegs = []; shapeOf.Clear(); used = [];
            if (feature is > 0 and < 4) PlaceRail(Rail(rng, feature));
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
            int row = feature == 4 ? AddRow() : -1;
            if (pegs.Count > best.pegs.Count) best = (pegs, used, [.. shapeOf], row);
        }
        (pegs, used) = (best.pegs, best.used);

        var order = Enumerable.Range(0, pegs.Count).ToArray();
        for (int i = order.Length - 1; i > 0; i--) { int j = rng.Int(i + 1); (order[i], order[j]) = (order[j], order[i]); }
        int oranges = tier > 0 ? Math.Min(Math.Min(40, 22 + 2 * tier), pegs.Count / 2) : Math.Min(25, pegs.Count / 3);
        for (int i = 0; i < order.Length; i++)
            pegs[order[i]] = pegs[order[i]] with { Type = i < oranges ? "orange" : i < oranges + 2 ? "green" : "blue" };
        var name = string.Join(" · ", (feature > 0 ? [RailNames[feature]] : Array.Empty<string>()).Concat(used.Distinct().Select(k => Names[k])));
        var power = Powers[rng.Int(oldDaily ? OldPowers : Powers.Length)];
        if (!still) Animate(rng, pegs, best.shapes, best.row);
        return new Level(seed, name, power, 10, pegs);
    }

    // A board covered in round pegs: a staggered lattice (every other row offset by half a step),
    // mirrored about the centre line. Rolling Field bends the rows into gentle waves; Clearings cuts
    // a few round pockets out of it. Returns null when this seed isn't a field (or is a pinned daily).
    static Level? PegField(string seed, int tier)
    {
        if (seed.StartsWith("daily-") && string.CompareOrdinal(seed, LastNoFieldDaily) <= 0) return null;
        var r = new Rng(seed + "#field");
        if (r.Next() >= FieldChance) return null;
        int variant = r.Int(FieldNames.Length);
        double dx = r.Between(52, 58), dy = r.Between(40, 45), top = r.Between(140, 152);
        double amp = variant == 1 ? r.Between(10, 16) : 0, freq = r.Between(0.008, 0.014), phase = r.Between(0, 2 * Math.PI);
        var holes = new List<(double x, double y, double rad)>();
        if (variant == 2)
            for (int n = 1 + r.Int(2), i = 0; i < n; i++)
                holes.Add((r.Between(110, W / 2 - 20), r.Between(200, 430), r.Between(42, 66)));
        bool InHole(double x, double y) => holes.Any(h => Dist(Math.Min(x, W - x) - h.x, y - h.y) < h.rad);
        var pegs = new List<Peg>();
        for (int j = 0; ; j++)
        {
            double y = top + j * dy;
            if (y > 480) break;
            double off = j % 2 == 0 ? 0 : dx / 2;
            for (int k = 0; ; k++)
            {
                double d = off + k * dx; // distance from the centre line
                if (W / 2 + d > W - 55) break;
                foreach (double x in d == 0 ? [W / 2.0] : new[] { W / 2.0 - d, W / 2.0 + d })
                {
                    double py = y + amp * Math.Sin(d * freq + phase);
                    if (py < 135 || py > 485 || InHole(x, py)) continue;
                    if (pegs.Any(q => Dist(q.X - x, q.Y - py) < FieldGap)) continue;
                    pegs.Add(new Peg(Math.Round(x, 2), Math.Round(py, 2), null, "blue"));
                }
            }
        }
        var order = Enumerable.Range(0, pegs.Count).ToArray();
        for (int i = order.Length - 1; i > 0; i--) { int j = r.Int(i + 1); (order[i], order[j]) = (order[j], order[i]); }
        int oranges = tier > 0 ? Math.Min(Math.Min(40, 22 + 2 * tier), pegs.Count / 2) : Math.Min(25, pegs.Count / 3);
        for (int i = 0; i < order.Length; i++)
            pegs[order[i]] = pegs[order[i]] with { Type = i < oranges ? "orange" : i < oranges + 2 ? "green" : "blue" };
        return new Level(seed, FieldNames[variant], Powers[r.Int(Powers.Length)], 10, pegs);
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
        // Peg fields: none on a pinned daily, about one board in five otherwise, every style seen, all dense.
        for (int d = 1; d <= 8; d++)
            if (PegField($"daily-2026-12-0{d}", 0) != null) throw new Exception($"daily-2026-12-0{d} became a peg field");
        var fields = Enumerable.Range(0, 500).Select(i => PegField("field" + i, i % 7)).OfType<Level>().ToList();
        if (fields.Count < 60 || fields.Count > 140) throw new Exception($"{fields.Count} of 500 boards are peg fields");
        foreach (var n in FieldNames) if (!fields.Any(f => f.Name == n)) throw new Exception($"{n} never made");
        foreach (var f in fields)
        {
            if (f.Pegs.Count < 75) throw new Exception($"{f.Seed} [{f.Name}]: only {f.Pegs.Count} pegs");
            if (f.Pegs.Count(p => p.Type == "green") != 2) throw new Exception($"{f.Seed}: green count");
            for (int a = 0; a < f.Pegs.Count; a++)
                for (int b = a + 1; b < f.Pegs.Count; b++)
                    if (Dist(f.Pegs[a].X - f.Pegs[b].X, f.Pegs[a].Y - f.Pegs[b].Y) < FieldGap - 1e-6) throw new Exception($"{f.Seed}: pegs too close for the ball");
        }
        for (int d = 1; d <= 5; d++)
            if (Array.IndexOf(Powers, Generate($"daily-2026-12-0{d}").Power) >= OldPowers) throw new Exception("an old daily got a new power");
        var names = Enumerable.Range(0, 300).SelectMany(i => Generate("shape" + i).Name.Split(" · ")).ToHashSet();
        foreach (var n in Names.Skip(OldKinds)) if (!names.Contains(n)) throw new Exception($"shape {n} never placed");
        // Brick ends that touch must meet face to face: same direction (either way round), within 0.1 rad.
        int joints = 0;
        for (int i = 0; i < 300; i++)
        {
            var lv = Generate("flush" + i);
            var bricks = lv.Pegs.Where(p => p.A != null).ToList();
            for (int a = 0; a < bricks.Count; a++)
                for (int b = a + 1; b < bricks.Count; b++)
                {
                    if (Crooked(bricks[a], bricks[b])) throw new Exception($"flush{i} [{lv.Name}]: crooked joint {bricks[a]} / {bricks[b]}");
                    if ((bricks[a].C != null || bricks[b].C != null) && Ends(bricks[a]).Any(e => Ends(bricks[b]).Any(f => Dist(e.x - f.x, e.y - f.y) <= 4))) joints++;
                }
        }
        if (joints < 500) throw new Exception($"only {joints} curved joints in 300 levels");
        if (railed < 90 || railed > 210) throw new Exception($"{railed} of 300 levels have rails");

        // ---- Moving pegs ----
        // No daily up to LastStillDaily may have any, or a board people have scored on would change.
        for (int d = 1; d <= 6; d++)
            if (Generate($"daily-2026-12-0{d}").Pegs.Any(p => p.M != null)) throw new Exception($"daily-2026-12-0{d} moves");
        var kinds = new HashSet<string>();
        int moved = 0, conveyors = 0;
        for (int i = 0; i < 300; i++)
        {
            var lv = Generate("move" + i);
            var movers = lv.Pegs.Where(p => p.M != null).ToList();
            if (movers.Count == 0) continue;
            moved++;
            foreach (var m in movers.Select(p => p.M!)) kinds.Add(m.K);
            if (movers.Any(p => p.M!.K == "drift")) conveyors++;
            // Nothing may ever overlap, whatever the clock says: six seconds of it, pegs and all.
            if (moved > 20) continue;
            for (int k = 0; k < 60; k++)
            {
                double t = k * 0.1;
                var at = lv.Pegs.Select(p => { var (x, y) = PegAt(p, t); return p with { X = x, Y = y }; }).ToList();
                for (int a = 0; a < at.Count; a++)
                {
                    if (lv.Pegs[a].M == null) continue;
                    for (int b = 0; b < at.Count; b++)
                        if (a != b)
                            foreach (var q in Samples(at[a])) foreach (var o in Samples(at[b]))
                                if (Dist(q.x - o.x, q.y - o.y) < q.r + o.r)
                                    throw new Exception($"move{i} [{lv.Name}]: pegs overlap at t={t:0.0}");
                }
            }
        }
        // Some boards move, most do not: a moving board should be a change of pace.
        if (moved < 70 || moved > 180) throw new Exception($"{moved} of 300 levels have moving pegs");
        if (conveyors < 20) throw new Exception($"only {conveyors} of 300 levels have a drifting row");
        foreach (var k in new[] { "orbit", "sweep", "drift" }) if (!kinds.Contains(k)) throw new Exception($"no {k} motion in 300 levels");
        if (curved < 300) throw new Exception($"only {curved} curved bricks in 300 levels");
        Console.WriteLine("selftest ok");
    }
}
