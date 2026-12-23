// Google OAuth + Calendar + Drive over plain REST (no SDK), ported from the web version's server/google.js.
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'model.dart';
import 'net.dart';
import 'store.dart';

const _authUrl = 'https://accounts.google.com/o/oauth2/v2/auth';
const _tokenUrl = 'https://oauth2.googleapis.com/token';
const _cal = 'https://www.googleapis.com/calendar/v3';
const _drive = 'https://www.googleapis.com/drive/v3';

const scopes = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/drive.readonly',
];

String calendarKey(String account, String id) => '$account::$id';
(String, String) splitCalendarKey(String key) {
  final i = key.indexOf('::');
  if (i < 0) throw HttpError(400, 'Bad calendar key');
  return (key.substring(0, i), key.substring(i + 2));
}

// Accepts a bare folder id or any Drive folder URL.
String? parseFolderId(String input) {
  final s = input.trim();
  final m = RegExp(r'/folders/([\w-]+)').firstMatch(s) ?? RegExp(r'[?&]id=([\w-]+)').firstMatch(s) ?? RegExp(r'^([\w-]{10,})$').firstMatch(s);
  return m?[1];
}

class Photo {
  Photo(this.id, this.name);
  final String id, name;
}

class Google {
  Google({required this.store, required this.clientId, required this.clientSecret, required this.redirectUri, required this.net});
  final Store store;
  final String clientId, clientSecret, redirectUri;
  final Net net;
  final _photoOwner = <String, String>{};

  bool get configured => clientId.isNotEmpty && clientSecret.isNotEmpty;
  String get cacheDir => '${store.dir}/photo-cache';

  Future<List<Map>> accounts() async => (await store.read('accounts', []) as List).cast<Map>();

  Future<Map> _token(Map<String, String> params) async {
    final res = await net.send('POST', Uri.parse(_tokenUrl),
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: Uri(queryParameters: {'client_id': clientId, 'client_secret': clientSecret, ...params}).query);
    final body = res.json as Map;
    // invalid_grant: the sign-in was revoked or expired, so only reconnecting helps (not a network problem)
    if (!res.ok) throw HttpError(body['error'] == 'invalid_grant' ? 401 : 502, 'Google token error: ${body['error_description'] ?? body['error']}');
    return body;
  }

  Future<String> connect(String code) async {
    final t = await _token({'code': code, 'grant_type': 'authorization_code', 'redirect_uri': redirectUri});
    final payload = (t['id_token'] as String).split('.')[1];
    final email = jsonDecode(utf8.decode(base64Url.decode(base64Url.normalize(payload))))['email'] as String;
    final list = (await accounts()).where((a) => a['email'] != email).toList()
      ..add({'email': email, 'refresh_token': t['refresh_token'], 'access_token': t['access_token'], 'expiry': DateTime.now().millisecondsSinceEpoch + (t['expires_in'] as int) * 1000});
    await store.write('accounts', list);
    return email;
  }

  Future<void> disconnect(String email) async => store.write('accounts', (await accounts()).where((a) => a['email'] != email).toList());

  Future<String> _accessToken(String email, bool force) async {
    final list = await accounts();
    final acct = list.firstWhere((a) => a['email'] == email, orElse: () => throw HttpError(404, 'Account $email is not connected'));
    final now = DateTime.now().millisecondsSinceEpoch;
    if (!force && acct['access_token'] != null && (acct['expiry'] as num) > now + 60000) return acct['access_token'];
    Map t;
    try {
      t = await _token({'refresh_token': acct['refresh_token'], 'grant_type': 'refresh_token'});
    } on HttpError catch (e) {
      throw e.status == 401 ? HttpError(401, 'Google sign-in for $email has expired') : e;
    }
    acct['access_token'] = t['access_token'];
    acct['expiry'] = now + (t['expires_in'] as int) * 1000;
    await store.write('accounts', list);
    return t['access_token'];
  }

