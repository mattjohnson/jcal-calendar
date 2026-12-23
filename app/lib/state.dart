// App state and timers (the web version's app.js). Widgets listen to the narrowest notifier they need:
// the clock to `minute`, the photo widget to `photo`, and the calendar to this object (data/settings/navigation).
import 'dart:async';
import 'dart:io';
import 'dart:math';

import 'package:flutter/foundation.dart';

import 'core/dates.dart';
import 'core/demo.dart';
import 'core/google.dart';
import 'core/model.dart';
import 'core/net.dart';
import 'core/season.dart';
import 'core/store.dart';
import 'core/weather.dart';

const _min = Duration(minutes: 1);

class AppState extends ChangeNotifier {
  AppState({required this.home, Net? net}) : net = net ?? Net() {
    final env = readEnv('$home/.env');
    store = Store('$home/data');
    final port = int.tryParse(env['PORT'] ?? '') ?? 8080;
    final publicUrl = env['PUBLIC_URL'] ?? 'http://localhost:$port';
    google = Google(store: store, clientId: env['GOOGLE_CLIENT_ID'] ?? '', clientSecret: env['GOOGLE_CLIENT_SECRET'] ?? '', redirectUri: '$publicUrl/auth/google/callback', net: this.net);
    placesKey = env['GOOGLE_MAPS_API_KEY'] ?? '';
  }

  final String home;
  final Net net;
  late final Store store;
  late final Google google;
  late final String placesKey;

  late Settings settings;
  List<String> accounts = [];
  List<Calendar> calendars = [];
  List<CalEvent> events = [];
  bool stale = false;
  String signedOut = '';
  DateTime? syncedAt;
  String view = 'week';
  DateTime anchor = DateTime.now();
  List<Photo>? photos;
  int photoIdx = 0;
  SeasonTheme theme = themeFor(DateTime.now());
  List<BgImage> bgImages = [];
  int bgIdx = 0;

  // Narrow notifiers: each repaints only what shows it.
  final minute = ValueNotifier(DateTime.now());
  final weather = ValueNotifier<Weather?>(null);
  final photo = ValueNotifier<File?>(null); // the photo widget
  final background = ValueNotifier<(File?, String)>((null, '')); // full-screen background + credit
  final night = ValueNotifier(false);
  final frame = ValueNotifier(false); // photo-frame mode is showing
  final toast = ValueNotifier<(String, int)?>(null);
  int _toastSeq = 0;

  DateTime lastTouch = DateTime.now();
  DateTime wakeUntil = DateTime(0), peekUntil = DateTime(0);
  bool screensaver = false;
  final _timers = <Timer>[];
  Timer? _photoTimer, _saveTimer;
  final _eventCache = <String, List<CalEvent>>{}; // last good result per range, shown when Google is unreachable
  int _eventsReq = 0;
  DateTime? _settingsMtime;

  bool get demo => accounts.isEmpty;

  // Events of calendars that are switched on (filtered here too, so a toggle shows instantly).
  List<CalEvent> get visible {
    final on = {for (final c in calendars) if (c.enabled) c.key};
    return events.where((e) => on.contains(e.calendarKey)).toList()..sort((a, b) => a.start.compareTo(b.start));
  }

  void say(String msg) {
    logLine('Shown: $msg');
    toast.value = (msg, ++_toastSeq);
  }

  // Local files only, so the first frame never waits on the network; reloadAll() and loadWeather() then fill in.
  Future<void> init() async {
    settings = Settings(addNewWidgets(mergeSettings(defaultSettings, await store.read('settings', {}))));
    _settingsMtime = await store.modified('settings');
    view = settings.view;
    _applyMode();
    await _loadAccounts();
    _startTimers();
  }

  void _every(Duration d, void Function() f) => _timers.add(Timer.periodic(d, (_) => f()));

  void _startTimers() {
    _every(const Duration(seconds: 1), _tick);
    _scheduleMinute();
    _every(const Duration(minutes: 5), loadEvents);
    _every(const Duration(minutes: 30), loadCalendars);
    // An account connected from another computer, or settings.json edited over SSH, shows up within a minute.
    _every(_min, _checkFiles);
    _every(const Duration(minutes: 15), loadPhotos);
    _every(const Duration(minutes: 30), loadWeather);
    _every(const Duration(hours: 6), loadBackgrounds);
    _every(const Duration(minutes: 10), () {
      bgIdx++;
      _pickBackground();
    });
    _schedulePhotos();
  }

  void _scheduleMinute() {
    final now = DateTime.now();
    _timers.add(Timer(Duration(seconds: 60 - now.second, milliseconds: -now.millisecond + 20), () {
      _onMinute();
      _scheduleMinute();
    }));
  }

