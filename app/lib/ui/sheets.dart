// Dialogs: event details, a day's events, weather details, this day in history, and add/edit event (dialogs.js).
import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../core/dates.dart';
import '../core/google.dart';
import '../core/history.dart';
import '../core/model.dart';
import '../core/qr.dart';
import '../core/weather.dart';
import '../state.dart';
import 'calendar.dart';
import 'icons.dart';
import 'keyboard.dart';
import 'theme.dart';

// A centered sheet that pops in. Tapping outside closes it.
Future<T?> showSheet<T>(BuildContext context, Widget Function(BuildContext) builder, {double maxWidth = 680}) => showGeneralDialog<T>(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'Close',
      barrierColor: const Color(0x73000000),
      transitionDuration: const Duration(milliseconds: 220),
      transitionBuilder: (_, a, _, child) => FadeTransition(
        opacity: a,
        child: ScaleTransition(scale: Tween(begin: .94, end: 1.0).animate(CurvedAnimation(parent: a, curve: Curves.easeOutBack)), child: child),
      ),
      pageBuilder: (context, _, _) {
        final mq = MediaQuery.of(context), kb = mq.viewInsets.bottom;
        return Padding(
          padding: EdgeInsets.only(bottom: kb, top: kb > 0 ? mq.size.height * .02 : 0),
          child: Align(
            alignment: kb > 0 ? Alignment.topCenter : Alignment.center,
            child: Container(
              width: math.min(maxWidth, mq.size.width * .94),
              constraints: BoxConstraints(maxHeight: (mq.size.height - kb) * .88),
              decoration: BoxDecoration(color: cSheet, borderRadius: BorderRadius.circular(30), border: Border.all(color: cHair)),
              clipBehavior: Clip.antiAlias,
              child: Material(type: MaterialType.transparency, child: DefaultTextStyle(style: ts(16, color: cText), child: builder(context))),
            ),
          ),
        );
      },
    );

Widget sheetFoot(List<Widget> buttons) => Padding(
      padding: const EdgeInsets.fromLTRB(32, 16, 32, 28),
      child: Wrap(alignment: WrapAlignment.end, spacing: 10, runSpacing: 10, children: buttons),
    );

/* ---------------- event details ---------------- */

void openEvent(BuildContext context, AppState app, CalEvent e) => showSheet(context, (context) => _EventSheet(app: app, e: e));

class _EventSheet extends StatefulWidget {
  const _EventSheet({required this.app, required this.e});
  final AppState app;
  final CalEvent e;
  @override
  State<_EventSheet> createState() => _EventSheetState();
}

class _EventSheetState extends State<_EventSheet> {
  bool armed = false, busy = false; // Delete needs a second tap