  // Calls a Google API as `email`, retrying once with a fresh token on 401.
  Future<Resp> raw(String email, String url, {String method = 'GET', Object? body}) async {
    late Resp res;
    for (final force in [false, true]) {
      final token = await _accessToken(email, force);
      res = await net.send(method, Uri.parse(url), headers: {'Authorization': 'Bearer $token'}, body: body);
      if (res.status != 401) break;
    }
    return res;
  }

  Future<dynamic> api(String email, String url, {String method = 'GET', Object? body}) async {
    final timer = Stopwatch()..start();
    final res = await raw(email, url, method: method, body: body);
    final data = res.status == 204 || res.bytes.isEmpty ? {} : res.json;
    final msg = data is Map && data['error'] is Map && data['error']['message'] is String ? data['error']['message'] as String : 'Google API ${res.status}';
    if (method != 'GET' || !res.ok) logLine('Google $method ${Uri.parse(url).path} -> ${res.status} in ${timer.elapsedMilliseconds} ms${res.ok ? '' : ': $msg'}');
    if (!res.ok) throw HttpError(res.status >= 500 ? 502 : res.status, msg);
    return res.status == 204 ? null : data;
  }

  Future<List<Calendar>> listCalendars(Settings settings) async {
    final out = <Calendar>[];
    for (final a in await accounts()) {
      final email = a['email'] as String;
      final body = await api(email, '$_cal/users/me/calendarList?maxResults=250');
      for (final c in (body['items'] as List? ?? const [])) {
        final key = calendarKey(email, c['id']);
        final pref = settings.calendarPref(key);
        out.add(Calendar(
          key: key,
          account: email,
          name: c['summaryOverride'] ?? c['summary'] ?? '',
          color: pref['color'] ?? c['backgroundColor'] ?? '#4f8cff',
          enabled: pref['enabled'] ?? c['selected'] == true,
          primary: c['primary'] == true,
          canEdit: const ['owner', 'writer'].contains(c['accessRole']),
        ));
      }
    }
    return out;
  }

  Future<List<CalEvent>> listEvents(List<Calendar> calendars, DateTime start, DateTime end) async {
    final perCal = await Future.wait(calendars.map((cal) async {
      final (email, id) = splitCalendarKey(cal.key);
      final items = <CalEvent>[];
      String? pageToken;
      do {
        final q = {'timeMin': start.toUtc().toIso8601String(), 'timeMax': end.toUtc().toIso8601String(), 'singleEvents': 'true', 'orderBy': 'startTime', 'maxResults': '2500', 'pageToken': ?pageToken};
        final body = await api(email, '$_cal/calendars/${Uri.encodeComponent(id)}/events?${Uri(queryParameters: q).query}');
        for (final e in (body['items'] as List? ?? const [])) {
          if (e['status'] != 'cancelled') items.add(CalEvent.fromGoogle(e, cal));
        }
        pageToken = body['nextPageToken'];
      } while (pageToken != null);
      return items;
    }));
    return perCal.expand((l) => l).toList()..sort((a, b) => a.start.compareTo(b.start));
  }

  // Creates the event, or patches it when eventId is given.
  // shortcut: an edit can't move an event to another calendar (Google needs events.move); delete and re-add instead.
  Future<dynamic> saveEvent(String key, Map fields, [String? eventId]) {
    final (email, id) = splitCalendarKey(key);
    final url = '$_cal/calendars/${Uri.encodeComponent(id)}/events${eventId != null ? '/${Uri.encodeComponent(eventId)}' : ''}';
    return api(email, url, method: eventId != null ? 'PATCH' : 'POST', body: fields);
  }

  Future<void> deleteEvent(String key, String eventId) async {
    final (email, id) = splitCalendarKey(key);
    try {
      await api(email, '$_cal/calendars/${Uri.encodeComponent(id)}/events/${Uri.encodeComponent(eventId)}', method: 'DELETE');
    } on HttpError catch (e) {
      if (e.status != 410) rethrow; // 410: already deleted (a second tap, or deleted on a phone meanwhile), which is what was wanted
    }
  }

