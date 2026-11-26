/* global __ENV */
// Load test: guests browsing a gallery (the hottest path at a live event).
// Each iteration: open the event, list an album (signed thumb/web URLs are
// minted per photo), request a download link. Thresholds fail the run.
//   API=http://localhost:4100 TOKEN=<firebase id token> EVENT=<event id> k6 run infra/k6/gallery.js
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  scenarios: {
    guests: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '10s', target: 50 },
        { duration: '30s', target: 50 },
        { duration: '5s', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{name:event}': ['p(95)<300'],
    'http_req_duration{name:photos}': ['p(95)<500'],
  },
};

const API = __ENV.API || 'http://localhost:4100';
const params = (name) => ({ headers: { Authorization: `Bearer ${__ENV.TOKEN}` }, tags: { name } });

export default function () {
  const ev = http.get(`${API}/events/${__ENV.EVENT}`, params('event'));
  check(ev, { 'event 200': (r) => r.status === 200 });
  const albums = ev.json('albums') || [];
  if (albums.length) {
    const ph = http.get(`${API}/albums/${albums[0].id}/photos`, params('photos'));
    check(ph, {
      'photos 200': (r) => r.status === 200,
      'signed urls': (r) =>
        (r.json('photos') || []).every(
          (p) => p.status !== 'ready' || String(p.thumbUrl).includes('X-Amz-Signature'),
        ),
    });
    const first = (ph.json('photos') || [])[0];
    // 403 is the correct answer for guests whose downloads are turned off.
    const dl = { ...params('download'), responseCallback: http.expectedStatuses(200, 403) };
    if (first)
      check(http.get(`${API}/photos/${first.id}/download`, dl), {
        'download link': (r) => r.status === 200 || r.status === 403,
      });
  }
  sleep(1);
}
