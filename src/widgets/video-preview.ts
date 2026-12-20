import type { WidgetInstance, WidgetMountContext } from './types';

type ParsedVideoSource =
  | { kind: 'youtube'; id: string; embedUrl: string; defaultPoster: string }
  | { kind: 'vimeo'; id: string; embedUrl: string }
  | { kind: 'direct'; url: string };

function parseVideoUrl(rawUrl: string): ParsedVideoSource | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'youtu.be') {
    const id = parsed.pathname.split('/').filter(Boolean)[0];
    if (id) {
      return {
        kind: 'youtube',
        id,
        embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0`,
        defaultPoster: `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`,
      };
    }
  }

  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    const segments = parsed.pathname.split('/').filter(Boolean);
    const id = parsed.searchParams.get('v')
      || (segments[0] === 'embed' || segments[0] === 'shorts' || segments[0] === 'live' ? segments[1] : undefined);
    if (id) {
      return {
        kind: 'youtube',
        id,
        embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0`,
        defaultPoster: `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`,
      };
    }
  }

  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const match = parsed.pathname.match(/\/(\d+)/);
    if (match?.[1]) {
      return {
        kind: 'vimeo',
        id: match[1],
        embedUrl: `https://player.vimeo.com/video/${match[1]}?autoplay=1`,
      };
    }
  }

  if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
    return { kind: 'direct', url: parsed.toString() };
  }

  return null;
}

export function mount({ root, props }: WidgetMountContext): WidgetInstance {
  const url = typeof props.url === 'string' ? props.url : '';
  const source = parseVideoUrl(url);
  if (!source) {
    root.textContent = 'Invalid video URL.';
    return {};
  }

  const title = typeof props.title === 'string' ? props.title : 'Play video';
  const aspectRatio = typeof props.aspectRatio === 'string' ? props.aspectRatio : '16/9';
  const poster = typeof props.poster === 'string'
    ? props.poster
    : source.kind === 'youtube'
      ? source.defaultPoster
      : undefined;

  root.replaceChildren();
  root.className = 'relative w-full overflow-hidden rounded-lg bg-base-300';
  root.style.aspectRatio = aspectRatio;

  if (source.kind === 'direct') {
    const video = document.createElement('video');
    video.src = source.url;
    video.controls = true;
    video.preload = 'metadata';
    if (poster) video.poster = poster;
    video.className = 'h-full w-full object-cover';
    root.appendChild(video);
    return {
      destroy() {
        root.replaceChildren();
      },
    };
  }

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'group relative flex h-full w-full cursor-pointer items-center justify-center overflow-hidden border-0 bg-base-300 p-0 text-left';
  button.setAttribute('aria-label', title);

  if (poster) {
    const img = document.createElement('img');
    img.src = poster;
    img.alt = title;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.className = 'absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105';
    button.appendChild(img);
  }

  const scrim = document.createElement('span');
  scrim.className = 'absolute inset-0 bg-neutral/40 transition-colors group-hover:bg-neutral/30';
  button.appendChild(scrim);

  const playBadge = document.createElement('span');
  playBadge.className = 'relative z-10 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-content shadow-lg transition-transform group-hover:scale-105';
  playBadge.textContent = `▶ ${title}`;
  button.appendChild(playBadge);

  button.addEventListener('click', () => {
    const iframe = document.createElement('iframe');
    iframe.src = source.embedUrl;
    iframe.title = title;
    iframe.className = 'h-full w-full border-0';
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    root.replaceChildren(iframe);
  });

  root.appendChild(button);
  return {
    destroy() {
      root.replaceChildren();
    },
  };
}
