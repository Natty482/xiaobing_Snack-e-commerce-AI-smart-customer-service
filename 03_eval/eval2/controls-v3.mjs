import { registerHooks, createRequire } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
const ts=createRequire(resolve(import.meta.dirname,"../../05_snack_v3/package.json"))("typescript");

import assert from "node:assert/strict";
const root = resolve(import.meta.dirname,"local/frozen05/src");
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith("@/"))
      spec = pathToFileURL(resolve(root, spec.slice(2))).href;
    if (
      (spec.startsWith("file:") || spec.startsWith(".")) &&
      !/\.[a-z]+$/.test(spec)
    )
      spec += ".ts";
    return next(spec.startsWith("file:") ? fileURLToPath(spec) : spec, ctx);
  },
  load(url, ctx, next) {
    if (!url.endsWith(".ts")) return next(url, ctx);
    const source = ts.transpileModule(
      readFileSync(fileURLToPath(url), "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          esModuleInterop: true,
        },
      },
    ).outputText;
    return { format: "commonjs", source, shortCircuit: true };
  },
});

const req=createRequire(import.meta.url)
const {recommend}=req('./local/frozen05/src/server/recommend.ts')
const tables=req('./local/frozen05/src/server/tables.json')
const item=req('./local/frozen05/src/lib/products.json').find(x=>x.sku_id==='SKU001')
const out=[]
for(const [id,shopping,q,term] of [
 ['E121b','想买包装面包','刚才说的包装面包有没有更新鲜的？','新鲜面包'],
 ['E133b','想买非冷藏原味酸奶','除了原味，非冷藏酸奶还有其他味道吗？','非冷藏酸奶']]){
 const card=await recommend({q,state:{shopping},prefs:[],ask:()=>assert.fail()},'002')
 assert(card.reply.includes(term)&&card.reply.includes('没有找到')&&!card.products?.length)
 out.push({id,shopping,q,reply:card.reply,scope:'无匹配且先征询替换，仅推荐模块'})
}
const now='2026-06-15T12:00:00+08:00'
Date.now=()=>Date.parse(now)
for(const end_until of ['2026-06-16 12:00:00','2026-06-14 12:00:00']){
 const coupon=tables.coupon[0]
 coupon.end_until=end_until
 let count
 const card=await recommend({q:'推荐一款30元以内的海苔',state:{},prefs:[],ask:async(n,s,a)=>{
 count=a.coupon_table.length
 return {category:'海苔',budget_max:30}
 }},'001')
 assert.equal(count,end_until.includes('16 ')?1:0)
 assert.equal(card.products[0].sku_id,item.sku_id)
 const subtotal=Math.round(item.price*100)*4
 assert(coupon.eligible_products.split(',').includes(item.sku_id)&&subtotal>=100*Number(coupon.threshold))
 out.push({id:'E206b',now,end_until,user:'001 VIP',coupon:coupon.coupon_id,count,reply:card.reply,referenceOnly:{sku:item.sku_id,quantity:4,subtotal:subtotal/100,afterCoupon:subtotal/100-count*Number(coupon.discount)}})
}
console.log(JSON.stringify(out,null,2))
