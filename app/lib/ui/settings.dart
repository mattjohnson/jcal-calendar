// Settings drawer (settings-ui.js). Every change applies live and is saved to settings.json.
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../core/model.dart';
import '../core/store.dart';
import '../core/weather.dart';
import '../state.dart';
import 'keyboard.dart';
import 'sheets.dart';
import 'theme.dart';

const _tabs = [('calendars', 'Calendars'), ('photos', 'Photos'), ('look', 'Look'), ('layout', 'Layout'), ('weather', 'Weather'), ('display', 'Display')];
const _widgetNames = {'clock': 'Clock & date', 'weather': 'Weather', 'photos': 'Family photos', 'history': 'This day in history', 'upnext': 'Up next', 'list': 'To-do list (web version only)'};

Future<void> openSettings(BuildContext context, AppState app, {String tab = 'calendars'}) => showGeneralDialog(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'Close',
      barrierColor: const Color(0x73000000),
      transitionDuration: const Duration(milliseconds: 250),
      transitionBuilder: (_, a, _, child) => FadeTransition(
        opacity: a,
        child: SlideTransition(position: Tween(begin: const Offset(.1, 0), end: Offset.zero).animate(CurvedAnimation(parent: a, curve: Curves.easeOut)), child: child),
      ),
      pageBuilder: (context, _, _) {
        final size = MediaQuery.sizeOf(context);
        return Align(
          alignment: Alignment.centerRight,
          child: Container(
            width: math.min(620, size.width * .96),
            height: size.height,
            decoration: const BoxDecoration(color: cSheet, borderRadius: BorderRadius.horizontal(left: Radius.circular(30)), border: Border(left: BorderSide(color: cHair))),
            child: Material(type: MaterialType.transparency, child: DefaultTextStyle(style: ts(16, color: cText), child: _Drawer(app: app, tab: tab))),
          ),
        );
      },
    );

class _Drawer extends StatefulWidget {
  const _Drawer({required this.app, required this.tab});
  final AppState app;
  final String tab;
  @override
  State<_Drawer> createState() => _DrawerState();
}

class _DrawerState extends State<_Drawer> {
  late String tab = widget.tab;
  final folder = TextEditingController(), bgUrl = TextEditingController(), wxQuery = TextEditingController();
  List<Map>? wxResults;
  bool connecting = false;

  AppState get app => widget.app;
  Settings get s => app.settings;

  @override
  void initState() {
    super.initState();
    folder.text = s.photos['folder'];
    bgUrl.text = s.appearance['customUrl'];
    app.addListener(_changed); // e.g. calendars reloaded after a toggle
  }

  void _changed() => mounted ? setState(() {}) : null;

  @override
  void dispose() {
    app.removeListener(_changed);
    folder.dispose();
    bgUrl.dispose();
    wxQuery.dispose();
    super.dispose();
  }

  void set(String path, dynamic v) => app.update((s) => s.set(path, v));

