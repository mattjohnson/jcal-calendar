// Ported from the web version's test/*.test.js, plus the Dart-only pieces (SVG parser, event fields, weather hours).
import 'dart:convert';
import 'dart:io';
import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:jcal/core/dates.dart';
import 'package:jcal/core/google.dart';
import 'package:jcal/core/history.dart';
import 'package:jcal/core/model.dart';
import 'package:jcal/core/net.dart';
import 'package:jcal/core/qr.dart';
import 'package:jcal/core/season.dart';
import 'package:jcal/core/store.dart';
import 'package:jcal/core/weather.dart';
import 'package:jcal/ui/icons.dart';

void main() {
  group('dates', () {
    test('startOfWeek handles Sunday, Monday and rolling weeks', () {
      final sat = DateTime(2026, 12, 19, 15, 30);
      expect(dayKey(startOfWeek(sat, 0)), '2026-12-13');
      expect(dayKey(startOfWeek(sat, 1)), '2026-12-14');
      expect(dayKey(startOfWeek(sat, -1)), '2026-12-19');
      expect(startOfWeek(sat, -1).hour, 0);
    });

    test('monthGrid is 42 days starting on the week start, ignoring rolling', () {
      final g = monthGrid(DateTime(2026, 2, 10), -1);
      expect(g.length, 42);
      expect(g[0].weekday, DateTime.sunday);
      expect(g.any((d) => dayKey(d) == '2026-02-01'), isTrue);
    });

    test('parseEventDate treats date-only strings as local days', () {
      final d = parseEventDate('2026-03-08');
      expect([d.year, d.month, d.day, d.hour, d.isUtc], [2026, 3, 8, 0, false]);
    });

    test('eventsOnDay respects exclusive all-day ends, multi-day spans and sorting', () {
      final cal = Calendar(key: 'k', account: 'a', name: 'n', color: '#f00', enabled: true);
      CalEvent ev(String id, String start, String end, {bool allDay = false}) =>
          CalEvent.fromGoogle({'id': id, 'start': {allDay ? 'date' : 'dateTime': start}, 'end': {allDay ? 'date' : 'dateTime': end}}, cal);
      String at(int d, int h) => toLocalISO(DateTime(2026, 12, d, h));
      final events = [
        ev('late', at(19, 18), at(19, 19)),
        ev('early', at(19, 8), at(19, 9)),
        ev('allday-today', '2026-12-19', '2026-12-20', allDay: true),
        ev('allday-yesterday', '2026-12-18', '2026-12-19', allDay: true),
        ev('trip', '2026-12-17', '2026-12-21', allDay: true),
        ev('overnight', at(18, 22), at(19, 2)),
      ];
      expect(eventsOnDay(events, DateTime(2026, 12, 19)).map((e) => e.id), ['trip', 'allday-today', 'overnight', 'early', 'late']);
      expect(eventsOnDay(events, DateTime(2026, 12, 21)), isEmpty);
    });

    test('formatTime in 12h and 24h', () {
      expect(formatTime(DateTime(2026, 1, 1, 0, 0), false), '12am');
      expect(formatTime(DateTime(2026, 1, 1, 13, 5), false), '1:05pm');
      expect(formatTime(DateTime(2026, 1, 1, 9, 30), true), '09:30');
    });

    test('toLocalISO round-trips to the same instant', () {
      final d = DateTime(2026, 7, 4, 15, 45);
      expect(DateTime.parse(toLocalISO(d)).isAtSameMomentAs(d), isTrue);
      expect(toLocalISO(d), matches(RegExp(r'^2026-07-04T15:45:00[+-]\d\d:\d\d$')));
    });

    test('isNight handles windows that wrap past midnight', () {
      DateTime t(int h, [int m = 0]) => DateTime(2026, 1, 1, h, m);
      expect(isNight(t(23), '22:00', '06:30'), isTrue);
      expect(isNight(t(3), '22:00', '06:30'), isTrue);
      expect(isNight(t(6, 30), '22:00', '06:30'), isFalse);
      expect(isNight(t(12), '22:00', '06:30'), isFalse);
      expect(isNight(t(13), '12:00', '14:00'), isTrue);
    });

    test('relative times', () {
      final now = DateTime(2026, 1, 1, 12);
      expect(relative(now, DateTime(2026, 1, 1, 11)), 'now');
      expect(relative(now, DateTime(2026, 1, 1, 12, 25)), 'in 25 min');
      expect(relative(now, DateTime(2026, 1, 1, 15)), 'in 3 hrs');
    });
  });

  group('season', () {
    test('easter and thanksgiving', () {
      expect([easter(2024), easter(2025), easter(2026), easter(2027)], [(3, 31), (4, 20), (4, 5), (3, 28)]);
      expect([thanksgiving(2025), thanksgiving(2026), thanksgiving(2027)], [27, 26, 25]);
    });

    test('themes by date', () {
      String k(int y, int m, int d) => themeFor(DateTime(y, m, d)).key;
      expect(k(2026, 12, 19), 'christmas');
      expect(k(2026, 12, 31), 'newyear');
      expect(k(2027, 1, 15), 'winter');
      expect(k(2026, 2, 14), 'valentine');
      expect(k(2026, 4, 1), 'easter');
      expect(k(2026, 4, 20), 'spring');
      expect(k(2026, 7, 4), 'independence');
      expect(k(2026, 8, 10), 'summer');
      expect(k(2026, 10, 31), 'halloween');
      expect(k(2026, 11, 24), 'thanksgiving');
      expect(k(2026, 11, 5), 'autumn');
      for (var m = 1; m <= 12; m++) {
        final t = themeFor(DateTime(2026, m, 15));
        expect(t.queries.isNotEmpty && t.gradient.length == 3, isTrue, reason: t.key);
      }
    });
  });

  group('settings', () {
    final defaults = jsonEncode(defaultSettings);
    test('stored values win and new default keys are filled in', () {
      final m = mergeSettings(defaultSettings, {
        'appearance': {'blur': 4},
        'calendar': {'calendars': {'a::b': {'enabled': false}}},
      });
      expect(m['appearance']['blur'], 4);
      expect(m['appearance']['panelOpacity'], defaultSettings['appearance']!['panelOpacity']);
      expect(m['calendar']['calendars'], {'a::b': {'enabled': false}});
      expect(m['display']['keyboard'], true);
    });

    test('stored values of the wrong type are dropped; arrays are replaced; defaults never change', () {
      final m = mergeSettings(defaultSettings, {
        'appearance': {'blur': '<img>', 'panelOpacity': .5},
        'layout': {'widgets': 'x'},
      });
      expect(m['appearance']['blur'], defaultSettings['appearance']!['blur']);
      expect(m['appearance']['panelOpacity'], .5);
      expect(jsonEncode(m['layout']['widgets']), jsonEncode(defaultSettings['layout']!['widgets']));
      final one = mergeSettings(defaultSettings, {
        'layout': {'widgets': [{'id': 'clock', 'on': true}]},
      });
      expect(one['layout']['widgets'].length, 1);
      (mergeSettings(defaultSettings, {})['layout']['widgets'] as List).add({'id': 'x'}); // must be a copy
      expect(jsonEncode(defaultSettings), defaults);
    });

    test('a widget added later joins a saved order at the end, and a removed one stays off', () {
      final s = addNewWidgets(mergeSettings(defaultSettings, {
        'layout': {'widgets': [{'id': 'upnext', 'on': true}, {'id': 'clock', 'on': false}]},
      }));
      expect([for (final w in s['layout']['widgets']) w['id']], ['upnext', 'clock', 'weather', 'photos', 'history']);
      expect(s['layout']['widgets'][1]['on'], false);
      expect(jsonEncode(defaultSettings), defaults);
    });
  });

  test('descriptions: Google’s tags go, other angle brackets are text', () {
    expect(descriptionText('Bring <cookies> &amp; milk'), 'Bring <cookies> & milk');
    expect(descriptionText('<b>Bring</b> a <a href="x">dish</a><br>Thanks'), 'Bring a dish\nThanks');
  });

  test('settings: broken and repeated widgets are dropped', () {
    final s = addNewWidgets(mergeSettings(defaultSettings, {
      'layout': {'widgets': [null, {'id': 'clock', 'on': 'x'}, {'id': 'upnext', 'on': false}, {'id': 'upnext', 'on': true}]},
    }));
    expect([for (final w in s['layout']['widgets']) w['id']], ['upnext', 'clock', 'weather', 'photos', 'history']);
    expect(s['layout']['widgets'][0]['on'], false);
  });

  test('store writes to one file run in turn, so the last one wins and the file stays valid', () async {
    final dir = Directory.systemTemp.createTempSync('jcal-store');
    addTearDown(() => dir.deleteSync(recursive: true));
    final store = Store(dir.path);
    await Future.wait([for (var i = 0; i < 8; i++) store.write('accounts', {'n': i, 'pad': 'x' * (8 - i) * 50})]);
    expect((await store.read('accounts', null))['n'], 7);
  });

  group('this day in history', () {
    test('the Dart copy matches the web data (both written by scripts/build-history.js)', () {
      final js = File('../public/js/history-data.js').readAsStringSync();
      expect(history, jsonDecode(js.substring(js.indexOf('{'), js.lastIndexOf('}') + 1)));
    });

    test('today, or the latest pick before it', () {
      expect(historyFor(DateTime(2026, 12, 16))!.key, '12-16');
      final h = historyFor(DateTime(2026, 12, 22))!;
      expect((h.key, h.today), ('12-21', false));
      expect(dayLabel('07-04'), 'July 4');
      expect(yearLabel(-753), '753 BC');
    });
  });

  group('qr', () {
    // Rows (as hex) of a code that a real scanner (macOS CIDetector) read back as this URL; the same as test/qr.test.js.
    const dDay = ['1fc8337f', '105b0d41', '174e575d', '175a0a5d', '1745e75d', '1054f841', '1fd5557f', '1a300', '1f7d5eaa', 'eb81ef1',
      '8cb39e0', 'd9e603a', 'bea282c', '198dd3f1', '544e9cc', '158db062', '1ed6a0c', '1d883fd5', '134734c4', '15ae7122', '12e609f7',
      '11cd1f', '1fd8ef5c', '1049b311', '175569f6', '17503e0f', '175f367e', '105a51ba', '1fd20eb4'];

    test('matches a scanner-verified code', () {
      final m = qrMatrix('https://en.wikipedia.org/wiki/D-Day');
      expect([for (final r in m) BigInt.parse(r.map((d) => d ? '1' : '0').join(), radix: 2).toRadixString(16)], dDay);
    });

    test('picks the smallest version that fits, refuses text over its limit, and fits every history link', () {
      expect(qrMatrix('hi').length, 21);
      expect(qrMatrix('x' * 106).length, 37);
      expect(() => qrMatrix('x' * 107), throwsArgumentError);
      for (final List day in history.values) {
        for (final e in day) {
          expect(qrMatrix(e['url']).length, lessThanOrEqualTo(37));
        }
      }
    });
  });

  group('google', () {
    test('parseFolderId accepts links and bare ids', () {
      expect(parseFolderId('https://drive.google.com/drive/folders/1AbC_def-GHIjkl?usp=sharing'), '1AbC_def-GHIjkl');
      expect(parseFolderId('https://drive.google.com/drive/u/1/folders/1AbC_def-GHIjkl'), '1AbC_def-GHIjkl');
      expect(parseFolderId('https://drive.google.com/open?id=1AbC_def-GHIjkl'), '1AbC_def-GHIjkl');
      expect(parseFolderId('  1AbC_def-GHIjkl  '), '1AbC_def-GHIjkl');
      expect(parseFolderId("x' or '1'='1"), isNull);
      expect(parseFolderId(''), isNull);
    });

    test('authUrl asks for offline access with all scopes and the state', () {
      final g = Google(store: Store('/nonexistent'), clientId: 'cid', clientSecret: '', redirectUri: 'http://localhost:8080/auth/google/callback', net: Net());
      final u = Uri.parse(g.authUrl('xyz'));
      expect(u.queryParameters['access_type'], 'offline');
      expect(u.queryParameters['prompt'], 'consent');
      expect(u.queryParameters['state'], 'xyz');
      expect(u.queryParameters['scope']!.split(' '), scopes);
    });

    test('calendar keys survive ids that contain separators', () {
      final key = calendarKey('mom@gmail.com', 'family123#group@group.calendar.google.com');
      expect(splitCalendarKey(key), ('mom@gmail.com', 'family123#group@group.calendar.google.com'));
      expect(() => splitCalendarKey('nope'), throwsA(isA<HttpError>()));
    });

    test('fromGoogle flattens timed and all-day events', () {
      final cal = Calendar(key: 'k', account: 'a', name: 'Mom', color: '#ff0000', enabled: true, canEdit: true);
      final timed = CalEvent.fromGoogle({
        'id': '1', 'summary': 'Lunch', 'recurringEventId': 'r',
        'start': {'dateTime': '2026-12-19T12:00:00-05:00'}, 'end': {'dateTime': '2026-12-19T13:00:00-05:00'},
        'attendees': [{'email': 'a@x.com', 'displayName': 'Ann'}, {'email': 'room@x.com', 'resource': true}],
      }, cal);
      expect([timed.allDay, timed.recurring, timed.seriesId, timed.attendees, timed.start.isUtc], [false, true, 'r', ['Ann'], false]);
      expect(timed.start.isAtSameMomentAs(DateTime.utc(2026, 12, 19, 17)), isTrue);
      final allDay = CalEvent.fromGoogle({'id': '2', 'start': {'date': '2026-12-25'}, 'end': {'date': '2026-12-26'}}, cal);
      expect([allDay.allDay, allDay.title, allDay.start], [true, '(No title)', DateTime(2026, 12, 25)]);
    });

    test('eventFields: edits switch between timed and all-day, untouched notes stay out', () {
      final timed = eventFields(title: ' Lunch ', start: '2026-12-19T12:00:00-05:00', end: '2026-12-19T13:00:00-05:00', allDay: false, timeZone: 'America/New_York');
      expect(timed, {'summary': 'Lunch', 'start': {'dateTime': '2026-12-19T12:00:00-05:00', 'timeZone': 'America/New_York'}, 'end': {'dateTime': '2026-12-19T13:00:00-05:00', 'timeZone': 'America/New_York'}});
      final patch = eventFields(title: 'Trip', start: '2026-12-19', end: '2026-12-21', allDay: true, patch: true, description: '');
      expect(patch['start'], {'date': '2026-12-19', 'dateTime': null});
      expect(patch['location'], ''); // an emptied location is cleared on Google too
      expect(patch['description'], '');
      expect(() => eventFields(title: ' ', start: 'a', end: 'b', allDay: true), throwsA(isA<HttpError>()));
      expect(() => eventFields(title: 'x', start: '2026-12-20', end: '2026-12-19', allDay: true), throwsA(isA<HttpError>()));
    });
  });

  test('weather hours start at the current hour', () {
    final w = Weather({
      'current': {'time': '2026-12-20T14:15'},
      'hourly': {'time': ['2026-12-20T12:00', '2026-12-20T13:00', '2026-12-20T14:00', '2026-12-20T15:00']},
    });
    expect(w.hourIndex, 2);
  });

  // The drawn outline's bounds (Path.getBounds also counts curve control points, which lie off the line).
  Rect drawn(Path p) {
    Rect? r;
    for (final m in p.computeMetrics()) {
      for (var d = 0.0; d <= m.length; d += .05) {
        final o = m.getTangentForOffset(d)!.position;
        r = r == null ? Rect.fromPoints(o, o) : r.expandToInclude(Rect.fromPoints(o, o));
      }
    }
    return r!;
  }

  test('every icon parses and fits the 24px box', () {
    final box = const Rect.fromLTRB(0, 0, 24, 24).inflate(.1);
    for (final name in icons.keys) {
      final b = drawn(iconPath(name));
      expect(box.contains(b.topLeft) && box.contains(b.bottomRight), isTrue, reason: '$name $b');
    }
    // Arcs, relative curves and smooth curves land where the SVG spec says.
    expect(drawn(svgPath('M2 12a10 10 0 0 0 20 0')).bottom, closeTo(22, .05)); // sweep 0 from the left goes down
    expect(drawn(svgPath('M0 0c1 1 2 1 3 0z')).right, closeTo(3, .05));
    expect(drawn(svgPath('M0 0c0 4 4 4 4 0s4-4 4 0')).top, closeTo(-3, .05)); // S mirrors the last control point
  });
}
