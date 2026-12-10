// A best-effort per-isolate throttle. Cloudflare provides the client address in production.
export function analysisLimiter(perClient=8, perIsolate=60, windowMs=60_000) {
  const clients=new Map<string,number[]>();
  let recent:number[]=[];
  return (address:string,now=Date.now())=>{
    recent=recent.filter((value)=>now-value<windowMs);
    const requests=(clients.get(address)??[]).filter((value)=>now-value<windowMs);
    const limit=requests.length>=perClient?requests[0]:recent.length>=perIsolate?recent[0]:undefined;
    if (limit!==undefined) return Math.max(1,Math.ceil((limit+windowMs-now)/1000));
    if (clients.size>=256&&!clients.has(address)) clients.delete(clients.keys().next().value!);
    clients.set(address,[...requests,now]);
    recent.push(now);
    return 0;
  };
}
