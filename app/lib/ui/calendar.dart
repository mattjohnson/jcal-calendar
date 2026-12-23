// The calendar panel: header, calendar chips, banner, and the week / month / agenda views (views.js).
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../core/dates.dart';
import '../core/model.dart';
import '../state.dart';
import 'backdrop.dart';
import 'settings.dart';
import 'sheets.dart';
import 'theme.dart';

class CalendarPanel extends StatelessWidget {
  const CalendarPanel({super.key, required this.app});
  final AppState app;

  @override
  Widget build(BuildContext context) {
    final s = app.settings, portrait = MediaQuery.orientationOf(context) == Orientation.portrait;
    return Glass(
      tint: s.panelOpacity,
      child: LayoutBuilder(builder: (context, box) {
        // Buttons drop below the title when the panel is too narrow for both at this text size (never per view or month).
        final stacked = portrait || box.maxWidth < 28 * 16 * s.fontScale + 530;
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          _Header(app: app, stacked: stacked),
          _SubRow(app: app),
          if (app.demo || app.stale) _Banner(app: app),
          Expanded(child: _Swipe(app: app, child: Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 16), child: _body(context, portrait || (box.maxWidth - 92) / 7 < 100 * s.fontScale)))),
        ]);
      }),
    );
  }

  // rows: each day as a row (portrait, or day columns too narrow for words at this text size)
  Widget _body(BuildContext context, bool rows) {
    final events = app.visible, now = app.minute.value, c24 = app.settings.clock24;
    void open(CalEvent e) => openEvent(context, app, e);
    return switch (app.view) {
      'month' => MonthView(app: app, events: events, now: now),
      'agenda' => AgendaView(events: events, anchor: app.anchor, now: now, clock24: c24, onEvent: open),
      _ => WeekView(events: events, start: startOfWeek(app.anchor, app.settings.weekStartsOn), now: now, clock24: c24, rows: rows, onEvent: open, onDay: (d) => showDaySheet(context, app, d)),
    };
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.app, required this.stacked});
  final AppState app;
  final bool stacked;

  @override
  Widget build(BuildContext context) {
    final a = app.anchor;
    String title, sub = '';
    if (app.view == 'month') {
      title = '${monthName(a)} ${a.year}';
    } else if (app.view == 'agenda') {
      title = 'Coming up';
      sub = 'from ${shortDate(a)}';
    } else {
      final s = startOfWeek(a, app.settings.weekStartsOn), e = addDays(s, 6);
      title = '${monthName(s)} ${s.year}';
      sub = s.month == e.month ? '${s.day} – ${e.day}' : '${shortDate(s)} – ${shortDate(e)}';
    }
    final titleW = Text.rich(
      TextSpan(children: [TextSpan(text: title, style: ts(32, w: 300, spacing: -0.3)), TextSpan(text: '   $sub', style: ts(16.8, color: cMuted))]),
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
    );
    final actions = Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
      Seg(options: const [('week', 'Week'), ('month', 'Month'), ('agenda', 'Agenda')], value: app.view, onChanged: app.setView),
      Pill(icon: 'left', onTap: () => app.navigate(-1)),
      Pill(label: 'Today', onTap: () => app.navigate(0)),
      Pill(icon: 'right', onTap: () => app.navigate(1)),
      Pill(label: 'Add', icon: 'plus', primary: true, onTap: () => openAdd(context, app)),
      Pill(icon: 'gear', onTap: () => openSettings(context, app)),
    ]);
    return Padding(
      padding: const EdgeInsets.fromLTRB(28, 20, 22, 12),
      child: stacked
          ? Column(crossAxisAlignment: CrossAxisAlignment.start, children: [titleW, const SizedBox(height: 12), actions])
          : Row(children: [Expanded(child: titleW), const SizedBox(width: 16), actions]),
    );
  }
}

// Display-only chips of the calendars that are showing; the Calendars button turns them on and off.
class _SubRow extends StatelessWidget {
  const _SubRow({required this.app});
  final AppState app;

