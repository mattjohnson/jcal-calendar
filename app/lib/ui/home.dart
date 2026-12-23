// The screen: background, the widget column + calendar (or the photo frame), night dimming, credit and toasts.
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../state.dart';
import 'backdrop.dart';
import 'calendar.dart';
import 'keyboard.dart';
import 'sidebar.dart';
import 'theme.dart';

class Home extends StatefulWidget {
  const Home({super.key, required this.app});
  final AppState app;
  @override
  State<Home> createState() => _HomeState();
}

class _HomeState extends State<Home> with TickerProviderStateMixin {
  late final Backdrop backdrop = Backdrop(this);
  AppState get app => widget.app;

  @override
  void initState() {
    super.initState();
    app.addListener(_sync);
    app.frame.addListener(_sync);
    app.frame.addListener(_closeDialogs);
    app.background.addListener(_showBg);
    _sync();
  }

  // The photo frame takes over: close whatever was left open (Settings, an event, a half-typed add).
  void _closeDialogs() {
    if (app.frame.value) Navigator.of(context).popUntil((route) => route.isFirst);
  }

  void _sync() {
    final s = app.settings;
    Kb.enabled = s.keyboard;
    backdrop
      ..zoom = s.bgZoom
      ..dim = s.dim
      ..frame = app.frame.value
      ..gradient = [for (final c in app.theme.gradient) Color(c)];
    backdrop.setBlur(s.blur);
  }

  void _showBg() => backdrop.show(app.background.value.$1);

  @override
  void dispose() {
    app.removeListener(_sync);
    app.frame.removeListener(_sync);
    app.frame.removeListener(_closeDialogs);
    app.background.removeListener(_showBg);
    backdrop.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final mq = MediaQuery.of(context);
    if (backdrop.screen != mq.size) {
      backdrop
        ..screen = mq.size
        ..dpr = mq.devicePixelRatio;
      WidgetsBinding.instance.addPostFrameCallback((_) => _showBg());
    }
    return BackdropScope(
      backdrop: backdrop,
      child: Stack(fit: StackFit.expand, children: [
        BackdropView(backdrop: backdrop),
        ValueListenableBuilder(
          valueListenable: app.frame,
          builder: (context, frame, _) => frame ? FrameView(app: app) : ListenableBuilder(listenable: app, builder: (context, _) => _Layout(app: app)),
        ),
        Positioned(
          right: 18,
          bottom: 10,
          child: ValueListenableBuilder(
            valueListenable: app.background,
            builder: (context, bg, _) => ConstrainedBox(
              constraints: BoxConstraints(maxWidth: mq.size.width * .4),
              child: Text(bg.$2, maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(11.2, color: const Color(0x80FFFFFF))),
            ),
          ),
        ),
        ValueListenableBuilder(
          valueListenable: app.night,
          builder: (context, night, _) => IgnorePointer(
            child: AnimatedOpacity(opacity: night ? app.settings.nightDim : 0, duration: const Duration(seconds: 3), child: const ColoredBox(color: Colors.black)),
          ),
        ),
        // While dimmed or in the photo frame, a touch only wakes the screen (the Listener in main.dart); it doesn't press what's under it.
        ListenableBuilder(
          listenable: Listenable.merge([app.night, app.frame]),
          builder: (context, _) => app.night.value || app.frame.value ? const ModalBarrier(dismissible: false) : const SizedBox.shrink(),
        ),
        _Toast(app: app),
      ]),
    );
  }
}

class _Layout extends StatelessWidget {
  const _Layout({required this.app});
  final AppState app;

  @override
  Widget build(BuildContext context) {
    final s = app.settings, size = MediaQuery.sizeOf(context);
    final gap = (size.width * .014).clamp(12.0, 22.0);
    final portrait = size.height > size.width;
    final preset = s.preset == 'photo-frame' ? 'widgets-left' : s.preset; // peeking from the photo frame
    final cal = CalendarPanel(app: app);
    Widget child;
    if (preset == 'calendar-only') {
      child = cal;
    } else if (portrait) {
      child = Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [Sidebar(app: app, gap: gap, portrait: true), SizedBox(height: gap), Expanded(child: cal)]);
    } else {
      final side = SizedBox(width: math.max(0, s.split * (size.width - 2 * gap)), child: Sidebar(app: app, gap: gap));
      final parts = preset == 'widgets-right' ? [Expanded(child: cal), SizedBox(width: gap), side] : [side, SizedBox(width: gap), Expanded(child: cal)];
      child = Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: parts);
    }
    return Padding(padding: EdgeInsets.all(gap), child: child);
  }
}

class _Toast extends StatefulWidget {
  const _Toast({required this.app});
  final AppState app;
  @override
  State<_Toast> createState() => _ToastState();
}

class _ToastState extends State<_Toast> {
  bool show = false;

  @override
  void initState() {
    super.initState();
    widget.app.toast.addListener(_on);
  }

  void _on() {
    final seq = widget.app.toast.value?.$2;
    setState(() => show = true);
    Future.delayed(const Duration(milliseconds: 3500), () {
      if (mounted && widget.app.toast.value?.$2 == seq) setState(() => show = false);
    });
  }

  @override
  void dispose() {
    widget.app.toast.removeListener(_on);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Positioned(
        left: 0,
        right: 0,
        bottom: 30 + MediaQuery.viewInsetsOf(context).bottom,
        child: IgnorePointer(
          child: AnimatedOpacity(
            opacity: show ? 1 : 0,
            duration: const Duration(milliseconds: 300),
            child: Center(
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 14),
                decoration: BoxDecoration(color: const Color(0xEB141721), borderRadius: BorderRadius.circular(999), border: Border.all(color: cHair)),
                child: Text(widget.app.toast.value?.$1 ?? '', style: ts(16)),
              ),
            ),
          ),
        ),
      );
}

