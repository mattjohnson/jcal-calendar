// The web version's stroke icons (24x24 SVG path data), drawn with a tiny path parser: no SVG package, crisp at any size.
import 'package:flutter/widgets.dart';

const icons = {
  'left': ['M15 5l-7 7 7 7'],
  'right': ['M9 5l7 7-7 7'],
  'up': ['M6 15l6-6 6 6'],
  'down': ['M6 9l6 6 6-6'],
  'plus': ['M12 5v14M5 12h14'],
  'close': ['M6 6l12 12M18 6L6 18'],
  'gear': [
    'circle 12 12 3',
    'M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  ],
  'back': ['M10 5h11v14H10l-7-7z', 'M18 9l-6 6M12 9l6 6'],
  'shift': ['M9 19v-6H5l7-8 7 8h-4v6z'],
  'pin': ['M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z', 'circle 12 10 2.5'],
  'text': ['M4 6h16M4 12h16M4 18h10'],
  'people': ['circle 9 8 3.5', 'M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6'],
  'repeat': ['M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3'],
  'sun': ['circle 12 12 4.5', 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'],
  'moon': ['M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z'],
  'partly': ['M8 3.5v1.5M3.5 8H5M4.8 4.8l1 1M12.2 4.8l-1 1', 'M5.5 10.5a3.5 3.5 0 0 1 6.5-1.8', 'M8 20h9.5a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.4 1.5A3.3 3.3 0 0 0 8 20z'],
  'cloud': ['M7 19h10.5a4.5 4.5 0 0 0 .3-9A6.5 6.5 0 0 0 5.4 11.5 3.8 3.8 0 0 0 7 19z'],
  'fog': ['M6 14a4 4 0 0 1 1-7.9A6 6 0 0 1 18 8a3.5 3.5 0 0 1 1 6M4 18h16M7 21h10'],
  'rain': ['M7 15h10.5a4 4 0 0 0 .3-8A6 6 0 0 0 6.2 8.5 3.3 3.3 0 0 0 7 15zM8 18l-1 3M12 18l-1 3M16 18l-1 3'],
  'snow': ['M7 14h10.5a4 4 0 0 0 .3-8A6 6 0 0 0 6.2 7.5 3.3 3.3 0 0 0 7 14z', 'circle 8 18 .6', 'circle 12 20 .6', 'circle 16 18 .6', 'circle 10 22 .6', 'circle 14 22 .6'],
  'storm': ['M7 15h10.5a4 4 0 0 0 .3-8A6 6 0 0 0 6.2 8.5 3.3 3.3 0 0 0 7 15zM13 14l-3 4h4l-3 4'],
};

final _num = RegExp(r'[MmLlHhVvAaCcSsZz]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?');

// SVG path data -> Path. Supports the commands the icons use: M L H V A C S Z, absolute and relative.
Path svgPath(String d) {
  if (d.startsWith('circle ')) {
    final [cx, cy, r] = d.substring(7).split(' ').map(double.parse).toList();
    return Path()..addOval(Rect.fromCircle(center: Offset(cx, cy), radius: r));
  }
  final t = _num.allMatches(d).map((m) => m[0]!).toList();
  final p = Path();
  var i = 0, cmd = 'M';
  var x = 0.0, y = 0.0, sx = 0.0, sy = 0.0;
  Offset? c2; // the last curve's second control point, which S reflects
  double n() => double.parse(t[i++]);
  while (i < t.length) {
    if (RegExp(r'^[A-Za-z]$').hasMatch(t[i])) cmd = t[i++];
    final rel = cmd == cmd.toLowerCase(), prev = c2;
    c2 = null;
    switch (cmd.toUpperCase()) {
      case 'M':
        x = n() + (rel ? x : 0);
        y = n() + (rel ? y : 0);
        p.moveTo(x, y);
        sx = x;
        sy = y;
        cmd = rel ? 'l' : 'L'; // more pairs after M are lines
      case 'L':
        x = n() + (rel ? x : 0);
        y = n() + (rel ? y : 0);
        p.lineTo(x, y);
      case 'H':
        x = n() + (rel ? x : 0);
        p.lineTo(x, y);
      case 'V':
        y = n() + (rel ? y : 0);
        p.lineTo(x, y);
      case 'A':
        final rx = n(), ry = n(), rot = n(), large = n() != 0, sweep = n() != 0;
        x = n() + (rel ? x : 0);
        y = n() + (rel ? y : 0);
        p.arcToPoint(Offset(x, y), radius: Radius.elliptical(rx, ry), rotation: rot, largeArc: large, clockwise: sweep);
      case 'C':
        final ox = rel ? x : 0.0, oy = rel ? y : 0.0;
        final x1 = n() + ox, y1 = n() + oy, x2 = n() + ox, y2 = n() + oy;
        x = n() + ox;
        y = n() + oy;
        p.cubicTo(x1, y1, x2, y2, x, y);
        c2 = Offset(x2, y2);
      case 'S':
        final ox = rel ? x : 0.0, oy = rel ? y : 0.0;
        final x1 = prev == null ? x : 2 * x - prev.dx, y1 = prev == null ? y : 2 * y - prev.dy;
        final x2 = n() + ox, y2 = n() + oy;
        x = n() + ox;
        y = n() + oy;
        p.cubicTo(x1, y1, x2, y2, x, y);
        c2 = Offset(x2, y2);
      case 'Z':
        p.close();
        x = sx;
        y = sy;
      default:
        throw FormatException('Unsupported SVG command $cmd');
    }
  }
  return p;
}

final _cache = <String, Path>{};
Path iconPath(String name) => _cache[name] ??= icons[name]!.map(svgPath).fold(Path(), (a, b) => a..addPath(b, Offset.zero));

class Ico extends StatelessWidget {
  const Ico(this.name, {super.key, this.size = 22, this.stroke = 2, this.color});
  final String name;
  final double size, stroke;
  final Color? color;

  @override
  Widget build(BuildContext context) => SizedBox.square(
        dimension: size,
        child: CustomPaint(painter: _IcoPainter(iconPath(name), stroke, color ?? DefaultTextStyle.of(context).style.color ?? const Color(0xFFFFFFFF))),
      );
}

class _IcoPainter extends CustomPainter {
  _IcoPainter(this.path, this.stroke, this.color);
  final Path path;
  final double stroke;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 24);
    canvas.drawPath(path, Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..color = color);
  }

  @override
  bool shouldRepaint(_IcoPainter old) => old.path != path || old.color != color || old.stroke != stroke;
}
