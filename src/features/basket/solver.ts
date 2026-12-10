export const modeLabels = {
  balanced: 'Balanced basket', nutrition: 'Nutrition-focused basket', savings: 'Savings-focused basket',
} as const;
export type Mode = keyof typeof modeLabels;
export type Option = { id: string; cost: number; quality: number; substitution: boolean; brandChange: boolean };
export type Requirement<T extends Option> = { id: string; category: string; options: T[]; reason?: string; locked?: boolean };
export type Problem<T extends Option> = { requirements: Requirement<T>[]; budget: number; caps: Record<string, number>; mode: Mode };
export type Solution<T extends Option> =
  | { status: 'exact' | 'bounded'; selected: T[]; cost: number; objective: number; nodes: number; feasible: number }
  | { status: 'infeasible'; reason: string; nodes: number; feasible: number };
export const solverWeights = {
  balanced: {quality: 0.65, cost: 0.35, substitution: 0.025, brand: 0.02},
  nutrition: {quality: 0.9, cost: 0.1, substitution: 0.01, brand: 0.01},
  savings: {quality: 0.2, cost: 1, substitution: 0.025, brand: 0.02},
};
const epsilon = 1e-12;

export function solveBasket<T extends Option>(problem: Problem<T>, limits: { maxNodes?: number; timeMs?: number } = {}): Solution<T> {
  const { requirements, budget, caps, mode } = problem;
  const no = (reason: string): Solution<T> => ({status:'infeasible',reason,nodes:0,feasible:0});
  if (!requirements.length) return no('Add a product requirement before optimizing.');
  if (!Number.isSafeInteger(budget) || budget<0) return no('Enter a grocery budget before optimizing.');
  const missing = requirements.find(({options})=>!options.length);
  if (missing) return no(missing.reason ?? `No eligible option for ${missing.id}.`);

  const n = requirements.length;
  const weights = solverWeights[mode];
  const utility = (option: Option) => (weights.quality * option.quality - weights.substitution * Number(option.substitution)
    - weights.brand * Number(option.brandChange)) / n - weights.cost * option.cost / (mode==='savings' ? 1 : Math.max(1,budget));
  const rows = requirements.map(({category,options})=>{
    const candidates = options.map((option)=>({option,utility:utility(option)})).sort((a,b)=>
      b.utility-a.utility || a.option.cost-b.option.cost || a.option.id.localeCompare(b.option.id));
    // If a choice costs at least as much and has strictly lower utility, it cannot improve any plan.
    const undominated = candidates.filter((item)=>!candidates.some((other)=>other.option.cost<=item.option.cost
      && other.utility>item.utility+epsilon));
    return {category,options:undominated};
  });
  const cheapest = rows.map(({options})=>options.reduce((a,b)=>a.option.cost<=b.option.cost?a:b));
  const lockCost=cheapest.reduce((sum,{option},index)=>sum+(requirements[index]?.locked?option.cost:0),0);
  if (lockCost>budget) return no('Locked products alone exceed the total budget. Review their prices or increase the budget.');
  const minCost = cheapest.reduce((sum,{option})=>sum+option.cost,0);
  const minCategory = new Map<string,number>();
  for (const [index,item] of cheapest.entries()) {
    const {category}=rows[index]!;
    minCategory.set(category,(minCategory.get(category)??0)+item.option.cost);
  }
  for (const [category,total] of minCategory) {
    if (Object.hasOwn(caps,category) && total>caps[category]!) return no(`The cheapest eligible choices exceed the category limit for ${category.replace(/^en:/,'').replaceAll('-',' ')}.`);
  }
  if (minCost>budget) return no('The cheapest eligible basket exceeds the total budget. Review prices, quantities, or non-safety limits.');
  const remainingCost = Array<number>(n+1).fill(0);
  const upperUtility = Array<number>(n+1).fill(0);
  for (let i=n-1;i>=0;i--) {
    remainingCost[i]=remainingCost[i+1]!+cheapest[i]!.option.cost;
    upperUtility[i]=upperUtility[i+1]!+rows[i]!.options[0]!.utility;
  }
  let best = cheapest.map(({option})=>option);
  let value = cheapest.reduce((sum,item)=>sum+item.utility,0);
  let bestCost = minCost;
  let nodes=0;
  let feasible=1;
  let interrupted=false;
  const deadline=performance.now()+(limits.timeMs ?? 250);
  const maxNodes=limits.maxNodes ?? 80_000;
  const path:T[]=[];
  const categoryCost=new Map<string,number>();
  const idKey=(options:T[])=>options.map(({id})=>id).join('|');
  function search(i:number,cost:number,objective:number) {
    if (interrupted || nodes>=maxNodes || (nodes%128===0 && performance.now()>=deadline)) {
      interrupted=true;
      return;
    }
    nodes++;
    if (cost+remainingCost[i]!>budget || objective+upperUtility[i]!<value-epsilon) return;
    if (i===n) {
      feasible++;
      if (objective>value+epsilon || (Math.abs(objective-value)<=epsilon
        && (cost<bestCost || (cost===bestCost && idKey(path)<idKey(best))))) {
        best=[...path]; value=objective; bestCost=cost;
      }
      return;
    }
    const {category,options}=rows[i]!;
    const current=categoryCost.get(category)??0;
    const cap=Object.hasOwn(caps,category)?caps[category]!:budget;
    for (const {option,utility} of options) {
      const next=current+option.cost;
      if (next>cap) continue;
      categoryCost.set(category,next);
      path.push(option);
      search(i+1,cost+option.cost,objective+utility);
      path.pop();
      if (interrupted) break;
    }
    categoryCost.set(category,current);
  }
  search(0,0,0);
  return {status:interrupted?'bounded':'exact',selected:best,cost:bestCost,objective:value,nodes,feasible};
}
