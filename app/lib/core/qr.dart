// A small QR code encoder (byte mode, error correction level L), the same as the web version's qr.js, which follows
// ISO/IEC 18004 as in Nayuki's reference qrcodegen. Made here so the app needs no package.
// shortcut: versions 1–5 only (up to 106 bytes, one Reed–Solomon block); add block interleaving for longer text.
import 'dart:convert';
import 'dart:math' as math;

const _dataCodewords = [0, 19, 34, 55, 80, 108];
const _eccCodewords = [0, 7, 10, 15, 20, 26];

int _gfMul(int x, int y) {
  var z = 0;
  for (var i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >> 7) * 0x11d);
    z ^= ((y >> i) & 1) * x;
  }
  return z;
}

List<int> _reedSolomon(List<int> data, int degree) {
  final div = List.filled(degree, 0)..[degree - 1] = 1;
  var root = 1;
  for (var i = 0; i < degree; i++) {
    for (var j = 0; j < degree; j++) {
      div[j] = _gfMul(div[j], root) ^ (j + 1 < degree ? div[j + 1] : 0);
    }
    root = _gfMul(root, 2);
  }
  final rem = List.filled(degree, 0, growable: true);
  for (final b in data) {
    final f = b ^ rem.removeAt(0);
    rem.add(0);
    for (var i = 0; i < degree; i++) {
      rem[i] ^= _gfMul(div[i], f);
    }
  }
  return rem;
}

final _masks = <bool Function(int x, int y)>[
  (x, y) => (x + y) % 2 == 0, (x, y) => y % 2 == 0, (x, y) => x % 3 == 0, (x, y) => (x + y) % 3 == 0,
  (x, y) => (x ~/ 3 + y ~/ 2) % 2 == 0, (x, y) => (x * y) % 2 + (x * y) % 3 == 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 == 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 == 0,
];

// Lower is easier to scan: long runs, 2×2 blocks, finder look-alikes and a lopsided dark share all cost.
int _penalty(List<List<bool>> m) {
  final n = m.length;
  var score = 0, dark = 0;
  final lines = [...m, for (var x = 0; x < n; x++) [for (final row in m) row[x]]];
  for (final line in lines) {
    for (var i = 0, run = 1; i < n; i++, run++) {
      if (i == n - 1 || line[i] != line[i + 1]) {
        if (run >= 5) score += run - 2;
        run = 0;
      }
    }
    final s = line.map((d) => d ? '1' : '0').join();
    for (final p in const ['10111010000', '00001011101']) {
      for (var i = s.indexOf(p); i >= 0; i = s.indexOf(p, i + 1)) {
        score += 40;
      }
    }
  }
  for (var y = 0; y < n; y++) {
    for (var x = 0; x < n; x++) {
      if (m[y][x]) dark++;
      if (x < n - 1 && y < n - 1 && m[y][x] == m[y][x + 1] && m[y][x] == m[y + 1][x] && m[y][x] == m[y + 1][x + 1]) score += 3;
    }
  }
  return score + 10 * (((dark * 20 - n * n * 10).abs() / (n * n)).ceil() - 1);
}

// The QR matrix for `text`: rows of booleans, true = dark. `mask` is chosen automatically unless given.
List<List<bool>> qrMatrix(String text, [int? mask]) {
  final bytes = utf8.encode(text);
  final ver = [1, 2, 3, 4, 5].firstWhere((v) => _dataCodewords[v] >= bytes.length + 2, orElse: () => -1);
  if (ver < 0) throw ArgumentError('QR text too long (${bytes.length} bytes)');
  final cap = _dataCodewords[ver] * 8, bits = <int>[];
  void put(int val, int len) {
    for (var i = len - 1; i >= 0; i--) {
      bits.add((val >> i) & 1);
    }
  }

  put(4, 4);
  put(bytes.length, 8);
  for (final b in bytes) {
    put(b, 8);
  }
  put(0, math.min(4, cap - bits.length));
  put(0, (8 - bits.length % 8) % 8);
  for (var pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) {
    put(pad, 8);
  }
  final data = [for (var i = 0; i < cap ~/ 8; i++) bits.sublist(i * 8, i * 8 + 8).fold(0, (a, b) => (a << 1) | b)];
  final words = [...data, ..._reedSolomon(data, _eccCodewords[ver])];

  final n = 17 + 4 * ver;
  final grid = List.generate(n, (_) => List.filled(n, false));
  final fixed = List.generate(n, (_) => List.filled(n, false));
  void set(int x, int y, bool dark) {
    grid[y][x] = dark;
    fixed[y][x] = true;
  }

  for (var i = 0; i < n; i++) {
    set(6, i, i % 2 == 0);
    set(i, 6, i % 2 == 0);
  }
  for (final (cx, cy) in [(3, 3), (n - 4, 3), (3, n - 4)]) {
    for (var dy = -4; dy <= 4; dy++) {
      for (var dx = -4; dx <= 4; dx++) {
        final x = cx + dx, y = cy + dy, d = math.max(dx.abs(), dy.abs());
        if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d != 2 && d != 4);
      }
    }
  }
  if (ver > 1) {
    for (var dy = -2; dy <= 2; dy++) {
      for (var dx = -2; dx <= 2; dx++) {
        set(n - 7 + dx, n - 7 + dy, math.max(dx.abs(), dy.abs()) != 1);
      }
    }
  }
  void format(int msk) {
    final d = (1 << 3) | msk; // level L
    var rem = d;
    for (var i = 0; i < 10; i++) {
      rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    }
    final f = ((d << 10) | rem) ^ 0x5412;
    bool bit(int i) => ((f >> i) & 1) == 1;
    for (var i = 0; i <= 5; i++) {
      set(8, i, bit(i));
    }
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (var i = 9; i < 15; i++) {
      set(14 - i, 8, bit(i));
    }
    for (var i = 0; i < 8; i++) {
      set(n - 1 - i, 8, bit(i));
    }
    for (var i = 8; i < 15; i++) {
      set(8, n - 15 + i, bit(i));
    }
    set(8, n - 8, true);
  }

  format(0); // reserve the format areas before placing data

  var i = 0;
  for (var right = n - 1; right >= 1; right -= 2) {
    if (right == 6) right = 5;
    for (var v = 0; v < n; v++) {
      for (var j = 0; j < 2; j++) {
        final x = right - j, y = ((right + 1) & 2) == 0 ? n - 1 - v : v;
        if (!fixed[y][x] && i < words.length * 8) {
          grid[y][x] = ((words[i >> 3] >> (7 - (i & 7))) & 1) == 1;
          i++;
        }
      }
    }
  }

  List<List<bool>> masked(int msk) {
    format(msk);
    return [
      for (var y = 0; y < n; y++) [for (var x = 0; x < n; x++) fixed[y][x] ? grid[y][x] : grid[y][x] != _masks[msk](x, y)],
    ];
  }

  if (mask != null) return masked(mask);
  List<List<bool>>? best;
  var bestScore = 0;
  for (var msk = 0; msk < 8; msk++) {
    final m = masked(msk), p = _penalty(m);
    if (best == null || p < bestScore) (best, bestScore) = (m, p);
  }
  return best!;
}
