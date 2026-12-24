'use strict';

// Use with locator.evaluateAll. Calendar artwork maps the full texture to 450 × 600,
// even for a 512 × 1024 source. Normal icons and atlas sheets retain their own ratio.
module.exports = function distortedImages(images) {
  return images.flatMap(img => {
    const {width, height} = img.getBoundingClientRect();
    if (!width || !height || !img.naturalWidth || !img.naturalHeight) return [];
    const fit = getComputedStyle(img).objectFit;
    const frame = img.closest('.td2-home-calendar-card .td2-home-news-art,' +
      ':is(.td2-st-card, .td2-st-rotation) .td2-st-poster');
    if (frame) {
      const r = frame.getBoundingClientRect();
      if (fit === 'fill' && Math.abs(width - height * .75) < 1 &&
          Math.abs(width - r.width) < 1 && Math.abs(height - r.height) < 1) return [];
    } else {
      const ratio = img.naturalWidth / img.naturalHeight;
      if (fit !== 'fill' || Math.min(Math.abs(width - height * ratio), Math.abs(height - width / ratio)) <= 1) return [];
    }
    return [{src: img.getAttribute('src'), width, height, fit, poster: !!frame}];
  });
};
