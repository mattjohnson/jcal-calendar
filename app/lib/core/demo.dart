// Sample data shown until a Google account is connected, so the display looks alive out of the box.
import 'dates.dart';
import 'model.dart';

final demoCalendars = [
  Calendar(key: 'demo::mom', account: 'demo', name: 'Mom', color: '#f7768e', enabled: true, canEdit: true),
  Calendar(key: 'demo::family', account: 'demo', name: 'Family', color: '#7aa2f7', enabled: true, canEdit: true),
  Calendar(key: 'demo::dad', account: 'demo', name: 'Dad', color: '#9ece6a', enabled: true, canEdit: true),
];

List<CalEvent> demoEvents(DateTime now, List<Calendar> cals) {
  final wk = startOfWeek(now, 0);
  final cal = {for (final c in cals) c.key.split('::')[1]: c};
  var n = 0;
  CalEvent at(int day, int h, int m, int mins, String title, String c, {String location = '', String description = '', bool recurring = false, List<String> attendees = const []}) {
    final d = addDays(wk, day), s = DateTime(d.year, d.month, d.day, h, m);
    return CalEvent(id: 'demo${n++}', calendarKey: cal[c]!.key, calendarName: cal[c]!.name, color: hexColor(cal[c]!.color), title: title, start: s, end: s.add(Duration(minutes: mins)), allDay: false, location: location, description: description, recurring: recurring, attendees: attendees, canEdit: true);
  }

  CalEvent allDay(int day, int days, String title, String c) =>
      CalEvent(id: 'demo${n++}', calendarKey: cal[c]!.key, calendarName: cal[c]!.name, color: hexColor(cal[c]!.color), title: title, start: addDays(wk, day), end: addDays(wk, day + days), allDay: true, canEdit: true);

  return [
    for (final w in [-7, 0, 7, 14, 21, 28]) ...[
      at(w + 0, 10, 0, 75, 'Church', 'family', location: 'St. Mark’s', recurring: true),
      at(w + 1, 7, 0, 30, 'Trash & recycling out', 'dad', recurring: true),
      at(w + 2, 18, 30, 90, 'Book club', 'mom', location: 'Library, Room B', description: 'This month: "The Lincoln Highway". Bring cookies!', recurring: true),
      at(w + 3, 9, 0, 60, 'Water aerobics', 'mom', recurring: true),
      at(w + 4, 17, 0, 60, 'Grandkids soccer', 'family', location: 'Riverside Park field 3', recurring: true),
      at(w + 5, 12, 0, 60, 'Lunch with Linda', 'mom', location: 'Panera'),
      at(w + 6, 8, 30, 120, 'Farmers market', 'dad'),
    ],
    allDay(3, 1, 'Sarah’s birthday', 'family'),
    allDay(9, 3, 'Family trip to the lake', 'family'),
    at(1, 14, 15, 45, 'Dentist', 'dad', location: 'Dr. Patel · 123 Main St', description: 'Cleaning + check-up'),
    at(4, 19, 0, 120, 'Family dinner at Mike’s', 'family', attendees: ['Mike', 'Sarah', 'Emily', 'Mom', 'Dad']),
    at(5, 15, 0, 60, 'Haircut', 'mom'),
    at(10, 11, 0, 60, 'Doctor appointment', 'dad', location: 'Mercy Clinic'),
  ];
}