  @override
  Widget build(BuildContext context) {
    final on = app.calendars.where((c) => c.enabled).toList();
    return Padding(
      padding: const EdgeInsets.fromLTRB(28, 0, 24, 12),
      child: Row(children: [
        Pill(label: 'Calendars', trailingIcon: 'down', height: 40, padding: 14, fontSize: 14.4, onTap: () => openSettings(context, app, tab: 'calendars')),
        const SizedBox(width: 12),
        Expanded(
          child: SizedBox(
            height: 28,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: on.length,
              separatorBuilder: (_, _) => const SizedBox(width: 6),
              itemBuilder: (_, i) {
                final c = hexColor(on[i].color);
                return Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  decoration: BoxDecoration(color: c.withValues(alpha: .22), borderRadius: BorderRadius.circular(999), border: Border.all(color: c.withValues(alpha: .5))),
                  child: Row(children: [Dot(c), const SizedBox(width: 6), Text(on[i].name, style: ts(12.8))]),
                );
              },
            ),
          ),
        ),
        if (app.syncedAt != null) Padding(padding: const EdgeInsets.only(left: 12), child: Text('Updated ${formatTime(app.syncedAt!, app.settings.clock24)}', style: ts(13.6, color: cMuted))),
      ]),
    );
  }
}

class _Banner extends StatelessWidget {
  const _Banner({required this.app});
  final AppState app;

  @override
  Widget build(BuildContext context) {
    Widget link(String t) => GestureDetector(
          onTap: () => openSettings(context, app),
          child: Text(t, style: ts(15.2, w: 500).copyWith(decoration: TextDecoration.underline, decorationColor: cText)),
        );
    final children = app.demo
        ? [Text('Showing sample events. ', style: ts(15.2)), link('Connect Google Calendar'), Text(' to see your own.', style: ts(15.2))]
        : app.signedOut.isNotEmpty
            ? [Text('${app.signedOut}. ', style: ts(15.2)), link('Reconnect')]
            : [Text('Can’t reach Google right now — showing the last events we saved.', style: ts(15.2))];
    return Container(
      margin: const EdgeInsets.fromLTRB(22, 0, 22, 8),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      decoration: BoxDecoration(color: const Color(0x29FFD27A), borderRadius: BorderRadius.circular(14), border: Border.all(color: const Color(0x59FFD27A))),
      child: Wrap(crossAxisAlignment: WrapCrossAlignment.center, children: children),
    );
  }
}

// Swipe left/right to change week/month. Raw pointer events, so it never fights the day columns' scrolling.
class _Swipe extends StatefulWidget {
  const _Swipe({required this.app, required this.child});
  final AppState app;
  final Widget child;
  @override
  State<_Swipe> createState() => _SwipeState();
}

class _SwipeState extends State<_Swipe> {
  Offset _down = Offset.zero;
  @override
  Widget build(BuildContext context) => Listener(
        onPointerDown: (e) => _down = e.position,
        onPointerUp: (e) {
          final d = e.position - _down;
          if (d.dx.abs() > 80 && d.dx.abs() > d.dy.abs() * 1.5) widget.app.navigate(d.dx < 0 ? 1 : -1);
        },
        child: widget.child,
      );
}

/* ---------------- event card ---------------- */

class EventCard extends StatelessWidget {
  const EventCard(this.e, {super.key, required this.now, required this.clock24, this.showDay = false, this.big = false, this.onTap});
  final CalEvent e;
  final DateTime now;
  final bool clock24, showDay, big;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final Widget card;
    if (e.allDay) {
      card = Container(
        width: double.infinity,
        padding: EdgeInsets.symmetric(horizontal: 12, vertical: big ? 12 : 7),
        decoration: BoxDecoration(color: e.color, borderRadius: BorderRadius.circular(12)),
        child: Text(e.title, style: ts(big ? 17.6 : 15.2, w: 600, color: const Color(0xFF0D0F14), height: 1.2)),
      );
    } else {
      final day = showDay ? '${dayShort(e.start)} ' : '';
      // Non-breaking halves, so a narrow card breaks after the dash, not inside "10:45am".
      final time = '$day${formatTime(e.start, clock24)}\u00A0– ${formatTime(e.end, clock24)}';
      card = Opacity(
        opacity: e.end.isBefore(now) ? .5 : 1,
        child: Container(
          width: double.infinity,
          padding: big ? const EdgeInsets.fromLTRB(16, 14, 16, 14) : const EdgeInsets.fromLTRB(13, 9, 11, 9),
          decoration: BoxDecoration(
            color: Color.lerp(const Color(0x5914161E), e.color, .22),
            borderRadius: BorderRadius.circular(12),
            border: Border(left: BorderSide(color: e.color, width: 4)),
          ),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(e.title, style: ts(big ? 17.6 : 16.8, w: 600, height: 1.2)),
            const SizedBox(height: 3),
            Text(e.location.isEmpty ? time : '$time · ${e.location}', maxLines: 2, overflow: TextOverflow.ellipsis, style: ts(13.8, color: cMuted, height: 1.25)),
          ]),
        ),
      );
    }
    return GestureDetector(behavior: HitTestBehavior.opaque, onTap: onTap, child: card);
  }
}

