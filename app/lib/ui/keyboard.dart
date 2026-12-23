// On-screen keyboard for the touchscreen (flutter-pi has no system keyboard). Shows when a KbField is focused.
import 'package:flutter/material.dart';

import 'icons.dart';
import 'theme.dart';

const kbHeight = 300.0;

class Kb {
  static final active = ValueNotifier<(TextEditingController, FocusNode, bool)?>(null); // controller, focus, lowercase field
  static bool enabled = true;
}

// A text field wired to the on-screen keyboard.
class KbField extends StatefulWidget {
  const KbField({super.key, required this.controller, this.hint = '', this.lower = false, this.maxLines = 1, this.onChanged, this.onSubmitted, this.autofocus = false});
  final TextEditingController controller;
  final String hint;
  final bool lower, autofocus;
  final int maxLines;
  final ValueChanged<String>? onChanged, onSubmitted;
  @override
  State<KbField> createState() => _KbFieldState();
}

class _KbFieldState extends State<KbField> {
  final _focus = FocusNode();

  @override
  void initState() {
    super.initState();
    _focus.addListener(() {
      if (_focus.hasFocus && Kb.enabled) {
        Kb.active.value = (widget.controller, _focus, widget.lower);
      } else if (!_focus.hasFocus && Kb.active.value?.$2 == _focus) {
        Kb.active.value = null;
      }
    });
    widget.controller.addListener(_changed);
  }

  String _last = '';
  void _changed() {
    if (widget.controller.text != _last) {
      _last = widget.controller.text;
      widget.onChanged?.call(_last); // the on-screen keys edit the controller directly
    }
  }

  @override
  void dispose() {
    widget.controller.removeListener(_changed);
    if (Kb.active.value?.$2 == _focus) Kb.active.value = null;
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => TextField(
        controller: widget.controller,
        focusNode: _focus,
        autofocus: widget.autofocus,
        maxLines: widget.maxLines,
        minLines: widget.maxLines,
        onSubmitted: widget.onSubmitted,
        style: ts(17.6),
        cursorColor: cAccent,
        decoration: InputDecoration(
          hintText: widget.hint,
          hintStyle: ts(17.6, color: cMuted),
          filled: true,
          fillColor: const Color(0x14FFFFFF),
          contentPadding: EdgeInsets.symmetric(horizontal: 18, vertical: widget.maxLines > 1 ? 12 : 17),
          enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: cHair)),
          focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: cAccent)),
        ),
      );
}

const _layouts = {
  'abc': ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  'num': ['1234567890', "-/:;()\$&@'", '.,?!"#%+'],
};

class OnScreenKeyboard extends StatefulWidget {
  const OnScreenKeyboard({super.key});
  @override
  State<OnScreenKeyboard> createState() => _OnScreenKeyboardState();
}

class _OnScreenKeyboardState extends State<OnScreenKeyboard> {
  String mode = 'abc';
  bool shift = true;

  @override
  void initState() {
    super.initState();
    Kb.active.addListener(_reset);
  }

  @override
  void dispose() {
    Kb.active.removeListener(_reset);
    super.dispose();
  }

  void _reset() {
    final a = Kb.active.value;
    if (a == null) return;
    setState(() {
      mode = 'abc';
      shift = a.$1.text.isEmpty && !a.$3;
    });
  }

  void _key(String k) {
    final (c, focus, _) = Kb.active.value!;
    final v = c.value, sel = v.selection.isValid ? v.selection : TextSelection.collapsed(offset: v.text.length);
    switch (k) {
      case 'back':
        final start = sel.isCollapsed ? (sel.start - 1).clamp(0, v.text.length) : sel.start;
        c.value = TextEditingValue(text: v.text.replaceRange(start, sel.end, ''), selection: TextSelection.collapsed(offset: start));
      case 'shift':
        setState(() => shift = !shift);
      case 'mode':
        setState(() => mode = mode == 'abc' ? 'num' : 'abc');
      case 'done':
        focus.unfocus();
      default:
        c.value = TextEditingValue(text: v.text.replaceRange(sel.start, sel.end, k), selection: TextSelection.collapsed(offset: sel.start + k.length));
        if (shift && mode == 'abc') setState(() => shift = false);
    }
  }

  // Outfit has no ⌫ or ⇧, and the Pi may have no fallback font, so those two keys are drawn icons.
  Widget _btn(String label, String k, {double flex = 1, double max = 92, bool on = false, double size = 21.6, String? icon}) => Flexible(
        flex: (flex * 10).round(),
        child: ConstrainedBox(
          constraints: BoxConstraints(maxWidth: max),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4),
            child: Listener(
              // pointer-down, not tap: fast typing on a touchscreen shouldn't wait for the tap gesture to settle
              onPointerDown: (_) => _key(k),
              child: Container(
                height: 62,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: on ? const Color(0xD9FFFFFF) : const Color(0x1FFFFFFF), borderRadius: BorderRadius.circular(12)),
                child: icon != null ? Ico(icon, size: 26, color: on ? cInk : cText) : Text(label, style: ts(size, color: on ? cInk : cText)),
              ),
            ),
          ),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final rows = [for (final r in _layouts[mode]!) [for (final ch in r.split('')) shift && mode == 'abc' ? ch.toUpperCase() : ch]];
    Widget row(List<Widget> keys) => Padding(padding: const EdgeInsets.only(top: 8), child: Row(mainAxisAlignment: MainAxisAlignment.center, children: keys));
    return Container(
      height: kbHeight,
      padding: const EdgeInsets.fromLTRB(8, 3, 8, 16), // 3 + 4 rows of 70 + 16 + the 1px border = kbHeight
      decoration: const BoxDecoration(color: Color(0xFF161922), border: Border(top: BorderSide(color: cHair))),
      child: Column(children: [
        row([for (final k in rows[0]) _btn(k, k), _btn('', 'back', flex: 1.6, max: 150, icon: 'back')]),
        row([for (final k in rows[1]) _btn(k, k)]),
        row([_btn('', 'shift', flex: 1.6, max: 150, on: shift, icon: 'shift'), for (final k in rows[2]) _btn(k, k), _btn(mode == 'abc' ? '123' : 'ABC', 'mode', flex: 1.6, max: 150, size: 16)]),
        row([_btn('space', ' ', flex: 5, max: 480, size: 16), _btn('Done', 'done', flex: 1.6, max: 150, size: 16)]),
      ]),
    );
  }
}

// Puts the keyboard over everything (dialogs included) and tells the screens underneath how much room it takes.
class KeyboardHost extends StatelessWidget {
  const KeyboardHost({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) => ValueListenableBuilder(
        valueListenable: Kb.active,
        builder: (context, active, _) {
          final mq = MediaQuery.of(context);
          return Stack(children: [
            MediaQuery(data: mq.copyWith(viewInsets: mq.viewInsets.copyWith(bottom: active == null ? 0 : kbHeight)), child: child),
            // TextFieldTapRegion: tapping a key isn't a "tap outside" that would unfocus the field
            if (active != null) const Positioned(left: 0, right: 0, bottom: 0, child: TextFieldTapRegion(child: OnScreenKeyboard())),
          ]);
        },
      );
}
