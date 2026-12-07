// Stable comparison honours user-edited façade configs, regardless of key order.
function canonical(value){
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
  return JSON.stringify(value);
}
export function matchesBakedFacade(config,baked){return !!config&&!!baked&&canonical(config)===canonical(baked);}
