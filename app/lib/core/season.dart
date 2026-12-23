// Seasonal/holiday themes and their Wikimedia Commons background photos (free licenses, no API key).
import 'dart:io';

import 'net.dart';

// Anonymous Gregorian algorithm; returns (month 1-12, day).
(int, int) easter(int year) {
  final a = year % 19, b = year ~/ 100, c = year % 100;
  final d = b ~/ 4, e = b % 4, f = (b + 8) ~/ 25;
  final g = (b - f + 1) ~/ 3, h = (19 * a + b - d - g + 15) % 30;
  final i = c ~/ 4, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  final m = (a + 11 * h + 22 * l) ~/ 451;
  return ((h + l - 7 * m + 114) ~/ 31, (h + l - 7 * m + 114) % 31 + 1);
}

// US Thanksgiving: 4th Thursday of November.
int thanksgiving(int year) => 1 + (4 - DateTime(year, 11, 1).weekday % 7 + 7) % 7 + 21;

class SeasonTheme {
  const SeasonTheme(this.key, this.label, this.queries, this.gradient);
  final String key, label;
  final List<String> queries;
  final List<int> gradient; // three ARGB colors
}

const themes = {
  'christmas': SeasonTheme('christmas', 'Christmas', ['christmas market', 'snowy village', 'winter night lights', 'snowy forest', 'winter landscape'], [0xFF0F2A1F, 0xFF173D2C, 0xFF5A1A1A]),
  'newyear': SeasonTheme('newyear', 'New Year', ['fireworks', 'winter sunrise'], [0xFF0B1030, 0xFF2A1F5C, 0xFFA2783A]),
  'valentine': SeasonTheme('valentine', "Valentine's Day", ['roses', 'pink flowers'], [0xFF3B0D1F, 0xFF7A1F3D, 0xFFD46A8C]),
  'stpatrick': SeasonTheme('stpatrick', "St. Patrick's Day", ['ireland landscape', 'green hills'], [0xFF0D2B18, 0xFF1F5C34, 0xFF7FAE5A]),
  'easter': SeasonTheme('easter', 'Easter', ['spring blossom', 'tulips'], [0xFF2A2346, 0xFF6B5CA5, 0xFFF2C6D8]),
  'independence': SeasonTheme('independence', 'Independence Day', ['fireworks', 'summer lake'], [0xFF0C1A3D, 0xFF1F3A7A, 0xFFA52A2A]),
  'halloween': SeasonTheme('halloween', 'Halloween', ['pumpkins', 'autumn fog forest'], [0xFF1A0F05, 0xFF4A2508, 0xFFC2570C]),
  'thanksgiving': SeasonTheme('thanksgiving', 'Thanksgiving', ['autumn harvest', 'autumn leaves'], [0xFF2A1608, 0xFF6B3A12, 0xFFC98A3A]),
  'winter': SeasonTheme('winter', 'Winter', ['snowy forest', 'winter landscape', 'frozen lake'], [0xFF0E1A2B, 0xFF1F3550, 0xFF6F8FB0]),
  'spring': SeasonTheme('spring', 'Spring', ['spring meadow', 'cherry blossom', 'spring flowers'], [0xFF13261C, 0xFF2F5A3E, 0xFF9CC58A]),
  'summer': SeasonTheme('summer', 'Summer', ['beach', 'summer mountains lake', 'sunflowers'], [0xFF06263A, 0xFF0F5A7A, 0xFFE0A95A]),
  'autumn': SeasonTheme('autumn', 'Autumn', ['autumn forest', 'fall foliage', 'autumn mountains'], [0xFF241008, 0xFF6B2E12, 0xFFD0843A]),
};

// Northern-hemisphere seasons.
const _seasons = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];

