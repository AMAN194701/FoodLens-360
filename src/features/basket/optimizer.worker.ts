import { buildProblem } from './model';
import type { HouseholdProfile } from './model';
import type { Basket } from './store';
import { solveBasket } from './solver';
import type { ComparisonProduct } from '../comparison/store';

self.addEventListener('message',(event: MessageEvent<{basket:Basket;profiles:HouseholdProfile[];products:ComparisonProduct[]}>)=>{
  const {basket,profiles,products}=event.data;
  self.postMessage(solveBasket(buildProblem(basket,profiles,products)));
});
