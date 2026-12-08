import { html } from '../lib/html.js';
import { formData, handle, page, redirect } from '../lib/http.js';
import { isLockedOut, passcodeMatches, recordFailure, sessionCookie } from '../lib/session.js';

const form = (message, status = 200) =>
  page(html`
    <div class="panel narrow">
      <h1>Staff sign in</h1>
      <p class="muted">Enter the staff passcode to see your leads.</p>
      ${message ? html`<p class="error">${message}</p>` : ''}
      <form method="post" action="/staff/sign-in">
        <label for="passcode">Passcode</label>
        <input id="passcode" name="passcode" type="password" autocomplete="current-password" required>
        <button class="btn block" type="submit">Sign in</button>
      </form>
    </div>`, { title: 'Staff sign in', status });

export default handle(async (req, context) => {
  if (req.method !== 'POST') return form();

  const ip = context.ip ?? 'unknown';
  if (await isLockedOut(ip)) return form('Too many tries. Please wait 15 minutes and try again.', 429);

  const { passcode } = await formData(req);
  if (!passcodeMatches(passcode)) {
    await recordFailure(ip);
    return form('That passcode is not right. Please try again.', 401);
  }
  return redirect('/staff', { 'Set-Cookie': sessionCookie() });
});

export const config = { path: '/staff/sign-in' };