class NowLine extends StatelessWidget {
  const NowLine({super.key});
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 2, horizontal: 4),
        child: Stack(clipBehavior: Clip.none, children: [
          Container(height: 2, decoration: BoxDecoration(color: cAccent, borderRadius: BorderRadius.circular(2))),
          const Positioned(left: -4, top: -4, child: Dot(cAccent, size: 10)),
        ]),
      );
}

/* ---------------- week ---------------- */

class WeekView extends StatelessWidget {
  const WeekView({super.key, required this.events, required this.start, required this.now, required this.clock24, required this.rows, required this.onEvent, required this.onDay});
  final List<CalEvent> events;
  final DateTime start, now;
  final bool clock24, rows;
  final ValueChanged<CalEvent> onEvent;
  final ValueChanged<DateTime> onDay;

  @override
  Widget build(BuildContext context) {
    final days = [for (var i = 0; i < 7; i++) addDays(start, i)];
    if (rows) {
      // Each day as tall as its events; the week scrolls.
      return ListView.separated(itemCount: 7, separatorBuilder: (_, _) => const SizedBox(height: 10), itemBuilder: (_, i) => _day(days[i], true));
    }
    return Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      for (var i = 0; i < 7; i++) ...[if (i > 0) const SizedBox(width: 10), Expanded(child: _day(days[i], false))],
    ]);
  }

  Widget _day(DateTime d, bool row) {
    final today = sameDay(d, now);
    final cards = <Widget>[];
    var lineDone = !today;
    for (final e in eventsOnDay(events, d)) {
      // A "now" marker between past and upcoming timed events today.
      if (!lineDone && !e.allDay && e.start.isAfter(now)) {
        cards.add(const NowLine());
        lineDone = true;
      }
      cards.add(EventCard(e, now: now, clock24: clock24, onTap: () => onEvent(e)));
    }
    if (!lineDone) cards.add(const NowLine());
    final head = Padding(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 8),
      // A narrow column at big text sizes puts the date under the weekday instead of overflowing.
      child: Wrap(direction: row ? Axis.vertical : Axis.horizontal, crossAxisAlignment: WrapCrossAlignment.center, spacing: 8, children: [
        Text(dayShort(d).toUpperCase(), style: ts(12.8, color: cMuted, spacing: 1.5)),
        today
            ? Container(
                constraints: const BoxConstraints(minWidth: 33.6),
                height: 33.6,
                padding: const EdgeInsets.symmetric(horizontal: 6),
                decoration: BoxDecoration(color: cAccent, borderRadius: BorderRadius.circular(999)),
                child: Center(widthFactor: 1, child: Text('${d.day}', style: ts(19.2, w: 500, color: cAccentInk))),
              )
            : Text('${d.day}', style: ts(25.6, w: 300)),
      ]),
    );
    final list = row
        ? Padding(padding: const EdgeInsets.all(8), child: Column(children: _spaced(cards)))
        : ListView(padding: const EdgeInsets.fromLTRB(8, 0, 8, 48), children: _spaced(cards));
    final box = Container(
      decoration: BoxDecoration(
        color: Color.fromRGBO(255, 255, 255, today ? .1 : .05),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: today ? const Color(0x66FFD27A) : const Color(0x12FFFFFF)),
      ),
      child: row
          ? Row(crossAxisAlignment: CrossAxisAlignment.start, children: [SizedBox(width: 84, child: head), Expanded(child: list)])
          : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [head, Expanded(child: list)]),
    );
    // A tap anywhere on the day but an event card lists the day, as in month view; adding goes through Add.
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () => onDay(d),
      child: d.isBefore(startOfDay(now)) ? Opacity(opacity: .6, child: box) : box,
    );
  }

  List<Widget> _spaced(List<Widget> w) => [for (var i = 0; i < w.length; i++) Padding(padding: EdgeInsets.only(top: i == 0 ? 0 : 6), child: w[i])];
}

/* ---------------- month ---------------- */

