// Date helpers. All "days" are local-time midnights. English names only, like the web version.
const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']; // DateTime.weekday 1..7

String monthName(DateTime d) => monthNames[d.month - 1];
String monthShort(DateTime d) => monthName(d).substring(0, 3);
String dayName(DateTime d) => dayNames[d.weekday - 1];
String dayShort(DateTime d) => dayName(d).substring(0, 3);
String longDate(DateTime d) => '${dayName(d)}, ${monthName(d)} ${d.day}'; // Sunday, December 20
String shortDate(DateTime d) => '${monthShort(d)} ${d.day}'; // Dec 20

DateTime startOfDay(DateTime d) => DateTime(d.year, d.month, d.day);
DateTime addDays(DateTime d, int n) => DateTime(d.year, d.month, d.day + n, d.hour, d.minute);
bool sameDay(DateTime a, DateTime b) => a.year == b.year && a.month == b.month && a.day == b.day;
String pad(int n) => n.toString().padLeft(2, '0');
String dayKey(DateTime d) => '${d.year}-${pad(d.month)}-${pad(d.day)}';

// weekStartsOn: 0 = Sunday, 1 = Monday, -1 = rolling (the week starts on `d` itself).
DateTime startOfWeek(DateTime d, int weekStartsOn) {
  final s = startOfDay(d);
  if (weekStartsOn < 0) return s;
  return addDays(s, -((d.weekday % 7 - weekStartsOn + 7) % 7));
}

// 6 weeks x 7 days covering the month of `d`.
List<DateTime> monthGrid(DateTime d, int weekStartsOn) {
  final first = startOfWeek(DateTime(d.year, d.month, 1), weekStartsOn < 0 ? 0 : weekStartsOn);
  return List.generate(42, (i) => addDays(first, i));
}

// "2026-12-19" is a local calendar date; anything else is an instant (shown in local time).
DateTime parseEventDate(String s) {
  final m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(s);
  if (m != null) return DateTime(int.parse(m[1]!), int.parse(m[2]!), int.parse(m[3]!));
  return DateTime.parse(s).toLocal();
}

String formatTime(DateTime d, bool clock24) {
  if (clock24) return '${pad(d.hour)}:${pad(d.minute)}';
  final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
  return '$h${d.minute > 0 ? ':${pad(d.minute)}' : ''}${d.hour < 12 ? 'am' : 'pm'}';
}

// Local time with its UTC offset, e.g. 2026-12-19T15:30:00-05:00, so Google keeps the wall-clock time.
String toLocalISO(DateTime d) {
  final off = d.timeZoneOffset.inMinutes;
  final sign = off >= 0 ? '+' : '-';
  return '${dayKey(d)}T${pad(d.hour)}:${pad(d.minute)}:00$sign${pad(off.abs() ~/ 60)}:${pad(off.abs() % 60)}';
}

// "HH:MM" window that may wrap past midnight.
bool isNight(DateTime now, String start, String end) {
  int mins(String t) => int.parse(t.split(':')[0]) * 60 + int.parse(t.split(':')[1]);
  final m = now.hour * 60 + now.minute, s = mins(start), e = mins(end);
  return s <= e ? m >= s && m < e : m >= s || m < e;
}

String relative(DateTime from, DateTime to) {
  final mins = (to.difference(from).inSeconds / 60).round();
  if (mins <= 0) return 'now';
  if (mins < 60) return 'in $mins min';
  final hrs = (mins / 60).round();
  if (hrs < 24) return 'in $hrs hr${hrs > 1 ? 's' : ''}';
  final days = (hrs / 24).round();
  return days == 1 ? 'tomorrow' : 'in $days days';
}
