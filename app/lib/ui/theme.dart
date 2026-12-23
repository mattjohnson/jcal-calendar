// Colors, type and the small touch controls shared by every screen (the web version's CSS, as widgets).
import 'package:flutter/material.dart';

import 'icons.dart';

const cText = Color(0xFFF6F7FB);
const cMuted = Color(0xBFF6F7FB); // 75%
const cHair = Color(0x1FFFFFFF); // 12%
const cAccent = Color(0xFFFFD27A);
const cAccentInk = Color(0xFF2A1D00);
const cInk = Color(0xFF10131B);
const cDanger = Color(0xFFE5484D);
const cRain = Color(0xFF7DCFFF);
const cSheet = Color(0xFF14171F); // dialogs: opaque instead of a live blur (a blur per frame is the Pi's weak spot); see-through text behind them reads as a glitch
const tap = 56.0;

// Outfit is a variable font: weight goes through the 'wght' axis.
TextStyle ts(double size, {double w = 400, Color? color, double? height, double? spacing, List<FontFeature>? features}) => TextStyle(
      fontFamily: 'Outfit',
      fontSize: size,
      fontWeight: FontWeight.values[((w / 100).round() - 1).clamp(0, 8)],
      fontVariations: [FontVariation('wght', w)],
      color: color,
      height: height,
      letterSpacing: spacing,
      fontFeatures: features,
    );

TextStyle get label => ts(12.8, w: 500, color: cMuted, spacing: 1.8); // the uppercase section labels

Color mix(Color c, double amount, Color base) => Color.lerp(base, c, amount)!;

// Press feedback like the web's :active { transform: scale(.95) }, without ink splashes.
class Press extends StatefulWidget {
  const Press({super.key, required this.child, this.onTap, this.scale = 0.95});
  final Widget child;
  final VoidCallback? onTap;
  final double scale;
  @override
  State<Press> createState() => _PressState();
}

class _PressState extends State<Press> {
  bool _down = false;
  void _set(bool v) => setState(() => _down = v);

  @override
  Widget build(BuildContext context) {
    if (widget.onTap == null) return Opacity(opacity: 0.4, child: widget.child);
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTapDown: (_) => _set(true),
      onTapUp: (_) => _set(false),
      onTapCancel: () => _set(false),
      onTap: widget.onTap,
      child: AnimatedScale(scale: _down ? widget.scale : 1, duration: const Duration(milliseconds: 100), child: widget.child),
    );
  }
}

// A rounded pill: .pill-btn, .chipbtn, .icon-btn and friends.
class Pill extends StatelessWidget {
  const Pill({super.key, this.label, this.icon, this.trailingIcon, this.onTap, this.on = false, this.primary = false, this.danger = false, this.height = tap, this.padding = 22, this.fontSize = 16});
  final String? label, icon, trailingIcon;
  final VoidCallback? onTap;
  final bool on, primary, danger;
  final double height, padding, fontSize;

  @override
  Widget build(BuildContext context) {
    final bg = danger ? cDanger : primary ? cAccent : on ? const Color(0xEBFFFFFF) : const Color(0x14FFFFFF);
    final fg = danger ? Colors.white : primary ? cAccentInk : on ? cInk : cText;
    return Press(
      onTap: onTap,
      child: Container(
        height: height,
        constraints: BoxConstraints(minWidth: height),
        padding: EdgeInsets.symmetric(horizontal: label == null ? 0 : padding),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999), border: Border.all(color: primary || danger || on ? Colors.transparent : cHair)),
        child: Row(mainAxisSize: MainAxisSize.min, mainAxisAlignment: MainAxisAlignment.center, children: [
          if (icon != null) Ico(icon!, color: fg),
          if (icon != null && label != null) const SizedBox(width: 8),
          if (label != null) Text(label!, style: ts(fontSize, w: 500, color: fg)),
          if (trailingIcon != null) ...[const SizedBox(width: 4), Ico(trailingIcon!, size: 18, color: fg)],
        ]),
      ),
    );
  }
}

// Segmented control (Week | Month | Agenda).
class Seg<T> extends StatelessWidget {
  const Seg({super.key, required this.options, required this.value, required this.onChanged});
  final List<(T, String)> options;
  final T value;
  final ValueChanged<T> onChanged;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(4),
        decoration: BoxDecoration(color: const Color(0x14FFFFFF), borderRadius: BorderRadius.circular(999), border: Border.all(color: cHair)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          for (final (v, l) in options)
            Press(
              onTap: () => onChanged(v),
              child: Container(
                height: tap - 10,
                padding: const EdgeInsets.symmetric(horizontal: 20),
                alignment: Alignment.center,
                decoration: BoxDecoration(color: v == value ? const Color(0xEBFFFFFF) : null, borderRadius: BorderRadius.circular(999)),
                child: Text(l, style: ts(16, w: 500, color: v == value ? cInk : cMuted)),
              ),
            ),
        ]),
      );
}

class Switch2 extends StatelessWidget {
  const Switch2({super.key, required this.on, required this.onTap});
  final bool on;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => GestureDetector(
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 200),
          width: 64,
          height: 36,
          padding: const EdgeInsets.all(4),
          alignment: on ? Alignment.centerRight : Alignment.centerLeft,
          decoration: BoxDecoration(color: on ? const Color(0xFF34C759) : const Color(0x2EFFFFFF), borderRadius: BorderRadius.circular(999)),
          child: Container(width: 28, height: 28, decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle)),
        ),
      );
}

class Dot extends StatelessWidget {
  const Dot(this.color, {super.key, this.size = 8});
  final Color color;
  final double size;
  @override
  Widget build(BuildContext context) => Container(width: size, height: size, decoration: BoxDecoration(color: color, shape: BoxShape.circle));
}

// Uppercase field label.
class FieldLabel extends StatelessWidget {
  const FieldLabel(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(text.toUpperCase(), style: label));
}
