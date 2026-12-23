// "This day in history": hand-picked events (scripts/history-picks.txt), the same list as the web version (history.js).
import 'dart:convert';

import 'dates.dart';
import 'history_data.dart';

// "MM-DD" -> [{year, text, title, extract, url, img?, credit?}]
final Map<String, dynamic> history = jsonDecode(historyJson);

String dayLabel(String key) => '${monthNames[int.parse(key.substring(0, 2)) - 1]} ${int.parse(key.substring(3))}'; // December 16
String yearLabel(int y) => y < 0 ? '${-y} BC' : '$y';

// Today's pick, or the latest one before it: about half the days have one, and every week has some.
({String key, bool today, Map entry})? historyFor(DateTime now) {
  for (var i = 0; i < 14; i++) {
    final key = dayKey(addDays(now, -i)).substring(5);
    if (history[key] case final List list) return (key: key, today: i == 0, entry: list.first as Map);
  }
  return null;
}