  Future<void> remove(bool all) async {
    setState(() => busy = true);
    if (await widget.app.deleteEvent(widget.e, all: all)) {
      if (mounted) Navigator.pop(context);
    } else if (mounted) {
      setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final e = widget.e, app = widget.app;
    Widget detail(String icon, String text, {bool scroll = false}) => Container(
          padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 14),
          decoration: const BoxDecoration(border: Border(top: BorderSide(color: cHair))),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Padding(padding: const EdgeInsets.only(top: 2), child: Ico(icon, color: cMuted)),
            const SizedBox(width: 14),
            Expanded(
              child: scroll
                  ? ConstrainedBox(constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * .3), child: SingleChildScrollView(child: SelectableText(text, style: ts(16, height: 1.45))))
                  : Text(text, style: ts(16, height: 1.45)),
            ),
          ]),
        );
    return SingleChildScrollView(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Container(
          padding: const EdgeInsets.fromLTRB(32, 30, 32, 22),
          decoration: BoxDecoration(border: Border(top: BorderSide(color: e.color, width: 8))),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [Dot(e.color, size: 10), const SizedBox(width: 8), Text(e.calendarName, style: ts(14.4, color: cMuted))]),
            const SizedBox(height: 10),
            Text(e.title, style: ts(32, height: 1.15)),
            const SizedBox(height: 6),
            Text(formatRange(e, app.settings.clock24), style: ts(18.4)),
          ]),
        ),
        if (e.location.isNotEmpty) detail('pin', e.location),
        if (e.recurring) detail('repeat', 'Repeating event'),
        if (e.attendees.isNotEmpty) detail('people', e.attendees.join(', ')),
        if (e.description.isNotEmpty) detail('text', descriptionText(e.description), scroll: true),
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: sheetFoot([
            // First tap asks; a repeating event asks which: this day only, or every repeat.
            if (e.canEdit)
              Pill(
                label: !armed ? 'Delete' : e.recurring ? 'Delete this one' : 'Tap again to delete',
                danger: armed,
                onTap: busy ? null : () => armed ? remove(false) : setState(() => armed = true),
              ),
            if (e.canEdit && armed && e.recurring) Pill(label: 'Delete all', danger: true, onTap: busy ? null : () => remove(true)),
            if (e.canEdit && !(armed && e.recurring)) // room for both choices
              Pill(label: 'Edit', onTap: () {
                Navigator.pop(context);
                openAdd(context, app, event: e);
              }),
            Pill(label: 'Done', primary: true, onTap: () => Navigator.pop(context)),
          ]),
        ),
      ]),
    );
  }
}

/* ---------------- a day ---------------- */

void showDaySheet(BuildContext context, AppState app, DateTime day) => showSheet(context, (context) {
      final list = eventsOnDay(app.visible, day), now = DateTime.now();
      return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Flexible(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(32, 30, 32, 0),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(longDate(day), style: ts(32, w: 300)),
              const SizedBox(height: 18),
              if (list.isEmpty) Text('Nothing planned.', style: ts(16, color: cMuted)),
              for (final e in list) Padding(padding: const EdgeInsets.only(bottom: 8), child: EventCard(e, now: now, clock24: app.settings.clock24, big: true, onTap: () => openEvent(context, app, e))),
            ]),
          ),
        ),
        sheetFoot([
          Pill(label: 'Close', onTap: () => Navigator.pop(context)),
          Pill(label: 'Add event', primary: true, onTap: () {
            Navigator.pop(context);
            openAdd(context, app, day: day);
          }),
        ]),
      ]);
    });

/* ---------------- weather ---------------- */