  void _onMinute() {
    final now = DateTime.now();
    minute.value = now;
    // Daily refresh at 3:30 (the web version reloaded the page here).
    if (now.hour == 3 && now.minute == 30) reloadAll();
    // 10 minutes after the last touch, go back to the default view of today; this also rolls the week over at midnight.
    if (now.difference(lastTouch) > const Duration(minutes: 10) && (view != settings.view || !sameDay(anchor, now))) {
      view = settings.view;
      anchor = now;
      loadEvents();
    }
    notifyListeners();
  }

  void _tick() {
    final now = DateTime.now(), d = settings.display;
    night.value = isNight(now, d['nightStart'], d['nightEnd']) && now.isAfter(wakeUntil) && settings.nightDim > 0;
    final idle = settings.screensaverMinutes > 0 && now.difference(lastTouch) > Duration(minutes: settings.screensaverMinutes);
    if (idle && !screensaver) {
      screensaver = true; // a touch ends it
      _applyMode();
    }
    if (peekUntil.year > 1 && now.isAfter(peekUntil)) {
      peekUntil = DateTime(0);
      _applyMode();
    }
  }

  void _applyMode() {
    final f = (settings.preset == 'photo-frame' || screensaver) && DateTime.now().isAfter(peekUntil);
    if (f != frame.value) {
      frame.value = f;
      _pickBackground();
    }
  }

  // Any touch: wakes night mode, exits the photo frame (and peeks the calendar for 2 minutes in photo-frame mode).
  // Returns true when the touch was used up waking the screen.
  bool touch() {
    final now = DateTime.now();
    lastTouch = now;
    final swallow = night.value || frame.value;
    if (night.value) {
      wakeUntil = now.add(const Duration(minutes: 2));
      night.value = false;
    }
    if (frame.value || now.isBefore(peekUntil)) { // waking the frame, or still peeking: any touch keeps the calendar up
      screensaver = false;
      peekUntil = now.add(const Duration(minutes: 2));
      _applyMode();
    }
    return swallow;
  }

  // Tapping the photo widget starts the slideshow.
  void startSlideshow() {
    screensaver = true;
    peekUntil = DateTime(0);
    _applyMode();
  }

  /* ---------------- data ---------------- */

  (DateTime, DateTime) range() {
    final today = startOfDay(DateTime.now()), ws = settings.weekStartsOn;
    DateTime start, end;
    if (view == 'month') {
      start = monthGrid(anchor, ws)[0];
      end = addDays(start, 42);
    } else if (view == 'agenda') {
      start = startOfDay(anchor);
      end = addDays(start, 14);
    } else {
      start = startOfWeek(anchor, ws);
      end = addDays(start, 7);
    }
    final soon = addDays(today, 2); // Up next always needs today and tomorrow
    return (start.isBefore(today) ? start : today, end.isAfter(soon) ? end : soon);
  }

  Future<void> _loadAccounts() async {
    accounts = [for (final a in await google.accounts()) a['email'] as String];
  }

  Future<void> _checkFiles() async {
    final before = accounts.join();
    await _loadAccounts();
    if (accounts.join() != before) await reloadAll();
    final m = await store.modified('settings');
    if (m != null && m != _settingsMtime && _saveTimer == null) {
      _settingsMtime = m;
      settings = Settings(addNewWidgets(mergeSettings(defaultSettings, await store.read('settings', {}))));
      _applyMode();
      await Future.wait([loadCalendars().then((_) => loadEvents()), loadPhotos(), loadWeather()]);
    }
  }

  Future<void> reloadAll() async {
    await _loadAccounts();
    await loadCalendars();
    await Future.wait([loadEvents(), loadPhotos(), loadBackgrounds()]);
  }

  Future<void> loadCalendars() async {
    if (demo) {
      calendars = [
        for (final c in demoCalendars)
          Calendar(key: c.key, account: c.account, name: c.name, color: settings.calendarPref(c.key)['color'] ?? c.color, enabled: settings.calendarPref(c.key)['enabled'] ?? true, canEdit: true),
      ];
    } else {
      try {
        calendars = await google.listCalendars(settings);
      } catch (_) {} // keep the last list
    }
    notifyListeners();
  }

