// Open-Meteo forecast and town search (free, no key).
import 'net.dart';

class Weather {
  Weather(this.json);
  final Map json;
  Map get current => json['current'];
  Map get hourly => json['hourly'];
  Map get daily => json['daily'];
  String get windUnit => (json['current_units']['wind_speed_10m'] as String).replaceAll('mp/h', 'mph');
  // Index of the current hour in `hourly` (current.time is mid-hour, e.g. 11:15).
  int get hourIndex => (hourly['time'] as List).indexWhere((t) => (t as String).compareTo((current['time'] as String).substring(0, 13)) >= 0);
}

// WMO weather code -> (icon name, description).
(String, String) wmo(int code, [bool isDay = true]) {
  if (code == 0) return (isDay ? 'sun' : 'moon', 'Clear');
  if (code <= 2) return (isDay ? 'partly' : 'moon', code == 1 ? 'Mostly clear' : 'Partly cloudy');
  if (code == 3) return ('cloud', 'Cloudy');
  if (code <= 48) return ('fog', 'Foggy');
  if (code <= 57) return ('rain', 'Drizzle');
  if (code <= 67) return ('rain', 'Rain');
  if (code <= 77) return ('snow', 'Snow');
  if (code <= 82) return ('rain', 'Showers');
  if (code <= 86) return ('snow', 'Snow showers');
  return ('storm', 'Thunderstorms');
}

Future<Weather> fetchWeather(Net net, {required num lat, required num lon, required String units}) async {
  final c = units == 'celsius';
  final res = await net.get(Uri.https('api.open-meteo.com', '/v1/forecast', {
    'latitude': '$lat', 'longitude': '$lon', 'timezone': 'auto', 'forecast_days': '7',
    'current': 'temperature_2m,weather_code,is_day,apparent_temperature,relative_humidity_2m,wind_speed_10m',
    'hourly': 'temperature_2m,weather_code,precipitation_probability,is_day',
    'daily': 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',
    'temperature_unit': c ? 'celsius' : 'fahrenheit',
    'wind_speed_unit': c ? 'kmh' : 'mph',
  }));
  if (!res.ok) throw HttpError(502, 'Weather unavailable');
  return Weather(res.json);
}

Future<List<Map>> searchPlaces(Net net, String name) async {
  final res = await net.get(Uri.https('geocoding-api.open-meteo.com', '/v1/search', {'count': '6', 'name': name}));
  return ((res.json as Map)['results'] as List? ?? const []).cast<Map>();
}
