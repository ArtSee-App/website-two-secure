// netlify/functions/search.js
const FormData = require('form-data');
const { HttpError, UpstreamError, preflight, json, bodyBuffer, callBackend, failure } = require('../lib/backend');

const MAX_BODY_BYTES = 6 * 1024 * 1024; // Netlify's own limit for a synchronous function
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

exports.handler = async (event) => {
  const early = preflight(event);
  if (early) return early;

  try {
    // The front end sends JSON: { bbox: {...}, imageData: "<base64 JPEG>" }
    let imageData;
    try {
      ({ imageData } = JSON.parse(bodyBuffer(event, MAX_BODY_BYTES).toString('utf8')) || {});
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(400, 'Invalid JSON body');
    }
    if (typeof imageData !== 'string' || !imageData || !BASE64.test(imageData)) {
      throw new HttpError(400, 'Missing or invalid imageData');
    }
    const buffer = Buffer.from(imageData, 'base64');

    const searchRes = await callBackend('search', '/artwork_search_for_website/', {}, () => {
      const form = new FormData();
      form.append('file', buffer, { filename: 'crop.jpg', contentType: 'image/jpeg' });
      return { method: 'POST', body: form, headers: form.getHeaders() };
    });
    if (!searchRes.ok) throw new UpstreamError('search', `status ${searchRes.status}`);

    return json(event, 200, await searchRes.json());
  } catch (err) {
    return failure(event, 'search', err);
  }
};
