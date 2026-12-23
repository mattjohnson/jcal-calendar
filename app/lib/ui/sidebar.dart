// Sidebar widgets (clock, weather, photos, this day in history, up next) and the photo-frame screen (widgets.js).
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../core/dates.dart';
import '../core/history.dart';
import '../core/model.dart';
import '../core/weather.dart';
import '../state.dart';
import 'backdrop.dart';
import 'icons.dart';
import 'sheets.dart';
import 'theme.dart';

class Sidebar extends StatelessWidget {
  const Sidebar({super.key, required this.app, required this.gap, this.portrait = false});
  final AppState app;
  final double gap;
  final bool portrait;

  @override
  Widget build(BuildContext context) {
    final s = app.settings;
    final ids = [for (final w in s.widgets) if (w['on'] == true && _builders.containsKey(w['id'])) w['id'] as String];
    if (portrait) {
      // shortcut: a fixed-height row in portrait (clock, weather, up next; no photo), sized for the clock and weather at this text size.
      final row = ids.where((id) => id != 'photos').toList();
      return SizedBox(
        height: 200 * s.fontScale,
        child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          for (var i = 0; i < row.length; i++) ...[if (i > 0) SizedBox(width: gap), Expanded(child: _builders[row[i]]!(app))],
        ]),
      );
    }
    return CustomMultiChildLayout(
      delegate: _SidebarLayout(ids, gap),
      children: [for (final id in ids) LayoutId(id: id, child: _builders[id]!(app))],
    );
  }
}

final _builders = <String, Widget Function(AppState)>{
  'clock': (a) => ClockWidget(app: a),
  'weather': (a) => WeatherWidget(app: a),
  'photos': (a) => PhotoWidget(app: a),
  'history': (a) => HistoryWidget(app: a),
  'upnext': (a) => UpNextWidget(app: a),
};

// Clock, weather and history take their natural height. The photo is at most 3:2, a print's shape, even with space to spare
// (taller only crops landscape photos); Up next gets what's left (at least 8rem), so it never crowds out the photo.
class _SidebarLayout extends MultiChildLayoutDelegate {
  _SidebarLayout(this.ids, this.gap);
  final List<String> ids;
  final double gap;

  @override
  void performLayout(Size size) {
    final w = size.width, h = <String, double>{};
    var rest = size.height - gap * (ids.length - 1);
    for (final id in ids.where((id) => id == 'clock' || id == 'weather' || id == 'history')) {
      rest -= h[id] = layoutChild(id, BoxConstraints(minWidth: w, maxWidth: w, maxHeight: math.max(0, rest))).height;
    }
    rest = math.max(0, rest);
    final hasPhoto = ids.contains('photos'), hasNext = ids.contains('upnext');
    if (hasPhoto) h['photos'] = math.min(rest, math.min(w / 1.5, hasNext ? math.max(180, rest - 128) : rest));
    if (hasNext) h['upnext'] = rest - (h['photos'] ?? 0);
    var y = 0.0;
    for (final id in ids) {
      if (id == 'photos' || id == 'upnext') layoutChild(id, BoxConstraints.tight(Size(w, h[id]!)));
      positionChild(id, Offset(0, y));
      y += h[id]! + gap;
    }
  }

  @override
  bool shouldRelayout(_SidebarLayout old) => old.ids.join() != ids.join() || old.gap != gap;
}

/* ---------------- clock ---------------- */

String greeting(int h) => h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';

(String, String) clockParts(DateTime now, bool clock24) =>
    clock24 ? (formatTime(now, true), '') : ('${now.hour % 12 == 0 ? 12 : now.hour % 12}:${pad(now.minute)}', now.hour < 12 ? 'AM' : 'PM');

class ClockWidget extends StatelessWidget {
  const ClockWidget({super.key, required this.app});
  final AppState app;

  @override
  Widget build(BuildContext context) {
    final big = (MediaQuery.sizeOf(context).width * .046).clamp(44.0, 72.0);
    return Glass(
      tint: app.settings.panelOpacity,
      padding: const EdgeInsets.fromLTRB(22, 16, 22, 16),
      // Repaints once a minute, on its own.
      child: RepaintBoundary(
        child: ValueListenableBuilder(
          valueListenable: app.minute,
          builder: (_, now, _) {
            final (time, ampm) = clockParts(now, app.settings.clock24);
            return Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Text.rich(TextSpan(children: [
                TextSpan(text: time, style: ts(big, w: 200, spacing: -big * .04, height: .95)),
                TextSpan(text: ' $ampm', style: ts(big * .32, w: 300, color: cMuted)),
              ])),
              const SizedBox(height: 6),
              Text(longDate(now), style: ts(17.6)),
              const SizedBox(height: 2),
              Text(greeting(now.hour), style: ts(14.4, color: cMuted)),
            ]);
          },
        ),
      ),
    );
  }
}

