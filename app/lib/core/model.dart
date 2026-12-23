import 'dart:ui' show Color;

import 'dates.dart';

const palette = ['#7aa2f7', '#f7768e', '#9ece6a', '#e0af68', '#bb9af7', '#7dcfff', '#ff9e64', '#73daca', '#f4b8e4', '#c0caf5'];

Color hexColor(String? hex, [Color fallback = const Color(0xFF7AA2F7)]) {
  final m = RegExp(r'^#([0-9a-fA-F]{6})$').firstMatch(hex ?? '');
  return m == null ? fallback : Color(0xFF000000 | int.parse(m[1]!, radix: 16));
}

class Calendar {
  Calendar({required this.key, required this.account, required this.name, required this.color, required this.enabled, this.primary = false, this.canEdit = false});
  final String key, account, name, color;
  final bool enabled, primary, canEdit;
}

// The flat shape the UI uses. Dates are parsed once here, not on every repaint.
class CalEvent {
  CalEvent({
    required this.id, required this.calendarKey, required this.calendarName, required this.color, required this.title,
    required this.start, required this.end, required this.allDay, this.location = '', this.description = '',
    this.recurring = false, this.seriesId, this.attendees = const [], this.canEdit = false,
  });
  final String id, calendarKey, calendarName, title, location, description;
  final Color color;
  final DateTime start, end;
  final bool allDay, recurring, canEdit;
  final String? seriesId; // deleting this id deletes every repeat
  final List<String> attendees;

  // Google event -> CalEvent.
  factory CalEvent.fromGoogle(Map e, Calendar cal) => CalEvent(
        id: e['id'],
        calendarKey: cal.key,
        calendarName: cal.name,
        color: hexColor(cal.color),
        title: (e['summary'] as String?)?.isNotEmpty == true ? e['summary'] : '(No title)',
        start: parseEventDate(e['start']['dateTime'] ?? e['start']['date']),
        end: parseEventDate(e['end']['dateTime'] ?? e['end']['date']),
        allDay: e['start']['date'] != null,
        location: e['location'] ?? '',
        description: e['description'] ?? '',
        recurring: e['recurringEventId'] != null,
        seriesId: e['recurringEventId'],
        attendees: [for (final a in (e['attendees'] as List? ?? const [])) if (a['resource'] != true) (a['displayName'] ?? a['email']) as String],
        canEdit: cal.canEdit,
      );
}

// Events overlapping [day, day+1), all-day first. Google all-day end dates are exclusive.
List<CalEvent> eventsOnDay(Iterable<CalEvent> events, DateTime day) {
  final start = startOfDay(day), end = addDays(start, 1);
  return events.where((e) => e.start.isBefore(end) && (e.end.isAfter(start) || (e.end == e.start && !e.start.isBefore(start)))).toList()
    ..sort((a, b) => a.allDay != b.allDay ? (a.allDay ? -1 : 1) : a.start.compareTo(b.start));
}

String formatRange(CalEvent e, bool clock24) {
  final s = e.start, en = e.end;
  if (e.allDay) {
    final last = addDays(en, -1);
    return sameDay(s, last) ? '${longDate(s)} · All day' : '${shortDate(s)} – ${shortDate(last)} · All day';
  }
  if (sameDay(s, en)) return '${longDate(s)} · ${formatTime(s, clock24)} – ${formatTime(en, clock24)}';
  return '${shortDate(s)} ${formatTime(s, clock24)} – ${shortDate(en)} ${formatTime(en, clock24)}';
}

// Google descriptions are HTML; show them as plain text. Only tags Google writes are removed: "Bring <cookies>" is text.
String descriptionText(String html) => html
    .replaceAll(RegExp(r'<br\s*/?>', caseSensitive: false), '\n')
    .replaceAll(RegExp(r'</p>', caseSensitive: false), '\n')
    .replaceAll(RegExp(r'</?(a|b|i|u|p|br|div|span|ul|ol|li|strong|em|html-blob)\b[^>]*>', caseSensitive: false), '')
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&')
    .trim();