void showWeatherSheet(BuildContext context, AppState app) => showSheet(context, (context) {
      final w = app.weather.value!, c = w.current, h = w.hourly, d = w.daily, c24 = app.settings.clock24;
      final place = app.settings.weather['name'] as String? ?? '';
      final (icon, desc) = wmo(c['weather_code'], c['is_day'] == 1);
      String t(String iso) => formatTime(DateTime.parse(iso), c24); // Open-Meteo times are already local to the place
      String rain(num? p) => p != null && p >= 10 ? '${p.round()}%' : '';
      final from = w.hourIndex;
      return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Flexible(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(32, 30, 32, 0),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                Ico(icon, size: 72, stroke: 1.3),
                const SizedBox(width: 18),
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${(c['temperature_2m'] as num).round()}°', style: ts(57.6, w: 200, height: 1)),
                  Text('$desc${place.isEmpty ? '' : ' · $place'}', style: ts(19.2)),
                ]),
              ]),
              const SizedBox(height: 14),
              Text('Feels ${(c['apparent_temperature'] as num).round()}° · Wind ${(c['wind_speed_10m'] as num).round()} ${w.windUnit} · Humidity ${c['relative_humidity_2m']}% · Sunrise ${t(d['sunrise'][0])} · Sunset ${t(d['sunset'][0])}',
                  style: ts(16, color: cMuted)),
              const SizedBox(height: 18),
              Row(children: [
                for (var i = from; i < math.min(from + 12, (h['time'] as List).length); i++)
                  Expanded(
                    child: Column(children: [
                      Text(i == from ? 'Now' : t(h['time'][i]), style: ts(13.6, color: cMuted)),
                      const SizedBox(height: 4),
                      Ico(wmo(h['weather_code'][i], h['is_day'][i] == 1).$1, size: 26, stroke: 1.6),
                      const SizedBox(height: 4),
                      Text('${(h['temperature_2m'][i] as num).round()}°', style: ts(13.6)),
                      Text(rain(h['precipitation_probability'][i]), style: ts(13.6, color: cRain)),
                    ]),
                  ),
              ]),
              const SizedBox(height: 18),
              for (var i = 0; i < (d['time'] as List).length; i++)
                Container(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  decoration: const BoxDecoration(border: Border(top: BorderSide(color: Color(0x14FFFFFF)))),
                  child: Row(children: [
                    SizedBox(width: 120, child: Text(i == 0 ? 'Today' : dayName(parseEventDate(d['time'][i])))),
                    Ico(wmo(d['weather_code'][i]).$1, size: 26, stroke: 1.6),
                    const SizedBox(width: 10),
                    Expanded(child: Text(wmo(d['weather_code'][i]).$2, style: ts(16, color: cMuted))),
                    SizedBox(width: 48, child: Text(rain(d['precipitation_probability_max'][i]), style: ts(13.6, color: cRain))),
                    SizedBox(
                      width: 88,
                      child: Text.rich(
                        TextSpan(children: [TextSpan(text: '${(d['temperature_2m_max'][i] as num).round()}° '), TextSpan(text: '${(d['temperature_2m_min'][i] as num).round()}°', style: ts(16, color: cMuted))]),
                        textAlign: TextAlign.right,
                      ),
                    ),
                  ]),
                ),
            ]),
          ),
        ),
        sheetFoot([Pill(label: 'Close', onTap: () => Navigator.pop(context))]),
      ]);
    });

/* ---------------- this day in history ---------------- */

void showHistorySheet(BuildContext context, AppState app, String day) => showSheet(context, (context) => _HistorySheet(app: app, day: day));

class _HistorySheet extends StatefulWidget {
  const _HistorySheet({required this.app, required this.day});
  final AppState app;
  final String day;

  @override
  State<_HistorySheet> createState() => _HistorySheetState();
}

class _HistorySheetState extends State<_HistorySheet> {
  late final entries = (history[widget.day] as List).cast<Map>();
  late final _qrKeys = [for (final _ in entries) GlobalKey()];
  final _showQr = <int>{};

  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Flexible(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(32, 30, 32, 0),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text('On this day: ${dayLabel(widget.day)}', style: ts(32, w: 300)),
              for (var i = 0; i < entries.length; i++) _entry(i),
            ]),
          ),
        ),
        sheetFoot([Pill(label: 'Done', primary: true, onTap: () => Navigator.pop(context))]),
      ]);

  Widget _entry(int i) {
    final e = entries[i], year = e['year'] as int, credit = e['credit'] as String?;
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 18),
      decoration: BoxDecoration(border: i == 0 ? null : const Border(top: BorderSide(color: cHair))),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (e['img'] case final String img) ...[HistoryPhoto(app: widget.app, url: img, width: 220), const SizedBox(width: 20)],
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text.rich(TextSpan(children: [
              TextSpan(text: yearLabel(year), style: ts(20.8, w: 500)),
              TextSpan(text: ' · ${DateTime.now().year - year} years ago', style: ts(16, w: 300, color: cMuted)),
            ])),
            const SizedBox(height: 6),
            Text(e['text'], style: ts(18.4, height: 1.4)),
            const SizedBox(height: 10),
            Text(e['extract'], style: ts(16, height: 1.5, color: const Color(0xD9FFFFFF))),
            const SizedBox(height: 14),
            if (e['url'] case final String url)
              _showQr.contains(i)
                  ? Row(key: _qrKeys[i], children: [
                      QrCode(url, size: 170),
                      const SizedBox(width: 16),
                      Expanded(child: Text("Point your phone's camera at this to read the whole article.", style: ts(16))),
                    ])
                  : Pill(label: 'Read more on your phone', onTap: () {
                      setState(() => _showQr.add(i));
                      WidgetsBinding.instance.addPostFrameCallback((_) {
                        final c = _qrKeys[i].currentContext;
                        if (c != null) Scrollable.ensureVisible(c, alignment: .5, duration: const Duration(milliseconds: 300));
                      });
                    }),
            const SizedBox(height: 12),
            Text('Text: Wikipedia, “${e['title']}” (CC BY-SA 4.0)${credit == null ? '' : '\nPhoto: $credit'}', style: ts(13.6, height: 1.45, color: cMuted)),
          ]),
        ),
      ]),
    );
  }
}

