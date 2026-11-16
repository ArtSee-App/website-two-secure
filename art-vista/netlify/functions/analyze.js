// netlify/functions/analyze.js
const { HttpError, UpstreamError, preflight, json, header, bodyBuffer, callBackend, failure } = require('../lib/backend');

const MAX_BODY_BYTES = 6 * 1024 * 1024; // Netlify's own limit for a synchronous function

exports.handler = async (event) => {
  const early = preflight(event);
  if (early) return early;

  try {
    const contentType = header(event, 'content-type') || '';
    if (!/^multipart\/form-data;\s*boundary=[\w'()+,\-./:=? ]{1,200}$/i.test(contentType)) {
      throw new HttpError(415, 'Expected multipart/form-data');
    }
    const rawBody = bodyBuffer(event, MAX_BODY_BYTES);

    const apiRes = await callBackend('bbox', '/get_bbox_for_website/', {}, () => ({
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body: rawBody
    }));
    if (!apiRes.ok) throw new UpstreamError('bbox', `status ${apiRes.status}`);

    return json(event, 200, await apiRes.json());
  } catch (err) {
    return failure(event, 'analyze', err);
  }
};
