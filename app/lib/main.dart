import 'dart:async';
import 'dart:ui' show PlatformDispatcher;

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';

import 'core/net.dart';
import 'core/store.dart';
import 'state.dart';
import 'ui/home.dart';
import 'ui/keyboard.dart';
import 'ui/theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Uncaught errors go to the log too, each message once, so one failing every frame can't flood it.
  final seen = <String>{};
  void report(Object e, StackTrace? st) {
    if (seen.length < 1000 && seen.add('$e')) logLine('Error: $e\n$st');
  }
  FlutterError.onError = (d) {
    report(d.exception, d.stack);
    FlutterError.presentError(d);
  };
  PlatformDispatcher.instance.onError = (e, st) {
    report(e, st);
    return true;
  };
  final app = AppState(home: jcalHome());
  await app.init(); // if a data file is unreadable this throws, and systemd restarts us (the journal says why)
  runApp(JcalApp(app: app));
  logFrameTimes();
  unawaited(app.reloadAll());
  unawaited(app.loadWeather());
}

// Once a minute, how smoothly the screen drew, so a "it's laggy" report can be checked in the log.
// A frame over 33 ms is two refreshes late at 60 Hz: you see that as a stutter.
void logFrameTimes() {
  var frames = 0, slow = 0, slowest = 0;
  SchedulerBinding.instance.addTimingsCallback((timings) {
    for (final t in timings) {
      final ms = t.totalSpan.inMilliseconds;
      frames++;
      if (ms > 33) slow++;
      if (ms > slowest) slowest = ms;
    }
  });
  Timer.periodic(const Duration(minutes: 1), (_) {
    if (frames > 0) logLine('Frames: $frames in the last minute, $slow slow (over 33 ms), slowest $slowest ms');
    frames = slow = slowest = 0;
  });
}

class JcalApp extends StatelessWidget {
  const JcalApp({super.key, required this.app});
  final AppState app;

  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'Family Calendar',
        debugShowCheckedModeBanner: false,
        theme: ThemeData(
          brightness: Brightness.dark,
          fontFamily: 'Outfit',
          splashFactory: NoSplash.splashFactory,
          highlightColor: Colors.transparent,
          textSelectionTheme: const TextSelectionThemeData(cursorColor: cAccent, selectionColor: Color(0x66FFD27A)),
        ),
        scrollBehavior: const MaterialScrollBehavior().copyWith(scrollbars: false, dragDevices: PointerDeviceKind.values.toSet()),
        builder: (context, child) => ListenableBuilder(
          listenable: app,
          builder: (context, _) => MediaQuery(
            data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(app.settings.fontScale)),
            // Above the navigator, so taps in sheets, Settings and on the keyboard count as touches too.
            child: Listener(
              behavior: HitTestBehavior.translucent,
              onPointerDown: (_) => app.touch(),
              child: DefaultTextStyle(style: ts(16, color: cText), child: KeyboardHost(child: child!)),
            ),
          ),
        ),
        home: Home(app: app),
      );
}