/* ---------------- weather ---------------- */

class WeatherWidget extends StatelessWidget {
  const WeatherWidget({super.key, required this.app});
  final AppState app;

  @override
  Widget build(BuildContext context) => GestureDetector(
        onTap: () => app.weather.value == null ? null : showWeatherSheet(context, app),
        child: Glass(
          tint: app.settings.panelOpacity,
          padding: const EdgeInsets.fromLTRB(22, 16, 22, 16),
          child: ValueListenableBuilder(
            valueListenable: app.weather,
            builder: (context, w, _) => w == null ? Text('Set your location in Settings → Weather.', style: ts(16, color: cMuted)) : _body(w),
          ),
        ),
      );

  Widget _body(Weather w) {
    final c = w.current, d = w.daily, place = app.settings.weather['name'] as String? ?? '';
    final (icon, desc) = wmo(c['weather_code'], c['is_day'] == 1);
    return LayoutBuilder(builder: (context, box) {
      return Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        Row(children: [
          Ico(icon, size: 44, stroke: 1.4),
          const SizedBox(width: 16),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${(c['temperature_2m'] as num).round()}°', style: ts(38.4, w: 200, height: 1)),
              Text('$desc · Feels ${(c['apparent_temperature'] as num).round()}°${place.isEmpty ? '' : ' · $place'}', style: ts(16, color: cMuted)),
            ]),
          ),
        ]),
        if (box.maxWidth > 184 * app.settings.fontScale) // too narrow for five days at this text size
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Row(children: [
              for (var i = 0; i < math.min(5, (d['time'] as List).length); i++)
                Expanded(
                  child: Column(children: [
                    Text(i == 0 ? 'Today' : dayShort(parseEventDate(d['time'][i])), style: ts(13.6, color: cMuted)),
                    const SizedBox(height: 2),
                    Ico(wmo(d['weather_code'][i]).$1, size: 22, stroke: 1.6),
                    const SizedBox(height: 2),
                    Text('${(d['temperature_2m_max'][i] as num).round()}°', style: ts(13.6)),
                    Text('${(d['temperature_2m_min'][i] as num).round()}°', style: ts(13.6, color: cMuted)),
                  ]),
                ),
            ]),
          ),
      ]);
    });
  }
}

/* ---------------- photos ---------------- */

class PhotoWidget extends StatelessWidget {
  const PhotoWidget({super.key, required this.app});
  final AppState app;

  @override
  Widget build(BuildContext context) => GestureDetector(
        onTap: app.startSlideshow, // tap the photo for the full-screen slideshow
        child: Glass(
          tint: app.settings.panelOpacity,
          child: ValueListenableBuilder(
            valueListenable: app.photo,
            builder: (context, file, _) => file == null
                ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text('Add a Google Drive photo folder in Settings → Photos.', textAlign: TextAlign.center, style: ts(16, color: cMuted))))
                : LayoutBuilder(builder: (context, box) {
                    // Decode at the size shown (about 375 px wide here), not the 1920 px file.
                    final px = (box.maxWidth * MediaQuery.devicePixelRatioOf(context)).round();
                    return AnimatedSwitcher(
                      duration: const Duration(milliseconds: 1500),
                      child: SizedBox.expand(
                        key: ValueKey(file.path),
                        child: Image(image: ResizeImage(FileImage(file), width: px, policy: ResizeImagePolicy.fit), fit: BoxFit.cover, gaplessPlayback: true),
                      ),
                    );
                  }),
          ),
        ),
      );
}

/* ---------------- this day in history ---------------- */

class HistoryWidget extends StatelessWidget {
  const HistoryWidget({super.key, required this.app});
  final AppState app;

  @override
  Widget build(BuildContext context) => ValueListenableBuilder(
        valueListenable: app.minute,
        builder: (context, now, _) {
          final h = historyFor(now);
          if (h == null) return const SizedBox.shrink();
          final e = h.entry;
          return GestureDetector(
            onTap: () => showHistorySheet(context, app, h.key),
            child: Glass(
              tint: app.settings.panelOpacity,
              padding: const EdgeInsets.fromLTRB(22, 16, 22, 16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                Text((h.today ? 'On this day' : '${dayLabel(h.key)} in history').toUpperCase(), style: label),
                const SizedBox(height: 10),
                Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  if (e['img'] case final String img) ...[HistoryPhoto(app: app, url: img, width: 76, height: 76), const SizedBox(width: 14)],
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(yearLabel(e['year']), style: ts(17.6, w: 500)),
                      Text(e['text'], maxLines: 3, overflow: TextOverflow.ellipsis, style: ts(15.2, height: 1.35)),
                    ]),
                  ),
                ]),
              ]),
            ),
          );
        },
      );
}

