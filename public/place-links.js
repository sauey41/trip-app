export function googlePlaceLink(value) {
 try {
  const link = new URL(value);
  if (link.protocol !== 'https:' || link.username || link.password || link.port || link.href.length > 2048) return '';
  if (link.hostname === 'maps.app.goo.gl' && /^\/[A-Za-z0-9]+\/?$/.test(link.pathname)) return link.origin + link.pathname;
  if (link.hostname === 'goo.gl' && /^\/maps\/[A-Za-z0-9]+\/?$/.test(link.pathname)) return link.origin + link.pathname;
  if (['google.com','www.google.com','maps.google.com'].includes(link.hostname) &&
      (/^\/maps(?:\/|$)/.test(link.pathname) || (link.hostname === 'maps.google.com' && link.pathname === '/'))) return link.href;
 } catch {}
 return '';
}

export function placeFromLink(value) {
 const mapLink = googlePlaceLink(value);
 if (!mapLink) return null;
 const url = new URL(mapLink);
 let location = url.searchParams.get('query') || url.searchParams.get('q') || '';
 if (!location) {
  const place = /^\/maps\/place\/([^/]+)/.exec(url.pathname)?.[1];
  if (place) try { location = decodeURIComponent(place.replaceAll('+',' ')); } catch {}
 }
 return {mapLink, location:location.trim().slice(0,300)};
}