  Future<void> loadEvents() async {
    if (demo) {
      events = demoEvents(DateTime.now(), demoCalendars);
      stale = false;
      signedOut = '';
      syncedAt = DateTime.now();
      return notifyListeners();
    }
    final (start, end) = range();
    final key = '$start|$end', req = ++_eventsReq;
    try {
      final list = await google.listEvents(calendars.where((c) => c.enabled).toList(), start, end);
      if (req != _eventsReq) return; // a newer navigation won
      events = list;
      stale = false;
      signedOut = '';
      syncedAt = DateTime.now();
      _eventCache[key] = list;
      if (_eventCache.length > 20) _eventCache.remove(_eventCache.keys.first);
    } catch (e) {
      logLine('Events: Google failed${_eventCache.containsKey(key) ? ', showing saved copy' : ''}: $e');
      if (req != _eventsReq) return;
      stale = true;
      signedOut = e is HttpError && e.status == 401 ? e.message : '';
      if (_eventCache[key] case final cached?) events = cached;
    }
    notifyListeners();
  }

  Future<void> loadPhotos() async {
    final folder = settings.photos['folder'] as String;
    if (folder.isEmpty || demo) {
      photos = [];
    } else {
      try {
        photos = (await google.listPhotos(folder))..shuffle(Random());
      } catch (e) {
        photos = [];
        say('Photos: $e');
      }
    }
    photoIdx = 0;
    await _showPhoto();
  }

  Future<void> loadBackgrounds() async {
    theme = themeFor(DateTime.now());
    try {
      final imgs = await seasonalImages(net, theme);
      if (imgs.isNotEmpty) bgImages = imgs..shuffle(Random());
    } catch (e) {
      logLine('Backgrounds: $e');
    }
    notifyListeners();
    _pickBackground();
  }

  Future<void> loadWeather() async {
    final w = settings.weather;
    try {
      weather.value = await fetchWeather(net, lat: w['lat'], lon: w['lon'], units: w['units']);
    } catch (_) {}
  }

  /* ---------------- photos & backgrounds ---------------- */

  void _schedulePhotos() {
    _photoTimer?.cancel();
    _photoTimer = Timer(Duration(seconds: settings.photoInterval), () {
      _nextPhoto();
      _schedulePhotos();
    });
  }

  Future<void> _nextPhoto() async {
    final p = photos ?? const [];
    if (p.isNotEmpty) photoIdx = (photoIdx + 1) % p.length;
    await _showPhoto();
  }

  Future<void> _showPhoto() async {
    final p = photos ?? const [];
    try {
      // Fetch the next one too, so the crossfade never waits on the network.
      if (p.length > 1) unawaited(google.photo(p[(photoIdx + 1) % p.length].id).then((_) {}, onError: (_) {}));
      photo.value = p.isEmpty ? null : await google.photo(p[photoIdx].id);
    } catch (_) {}
    if (frame.value || settings.background == 'photos') _pickBackground();
  }

  Future<void> _pickBackground() async {
    final p = photos ?? const [];
    final framing = frame.value;
    try {
      if ((settings.background == 'photos' || framing) && p.isNotEmpty) {
        background.value = (await google.photo(p[(photoIdx + (framing ? 0 : 1)) % p.length].id), '');
      } else if (settings.background == 'custom' && (settings.appearance['customUrl'] as String).isNotEmpty) {
        background.value = (await cachedDownload(net, '${store.dir}/bg-cache', settings.appearance['customUrl']), '');
      } else if (settings.background == 'gradient' || bgImages.isEmpty) {
        background.value = (null, '');
      } else {
        final img = bgImages[bgIdx % bgImages.length];
        final file = await cachedDownload(net, '${store.dir}/bg-cache', img.url);
        background.value = (file, img.credit.isEmpty ? '' : 'Photo: ${img.credit}');
        pruneDir('${store.dir}/bg-cache', _recentBg(file.path).toSet());
      }
    } catch (_) {
      // offline and not cached yet: keep what's showing
    }
  }

  // This day in history: each pick's photo is downloaded once and kept (one file per pick, so at most about 180).
  final _historyPhotos = <String, Future<File>>{};
  Future<File> historyPhoto(String url) => _historyPhotos[url] ??= cachedDownload(net, '${store.dir}/history-cache', url).then((f) => f, onError: (Object e) {
        _historyPhotos.remove(url); // offline: the next minute's redraw tries again
        throw e;
      });

  // Keeps the last few seasonal downloads on disk so rotation works offline, without growing forever.
  final _bgHistory = <String>[];
  Iterable<String> _recentBg(String path) {
    _bgHistory
      ..remove(path)
      ..add(path);
    if (_bgHistory.length > 12) _bgHistory.removeAt(0);
    return _bgHistory;
  }

  /* ---------------- settings ---------------- */

