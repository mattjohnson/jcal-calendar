// Background photo + frosted glass, built for a Pi's GPU:
// - each background is blurred ONCE (at low resolution, with the frost's saturate/brightness baked in) when it loads;
// - a glass panel draws its slice of that pre-blurred image (a plain textured quad), never a live backdrop blur;
// - the slow zoom ticks at 12 fps, not 60: the move per step is under a pixel, and it's 5x fewer frames to draw.
import 'dart:async';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';

class _Layer {
  _Layer(this.key, this.sharp, this.blurred);
  final String key;
  final ui.Image sharp;
  ui.Image? blurred;
  void dispose() {
    sharp.dispose();
    blurred?.dispose();
  }
}

class Backdrop extends ChangeNotifier {
  Backdrop(this._vsync) {
    _fade = AnimationController(vsync: _vsync, duration: const Duration(milliseconds: 2500))
      ..addListener(notifyListeners)
      ..addStatusListener((s) {
        if (s == AnimationStatus.completed) {
          _prev?.dispose();
          _prev = null;
        }
      });
  }
  final TickerProvider _vsync;
  late final AnimationController _fade;
  _Layer? _prev, _cur;
  Timer? _zoomTimer;
  double _zoom = 0; // 0..1 eased
  double _blur = 14, _dim = 0.2;
  bool _frame = false; // photo-frame scrim instead of the dim scrim
  List<Color> gradient = const [Color(0xFF0E1A2B), Color(0xFF1F3550), Color(0xFF6F8FB0)];
  Size screen = Size.zero;
  double dpr = 1;
  int _loadSeq = 0;

  set frame(bool v) {
    if (v != _frame) {
      _frame = v;
      notifyListeners();
    }
  }

  set dim(double v) {
    if (v != _dim) {
      _dim = v;
      notifyListeners();
    }
  }

  set zoom(bool on) {
    if (on == (_zoomTimer != null)) return;
    _zoomTimer?.cancel();
    _zoomTimer = null;
    if (on) {
      final t0 = DateTime.now();
      // CSS kenburns: 40s ease-in-out, alternate.
      _zoomTimer = Timer.periodic(const Duration(milliseconds: 83), (_) {
        final t = (DateTime.now().difference(t0).inMilliseconds / 40000) % 2;
        final p = t < 1 ? t : 2 - t;
        _zoom = p < 0.5 ? 2 * p * p : 1 - math.pow(-2 * p + 2, 2) / 2;
        notifyListeners();
      });
    } else {
      _zoom = 0;
      notifyListeners();
    }
  }

  Future<void> setBlur(double v) async {
    if (v == _blur) return;
    _blur = v;
    for (final l in [_prev, _cur]) {
      if (l == null) continue;
      l.blurred?.dispose();
      l.blurred = _makeBlurred(l.sharp);
    }
    notifyListeners();
  }

  // The image area: 4% bigger than the screen on each side, like the web's `inset: -4%`, so the zoom never shows an edge.
  Rect get _area => Rect.fromLTRB(-screen.width * .04, -screen.height * .04, screen.width * 1.04, screen.height * 1.04);

  // Shows `file` (or just the gradient when null), crossfading over 2.5s. Decoding happens off the UI thread.
  Future<void> show(File? file) async {
    final seq = ++_loadSeq;
    if (file == null) {
      if (_cur == null) return;
      _prev?.dispose();
      _prev = null;
      _cur!.dispose();
      _cur = null;
      notifyListeners();
      return;
    }
    final width = (_area.width * dpr).round();
    final key = '${file.path}@$width'; // a bigger window decodes the same file again, sharper
    if (_cur?.key == key || screen.isEmpty) return;
    final ui.Image img;
    try {
      final buf = await ui.ImmutableBuffer.fromFilePath(file.path);
      final codec = await ui.instantiateImageCodecFromBuffer(buf, targetWidth: width);
      img = (await codec.getNextFrame()).image;
      codec.dispose();
    } catch (_) {
      return; // a broken download: keep what's showing
    }
    if (seq != _loadSeq) return img.dispose(); // a newer background won
    _prev?.dispose();
    _prev = _cur;
    _cur = _Layer(key, img, _makeBlurred(img));
    _fade.forward(from: 0);
  }

