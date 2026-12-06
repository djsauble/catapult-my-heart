// A worker that paints the title page's map thumbnails, so the page never stops to paint them.
// Each one costs a terrain's making, 13 to 30 ms, which on the page itself shows as a hitch.
//
//   const worker = new Worker(new URL('../gfx/thumbs.js', import.meta.url), { type: 'module' });
//   worker.postMessage({ maps: ['meadow', 'desert'], box: [520, 390] });
//   worker.onmessage = (e) => e.data   // one message a map: { id, image } (an ImageBitmap), or { id, error }
//
// It needs a browser that can draw in a worker (OffscreenCanvas). Where it cannot, the title page
// paints the thumbnails itself, one at a time, when it has nothing else to do (src/ui/lobby.js).

import { mapThumbnail } from './terrain.js';
import { MAPS } from '../sim/maps.js';

self.onmessage = (e) => {
  const { maps = [], box = [520, 390] } = (e && e.data) || {};
  for (const id of maps) {
    try {
      if (!Object.hasOwn(MAPS, id)) throw new Error(`There is no map called ${id}.`);
      const image = mapThumbnail(MAPS[id], box[0], box[1]).transferToImageBitmap();
      self.postMessage({ id, image }, [image]);
    } catch (err) {
      self.postMessage({ id, error: String((err && err.message) || err) });
    }
  }
};
