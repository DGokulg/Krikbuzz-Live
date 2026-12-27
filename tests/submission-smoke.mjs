import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = process.env.BASE || 'http://127.0.0.1:3000';
const email = 'evaluation-' + randomUUID() + '@example.org';
const password = randomUUID();
let token;
async function request(path, body, expected = 200) {
  const r = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(body === undefined ? {} : {'content-type': 'application/json'}), ...(token ? {authorization: 'Bearer ' + token} : {}) },
    ...(body === undefined ? {} : {body: JSON.stringify(body)}),
  });
  const data = await r.json();
  assert.equal(r.status, expected, path + ' returned ' + r.status);
  return data;
}
await request('/api/health');
const signup = await request('/api/auth/signup', {email, password, name: 'Evaluation fan'}, 201);
assert(signup.token);
const login = await request('/api/auth/login', {email, password});
token = login.token;
assert(token);
await request('/api/matches/demo/simulate', {}, 403);
const match = (await request('/api/matches')).matches[0];
const receipt = await request('/api/matches/demo/predictions', {innings: match.innings, over: match.openOver, bucket: '6-10'}, 201);
assert.equal(receipt.status, 'accepted');
await request('/api/matches/demo/chat', {text: 'Great shot!'}, 201);
await request('/api/matches/demo/chat', {text: 'You are a stupid idiot'}, 422);
const answer = await request('/api/matches/demo/ask', {question: 'Who is the top scorer?'});
assert.equal(typeof answer.answer, 'string');
const balls = await request('/api/matches/demo/balls?since=' + match.lastSeq);
assert(Array.isArray(balls.balls));
await request('/api/matches/demo/leaderboard');
console.log('Health, signup, login, role enforcement, prediction, chat, moderation, Ask, balls and leaderboard passed.');
