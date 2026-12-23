// Renders every screen offscreen in demo mode. A layout overflow or exception fails the test.
// To look at them: flutter test test/screens_test.dart --dart-define=SHOTS=/some/dir (writes a PNG per screen).
import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jcal/core/dates.dart';
import 'package:jcal/core/history.dart';
import 'package:jcal/core/weather.dart';
import 'package:jcal/main.dart';
import 'package:jcal/state.dart';
import 'package:jcal/ui/icons.dart';
import 'package:jcal/ui/sheets.dart';

const shots = String.fromEnvironment('SHOTS');
final _root = GlobalKey();

void main() {
  late Directory home;
  late File bg;

  setUpAll(() async {
    final font = File('fonts/Outfit.ttf').readAsBytesSync();
    await (FontLoader('Outfit')..addFont(Future.value(ByteData.sublistView(font)))).load();
    home = Directory.systemTemp.createTempSync('jcal-screens');
    bg = File('${home.path}/bg.png')..writeAsBytesSync(await _fakePhoto());
  });
  tearDownAll(() => home.deleteSync(recursive: true));

  // Starts the app the way main() does, with a background photo and weather, since tests have no network.
  Future<AppState> start(WidgetTester tester, {Size size = const Size(1920, 1080), Map<String, dynamic>? settings}) async {
    tester.view
      ..physicalSize = size
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final data = Directory('${home.path}/data')..createSync(recursive: true);
    File('${data.path}/settings.json').writeAsStringSync(jsonEncode(settings ?? {}));
    final app = AppState(home: home.path);
    addTearDown(app.dispose);
    await tester.runAsync(() async {
      await app.init();
      await app.reloadAll();
    });
    app.weather.value = Weather(_fakeWeather(DateTime.now()));
    await tester.pumpWidget(RepaintBoundary(key: _root, child: JcalApp(app: app)));
    await tester.runAsync(() async {
      app.background.value = (bg, 'Photo: Test pattern / CC0');
      await Future<void>.delayed(const Duration(milliseconds: 300)); // decode
    });
    await tester.pump();
    await tester.pump(const Duration(seconds: 3)); // background fade
    return app;
  }

  Future<void> shot(WidgetTester tester, String name) async {
    await tester.pump(); // a new animation starts counting at its first frame
    await tester.pump(const Duration(milliseconds: 400)); // sheet transitions
    if (shots.isEmpty) return;
    await tester.runAsync(() async {
      final image = await tester.renderObject<RenderRepaintBoundary>(find.byKey(_root)).toImage();
      final png = await image.toByteData(format: ui.ImageByteFormat.png);
      File('$shots/$name.png').writeAsBytesSync(png!.buffer.asUint8List());
    });
  }

  testWidgets('week, month and agenda', (tester) async {
    final app = await start(tester);
    expect(find.text('Up next'.toUpperCase()), findsOneWidget);
    await shot(tester, 'week');
    // Tapping a day in week view (not one of its events) lists that day, as month view does; it doesn't open Add.
    await tester.tap(find.text(dayShort(DateTime.now()).toUpperCase()));
    await shot(tester, 'week-day');
    expect(find.text('Add event'), findsOneWidget);
    expect(find.text('New event'), findsNothing);
    Navigator.of(tester.element(find.text('Add event'))).pop();
    await tester.pumpAndSettle();
    app.setView('month');
    await shot(tester, 'month');
    app.setView('agenda');
    await shot(tester, 'agenda');
    app.navigate(1); // looking ahead, a new event defaults to the first day shown, not today
    expect(app.defaultAddDay(), startOfDay(app.anchor));
    app.setView('month');
    app.navigate(1);
    expect(app.defaultAddDay(), DateTime(app.anchor.year, app.anchor.month));
  });

  testWidgets('add event sheet with the keyboard', (tester) async {
    await start(tester);
    await tester.tap(find.text('Add'));
    await shot(tester, 'add');
    expect(find.text('New event'), findsOneWidget);
    expect(find.text('space'), findsOneWidget); // the title field is focused, so the keyboard is up
    await tester.tap(find.text('Q')); // shift is on for an empty title
    await tester.pump();
    await tester.tap(find.text('a'));
    await tester.pump();
    expect(find.text('Qa'), findsOneWidget);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
  });

  testWidgets('event, day and weather sheets', (tester) async {
    final app = await start(tester);
    await tester.tap(find.textContaining('Feels'));
    await shot(tester, 'weather');
    expect(find.text('Now'), findsOneWidget);
    Navigator.of(tester.element(find.text('Now'))).pop();
    await tester.pumpAndSettle();
    final first = app.visible.firstWhere((e) => !e.allDay && sameDay(e.start, DateTime.now()) || e.start.isAfter(DateTime.now()));
    await tester.tap(find.text(first.title).first);
    await shot(tester, 'event');
    expect(find.text('Done'), findsOneWidget);
    Navigator.of(tester.element(find.text('Done'))).pop();
    await tester.pumpAndSettle();

    // A repeating event's Delete asks: this one, or every repeat.
    final church = app.visible.firstWhere((e) => e.title == 'Church');
    await tester.tap(find.text('Church').first);
    await shot(tester, 'event-repeating');
    await tester.tap(find.text('Delete'));
    await shot(tester, 'delete-choices');
    expect([find.text('Delete this one'), find.text('Delete all'), find.text('Edit')].map((f) => f.evaluate().length), [1, 1, 0]);
    await tester.tap(find.text('Delete all'));
    await tester.pumpAndSettle();
    expect(app.events.where((e) => e.title == church.title), isEmpty);
    await tester.pump(const Duration(seconds: 5)); // let the "Deleted" toast's timer finish
  });

  testWidgets('this day in history: the card, then its QR code', (tester) async {
    await start(tester);
    final h = historyFor(DateTime.now())!;
    await tester.tap(find.text(h.entry['text']));
    await shot(tester, 'history');
    expect(find.text('On this day: ${dayLabel(h.key)}'), findsOneWidget);
    await tester.tap(find.text('Read more on your phone').first);
    await tester.pumpAndSettle();
    await shot(tester, 'history-qr');
    expect(find.byType(QrCode), findsOneWidget);
    await tester.tap(find.text('Done'));
    await tester.pumpAndSettle();
  });

  testWidgets('settings tabs', (tester) async {
    await start(tester);
    await tester.tap(find.byWidgetPredicate((w) => w is Ico && w.name == 'gear'));
    await shot(tester, 'settings-open');
    for (final tab in ['Calendars', 'Photos', 'Look', 'Layout', 'Weather', 'Display']) {
      await tester.tap(find.text(tab).last);
      await shot(tester, 'settings-${tab.toLowerCase()}');
    }
  });

  testWidgets('photo frame: a touch anywhere keeps the calendar up, and the frame closes open panels', (tester) async {
    final app = await start(tester, settings: {
      'layout': {'preset': 'photo-frame'},
    });
    expect(app.frame.value, isTrue);
    await tester.tapAt(const Offset(960, 540)); // wakes: the calendar shows for 2 minutes
    await shot(tester, 'peek');
    expect(app.frame.value, isFalse);
    await tester.tap(find.byWidgetPredicate((w) => w is Ico && w.name == 'gear'));
    await shot(tester, 'peek-settings');
    app.peekUntil = DateTime.now().add(const Duration(seconds: 10)); // as if 110 seconds had passed
    await tester.tap(find.text('Look').last); // a tap inside Settings counts
    await shot(tester, 'peek-settings-look');
    expect(app.peekUntil.difference(DateTime.now()).inSeconds, greaterThan(100));
    app.startSlideshow(); // the frame comes on, as when the 2 minutes run out
    await shot(tester, 'peek-frame');
    expect(find.text('Look'), findsNothing);
  });

  testWidgets('photo frame, portrait and big text', (tester) async {
    final app = await start(tester, settings: {
      'layout': {'preset': 'photo-frame'},
    });
    expect(app.frame.value, isTrue);
    await shot(tester, 'frame');
    await tester.pumpWidget(const SizedBox());
    await start(tester, size: const Size(1080, 1920));
    await shot(tester, 'portrait');
    await tester.pumpWidget(const SizedBox());
    await start(tester, size: const Size(1280, 800), settings: {
      'appearance': {'fontScale': 1.5},
      'layout': {'widgets': [{'id': 'clock', 'on': true}, {'id': 'weather', 'on': true}, {'id': 'photos', 'on': true}, {'id': 'upnext', 'on': true}]},
    });
    await shot(tester, 'small-big-text');
  });
}

