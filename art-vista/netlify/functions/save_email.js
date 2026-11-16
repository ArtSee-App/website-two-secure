// netlify/functions/save_email.js
const { HttpError, UpstreamError, preflight, json, bodyBuffer, callBackend, failure } = require('../lib/backend');

const MAX_BODY_BYTES = 2048;
const MAX_EMAIL_LENGTH = 254;
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

exports.handler = async (event) => {
  const early = preflight(event);
  if (early) return early;

  try {
    // JSON body: { email_to_save }
    let email;
    try {
      ({ email_to_save: email } = JSON.parse(bodyBuffer(event, MAX_BODY_BYTES).toString('utf8')) || {});
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(400, 'Invalid JSON body');
    }
    if (typeof email !== 'string') throw new HttpError(400, 'Missing email_to_save');
    email = email.trim();
    if (!email || email.length > MAX_EMAIL_LENGTH || !EMAIL.test(email)) {
      throw new HttpError(400, 'Invalid e-mail address');
    }

    // The backend route is a GET with query parameters.
    const apiRes = await callBackend('save_email', '/save_email/', { email_to_save: email });
    if (!apiRes.ok) throw new UpstreamError('save_email', `status ${apiRes.status}`);

    return json(event, 200, { message: 'Email saved successfully.' });
  } catch (err) {
    return failure(event, 'save_email', err);
  }
};
