import { html } from '../lib/html.js';
import { handle, page } from '../lib/http.js';
import { databaseStatus } from '../lib/db.js';

export default handle(async () => {
  const ok = await databaseStatus();
  return page(html`<div class="panel narrow"><h1>Status</h1><p>The app is running.</p><p class="muted">database: ${ok ? 'ok' : 'needs attention'}</p></div>`, { title: 'Status' });
});

export const config = { path: '/health' };