  // Lists images in a Drive folder using the first connected account that can read it.
  Future<List<Photo>> listPhotos(String folderInput) async {
    final folderId = parseFolderId(folderInput);
    if (folderId == null) return [];
    Object? lastErr;
    for (final a in await accounts()) {
      final email = a['email'] as String;
      try {
        final files = <Map>[];
        String? pageToken;
        do {
          final q = {
            'q': "'$folderId' in parents and mimeType contains 'image/' and trashed = false",
            'fields': 'nextPageToken, files(id, name)',
            'orderBy': 'createdTime desc',
            'pageSize': '1000',
            'supportsAllDrives': 'true',
            'includeItemsFromAllDrives': 'true',
            'pageToken': ?pageToken,
          };
          final body = await api(email, '$_drive/files?${Uri(queryParameters: q).query}');
          files.addAll((body['files'] as List).cast<Map>());
          pageToken = body['nextPageToken'];
        } while (pageToken != null);
        _photoOwner
          ..clear()
          ..addEntries(files.map((f) => MapEntry(f['id'] as String, email)));
        _pruneCache(files.map((f) => '${f['id']}.jpg').toSet());
        return [for (final f in files) Photo(f['id'], f['name'] ?? '')];
      } catch (e) {
        lastErr = e;
      }
    }
    if (lastErr != null) throw lastErr;
    return [];
  }

  void _pruneCache(Set<String> keep) {
    final dir = Directory(cacheDir);
    if (!dir.existsSync()) return;
    for (final f in dir.listSync().whereType<File>()) {
      if (!keep.contains(f.uri.pathSegments.last)) f.deleteSync();
    }
  }

  // A screen-sized JPEG on disk, so slideshows survive outages and don't re-download.
  Future<File> photo(String fileId) async {
    if (!RegExp(r'^[\w-]+$').hasMatch(fileId)) throw HttpError(400, 'Bad photo id');
    final file = File('$cacheDir/$fileId.jpg');
    if (await file.exists()) return file;
    final email = _photoOwner[fileId] ?? (throw HttpError(404, 'Unknown photo'));
    // Drive's thumbnail service returns a resized JPEG (and converts iPhone HEIC).
    final meta = await api(email, '$_drive/files/$fileId?fields=thumbnailLink&supportsAllDrives=true');
    final thumb = meta['thumbnailLink'] as String?;
    Resp? res = thumb == null ? null : await raw(email, thumb.replaceFirst(RegExp(r'=s\d+$'), '=s1920'));
    if (res == null || !res.ok) res = await raw(email, '$_drive/files/$fileId?alt=media&supportsAllDrives=true');
    if (!res.ok) throw HttpError(502, 'Drive photo ${res.status}');
    await Directory(cacheDir).create(recursive: true);
    final tmp = File('${file.path}.tmp');
    await tmp.writeAsBytes(res.bytes);
    return tmp.rename(file.path);
  }

  /* ---------- Connecting an account ---------- */