// A history pick's photo, downloaded once and kept on disk. White behind it: diagrams and logos are drawn for a white page.
class HistoryPhoto extends StatelessWidget {
  const HistoryPhoto({super.key, required this.app, required this.url, required this.width, this.height});
  final AppState app;
  final String url;
  final double width;
  final double? height; // null: the photo's own shape, at most 300 tall

  @override
  Widget build(BuildContext context) => FutureBuilder(
        future: app.historyPhoto(url),
        builder: (context, snap) => snap.hasError
            ? const SizedBox.shrink()
            : ClipRRect(
                borderRadius: BorderRadius.circular(height == null ? 16 : 12),
                child: Container(
                  width: width,
                  height: height ?? (snap.hasData ? null : width * .75),
                  constraints: const BoxConstraints(maxHeight: 300),
                  color: snap.hasData ? Colors.white : const Color(0x14FFFFFF),
                  child: snap.hasData ? Image.file(snap.data!, width: width, height: height, fit: BoxFit.cover) : null,
                ),
              ),
      );
}

// A QR code with its 4-module white margin (scanners need it, and the sheet behind is dark).
class QrCode extends StatelessWidget {
  const QrCode(this.text, {super.key, this.size = 170});
  final String text;
  final double size;

  @override
  Widget build(BuildContext context) => Semantics(
        label: 'QR code for the Wikipedia article',
        image: true,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(10),
          child: SizedBox.square(dimension: size, child: CustomPaint(painter: _QrPainter(qrMatrix(text)))),
        ),
      );
}

class _QrPainter extends CustomPainter {
  _QrPainter(this.m);
  final List<List<bool>> m;

  @override
  void paint(Canvas canvas, Size size) {
    final n = m.length + 8, s = (size.width / n).floorToDouble(), o = (size.width - s * n) / 2 + 4 * s; // whole-pixel modules, centered
    canvas.drawRect(Offset.zero & size, Paint()..color = Colors.white);
    final dark = Paint()
      ..color = Colors.black
      ..isAntiAlias = false;
    for (var y = 0; y < m.length; y++) {
      for (var x = 0; x < m.length; x++) {
        if (m[y][x]) canvas.drawRect(Rect.fromLTWH(o + x * s, o + y * s, s, s), dark);
      }
    }
  }

  @override
  bool shouldRepaint(_QrPainter old) => old.m != m;
}

/* ---------------- add / edit ---------------- */

void openAdd(BuildContext context, AppState app, {DateTime? day, CalEvent? event}) {
  final writable = event != null
      ? [Calendar(key: event.calendarKey, account: '', name: event.calendarName, color: '#${(event.color.toARGB32() & 0xFFFFFF).toRadixString(16).padLeft(6, '0')}', enabled: true, canEdit: true)]
      : app.calendars.where((c) => c.canEdit && c.enabled).toList();
  if (writable.isEmpty) return app.say('No calendar you can add to is turned on. Check Settings → Calendars.');
  showSheet(context, (context) => _AddSheet(app: app, day: day ?? app.defaultAddDay(), event: event, writable: writable), maxWidth: 1040);
}

class _AddSheet extends StatefulWidget {
  const _AddSheet({required this.app, required this.day, required this.writable, this.event});
  final AppState app;
  final DateTime day;
  final CalEvent? event;
  final List<Calendar> writable;
  @override
  State<_AddSheet> createState() => _AddSheetState();
}

