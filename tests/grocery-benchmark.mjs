// Run using node --experimental-strip-types tests/grocery-benchmark.mjs.
// Synthetic optimization inputs. Product identifiers and values do not describe real groceries.
import assert from 'node:assert/strict';
import {solveBasket,solverWeights} from '../src/features/basket/solver.ts';

export function fixture(n,mode='balanced') {
  const requirements=Array.from({length:n},(_,i)=>{
    const base=350+i*13%120;
    return {id:`requirement-${i}`,category:`category-${i%4}`,options:[
      {id:`original-${i}`,cost:base+100,quality:0,substitution:false,brandChange:false,quantity:2,safety:true},
      {id:`low-${i}`,cost:base,quality:(i%5+1)/100,substitution:true,brandChange:false,quantity:2,safety:true},
      {id:`nutrition-${i}`,cost:base+110+i*31%190,quality:(33+i*17%64)/100,substitution:true,brandChange:false,quantity:2,safety:true},
    ]};
  });
  const cheapest=requirements.flatMap(({options})=>options[1]);
  const budget=cheapest.reduce((sum,item)=>sum+item.cost,0)+n*110;
  const caps=Object.fromEntries([...new Set(requirements.map(({category})=>category))].map((key)=>{
    const items=requirements.filter((row)=>row.category===key);
    return [key,items.reduce((sum,row)=>sum+row.options[1].cost,0)+items.length*150];
  }));
  return {requirements,mode,budget,caps};
}
function score(items,problem) {
  const {quality,cost,brand,substitution}=solverWeights[problem.mode];
  const total=items.reduce((sum,item)=>sum+item.cost,0);
  return items.reduce((sum,item)=>sum+quality*item.quality-brand*Number(item.brandChange)-substitution*Number(item.substitution),0)/items.length
    -cost*total/(problem.mode==='savings'?1:problem.budget);
}
function verify(items,problem) {
  const costs={};
  for(const [index,item] of items.entries()) {
    const {category}=problem.requirements[index];
    assert.ok(item.safety&&item.quantity>=2);
    costs[category]=(costs[category]??0)+item.cost;
  }
  return Object.entries(costs).every(([key,value])=>value<=problem.caps[key])&&Object.values(costs).reduce((a,b)=>a+b,0)<=problem.budget;
}
function brute(problem) {
  let best=-Infinity;
  function walk(index,items) {
    if(index===problem.requirements.length) {if(verify(items,problem)) best=Math.max(best,score(items,problem));return;}
    for(const item of problem.requirements[index].options) walk(index+1,[...items,item]);
  }
  walk(0,[]);
  return best;
}
const runs=[];
for(const n of [5,10,20,24]) {
  const problem=fixture(n);
  const start=performance.now();
  const result=solveBasket(problem,{maxNodes:n===24?4000:80000,timeMs:250});
  const elapsed=performance.now()-start;
  assert.notEqual(result.status,'infeasible');
  assert.ok(verify(result.selected,problem));
  const baseline=problem.requirements.map(({options})=>options[1]);
  const baselineCost=baseline.reduce((sum,item)=>sum+item.cost,0);
  if(n<=10) {assert.equal(result.status,'exact');assert.ok(Math.abs(brute(problem)-result.objective)<1e-10);}
  runs.push({n,status:result.status,ms:Number(elapsed.toFixed(2)),budget:problem.budget/100,
    original:problem.requirements.reduce((sum,{options})=>sum+options[0].cost,0)/100,
    cheapest:baselineCost/100,cost:result.cost/100,delta:Number((result.objective-score(baseline,problem)).toFixed(4)),
    baselineObjective:Number(score(baseline,problem).toFixed(4)),objective:Number(result.objective.toFixed(4)),nodes:result.nodes,feasible:result.feasible});
}
console.table(runs);
const savings=fixture(10,'savings');
const solved=solveBasket(savings);
assert.ok(verify(solved.selected,savings));
console.log(JSON.stringify({savingsMode:solved.status,cost:solved.cost/100,baseline:savings.requirements.reduce((sum,{options})=>sum+options[1].cost,0)/100,
  original:savings.requirements.reduce((sum,{options})=>sum+options[0].cost,0)/100}));
