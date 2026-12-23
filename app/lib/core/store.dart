import 'dart:convert';
import 'dart:io';

// The app's home: .env and data/ live here, in the same format as the web version, so either can run on the same Pi.
String jcalHome() {
  const fromBuild = String.fromEnvironment('JCAL_HOME');
  return fromBuild.isNotEmpty ? fromBuild : Platform.environment['JCAL_HOME'] ?? '${Platform.environment['HOME']}/jcal';
}

// KEY=value lines; # comments and surrounding quotes allowed.
Map<String, String> readEnv(String path) {
  final out = <String, String>{};
  final f = File(path);
  if (!f.existsSync()) return out;
  for (final line in f.readAsLinesSync()) {
    final m = RegExp(r'''^\s*([A-Z0-9_]+)\s*=\s*["']?(.*?)["']?\s*$''').firstMatch(line);
    if (m != null && !line.trimLeft().startsWith('#')) out[m[1]!] = m[2]!;
  }
  return out;
}

// Tiny JSON-file store. Files are written atomically and readable only by the owner (they hold OAuth tokens).
class Store {
  Store(this.dir);
  final String dir;

  File _file(String name) => File('$dir/$name.json');

  Future<dynamic> read(String name, dynamic fallback) async {
    try {
      return jsonDecode(await _file(name).readAsString());
    } on PathNotFoundException {
      return jsonDecode(jsonEncode(fallback));
    }
  }

  Future<DateTime?> modified(String name) async {
    try {
      return await _file(name).lastModified();
    } on FileSystemException {
      return null;
    }
  }

  // Writes to one file run one after another: two at once shared the .tmp file, corrupting it or failing the rename.
  final _queues = <String, Future<void>>{};

  Future<void> write(String name, dynamic value) {
    final json = const JsonEncoder.withIndent('  ').convert(value);
    return _queues[name] = (_queues[name] ?? Future.value()).catchError((_) {}).then((_) async {
      await Directory(dir).create(recursive: true);
      final tmp = File('$dir/$name.json.tmp');
      await tmp.writeAsString(''); // owner-only before any token lands in it (dart:io has no chmod)
      await Process.run('chmod', ['600', tmp.path]);
      await tmp.writeAsString(json);
      await tmp.rename(_file(name).path);
    });
  }
}

const defaultSettings = {
  'appearance': {
    'background': 'seasonal', // seasonal | photos | gradient | custom
    'customUrl': '',
    'panelOpacity': 0.25,
    'blur': 14,
    'dim': 0.2,
    'bgZoom': true,
    'clock24': false,
    'fontScale': 1,
  },
  'layout': {
    'preset': 'widgets-left', // widgets-left | widgets-right | calendar-only | photo-frame
    'split': 0.3,
    'widgets': [
      {'id': 'clock', 'on': true},
      {'id': 'weather', 'on': true},
      {'id': 'photos', 'on': true},
      {'id': 'history', 'on': true},
      {'id': 'upnext', 'on': true},
    ],
  },
  'calendar': {
    'view': 'week', // week | month | agenda
    'weekStartsOn': -1, // -1 = rolling week starting today, 0 = Sunday, 1 = Monday
    'calendars': {}, // "<account>::<calendarId>": { enabled, color }
  },
  'photos': {'folder': '', 'interval': 20},
  'weather': {'name': 'Columbus, OH', 'lat': 39.9612, 'lon': -82.9988, 'units': 'fahrenheit'},
  'display': {
    'nightStart': '22:00',
    'nightEnd': '06:30',
    'nightDim': 0.75,
    'screensaverMinutes': 0, // 0 = off; otherwise switch to photo frame after N idle minutes
    'keyboard': true,
  },
};

bool _sameType(dynamic a, dynamic b) => (a is num && b is num) || (a is String && b is String) || (a is bool && b is bool) || (a is Map && b is Map) || (a is List && b is List);

// Stored values win, but keys added to the defaults later still show up. Wrong-typed values are dropped.
dynamic mergeSettings(dynamic defaults, dynamic stored) {
  if (defaults is! Map || stored is! Map) return stored ?? jsonDecode(jsonEncode(defaults));
  final out = Map<String, dynamic>.from(jsonDecode(jsonEncode(defaults)));
  stored.forEach((k, v) {
    if (defaults.containsKey(k) && !_sameType(v, defaults[k])) return;
    out[k] = defaults[k] is Map && v is Map ? mergeSettings(defaults[k], v) : v;
  });
  return out;
}

// A widget added in an update shows up at the end of a saved widget order (addNewWidgets in server/settings.js).
// Broken and repeated entries are dropped, as there.
Map<String, dynamic> addNewWidgets(Map<String, dynamic> s) {
  final have = <String>{};
  final list = [for (final w in s['layout']['widgets'] as List) if (w is Map && w['id'] is String && w['on'] is bool && have.add(w['id'])) w];
  s['layout']['widgets'] = <dynamic>[...list, for (final Map w in defaultSettings['layout']!['widgets'] as List) if (!have.contains(w['id'])) {...w}];
  return s;
}

// Typed view over the settings JSON (kept as a map so settings.json stays compatible with the web version).
class Settings {
  Settings(this.json);
  final Map<String, dynamic> json;

  dynamic get(String path) => path.split('.').fold<dynamic>(json, (o, k) => o[k]);
  void set(String path, dynamic value) {
    final keys = path.split('.');
    keys.sublist(0, keys.length - 1).fold<dynamic>(json, (o, k) => o[k])[keys.last] = value;
  }

  Map get appearance => json['appearance'];
  Map get layout => json['layout'];
  Map get calendar => json['calendar'];
  Map get display => json['display'];
  Map get weather => json['weather'];
  Map get photos => json['photos'];

  bool get clock24 => appearance['clock24'] == true;
  double get fontScale => (appearance['fontScale'] as num).toDouble();
  double get panelOpacity => (appearance['panelOpacity'] as num).toDouble();
  double get blur => (appearance['blur'] as num).toDouble();
  double get dim => (appearance['dim'] as num).toDouble();
  bool get bgZoom => appearance['bgZoom'] == true;
  String get background => appearance['background'];
  String get preset => layout['preset'];
  double get split => (layout['split'] as num).toDouble();
  List<Map> get widgets => (layout['widgets'] as List).cast<Map>();
  String get view => calendar['view'];
  int get weekStartsOn => (calendar['weekStartsOn'] as num).toInt();
  Map calendarPref(String key) => (calendar['calendars'] as Map)[key] ?? const {};
  int get photoInterval => (photos['interval'] as num).toInt();
  double get nightDim => (display['nightDim'] as num).toDouble();
  int get screensaverMinutes => (display['screensaverMinutes'] as num).toInt();
  bool get keyboard => display['keyboard'] == true;
}