// A colorful stand-in for a seasonal photo, so the frosted panels have something to blur.
Future<List<int>> _fakePhoto() async {
  final r = ui.PictureRecorder(), c = Canvas(r);
  const w = 1920.0, h = 1080.0;
  c.drawRect(const Rect.fromLTWH(0, 0, w, h), Paint()..shader = ui.Gradient.linear(Offset.zero, const Offset(0, h), [const Color(0xFF2B4C7E), const Color(0xFFE0A060)]));
  final rnd = Random(1);
  for (var i = 0; i < 40; i++) {
    c.drawCircle(Offset(rnd.nextDouble() * w, rnd.nextDouble() * h), 20 + rnd.nextDouble() * 120, Paint()..color = Color.fromARGB(200, rnd.nextInt(256), rnd.nextInt(256), rnd.nextInt(256)));
  }
  final img = await r.endRecording().toImage(w.toInt(), h.toInt());
  return (await img.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List();
}

Map _fakeWeather(DateTime now) {
  String iso(DateTime d) => '${dayKey(d)}T${pad(d.hour)}:${pad(d.minute)}';
  final day0 = startOfDay(now);
  final hours = [for (var i = 0; i < 168; i++) DateTime(day0.year, day0.month, day0.day, i)];
  final days = [for (var i = 0; i < 7; i++) addDays(day0, i)];
  return {
    'current_units': {'wind_speed_10m': 'mp/h'},
    'current': {'time': iso(DateTime(now.year, now.month, now.day, now.hour, 15)), 'temperature_2m': 34.2, 'weather_code': 3, 'is_day': 1, 'apparent_temperature': 27.0, 'relative_humidity_2m': 81, 'wind_speed_10m': 9.4},
    'hourly': {
      'time': hours.map(iso).toList(),
      'temperature_2m': [for (var i = 0; i < 168; i++) 30 + 8 * sin(i / 24 * 2 * pi)],
      'weather_code': [for (var i = 0; i < 168; i++) const [0, 1, 2, 3, 61, 71, 95][i ~/ 24]],
      'precipitation_probability': [for (var i = 0; i < 168; i++) (i * 7) % 100],
      'is_day': [for (final h in hours) h.hour >= 8 && h.hour < 17 ? 1 : 0],
    },
    'daily': {
      'time': days.map(dayKey).toList(),
      'weather_code': const [0, 1, 2, 3, 61, 71, 95],
      'temperature_2m_max': const [41, 38.5, 36, 33, 40, 28, 45],
      'temperature_2m_min': const [25, 22, 21, 19, 30, 15, 33],
      'precipitation_probability_max': const [0, 5, 20, 40, 80, 60, 90],
      'sunrise': [for (final d in days) '${dayKey(d)}T07:52'],
      'sunset': [for (final d in days) '${dayKey(d)}T17:08'],
    },
  };
}
