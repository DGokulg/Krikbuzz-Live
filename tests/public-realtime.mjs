import WebSocket from 'ws';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';

const base = process.env.BASE || 'http://127.0.0.1:3000';
const origin = new URL(base).origin;
const sockets = [];
const arrivals = new Map();
const samples = Number(process.env.BALLS || 3);
const head = async () => (await (await fetch(base + '/api/matches')).json()).matches.find(m => m.id === 'demo').lastSeq;
const cursor = await head();
let cutoff = Infinity;
let timer;
try {
  await Promise.all(Array.from({ length: 50 }, (_, i) => new Promise((resolve, reject) => {
    let last = cursor;
    const ws = new WebSocket(base.replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + cursor, { origin });
    sockets.push(ws);
    ws.once('open', resolve);
    ws.on('error', reject);
    ws.on('message', raw => {
      const b = JSON.parse(raw);
      if (b.type !== 'ball') return;
      if (b.seq !== last + 1) { ws.close(1008); return; }
      last = b.seq;
      if (last <= cutoff || last > cutoff + samples) return;
      const times = arrivals.get(last) || [];
      times.push(performance.now());
      arrivals.set(last, times);
    });
    ws.on('close', () => { if (last < cutoff + samples) reject(Error('viewer ' + i + ' closed early')); });
  })));
  cutoff = await head() + 1;
  await new Promise((resolve, reject) => {
    timer = setInterval(() => {
      if (Array.from({length: samples}, (_, i) => arrivals.get(cutoff + i + 1)?.length === 50).every(Boolean)) {
        clearInterval(timer); resolve();
      }
    }, 100);
    setTimeout(() => { clearInterval(timer); reject(Error('delivery timeout')); }, 30000 + samples * 4000).unref();
  });
  const spreads = [...arrivals.values()].map(t => Math.max(...t) - Math.min(...t));
  assert(spreads.every(ms => ms < 1000), 'viewer arrival spread exceeded one second');
  const replay = await new Promise((resolve, reject) => {
    const ws = new WebSocket(base.replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + cursor, { origin });
    sockets.push(ws);
    const seqs = [];
    const timeout = setTimeout(() => reject(Error('replay timeout')), 15000);
    ws.on('error', reject);
    ws.on('message', raw => {
      const b = JSON.parse(raw);
      if (b.type !== 'ball') return;
      seqs.push(b.seq);
      if (b.seq >= cutoff + samples) { clearTimeout(timeout); resolve(seqs); }
    });
  });
  assert(replay.every((seq, i) => seq === cursor + i + 1), 'replay gap');
  console.log(JSON.stringify({ viewers: 50, deliveries: samples, maxArrivalSpreadMs: Math.round(Math.max(...spreads)), replayed: replay.length, serverLatencyMeasured: false }));
} finally {
  clearInterval(timer);
  for (const ws of sockets) ws.terminate();
}