/* ---------------- up next ---------------- */

class UpNextWidget extends StatelessWidget {
  const UpNextWidget({super.key, required this.app});
  final AppState app;

  @override
  Widget build(BuildContext context) {
    final now = app.minute.value, c24 = app.settings.clock24;
    final horizon = addDays(startOfDay(now), 2);
    final next = app.visible.where((e) => !e.allDay && e.end.isAfter(now) && e.start.isBefore(horizon)).take(8).toList();
    return Glass(
      tint: app.settings.panelOpacity,
      padding: const EdgeInsets.fromLTRB(26, 22, 26, 0),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('UP NEXT', style: label),
        const SizedBox(height: 12),
        Expanded(
          child: next.isEmpty
              ? Text('Nothing else today. Enjoy!', style: ts(16, color: cMuted))
              : ListView.builder(
                  padding: const EdgeInsets.only(bottom: 20),
                  itemCount: next.length,
                  itemBuilder: (context, i) {
                    final e = next[i];
                    final when = !e.start.isAfter(now)
                        ? 'Happening now'
                        : sameDay(e.start, now)
                            ? '${formatTime(e.start, c24)} · ${relative(now, e.start)}'
                            : 'Tomorrow ${formatTime(e.start, c24)}';
                    return GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTap: () => openEvent(context, app, e),
                      child: Container(
                        padding: const EdgeInsets.symmetric(vertical: 10),
                        decoration: BoxDecoration(border: i == 0 ? null : const Border(top: BorderSide(color: cHair))),
                        child: IntrinsicHeight(
                          child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                            Container(width: 5, decoration: BoxDecoration(color: e.color, borderRadius: BorderRadius.circular(4))),
                            const SizedBox(width: 14),
                            Expanded(
                              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                Text(e.title, style: ts(16.8, w: 500)),
                                Text(when, style: ts(14.4, color: cMuted)),
                              ]),
                            ),
                          ]),
                        ),
                      ),
                    );
                  },
                ),
        ),
      ]),
    );
  }
}

/* ---------------- photo frame ---------------- */

class FrameView extends StatelessWidget {
  const FrameView({super.key, required this.app});
  final AppState app;

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context), c24 = app.settings.clock24;
    final big = (size.width * .13).clamp(80.0, 176.0);
    const shadow = [Shadow(color: Color(0x4D000000), blurRadius: 30, offset: Offset(0, 4))];
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: size.width * .05, vertical: size.height * .05),
      child: ValueListenableBuilder(
        valueListenable: app.minute,
        builder: (context, now, _) {
          final (time, ampm) = clockParts(now, c24);
          final next = app.visible.where((e) => e.end.isAfter(now) && e.start.isBefore(addDays(startOfDay(now), 2))).take(3);
          return Column(mainAxisAlignment: MainAxisAlignment.end, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text.rich(TextSpan(children: [
              TextSpan(text: time, style: ts(big, w: 200, spacing: -big * .04, height: .9).copyWith(shadows: shadow)),
              TextSpan(text: '  $ampm', style: ts(big * .3, w: 300).copyWith(shadows: shadow)),
            ])),
            const SizedBox(height: 8),
            Text(longDate(now), style: ts(32, w: 300).copyWith(shadows: const [Shadow(color: Color(0x80000000), blurRadius: 16, offset: Offset(0, 2))])),
            const SizedBox(height: 26),
            Wrap(spacing: 14, runSpacing: 14, children: [
              for (final e in next)
                ConstrainedBox(
                  constraints: BoxConstraints(minWidth: 240, maxWidth: size.width * .3),
                  child: IntrinsicWidth(child: _FrameCard(e: e, now: now, clock24: c24)),
                ),
            ]),
          ]);
        },
      ),
    );
  }
}

class _FrameCard extends StatelessWidget {
  const _FrameCard({required this.e, required this.now, required this.clock24});
  final CalEvent e;
  final DateTime now;
  final bool clock24;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.fromLTRB(18, 14, 20, 14),
        decoration: BoxDecoration(
          color: e.allDay ? e.color : const Color(0x8C0F121A),
          borderRadius: BorderRadius.circular(12),
          border: e.allDay ? null : Border(left: BorderSide(color: e.color, width: 4)),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(e.title, style: ts(20.8, w: 600, color: e.allDay ? const Color(0xFF0D0F14) : cText)),
          if (!e.allDay) Text('${dayShort(e.start)} ${formatTime(e.start, clock24)} – ${formatTime(e.end, clock24)}${e.location.isEmpty ? '' : ' · ${e.location}'}', maxLines: 2, overflow: TextOverflow.ellipsis, style: ts(16, color: cMuted)),
        ]),
      );
}