  // Applies a change now; saves after a short pause (sliders), or right away when it needs a reload.
  Future<void> update(void Function(Settings s) mutate, {bool calendars = false, bool photos = false, bool weather = false}) async {
    mutate(settings);
    _applyMode();
    notifyListeners();
    _saveTimer?.cancel();
    if (!calendars && !photos && !weather) {
      // The background waits for the pause too: typing an image link would otherwise download every keystroke's URL.
      _saveTimer = Timer(const Duration(milliseconds: 600), () => _save().then((_) => _pickBackground()));
      if (_photoTimer != null) _schedulePhotos();
      return;
    }
    await _save();
    if (calendars) await loadCalendars().then((_) => loadEvents());
    if (photos) await loadPhotos();
    if (weather) await loadWeather();
  }

  Future<void> _save() async {
    _saveTimer = null;
    try {
      await store.write('settings', settings.json);
      _settingsMtime = await store.modified('settings');
    } catch (e) {
      say('Couldn’t save: $e');
    }
  }

  /* ---------------- navigation & events ---------------- */

  void navigate(int dir) {
    final a = anchor;
    anchor = dir == 0 ? DateTime.now() : view == 'month' ? DateTime(a.year, a.month + dir, 1) : addDays(a, dir * (view == 'agenda' ? 14 : 7));
    notifyListeners();
    loadEvents();
  }

  void setView(String v) {
    view = v;
    anchor = DateTime.now();
    notifyListeners();
    loadEvents();
  }

  // Default day for a new event: today, or the first visible day when looking at a future week/month (range() can't say: it always includes today).
  DateTime defaultAddDay() {
    final a = anchor;
    final first = view == 'month' ? DateTime(a.year, a.month) : view == 'agenda' ? startOfDay(a) : startOfWeek(a, settings.weekStartsOn);
    return first.isAfter(startOfDay(DateTime.now())) ? first : DateTime.now();
  }

  Future<void> saveEvent({String? id, required String calendarKey, required String title, required String start, required String end, required bool allDay, required String location, String? description, CalEvent? original}) async {
    final fields = eventFields(title: title, start: start, end: end, allDay: allDay, location: location, description: description, timeZone: localTimeZone(), patch: id != null);
    if (demo) {
      final cal = calendars.firstWhere((c) => c.key == calendarKey);
      final local = CalEvent(
          id: id ?? 'local${DateTime.now().millisecondsSinceEpoch}', calendarKey: calendarKey, calendarName: cal.name, color: hexColor(cal.color), title: title.trim(),
          start: parseEventDate(start), end: parseEventDate(end), allDay: allDay, location: location, description: description ?? original?.description ?? '',
          recurring: original?.recurring ?? false, attendees: original?.attendees ?? const [], canEdit: true);
      events = [...events.where((e) => e.id != local.id), local];
      notifyListeners();
      say('Saved (sample calendar — connect Google to save for real)');
      return;
    }
    logLine('${id == null ? 'Add' : 'Edit'} "${title.trim()}" ($calendarKey)');
    await google.saveEvent(calendarKey, fields, id);
    _eventCache.clear();
    say(id != null ? 'Event updated' : 'Event added');
    await loadEvents();
  }

  Future<bool> deleteEvent(CalEvent e, {bool all = false}) async {
    if (demo) {
      events = events.where((x) => all ? x.title != e.title : x != e).toList();
      notifyListeners();
      say('Deleted (sample event)');
      return true;
    }
    try {
      logLine('Delete "${e.title}" ${all ? 'and every repeat' : 'on ${e.start}'} (${e.calendarKey})');
      await google.deleteEvent(e.calendarKey, all ? e.seriesId ?? e.id : e.id);
      _eventCache.clear();
      say(all ? 'Deleted every repeat' : 'Event deleted');
      await loadEvents();
      return true;
    } catch (err) {
      say('$err');
      return false;
    }
  }

  Future<void> disconnect(String email) async {
    await google.disconnect(email);
    await reloadAll();
    say('Account disconnected');
  }

  // Waits for a sign-in through http://localhost:<port>/connect (opened in this computer's browser, or a laptop's over SSH).
  Future<void> connect() async {
    final port = Uri.parse(google.redirectUri).port;
    final waiting = google.listenForConnect();
    if (Platform.isMacOS) unawaited(Process.run('open', ['http://localhost:$port/connect']));
    try {
      final email = await waiting;
      await reloadAll();
      say('Connected $email');
    } catch (e) {
      say('$e');
    }
  }

  @override
  void dispose() {
    for (final t in _timers) {
      t.cancel();
    }
    _photoTimer?.cancel();
    _saveTimer?.cancel();
    super.dispose();
  }
}
