import 'dart:async';
import 'dart:convert';
import 'dart:io';

// One line per change and per failure. On the Pi stdout goes to the journal: journalctl -u jcal-flutter
void logLine(String msg) => stdout.writeln(msg);

class HttpError implements Exception {
  HttpError(this.status, this.message);
  final int status;
  final String message;
  @override
  String toString() => message;
}

class Resp {
  Resp(this.status, this.bytes);
  final int status;
  final List<int> bytes;
  bool get ok => status >= 200 && status < 300;
  dynamic get json => bytes.isEmpty ? null : jsonDecode(utf8.decode(bytes));
}

// Plain dart:io HTTP (no package): JSON bodies are encoded, form bodies sent as-is. Tests subclass and override send.
class Net {
  Net() : _client = HttpClient()..userAgent = 'jcal-family-calendar/1.0 (self-hosted kitchen calendar)'..connectionTimeout = const Duration(seconds: 15);
  final HttpClient _client;

  Future<Resp> send(String method, Uri url, {Map<String, String> headers = const {}, Object? body}) async {
    final req = await _client.openUrl(method, url);
    headers.forEach(req.headers.set);
    if (body != null) {
      final data = body is String ? body : jsonEncode(body);
      if (body is! String) req.headers.contentType = ContentType.json;
      req.add(utf8.encode(data));
    }
    final res = await req.close().timeout(const Duration(seconds: 30));
    final bytes = await res.fold<List<int>>(<int>[], (a, b) => a..addAll(b)).timeout(const Duration(seconds: 60));
    return Resp(res.statusCode, bytes);
  }

  Future<Resp> get(Uri url, {Map<String, String> headers = const {}}) => send('GET', url, headers: headers);
}