  // Blur once at low resolution. Lower frost needs more pixels, or the upscale looks blocky.
  ui.Image? _makeBlurred(ui.Image src) {
    if (_blur <= 0) return null;
    final k = (4 / _blur).clamp(0.25, 1.0);
    final size = Size(_area.width * k, _area.height * k);
    final rec = ui.PictureRecorder();
    final c = Canvas(rec);
    final s = 1.6, b = 0.82; // the web's saturate(1.6) brightness(.82)
    const lr = 0.2126, lg = 0.7152, lb = 0.0722;
    final m = <double>[
      (lr + (1 - lr) * s) * b, (lg - lg * s) * b, (lb - lb * s) * b, 0, 0,
      (lr - lr * s) * b, (lg + (1 - lg) * s) * b, (lb - lb * s) * b, 0, 0,
      (lr - lr * s) * b, (lg - lg * s) * b, (lb + (1 - lb) * s) * b, 0, 0,
      0, 0, 0, 1, 0,
    ];
    c.saveLayer(Offset.zero & size, Paint()
      ..imageFilter = ui.ImageFilter.blur(sigmaX: _blur * k, sigmaY: _blur * k, tileMode: TileMode.clamp)
      ..colorFilter = ColorFilter.matrix(m));
    _drawCover(c, src, Offset.zero & size, Paint()..filterQuality = FilterQuality.low);
    c.restore();
    final pic = rec.endRecording();
    final out = pic.toImageSync(size.width.round(), size.height.round());
    pic.dispose();
    return out;
  }

  static void _drawCover(Canvas c, ui.Image img, Rect dst, Paint p) {
    final iw = img.width.toDouble(), ih = img.height.toDouble();
    final scale = math.max(dst.width / iw, dst.height / ih);
    final sw = dst.width / scale, sh = dst.height / scale;
    c.drawImageRect(img, Rect.fromLTWH((iw - sw) / 2, (ih - sh) / 2, sw, sh), dst, p);
  }

  // Paints the whole screen in global coordinates (callers clip and translate).
  void paintScreen(Canvas c, {required bool blurred}) {
    final full = Offset.zero & screen;
    c.drawRect(full, Paint()..shader = ui.Gradient.linear(Offset.zero, Offset(screen.width, screen.height), gradient, const [0, .55, 1]));
    final area = _area;
    c.save();
    // kenburns: scale(1 -> 1.08) translate(0 -> -1.5%, -1%) around the center
    final z = _zoom;
    c.translate(area.center.dx, area.center.dy);
    c.scale(1 + .08 * z);
    c.translate(-area.center.dx - area.width * .015 * z, -area.center.dy - area.height * .01 * z);
    for (final (l, a) in [(_prev, 1.0), (_cur, _prev == null ? 1.0 : _fade.value)]) {
      if (l == null || a <= 0) continue;
      final img = blurred ? (l.blurred ?? l.sharp) : l.sharp;
      final p = Paint()
        ..filterQuality = FilterQuality.low
        ..color = Color.fromRGBO(0, 0, 0, a);
      _drawCover(c, img, area, p);
    }
    c.restore();
    // Scrim: dims the picture so text stays readable.
    c.drawRect(
        full,
        Paint()
          ..shader = _frame
              ? ui.Gradient.linear(Offset(0, screen.height), Offset(0, screen.height * .45), const [Color(0xA6000000), Color(0x00000000)])
              : ui.Gradient.radial(full.center, full.longestSide * .6, [Color.fromRGBO(0, 0, 0, _dim * .6), Color.fromRGBO(0, 0, 0, math.min(1, _dim + .15))]));
  }

  @override
  void dispose() {
    _zoomTimer?.cancel();
    _fade.dispose();
    _prev?.dispose();
    _cur?.dispose();
    super.dispose();
  }
}