String _durLabel(int m) => m < 60 ? '$m min' : '${(m / 60).toStringAsFixed(2).replaceFirst(RegExp(r'\.?0+$'), '')} hr';

class _AddSheetState extends State<_AddSheet> {
  late final title = TextEditingController(text: widget.event?.title ?? '');
  late final location = TextEditingController(text: widget.event?.location ?? '');
  late final notes = TextEditingController(text: descriptionText(widget.event?.description ?? ''));
  late final String notes0 = notes.text; // Google notes often hold links and formatting; only send them back if edited here
  late bool allDay;
  late int duration, days, minutes;
  late String cal;
  late DateTime date, month;
  String err = '';
  bool saving = false;
  List<({String text, String main, String secondary})> places = [];
  Timer? _debounce;
  int _seq = 0;

  @override
  void initState() {
    super.initState();
    final e = widget.event, now = DateTime.now();
    if (e != null) {
      allDay = e.allDay;
      duration = e.allDay ? 60 : e.end.difference(e.start).inMinutes;
      days = e.allDay ? math.max(1, (e.end.difference(e.start).inHours / 24).round()) : 1; // round: a DST week has a 23 h day
      cal = e.calendarKey;
      date = month = startOfDay(e.start);
      minutes = e.allDay ? 9 * 60 : e.start.hour * 60 + e.start.minute;
    } else {
      allDay = false;
      duration = 60;
      days = 1;
      cal = (widget.writable.where((c) => RegExp('family', caseSensitive: false).hasMatch(c.name)).firstOrNull ?? widget.writable.first).key;
      date = month = startOfDay(widget.day);
      // Default start: next whole hour if adding for today, otherwise 9am.
      minutes = sameDay(widget.day, now) ? math.min(23, now.hour + 1) * 60 : 9 * 60;
    }
  }

  @override
  void dispose() {
    _debounce?.cancel();
    title.dispose();
    location.dispose();
    notes.dispose();
    super.dispose();
  }

