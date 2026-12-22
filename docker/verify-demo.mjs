// Run inside the isolated API container. No credentials cross the terminal.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
assert.equal(process.env.DEMO,'true','Only run against an isolated demo')
const base='http://web'
let cookie=''
async function request(path,body){
 const r=await fetch(base+path,{redirect:'error',signal:AbortSignal.timeout(12000),headers:{cookie,'x-gamescope':'1','content-type':'application/json'},method:body?'POST':'GET',body:body?JSON.stringify(body):undefined})
 assert.equal(r.status,200,path+' HTTP '+r.status)
 if(path.endsWith('/login'))cookie=r.headers.get('set-cookie')?.split(';')[0]||''
 return r.json()
}
assert.ok((await request('/readyz')).ok)
assert.equal((await fetch(base+'/api/v1/dashboard')).status,401)
await request('/api/v1/login',{password:readFileSync(process.env.ADMIN_PASSWORD_FILE,'utf8').trim()})
assert.ok(cookie.startsWith('gs='))
const stats=await request('/api/v1/dashboard?period=all')
assert.equal(stats.demo,true)
assert.ok(stats.library.length>=6)
assert.ok(stats.value>=7200)
assert.equal(Object.keys(stats.platforms).length,6)
assert.ok((await fetch(base+'/art/1245620-library_hero.jpg',{method:'HEAD'})).headers.get('content-type')?.startsWith('image/'))
const previous=(await request('/api/v1/sync-runs'))[0]?.id
await request('/api/v1/accounts/steam/sync',{})
for(let i=0;i<20;i++){
 await sleep(1000)
 const job=(await request('/api/v1/sync-runs'))[0]
 if(job?.id!==previous&&job?.status==='success'){
  console.log('PASS: web, proxy, session, database, six platforms, artwork, worker')
  process.exitCode=0
  break
 }
 if(i===19)throw Error('Demo worker did not acknowledge the job')
}