class BackdropScope extends InheritedWidget {
  const BackdropScope({super.key, required this.backdrop, required super.child});
  final Backdrop backdrop;
  static Backdrop of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<BackdropScope>()!.backdrop;
  @override
  bool updateShouldNotify(BackdropScope old) => old.backdrop != backdrop;
}

// Full-screen sharp background. Its own layer: a zoom step repaints only this and the glass slices.
class BackdropView extends LeafRenderObjectWidget {
  const BackdropView({super.key, required this.backdrop, this.blurred = false});
  final Backdrop backdrop;
  final bool blurred;
  @override
  RenderObject createRenderObject(BuildContext context) => RenderBackdrop(backdrop, blurred);
  @override
  void updateRenderObject(BuildContext context, RenderBackdrop renderObject) => renderObject
    ..backdrop = backdrop
    ..blurred = blurred;
}

class RenderBackdrop extends RenderBox {
  RenderBackdrop(this._backdrop, this.blurred);
  Backdrop _backdrop;
  bool blurred;

  set backdrop(Backdrop b) {
    if (b == _backdrop) return;
    if (attached) _backdrop.removeListener(markNeedsPaint);
    _backdrop = b;
    if (attached) b.addListener(markNeedsPaint);
    markNeedsPaint();
  }

  @override
  bool get isRepaintBoundary => true;
  @override
  bool get sizedByParent => true;
  @override
  Size computeDryLayout(BoxConstraints constraints) => constraints.biggest;

  @override
  void attach(PipelineOwner owner) {
    super.attach(owner);
    _backdrop.addListener(markNeedsPaint);
  }

  @override
  void detach() {
    _backdrop.removeListener(markNeedsPaint);
    super.detach();
  }

  @override
  void paint(PaintingContext context, Offset offset) {
    final g = localToGlobal(Offset.zero);
    final c = context.canvas;
    c.save();
    c.clipRect(offset & size);
    c.translate(offset.dx - g.dx, offset.dy - g.dy); // draw in screen coordinates
    _backdrop.paintScreen(c, blurred: blurred);
    c.restore();
  }
}

// A frosted panel: its slice of the pre-blurred background, the tint, a diagonal sheen and a light-catching rim.
class Glass extends StatelessWidget {
  const Glass({super.key, required this.child, required this.tint, this.radius = 26, this.padding = EdgeInsets.zero});
  final Widget child;
  final double tint; // Settings → Panel tint
  final double radius;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    final r = BorderRadius.circular(radius);
    return ClipRRect(
      borderRadius: r,
      child: Stack(fit: StackFit.passthrough, children: [
        Positioned.fill(child: BackdropView(backdrop: BackdropScope.of(context), blurred: true)),
        Positioned.fill(child: CustomPaint(painter: _GlassDecor(tint, radius))),
        Padding(padding: padding, child: child),
      ]),
    );
  }
}

class _GlassDecor extends CustomPainter {
  _GlassDecor(this.tint, this.radius);
  final double tint, radius;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final rr = RRect.fromRectAndRadius(rect, Radius.circular(radius));
    canvas.drawRect(rect, Paint()..color = Color.fromRGBO(12, 15, 24, tint));
    // CSS 135deg: the gradient line runs corner to corner along the 45° diagonal
    final w = size.width, h = size.height, from = Offset((w - h) / 4, (h - w) / 4), to = Offset((3 * w + h) / 4, (3 * h + w) / 4);
    canvas.drawRect(rect, Paint()..shader = ui.Gradient.linear(from, to, const [Color(0x29FFFFFF), Color(0x0AFFFFFF), Color(0x00FFFFFF), Color(0x0DFFFFFF)], const [0, .35, .6, 1]));
    canvas.drawRRect(
        rr.deflate(.5),
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1
          ..shader = ui.Gradient.linear(from, to, const [Color(0x8CFFFFFF), Color(0x14FFFFFF), Color(0x0AFFFFFF), Color(0x4DFFFFFF)], const [0, .3, .7, 1]));
  }

  @override
  bool shouldRepaint(_GlassDecor old) => old.tint != tint || old.radius != radius;
}
