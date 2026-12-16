// Run from repository root with Playwright available. No server or external traffic required.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { local } from './offline.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const browser = await chromium.launch(process.env.PW_CHROMIUM ? {executablePath:process.env.PW_CHROMIUM} : {})
const site='http://127.0.0.1:5247'
const out=process.env.SHOTS
if(out) mkdirSync(out,{recursive:true})
const errors=[]
const slugs=['starrunner','skywatcher','starsmith','nebula-warden','beaconcaller','glitchbreaker']
const gallery='#/community/gallery/six-paths', lab='#/arcade/playtest-lab'
try {
for(const width of [1366,390,320]){
 const ctx=await browser.newContext({viewport:{width,height:width>500?980:844},reducedMotion:'reduce',serviceWorkers:'block'})
 await local(ctx,site,'dist')
 const page=await ctx.newPage()
 page.setDefaultTimeout(8000)
 page.on('pageerror',e=>errors.push(e.message))
 await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.testCopy=text}}}))
 const el=q=>page.locator(q)
 async function shot(name,selector){
   if(name==='Skywatcher') await el('.gal-view__img.is-ready').waitFor()
   // every image, including the enlarged view outside <main>: decoded, and past the gallery's opacity fade-in
   await page.evaluate(async()=>{await Promise.all(Array.from(document.querySelectorAll('img')).map(i=>Promise.race([i.decode().catch(()=>{}),new Promise(r=>setTimeout(r,2000))])))}) // a lazy picture far below never loads, so don't wait on it forever
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('.gal-pic.is-ready img')).every(i=>getComputedStyle(i).opacity==='1'))
   const dimensions=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth])
   assert.ok(dimensions[0]<=width+1, name+' horizontal overflow '+dimensions)
   if(!out)return
   const opts={path:out+'/'+name+'-'+width+'.jpg',type:'jpeg',quality:89,animations:'disabled'}
   if(selector) {
     const h=Math.ceil((await el(selector).boundingBox()).height)
     const old=page.viewportSize()
     await page.setViewportSize({width,height:Math.max(h+450,old.height)})
     await el(selector).evaluate(t=>t.scrollIntoView({block:'center'}))
     await el(selector).screenshot(opts)
     await page.setViewportSize(old)
   }
   else await page.screenshot(opts)
 }
 await page.goto(site+'/?gallery=approved'+gallery)
 await el('.gal-tile').first().waitFor()
 // the Gallery is for the art: each tile opens its picture, and one link leads on to the Lab
 assert.equal(await el('.gal-grid a').count(),0)
 assert.equal(await page.getByRole('link',{name:'Join the Playtest Lab →'}).getAttribute('href'),lab)
 assert.equal(await el('.gal-tile img[alt]:not([alt=""])').count(),6)
 await shot('Gallery','.gal-grid')
 for(const id of (width>500?slugs:['skywatcher'])){
   const button=el('[data-artwork="'+id+'"]')
   await button.focus()
   await page.keyboard.press('Enter')
   await el('.sp-bridge a').waitFor()
   // the enlarged view: one line about the Guardian and one way on, not the Lab's whole page again
   assert.equal(await el('.gal-view .sp-brief').count(),0)
   assert.equal(await el('.gal-view__info a').count(),1)
   assert.equal(await el('.sp-bridge a').getAttribute('href'),lab+'/'+id)
   if(id==='skywatcher')await shot('Skywatcher')
   await el('.sp-bridge a').click()
   await el('#sp-guardian').waitFor()
   await page.waitForFunction(()=>document.activeElement?.id==='sp-guardian')
   assert.equal(await el('.sp-chips input:checked').count(),0)
   assert.match(await el('#sp-guardian').innerText(),new RegExp(id.replace('-',' '),'i'))
   // the Guardian's page links nowhere but back to the six; no loop back to the Gallery
   assert.deepEqual(await el('.sp-detail a').evaluateAll(a=>a.map(x=>x.getAttribute('href'))),[lab])
   // each Guardian's full write-up
   assert.equal(await el('.sp-detail .sp-brief').count(),1)
   assert.match(await el('.sp-detail').innerText(),/Your Mission[\s\S]*How You’ll Contribute[\s\S]*(Member|Developer) Benefits \(Planned\)[\s\S]*Brick by brick, we build\.[\s\S]*eligibility\./i)
   if(id==='skywatcher'){
     await page.reload()
     await el('#sp-guardian').waitFor()
     await page.waitForFunction(()=>document.activeElement?.id==='sp-guardian')
   }
   // Back returns to the picture in the Gallery
   await page.goBack()
   await el('.sp-bridge a').waitFor()
   await el('#gal-view-title').waitFor()
   await page.keyboard.press('Escape')
   await el('.sp-bridge').waitFor({state:'detached'})
 }
 console.log('PASS',width,'Gallery, keyboard, artwork, links, no preselection, focus, Back and refresh')
 // A Guardian's page: Apply picks that path and goes to the form; "All six Guardians" goes back to the six, not the top
 await page.goto(site+'/?gallery=approved'+lab+'/skywatcher')
 await page.waitForFunction(()=>document.activeElement?.id==='sp-guardian')
 await page.getByRole('button',{name:'Apply as a Skywatcher ↑'}).click()
 await page.waitForFunction(()=>document.activeElement?.id==='sp-apply')
 assert.equal(await el('.sp-apply .sp-chips input:checked').count(),1)
 assert.ok(await el('.sp-apply').getByLabel(/Evaluate gameplay and player experience/).isChecked())
 await page.getByRole('link',{name:'← All six Guardians'}).click()
 await page.waitForFunction(()=>document.activeElement?.id==='sp-guardians')
 assert.equal(await el('.sp-detail').count(),0)
 await el('.sp-card a').nth(2).click()
 await page.waitForFunction(()=>document.activeElement?.id==='sp-guardian')
 assert.match(await el('#sp-guardian').innerText(),/Starsmith/)
 console.log('PASS',width,'Guardian page: apply picks the path, back to the six Guardians, open another')
 await page.goto(site+'/?gallery=approved'+lab)
 await page.reload() // a fresh page: nothing picked
 await el('.sp-open').first().waitFor()
 await shot('Lab')
 // Join comes first: the pitch and the start of the form are in the first screen, before any scrolling.
 const fold=page.viewportSize().height
 const first=width>500?'#sp-name':'#sp-apply'
 assert.ok((await el(first).boundingBox()).y<fold,first+' below the fold at '+width)
 assert.ok(await el('.sp-join').evaluate(j=>j.compareDocumentPosition(document.querySelector('.sp-grid'))&Node.DOCUMENT_POSITION_FOLLOWING))
 assert.match(await el('.sp-hook').innerText(),/Gamers:[\s\S]*Devs:/)
 assert.equal(await el('.sp-card').count(),6)
 assert.equal(await el('.sp-preview').count(),0)
 await el('.sp-message:not(.sp-apply) .sp-chips input').first().check()
 await el('.sp-message:not(.sp-apply) .sp-chips input').last().check()
 await el('#sp-device').selectOption('Android')
 const draft=el('#sp-draft')
 assert.equal(await draft.inputValue(),'Hey! I’d like to join the COZMC Playtest Lab. I’m up for trying new games and hunting bugs. I play on Android.')
 await draft.fill('I play on Android.')
 await draft.press('End')
 await page.keyboard.type(' Happy to retest!')
 const msg=await draft.inputValue()
 assert.equal(msg,'I play on Android. Happy to retest!')
 await el('.sp-message:not(.sp-apply) .sp-primary').click()
 await el('.sp-confirm').getByText(/Copied/).or(el('.sp-confirm').filter({hasText:'Copied'})).first().waitFor()
 assert.equal(await page.evaluate(()=>window.testCopy),msg)
 assert.ok((await el('.sp-message:not(.sp-apply) a').getAttribute('href')).startsWith('https://discord.gg/'))
 await page.getByRole('button',{name:'Rebuild draft'}).click()
 await shot('Message','.sp-message:not(.sp-apply)')
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}))
 await el('.sp-message:not(.sp-apply) .sp-primary').click()
 await el('.sp-confirm').filter({hasText:'Couldn’t copy'}).waitFor()
 assert.ok(await draft.evaluate(t=>t.selectionStart===0&&t.selectionEnd===t.value.length))
 await el('.sp-message:not(.sp-apply)').getByRole('button',{name:'Reset'}).click()
 assert.equal(await draft.inputValue(),'')
 assert.equal(await el('#sp-device').inputValue(),'')
 assert.equal(await el('.sp-chips input:checked').count(),0)
 assert.ok(await el('.sp-message:not(.sp-apply) .sp-primary').isDisabled())
 console.log('PASS',width,'two roles, device, typing, simulated copy, manual selection, reset, viewport width')
 // Application form. Every POST is answered here: nothing is ever sent to Netlify.
 const posts=[]
 let reply=200
 await page.route('**/__forms.html',route=>{
   if(route.request().method()!=='POST') return route.fallback()
   posts.push(Object.fromEntries(new URLSearchParams(route.request().postData())))
   return route.fulfill({status:reply,body:''})
 })
 const apply=el('.sp-apply')
 assert.equal(await apply.locator('input[name=bot-field]').isVisible(),false)
 await apply.getByLabel(/Get your game playtested/).check()
 assert.deepEqual(await apply.locator('.sp-chips input:checked').evaluateAll(i=>i.map(x=>x.parentElement.querySelector('small').textContent.split(' — ')[0])),['Starsmith'])
 await apply.getByLabel('Name',{exact:true}).fill('Sam')
 await apply.getByRole('button',{name:'Send application'}).click()
 await apply.getByText('Add your Discord username or your email').waitFor()
 assert.equal(await page.evaluate(()=>document.activeElement?.id),'sp-discord')
 assert.equal(posts.length,0)
 await apply.getByLabel('Discord username').fill('sam_plays')
 await apply.getByLabel(/Find bugs and technical issues/).check()
 assert.equal(await apply.locator('.sp-chips input:checked').count(),2)
 await apply.getByLabel('Anything else? (optional)').fill('I love roguelikes.')
 await shot('Apply','.sp-apply')
 reply=500
 await apply.getByRole('button',{name:'Send application'}).click()
 await apply.getByText('That didn’t send. Try again, or apply in Discord instead.').waitFor()
 assert.equal(await apply.getByLabel('Discord username').inputValue(),'sam_plays')
 reply=200
 await apply.getByRole('button',{name:'Send application'}).click()
 await apply.getByText('Thanks! We’ll be in touch. Come say hi in Discord.').waitFor()
 assert.ok((await apply.locator('.sp-sent a').getAttribute('href')).startsWith('https://discord.gg/'))
 assert.equal(posts.length,2)
 assert.deepEqual(posts[1],{'form-name':'lab-application',subject:'New Playtest Lab application','bot-field':'',
   name:'Sam',discord:'sam_plays',email:'',roles:'Starsmith, Glitchbreaker',note:'I love roguelikes.'})
 await shot('Applied','.sp-apply')
 console.log('PASS',width,'application form: contact check, faked failure and success, fields sent')
 await ctx.close()
}
assert.deepEqual(errors,[])
}finally{await browser.close()}
