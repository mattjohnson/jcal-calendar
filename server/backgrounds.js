// Seasonal background photos from Wikimedia Commons featured pictures (free licenses, no API key).
const API = 'https://commons.wikimedia.org/w/api.php';
const UA = 'jcal-family-calendar/1.0 (self-hosted kitchen calendar)';
const DAY = 86400000;
const cache = new Map(); // theme key -> { at, images }

const stripHtml = (s = '') => s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

export async function searchCommons(query, fetchImpl = fetch) {
  const params = new URLSearchParams({
    action: 'query', format: 'json', generator: 'search', gsrnamespace: '6', gsrlimit: '30',
    gsrsearch: `${query} incategory:Featured_pictures_on_Wikimedia_Commons`,
    prop: 'imageinfo', iiprop: 'url|size|extmetadata', iiurlwidth: '1920',
    iiextmetadatafilter: 'Artist|LicenseShortName',
  });
  const res = await fetchImpl(`${API}?${params}`, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`Wikimedia ${res.status}`);
  const pages = Object.values((await res.json()).query?.pages ?? {});
  return pages
    .map((p) => p.imageinfo?.[0])
    .filter((i) => i?.thumburl && i.width > i.height * 1.2) // landscape only
    .map((i) => ({
      url: i.thumburl,
      link: i.descriptionurl,
      credit: [stripHtml(i.extmetadata?.Artist?.value), i.extmetadata?.LicenseShortName?.value].filter(Boolean).join(' · '),
    }));
}

export async function seasonalImages(theme, fetchImpl = fetch) {
  const hit = cache.get(theme.key);
  if (hit && Date.now() - hit.at < DAY) return hit.images;
  const results = await Promise.allSettled(theme.queries.map((q) => searchCommons(q, fetchImpl)));
  const images = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  const unique = [...new Map(images.map((i) => [i.url, i])).values()];
  if (unique.length) cache.set(theme.key, { at: Date.now(), images: unique });
  return unique.length ? unique : hit?.images ?? [];
}