class MonthView extends StatelessWidget {
  const MonthView({super.key, required this.app, required this.events, required this.now});
  final AppState app;
  final List<CalEvent> events;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final s = app.settings, a = app.anchor;
    final cells = monthGrid(a, s.weekStartsOn);
    final maxChips = math.max(1, MediaQuery.sizeOf(context).height ~/ (260 * s.fontScale));
    return Column(children: [
      Row(children: [
        for (final d in cells.take(7)) Expanded(child: Padding(padding: const EdgeInsets.fromLTRB(0, 4, 0, 6), child: Text(dayShort(d).toUpperCase(), textAlign: TextAlign.center, style: ts(12.5, color: cMuted, spacing: 1.5)))),
      ]),
      for (var r = 0; r < 6; r++)
        Expanded(
          child: Padding(
            padding: EdgeInsets.only(top: r == 0 ? 0 : 4),
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              for (var i = 0; i < 7; i++) ...[if (i > 0) const SizedBox(width: 4), Expanded(child: _cell(context, cells[r * 7 + i], maxChips))],
            ]),
          ),
        ),
    ]);
  }

  Widget _cell(BuildContext context, DateTime d, int maxChips) {
    final list = eventsOnDay(events, d), today = sameDay(d, now), c24 = app.settings.clock24;
    final cell = Container(
      padding: const EdgeInsets.all(6),
      clipBehavior: Clip.hardEdge,
      decoration: BoxDecoration(
        color: Color.fromRGBO(255, 255, 255, today ? .12 : .05),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: today ? const Color(0x80FFD27A) : const Color(0x0FFFFFFF)),
      ),
      child: LayoutBuilder(builder: (context, box) {
        final showTimes = box.maxWidth > 152 * app.settings.fontScale; // narrow day box: names over times
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(padding: const EdgeInsets.fromLTRB(4, 2, 4, 2), child: Text('${d.day}', style: ts(15.2, w: today ? 600 : 400, color: today ? cAccent : cText))),
          for (final e in list.take(maxChips))
            Container(
              margin: const EdgeInsets.only(top: 3),
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
              decoration: e.allDay ? BoxDecoration(color: e.color.withValues(alpha: .7), borderRadius: BorderRadius.circular(6)) : null,
              child: Row(children: [
                if (!e.allDay) ...[Dot(e.color, size: 7), const SizedBox(width: 6)],
                Expanded(
                  child: Text.rich(
                    TextSpan(children: [
                      if (!e.allDay && showTimes) TextSpan(text: '${formatTime(e.start, c24)} ', style: ts(12.8, w: 700)),
                      TextSpan(text: e.title),
                    ]),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: ts(12.8, color: e.allDay ? const Color(0xFF0D0F14) : cText),
                  ),
                ),
              ]),
            ),
          if (list.length > maxChips) Padding(padding: const EdgeInsets.fromLTRB(4, 2, 4, 0), child: Text('+${list.length - maxChips} more', style: ts(12, color: cMuted))),
        ]);
      }),
    );
    return GestureDetector(
      onTap: () => showDaySheet(context, app, d),
      child: Opacity(opacity: d.month != app.anchor.month ? .35 : 1, child: cell),
    );
  }
}

/* ---------------- agenda ---------------- */

class AgendaView extends StatelessWidget {
  const AgendaView({super.key, required this.events, required this.anchor, required this.now, required this.clock24, required this.onEvent});
  final List<CalEvent> events;
  final DateTime anchor, now;
  final bool clock24;
  final ValueChanged<CalEvent> onEvent;

  @override
  Widget build(BuildContext context) {
    final start = startOfDay(anchor);
    final days = [for (var i = 0; i < 14; i++) addDays(start, i)].map((d) => (d, eventsOnDay(events, d))).where((x) => x.$2.isNotEmpty).toList();
    if (days.isEmpty) return Center(child: Padding(padding: const EdgeInsets.all(40), child: Text('Nothing scheduled in the next two weeks.', style: ts(16, color: cMuted))));
    return ListView.builder(
      padding: const EdgeInsets.symmetric(horizontal: 12),
      itemCount: days.length,
      itemBuilder: (_, i) {
        final (d, list) = days[i];
        final today = sameDay(d, now);
        return Container(
          padding: const EdgeInsets.symmetric(vertical: 14),
          decoration: BoxDecoration(border: i == 0 ? null : const Border(top: BorderSide(color: cHair))),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SizedBox(
              width: 110,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(dayShort(d).toUpperCase(), style: ts(12.8, color: cMuted, spacing: 1.5)),
                Text('${d.day}', style: ts(35.2, w: 200, height: 1.1, color: today ? cAccent : cText)),
                Text(monthShort(d), style: ts(16, color: cMuted)),
              ]),
            ),
            const SizedBox(width: 18),
            Expanded(
              child: Column(children: [
                for (final e in list) Padding(padding: const EdgeInsets.only(bottom: 8), child: EventCard(e, now: now, clock24: clock24, big: true, onTap: () => onEvent(e))),
              ]),
            ),
          ]),
        );
      },
    );
  }
}