  void _lookup(String q) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () async {
      final mine = ++_seq, w = widget.app.settings.weather;
      final list = await placeSuggestions(widget.app.net, widget.app.placesKey, q, (w['lat'] as num).toDouble(), (w['lon'] as num).toDouble()).catchError((_) => <({String text, String main, String secondary})>[]);
      if (mine == _seq && mounted) setState(() => places = list); // a newer keystroke wins
    });
  }

  Future<void> _save() async {
    if (title.text.trim().isEmpty) return setState(() => err = 'Please add a title.');
    final at = DateTime(date.year, date.month, date.day, minutes ~/ 60, minutes % 60);
    setState(() => saving = true);
    try {
      await widget.app.saveEvent(
        id: widget.event?.id,
        calendarKey: cal,
        title: title.text,
        start: allDay ? dayKey(date) : toLocalISO(at),
        end: allDay ? dayKey(addDays(date, days)) : toLocalISO(at.add(Duration(minutes: duration))),
        allDay: allDay,
        location: location.text,
        description: notes.text != notes0 ? notes.text : null,
        original: widget.event,
      );
      if (mounted) Navigator.pop(context);
    } catch (e) {
      setState(() {
        err = '$e';
        saving = false;
      });
    }
  }

  Widget _field(String label, Widget child) => Padding(padding: const EdgeInsets.only(bottom: 20), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [FieldLabel(label), child]));

  // Hour and minute each get ▲/▼ (hours roll AM→PM like a clock; minutes step 5 within the hour), plus AM | PM.
  Widget _timePicker(bool c24) {
    final h = minutes ~/ 60, mi = minutes % 60;
    Widget step(int up, int down, String value, void Function(int) apply) => Container(
          padding: const EdgeInsets.all(4),
          decoration: BoxDecoration(color: const Color(0x0FFFFFFF), border: Border.all(color: cHair), borderRadius: BorderRadius.circular(18)),
          child: Column(children: [
            Press(onTap: () => setState(() => apply(up)), child: const SizedBox(width: 72, height: 48, child: Center(child: Ico('up', size: 28)))),
            Text(value, style: ts(32, w: 500, height: 1.2, features: const [FontFeature.tabularFigures()])),
            Press(onTap: () => setState(() => apply(down)), child: const SizedBox(width: 72, height: 48, child: Center(child: Ico('down', size: 28)))),
          ]),
        );
    Widget ap(String l, int add) => Press(
          onTap: () => setState(() => minutes = minutes % 720 + add),
          child: Container(
            width: 72,
            height: 52,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: (add == 0) == (h < 12) ? cAccent : const Color(0x14FFFFFF), borderRadius: BorderRadius.circular(14)),
            child: Text(l, style: ts(16, w: 600, color: (add == 0) == (h < 12) ? cAccentInk : cText)),
          ),
        );
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Row(children: [
        step(60, -60, c24 ? pad(h) : '${h % 12 == 0 ? 12 : h % 12}', (d) => minutes = (minutes + d + 1440) % 1440),
        Padding(padding: const EdgeInsets.symmetric(horizontal: 10), child: Text(':', style: ts(32, w: 500))),
        step(5, -5, pad(mi), (d) => minutes = minutes - minutes % 60 + (minutes % 60 + d + 60) % 60),
        if (!c24) ...[const SizedBox(width: 18), Column(children: [ap('AM', 0), const SizedBox(height: 8), ap('PM', 720)])],
      ]),
    );
  }

  Widget _minical() {
    final grid = monthGrid(month, 0), now = DateTime.now();
    return ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 420),
      child: Column(children: [
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          Pill(icon: 'left', onTap: () => setState(() => month = DateTime(month.year, month.month - 1, 1))),
          Text('${monthName(month)} ${month.year}', style: ts(16, w: 700)),
          Pill(icon: 'right', onTap: () => setState(() => month = DateTime(month.year, month.month + 1, 1))),
        ]),
        const SizedBox(height: 6),
        GridView.count(
          crossAxisCount: 7,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 4,
          crossAxisSpacing: 4,
          childAspectRatio: 1.25,
          children: [
            for (final l in ['S', 'M', 'T', 'W', 'T', 'F', 'S']) Center(child: Text(l, style: ts(12, color: cMuted))),
            for (final d in grid)
              Press(
                onTap: () => setState(() {
                  date = d;
                  if (d.month != month.month) month = DateTime(d.year, d.month, 1);
                }),
                child: Opacity(
                  opacity: d.month != month.month ? .35 : 1,
                  child: Container(
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: sameDay(d, date) ? cAccent : null, borderRadius: BorderRadius.circular(12)),
                    child: Text('${d.day}', style: ts(16, w: sameDay(d, date) || sameDay(d, now) ? 600 : 400, color: sameDay(d, date) ? cAccentInk : sameDay(d, now) ? cAccent : cText)),
                  ),
                ),
              ),
          ],
        ),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c24 = widget.app.settings.clock24, e = widget.event;
    final durations = ({30, 60, 90, 120, 180, duration}.toList()..sort());
    final left = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      _field('What', KbField(controller: title, hint: 'Event title', autofocus: e == null)),
      _field('Calendar', Wrap(spacing: 10, runSpacing: 10, children: [
        for (final c in widget.writable)
          Press(
            onTap: () => setState(() => cal = c.key),
            child: Container(
              height: 48,
              padding: const EdgeInsets.symmetric(horizontal: 18),
              decoration: BoxDecoration(
                color: c.key == cal ? hexColor(c.color).withValues(alpha: .25) : const Color(0x0FFFFFFF),
                border: Border.all(color: c.key == cal ? hexColor(c.color) : Colors.transparent, width: 2),
                borderRadius: BorderRadius.circular(999),
              ),
              child: Row(mainAxisSize: MainAxisSize.min, children: [Dot(hexColor(c.color), size: 14), const SizedBox(width: 10), Text(c.name)]),
            ),
          ),
      ])),
      _field('When', Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Wrap(spacing: 10, children: [
          Pill(label: 'At a time', height: 48, padding: 18, on: !allDay, onTap: () => setState(() => allDay = false)),
          Pill(label: 'All day', height: 48, padding: 18, on: allDay, onTap: () => setState(() => allDay = true)),
        ]),
        const SizedBox(height: 12),
        if (allDay)
          Row(children: [
            Text('Lasts', style: ts(16, color: cMuted)),
            const SizedBox(width: 10),
            StepperRow(value: '$days day${days > 1 ? 's' : ''}', onStep: (d) => setState(() => days = (days + d).clamp(1, 30))),
          ])
        else ...[
          _timePicker(c24),
          Wrap(spacing: 10, runSpacing: 10, children: [
            for (final m in durations) Pill(label: _durLabel(m), height: 48, padding: 18, on: duration == m, onTap: () => setState(() => duration = m)),
          ]),
        ],
      ])),
      _field('Where (optional)', Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        KbField(controller: location, hint: 'Location', onChanged: _lookup),
        if (places.isNotEmpty)
          Container(
            margin: const EdgeInsets.only(top: 6),
            decoration: BoxDecoration(color: const Color(0x0FFFFFFF), border: Border.all(color: cHair), borderRadius: BorderRadius.circular(16)),
            child: Column(children: [
              for (final p in places)
                Press(
                  scale: .98,
                  onTap: () => setState(() {
                    location.text = p.text;
                    _seq++;
                    places = [];
                  }),
                  child: Container(
                    width: double.infinity,
                    constraints: const BoxConstraints(minHeight: tap),
                    padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 10),
                    decoration: BoxDecoration(border: p == places.last ? null : const Border(bottom: BorderSide(color: cHair))),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(p.main, style: ts(16, w: 500)), Text(p.secondary, style: ts(13.6, color: cMuted))]),
                  ),
                ),
            ]),
          ),
      ])),
    ]);
    final right = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      _field('Day', _minical()),
      _field('Notes (optional)', KbField(controller: notes, hint: 'Details, what to bring…', maxLines: 3)),
    ]);
    final portrait = MediaQuery.orientationOf(context) == Orientation.portrait;
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Flexible(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(32, 30, 32, 0),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(e != null ? 'Edit event' : 'New event', style: ts(32, w: 300)),
            if (e?.recurring == true) Padding(padding: const EdgeInsets.only(top: 6), child: Text('This repeats — changes apply to this day only.', style: ts(15.2, color: cMuted))),
            const SizedBox(height: 22),
            portrait
                ? Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [left, right])
                : Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Expanded(flex: 11, child: left), const SizedBox(width: 36), Expanded(flex: 10, child: right)]),
            if (err.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(err, style: ts(16, color: const Color(0xFFFF8B8B)))),
          ]),
        ),
      ),
      sheetFoot([
        Pill(label: 'Cancel', onTap: () => Navigator.pop(context)),
        Pill(label: e != null ? 'Save changes' : 'Save event', primary: true, onTap: saving ? null : _save),
      ]),
    ]);
  }
}

class StepperRow extends StatelessWidget {
  const StepperRow({super.key, required this.value, required this.onStep});
  final String value;
  final ValueChanged<int> onStep;

  @override
  Widget build(BuildContext context) {
    Widget b(String l, int d) => Press(
          onTap: () => onStep(d),
          child: Container(width: 48, height: 48, alignment: Alignment.center, decoration: const BoxDecoration(color: Color(0x14FFFFFF), shape: BoxShape.circle), child: Text(l, style: ts(22.4))),
        );
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(color: const Color(0x0FFFFFFF), borderRadius: BorderRadius.circular(999)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        b('−', -1),
        SizedBox(width: 110, child: Text(value, textAlign: TextAlign.center, style: ts(20.8, w: 500))),
        b('+', 1),
      ]),
    );
  }
}

