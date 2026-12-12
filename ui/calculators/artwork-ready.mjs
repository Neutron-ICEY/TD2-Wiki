// A hidden container gets no image priority, so the first screen would appear with blank icons or alt text.
// Preload what it shows: <img>, SVG <image> atlas sheets and url() values in inline styles.
// Lazy pictures belong to drawers and stay deferred.
function artworkUrls(root) {
  const urls = new Set();
  const add = url => { if (url) urls.add(new URL(url, document.baseURI).href); };
  for (const img of root.querySelectorAll('img:not([loading="lazy"])')) add(img.getAttribute('src'));
  for (const image of root.querySelectorAll('image')) add(image.getAttribute('href'));
  for (const node of root.querySelectorAll('[style*="url("]')) {
    for (const [, url] of node.getAttribute('style').matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) add(url);
  }
  return urls;
}

/** Resolve when every first-screen picture has loaded or failed, after `timeout` ms, or on abort.
 * A failed or slow picture never blocks the reveal; the caller checks the signal afterwards. */
export function artworkReady(root, signal, timeout = 8000) {
  const urls = artworkUrls(root);
  if (!urls.size || signal.aborted) return Promise.resolve();
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, timeout);
    signal.addEventListener('abort', done, {once: true});
    Promise.all([...urls].map(url => {
      const image = new Image();
      image.decoding = 'async';
      image.src = url;
      return image.decode().catch(() => {});
    })).then(done);
  });
}