SeasonTheme themeFor(DateTime date) {
  final y = date.year, m = date.month, d = date.day, md = m * 100 + d;
  final (em, ed) = easter(y);
  final daysToEaster = DateTime.utc(y, em, ed).difference(DateTime.utc(y, m, d)).inDays;
  final tg = thanksgiving(y);
  final String key;
  if (md >= 1201 && md <= 1226) {
    key = 'christmas';
  } else if (md >= 1230 || md <= 102) {
    key = 'newyear';
  } else if (md >= 207 && md <= 214) {
    key = 'valentine';
  } else if (md >= 314 && md <= 317) {
    key = 'stpatrick';
  } else if (daysToEaster >= 0 && daysToEaster <= 7) {
    key = 'easter';
  } else if (md >= 701 && md <= 704) {
    key = 'independence';
  } else if (md >= 1020 && md <= 1031) {
    key = 'halloween';
  } else if (m == 11 && d >= tg - 6 && d <= tg + 1) {
    key = 'thanksgiving';
  } else {
    key = _seasons[m - 1];
  }
  return themes[key]!;
}

class BgImage {
  BgImage(this.url, this.credit);
  final String url, credit;
}

String _stripHtml(String s) => s.replaceAll(RegExp(r'<[^>]*>'), '').replaceAll(RegExp(r'\s+'), ' ').trim();

Future<List<BgImage>> searchCommons(Net net, String query) async {
  final q = {
    'action': 'query', 'format': 'json', 'generator': 'search', 'gsrnamespace': '6', 'gsrlimit': '30',
    'gsrsearch': '$query incategory:Featured_pictures_on_Wikimedia_Commons',
    'prop': 'imageinfo', 'iiprop': 'url|size|extmetadata', 'iiurlwidth': '1920', 'iiextmetadatafilter': 'Artist|LicenseShortName',
  };
  final res = await net.get(Uri.https('commons.wikimedia.org', '/w/api.php', q));
  if (!res.ok) throw HttpError(502, 'Wikimedia ${res.status}');
  final pages = ((res.json as Map)['query']?['pages'] as Map? ?? const {}).values;
  return [
    for (final p in pages)
      if (p['imageinfo']?[0] case final Map i when i['thumburl'] != null && (i['width'] as num) > (i['height'] as num) * 1.2) // landscape only
        BgImage(i['thumburl'], [_stripHtml(i['extmetadata']?['Artist']?['value'] ?? ''), i['extmetadata']?['LicenseShortName']?['value'] ?? ''].where((s) => s.isNotEmpty).join(' · ')),
  ];
}

Future<List<BgImage>> seasonalImages(Net net, SeasonTheme theme) async {
  final results = await Future.wait(theme.queries.map((q) => searchCommons(net, q).catchError((_) => <BgImage>[])));
  final seen = <String>{};
  return [for (final i in results.expand((r) => r)) if (seen.add(i.url)) i];
}

String _fnv(String s) {
  var h = 0x811c9dc5;
  for (final c in s.codeUnits) {
    h = ((h ^ c) * 0x01000193) & 0xFFFFFFFF;
  }
  return h.toRadixString(16);
}

// Background images are cached on disk by URL, so a restart or an outage doesn't re-download or blank them.
Future<File> cachedDownload(Net net, String dir, String url) async {
  final file = File('$dir/${_fnv(url)}-${Uri.parse(url).pathSegments.last.replaceAll(RegExp(r'[^\w.-]'), '')}');
  if (await file.exists()) return file;
  final res = await net.get(Uri.parse(url));
  if (!res.ok) throw HttpError(502, 'Image ${res.status}');
  await Directory(dir).create(recursive: true);
  final tmp = File('${file.path}.tmp');
  await tmp.writeAsBytes(res.bytes);
  return tmp.rename(file.path);
}

void pruneDir(String dir, Set<String> keepPaths) {
  final d = Directory(dir);
  if (!d.existsSync()) return;
  for (final f in d.listSync().whereType<File>()) {
    if (!keepPaths.contains(f.path)) f.deleteSync();
  }
}
