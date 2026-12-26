import test from 'node:test'
import assert from 'node:assert/strict'
import {factsFor,moderationGuard} from '../server/facts.ts'
import {fresh,play} from '../server/engine.ts'
test('individual scores and boundaries exclude extras, ties include both leaders',()=>{
 let s=fresh()
 const rows=[{kind:'wide',bat:0},{kind:'normal',bat:6},{kind:'noBall',bat:1},{kind:'normal',bat:4},{kind:'normal',bat:2},{kind:'normal',bat:1}].map((p,i)=>{
 const b=play(s,i+1,p);s=b.after;return b
 })
 const ask=(q:string)=>{const {intent,facts}=factsFor(s,6,rows,q);return facts[intent||'unsupported']}
 assert.match(ask('Who is the top scorer?'),/Aarav Shah, Dev Malhotra are tied with 7 runs/)
 assert.match(ask('How many sixes?'),/Sixes: 1/)
 assert.match(ask('How many runs did Aarav Shah score?'),/Aarav Shah scored 7/)
 assert.match(ask('Who will win?'),/only answer/)
 assert.match(ask('What is the capital of France?'),/only answer/)
 assert.match(ask('Previous over?'),/No completed over/)
})
test('safe cheers and obfuscated abuse',()=>{
 for(const msg of ['What a shot','Nice batting!', 'Great shot!'])assert.equal(moderationGuard(msg),'safe')
 for(const msg of ['f u c k you','What an idiot','You are a l0ser','go to hell','You are useless'])assert.equal(moderationGuard(msg),'block')
})