  String authUrl(String state) => '$_authUrl?${Uri(queryParameters: {
        'client_id': clientId,
        'redirect_uri': redirectUri,
        'response_type': 'code',
        'scope': scopes.join(' '),
        'access_type': 'offline',
        'prompt': 'consent', // always returns a refresh token
        'include_granted_scopes': 'true',
        'state': state,
      }).query}';

  // Listens on localhost (the redirect URI's port) for up to 10 minutes. Open /connect in a browser on this machine,
  // or on a laptop through an SSH tunnel to the Pi. Completes with the connected email.
  Future<String> listenForConnect() async {
    final port = Uri.parse(redirectUri).port;
    final server = await HttpServer.bind(InternetAddress.loopbackIPv4, port);
    final rnd = Random.secure();
    final state = List.generate(16, (_) => rnd.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
    void page(HttpRequest req, String msg) => req.response
      ..headers.contentType = ContentType.html
      ..write('<!doctype html><meta name="viewport" content="width=device-width"><body style="font:18px system-ui;padding:40px">$msg</body>')
      ..close();
    try {
      await for (final req in server.timeout(const Duration(minutes: 10), onTimeout: (s) => s.close())) {
        final q = req.uri.queryParameters;
        if (req.uri.path == '/connect') {
          req.response.redirect(Uri.parse(authUrl(state)));
        } else if (req.uri.path == Uri.parse(redirectUri).path) {
          if (q['state'] != state) {
            page(req, 'That sign-in link is out of date. Start again from the calendar’s Settings.');
          } else if (q['error'] != null) {
            page(req, 'Google sign-in was cancelled (${const HtmlEscape().convert(q['error']!)}).');
            throw HttpError(400, 'Google sign-in failed: ${q['error']}');
          } else {
            final email = await connect(q['code'] ?? '');
            page(req, 'Connected <b>${const HtmlEscape().convert(email)}</b>. You can close this tab.');
            return email;
          }
        } else {
          req.response
            ..statusCode = 404
            ..close();
        }
      }
      throw HttpError(408, 'Nobody signed in within 10 minutes');
    } finally {
      await server.close(force: true);
    }
  }
}

// Form input -> Google event fields. A patch clears the other kind of start/end (all-day <-> timed)
// and an emptied location; fields the form doesn't show (guests, reminders) are left alone.
Map<String, dynamic> eventFields({required String title, required String start, required String end, required bool allDay, String location = '', String? description, String? timeZone, bool patch = false}) {
  if (title.trim().isEmpty) throw HttpError(400, 'Please add a title.');
  if (end.compareTo(start) < 0) throw HttpError(400, 'End must be after start');
  Map when(String v) => allDay ? {'date': v, if (patch) 'dateTime': null} : {'dateTime': v, 'timeZone': ?timeZone, if (patch) 'date': null};
  return {
    'summary': title.trim(),
    if (location.isNotEmpty || patch) 'location': location,
    'start': when(start),
    'end': when(end),
    'description': ?description, // absent: an edit leaves Google's notes alone
  };
}

// The IANA zone name (Google wants it for timed events). /etc/localtime links into zoneinfo on Linux and macOS.
String? localTimeZone() {
  try {
    final target = Link('/etc/localtime').targetSync();
    final i = target.indexOf('zoneinfo/');
    return i < 0 ? null : target.substring(i + 9);
  } on FileSystemException {
    return null;
  }
}

// Address type-ahead (Places API (New) Autocomplete), biased toward the weather location. Without a key: nothing.
// shortcut: no session tokens, so each lookup counts against Google's 10,000 free a month; add them if a family ever gets close.
Future<List<({String text, String main, String secondary})>> placeSuggestions(Net net, String key, String input, double lat, double lon) async {
  input = input.trim();
  if (key.isEmpty || input.length < 3) return [];
  final res = await net.send('POST', Uri.parse('https://places.googleapis.com/v1/places:autocomplete'),
      headers: {'X-Goog-Api-Key': key},
      body: {'input': input, 'locationBias': {'circle': {'center': {'latitude': lat, 'longitude': lon}, 'radius': 50000}}});
  if (!res.ok) throw HttpError(502, 'Address lookup failed (${res.status})');
  final list = ((res.json as Map)['suggestions'] as List? ?? const []).map((s) => s['placePrediction']).where((p) => p?['text']?['text'] != null).take(5);
  return [
    for (final p in list)
      (text: p['text']['text'] as String, main: (p['structuredFormat']?['mainText']?['text'] ?? p['text']['text']) as String, secondary: (p['structuredFormat']?['secondaryText']?['text'] ?? '') as String),
  ];
}