  Future<void> guard(Future<void> Function() f) async {
    try {
      await f();
    } catch (e) {
      app.say('$e');
    }
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(30, 24, 26, 8),
        child: Row(children: [Expanded(child: Text('Settings', style: ts(28.8))), Pill(icon: 'close', onTap: () => Navigator.pop(context))]),
      ),
      SizedBox(
        height: 46 + 22,
        child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.fromLTRB(24, 8, 24, 14), children: [
          for (final (k, l) in _tabs) Padding(padding: const EdgeInsets.only(right: 6), child: Pill(label: l, height: 46, padding: 14, on: k == tab, onTap: () => setState(() => tab = k))),
        ]),
      ),
      Expanded(
        child: ListView(
          key: PageStorageKey(tab), // each tab keeps its own scroll position across redraws
          padding: EdgeInsets.fromLTRB(30, 8, 30, 40 + MediaQuery.viewInsetsOf(context).bottom),
          children: switch (tab) {
            'photos' => _photos(),
            'look' => _look(),
            'layout' => _layout(),
            'weather' => _weather(),
            'display' => _display(),
            _ => _calendars(),
          },
        ),
      ),
    ]);
  }

  Widget row(Widget left, Widget right) => Container(
        constraints: const BoxConstraints(minHeight: 64),
        padding: const EdgeInsets.symmetric(vertical: 14),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: cHair))),
        child: Row(children: [Expanded(child: left), const SizedBox(width: 16), right]),
      );

  Widget lbl(String text, [String? small]) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(text),
        if (small != null) Padding(padding: const EdgeInsets.only(top: 2), child: Text(small, style: ts(13.6, color: cMuted))),
      ]);

  Widget help(String text) => Padding(padding: const EdgeInsets.symmetric(vertical: 12), child: Text(text, style: ts(15.2, color: cMuted, height: 1.5)));

  Widget slider(String label, String path, double min, double max, double step, String Function(double) fmt) {
    final v = (s.get(path) as num).toDouble();
    return Container(
      padding: const EdgeInsets.only(top: 14),
      decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: cHair))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text.rich(TextSpan(children: [TextSpan(text: '$label  '), TextSpan(text: fmt(v), style: ts(13.6, color: cMuted))])),
        SliderTheme(
          data: SliderThemeData(activeTrackColor: cAccent, thumbColor: cAccent, inactiveTrackColor: Color(0x2EFFFFFF), overlayShape: const RoundSliderOverlayShape(overlayRadius: 22), tickMarkShape: SliderTickMarkShape.noTickMark),
          child: Slider(
            value: v.clamp(min, max),
            min: min,
            max: max,
            divisions: ((max - min) / step).round(),
            onChanged: (x) => set(path, double.parse(x.toStringAsFixed(2))),
          ),
        ),
      ]),
    );
  }

  Widget chips<T>(List<(T, String)> options, T value, ValueChanged<T> onTap) => Wrap(spacing: 10, runSpacing: 10, children: [
        for (final (v, l) in options) Pill(label: l, height: 48, padding: 18, on: v == value, onTap: () => onTap(v)),
      ]);

  Widget field(String label, Widget child) => Padding(padding: const EdgeInsets.only(top: 20), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [FieldLabel(label), child]));

  String pct(double v) => '${(v * 100).round()}%';

  /* ---------------- tabs ---------------- */

  List<Widget> _calendars() {
    final g = app.google;
    if (!g.configured) {
      return [
        help('Google isn’t set up yet. The calendar is showing sample events.\n\n'
            '1. Create an OAuth client (type “Web application”) in Google Cloud Console — see the README.\n'
            '2. Add this redirect URI: ${g.redirectUri}\n'
            '3. Put the client ID and secret in ${app.home}/.env and restart.'),
      ];
    }
    final port = Uri.parse(g.redirectUri).port;
    return [
      if (app.accounts.isEmpty) help('No accounts connected yet. The calendar is showing sample events.'),
      for (final a in app.accounts) ...[
        row(Text(a, style: ts(16, w: 700)), Pill(label: 'Disconnect', onTap: () => guard(() => app.disconnect(a)))),
        for (final c in app.calendars.where((c) => c.account == a))
          Container(
            padding: const EdgeInsets.symmetric(vertical: 14),
            decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: cHair))),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Dot(hexColor(c.color), size: 14),
                const SizedBox(width: 12),
                Expanded(child: Text.rich(TextSpan(children: [TextSpan(text: c.name), if (!c.canEdit) TextSpan(text: ' (view only)', style: ts(13.6, color: cMuted))]))),
                Switch2(on: c.enabled, onTap: () => guard(() => app.update((s) => (s.calendar['calendars'] as Map)[c.key] = {...s.calendarPref(c.key), 'enabled': !c.enabled}, calendars: true))),
              ]),
              if (c.enabled)
                Padding(
                  padding: const EdgeInsets.only(top: 10),
                  child: Wrap(spacing: 8, runSpacing: 8, children: [
                    for (final p in palette)
                      GestureDetector(
                        onTap: () => guard(() => app.update((s) => (s.calendar['calendars'] as Map)[c.key] = {...s.calendarPref(c.key), 'color': p}, calendars: true)),
                        child: Container(width: 38, height: 38, decoration: BoxDecoration(color: hexColor(p), shape: BoxShape.circle, border: Border.all(color: p == c.color ? Colors.white : Colors.transparent, width: 3))),
                      ),
                  ]),
                ),
            ]),
          ),
      ],
      const SizedBox(height: 22),
      Row(children: [
        Pill(
          label: connecting ? 'Waiting for sign-in…' : 'Connect a Google account',
          primary: true,
          onTap: connecting
              ? null
              : () async {
                  setState(() => connecting = true);
                  await app.connect();
                  if (mounted) setState(() => connecting = false);
                },
        ),
      ]),
      if (connecting && !Platform.isMacOS)
        help('On your computer, open a tunnel to this screen:\n  ssh -L $port:localhost:$port <you>@<pi-name>\nthen go to http://localhost:$port/connect and sign in. This waits 10 minutes.'),
      help('Tip: create a shared “Family” calendar in Google Calendar, share it with everyone, and it shows up here automatically. Calendars shared with this account appear in the list above.'),
    ];
  }

  List<Widget> _photos() {
    final count = app.photos?.length;
    return [
      FieldLabel('Google Drive folder link'),
      KbField(controller: folder, hint: 'https://drive.google.com/drive/folders/…', lower: true),
      const SizedBox(height: 10),
      Row(children: [
        Pill(label: 'Use this folder', primary: true, onTap: () => guard(() async {
              await app.update((s) => s.photos['folder'] = folder.text.trim(), photos: true);
              app.say('Found ${app.photos?.length ?? 0} photos');
            })),
        const SizedBox(width: 12),
        if ((s.photos['folder'] as String).isNotEmpty) Text(count == null ? 'Checking folder…' : '$count photos found', style: ts(16, color: cMuted)),
      ]),
      slider('Change photo every', 'photos.interval', 5, 120, 5, (v) => '${v.round()} seconds'),
      help('Make a folder in Google Drive, share it with the family (and with the account connected here), then paste its link. New photos appear within about 15 minutes. iPhone HEIC photos work too.'),
    ];
  }

  List<Widget> _look() {
    final a = s.appearance;
    return [
      field('Background', chips([('seasonal', 'Seasonal & holidays'), ('photos', 'Family photos'), ('gradient', 'Simple gradient'), ('custom', 'My own image')], a['background'], (v) => set('appearance.background', v))),
      if (a['background'] == 'seasonal') help('Now showing: ${app.theme.label}. Photos are Wikimedia Commons featured pictures, chosen for the season and upcoming holidays.'),
      if (a['background'] == 'custom')
        field('Image link', KbField(controller: bgUrl, hint: 'https://…', lower: true, onSubmitted: (v) => set('appearance.customUrl', v.trim()), onChanged: (v) => set('appearance.customUrl', v.trim()))),
      slider('Panel tint — lower lets more of the picture through', 'appearance.panelOpacity', 0, .9, .05, pct),
      slider('Frost — how blurred the picture is behind panels', 'appearance.blur', 0, 40, 2, (v) => '${v.round()}px'),
      slider('Background dimming', 'appearance.dim', 0, .8, .05, pct),
      row(lbl('Slowly zoom the background', 'Turn off if the Pi stutters or runs hot.'), Switch2(on: s.bgZoom, onTap: () => set('appearance.bgZoom', !s.bgZoom))),
      slider('Text size', 'appearance.fontScale', .8, 1.5, .05, pct),
      row(lbl('24-hour clock'), Switch2(on: s.clock24, onTap: () => set('appearance.clock24', !s.clock24))),
    ];
  }

  List<Widget> _layout() {
    final widgets = s.widgets;
    Widget preset(String k, String name, List<Widget> mini) => Press(
          onTap: () => set('layout.preset', k),
          child: Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: const Color(0x0FFFFFFF), borderRadius: BorderRadius.circular(18), border: Border.all(color: s.preset == k ? cAccent : Colors.transparent, width: 2)),
            child: Column(children: [SizedBox(height: 70, child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: mini)), const SizedBox(height: 8), Text(name)]),
          ),
        );
    Widget box(Color c, {double? w, bool grow = false}) {
      final b = Container(width: w, margin: const EdgeInsets.symmetric(horizontal: 2), decoration: BoxDecoration(color: c, borderRadius: BorderRadius.circular(6)));
      return grow ? Expanded(child: b) : b;
    }

    const wc = Color(0x40FFFFFF), cc = Color(0x99FFD27A);
    return [
      field('Arrangement', GridView.count(crossAxisCount: 2, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 12, crossAxisSpacing: 12, childAspectRatio: 1.9, children: [
        preset('widgets-left', 'Widgets left', [box(wc, w: 50), box(cc, grow: true)]),
        preset('widgets-right', 'Widgets right', [box(cc, grow: true), box(wc, w: 50)]),
        preset('calendar-only', 'Calendar only', [box(cc, grow: true)]),
        preset('photo-frame', 'Photo frame', [Expanded(child: Container(decoration: BoxDecoration(borderRadius: BorderRadius.circular(6), gradient: const LinearGradient(colors: [Color(0xFF6F8FB0), Color(0xFFD0843A)]))))]),
      ])),
      slider('Widget column width', 'layout.split', .2, .45, .01, pct),
      field('Widgets (top to bottom)', Column(children: [
        for (var i = 0; i < widgets.length; i++)
          row(
            Text(_widgetNames[widgets[i]['id']] ?? '${widgets[i]['id']}'),
            Row(children: [
              Pill(icon: 'up', onTap: i == 0 ? null : () => app.update((s) => s.widgets.insert(i - 1, s.widgets.removeAt(i)))),
              const SizedBox(width: 8),
              Pill(icon: 'down', onTap: i == widgets.length - 1 ? null : () => app.update((s) => s.widgets.insert(i + 1, s.widgets.removeAt(i)))),
              const SizedBox(width: 12),
              Switch2(on: widgets[i]['on'] == true, onTap: () => app.update((s) => s.widgets[i]['on'] = !(s.widgets[i]['on'] == true))),
            ]),
          ),
      ])),
      field('Default view', chips([('week', 'Week'), ('month', 'Month'), ('agenda', 'Agenda')], s.view, (v) => set('calendar.view', v))),
      field('Week starts on', chips([(-1, 'Today (rolling)'), (0, 'Sunday'), (1, 'Monday')], s.weekStartsOn, (v) => set('calendar.weekStartsOn', v))),
    ];
  }

  List<Widget> _weather() {
    final w = s.weather;
    return [
      FieldLabel('Find your town'),
      Row(children: [
        Expanded(child: KbField(controller: wxQuery, hint: 'City or ZIP', onSubmitted: (_) => _search())),
        const SizedBox(width: 10),
        Pill(label: 'Search', primary: true, onTap: _search),
      ]),
      if (wxResults != null)
        wxResults!.isEmpty
            ? help('No matches.')
            : Column(children: [
                for (final r in wxResults!)
                  Press(
                    scale: .98,
                    onTap: () => guard(() async {
                      await app.update((s) => s.weather.addAll({'name': r['name'], 'lat': r['latitude'], 'lon': r['longitude']}), weather: true);
                      wxResults = null;
                    }),
                    child: Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                      child: Text([r['name'], r['admin1'], r['country']].whereType<String>().join(', ')),
                    ),
                  ),
              ]),
      help('${(w['name'] as String?)?.isNotEmpty == true ? 'Showing weather for ${w['name']}.' : 'No location set.'} Forecasts from Open-Meteo.'),
      field('Units', chips([('fahrenheit', '°F'), ('celsius', '°C')], w['units'], (v) => guard(() => app.update((s) => s.weather['units'] = v, weather: true)))),
    ];
  }

  void _search() => guard(() async {
        Kb.active.value?.$2.unfocus();
        wxResults = await searchPlaces(app.net, wxQuery.text);
      });

  List<Widget> _display() {
    final d = s.display;
    String shift(String t, int by) {
      final m = (int.parse(t.split(':')[0]) * 60 + int.parse(t.split(':')[1]) + by + 1440) % 1440;
      return '${(m ~/ 60).toString().padLeft(2, '0')}:${(m % 60).toString().padLeft(2, '0')}';
    }

    return [
      row(lbl('Night mode starts', 'Screen dims overnight; tap to wake it briefly.'), StepperRow(value: d['nightStart'], onStep: (x) => set('display.nightStart', shift(d['nightStart'], x * 30)))),
      row(lbl('Night mode ends'), StepperRow(value: d['nightEnd'], onStep: (x) => set('display.nightEnd', shift(d['nightEnd'], x * 30)))),
      slider('Night dimming', 'display.nightDim', 0, .95, .05, pct),
      field('Photo frame when idle', chips([(0, 'Off'), (5, '5 min'), (15, '15 min'), (30, '30 min'), (60, '1 hr')], s.screensaverMinutes, (v) => set('display.screensaverMinutes', v))),
      row(lbl('On-screen keyboard', 'Turn off if a keyboard is plugged in.'), Switch2(on: s.keyboard, onTap: () => set('display.keyboard', !s.keyboard))),
      row(lbl('Reload calendars, photos and backgrounds'), Pill(label: 'Reload', onTap: () => guard(app.reloadAll))),
    ];
  }
}
