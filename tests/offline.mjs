import {resolve,sep} from 'node:path'
import {readFile} from 'node:fs/promises'
export async function local(context,site,folder){
  const root=resolve(folder)
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url())
    if(url.origin!==site) return route.abort()
    const asset=resolve(root,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)))
    if(!asset.startsWith(root+sep)||url.pathname.startsWith('/api/')) return route.fulfill({status:404,body:''})
    try{await readFile(asset);return await route.fulfill({path:asset})}catch{return route.fulfill({status:404,body:''})}
  })
}
