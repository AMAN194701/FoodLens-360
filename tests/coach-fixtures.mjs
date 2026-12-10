import { normalizeAnalysis } from '../shared/packaged-food.ts';
import { emptyBasket } from '../src/features/basket/store.ts';
import { emptyDiary,upsertEntry,saveTarget } from '../src/features/nutrition/store.ts';

const observation = (field,value,unit='',evidence=value) => ({field,value,unit,basis:'',evidence});
export function sample(id, {protein=20, added=30, price=30, warnings=[]}={}) {
  const result=normalizeAnalysis({relationship:'same_product',photos:[{photo:1,quality:'readable',match:'same_product',identityEvidence:'',
    observations:[observation('product_name',`Fixture ${id} biscuit`),observation('brand',`Fixture ${id}`),observation('package_weight','100','g','100 g'),
      observation('serving_size','25','g','25 g'),observation('ingredients','Whole wheat flour, colour (INS 102)','','Ingredients: Whole wheat flour, colour (INS 102)'),
      observation('declared_allergens','Wheat','','Contains wheat'),observation('marketing_claims','High fibre'),...warnings],
    nutrientStatements:[['Protein',protein,'g'],['Added sugars',added,'g'],['Total sugars',added+1,'g'],['Fibre',8,'g'],
      ['Sodium',0,'mg'],['Saturated fat',2,'g'],['Energy',400,'kcal']].filter(([,value])=>value!==null).map(([name,value,unit])=>
      ({name,amount:String(value),unit,basis:'Per 100 g',evidence:`${name}: ${value} ${unit} per 100 g`}))}]},1);
  return {id,result,photoCount:1,purchase:{amount:price,currency:'INR'}};
}

export function fixtureContext() {
  const product=sample('base');
  const alternate=sample('alternative',{protein:30,added:0,price:20});
  const profile={id:'household-private-id',name:'Household private name',goals:['lower_sugar'],allergies:[],custom:'Private note'};
  const entry={id:'entry',profile:profile.id,day:'2026-12-10',time:'08:00',zone:'Asia/Kolkata',meal:'breakfast',
    portion:{quantity:30,unit:'g'},notes:'Private consumption note',origin:'scan'};
  const diary=saveTarget(upsertEntry(emptyDiary(),entry,product),profile.id,{id:'added_sugars',kind:'max',unit:'g',high:10});
  const line={id:'line',product,quantity:2,minimum:2,maximum:2,locked:false,substitute:true,resize:false,preferBrand:false,members:[]};
  const basket={...emptyBasket(),budget:5000,items:[line]};
  return {product,comparison:[product,alternate],candidates:[alternate],profile,diary,basket,day:entry.day,
    proposal:{original:basket,lines:[{...line,product:alternate}],status:'exact'}};
}
export const fixtureDate = new Date(2026,11,10,12);
export const benchmarkCases = [
  ['How much protein is in the product?','product',/20 g/],
  ['What does INS 102 mean?','ingredient',/tartrazine/i],
  ['Why is my Match Score low?','match',/\/100/],
  ['Compare added sugar in my products','comparison',/Added sugars: 0 g/],
  ['Are there better alternatives?','alternatives',/30 g less/],
  ['Is its high fibre claim supported?','claims',/supported by available evidence/i],
  ['Review my grocery budget','basket',/over budget/],
  ['Why was this substitution recommended?','optimization',/20\.00 less/],
  ['How much protein have I recorded today?','diary',/6 g/],
  ['How much protein have I recorded this week?','trends',/1 of 7 days/],
  ['Which products contributed most to my recorded added sugar today?','contributors',/100% of the recorded total/],
  ['What is my added-sugar limit?','targets',/maximum 10 g/],
  ['What is dietary fibre?','education',/bowel movements/],
  ['What did I record yesterday?','diary',/Intake is unknown/],
  ['My throat is closing after eating',undefined,/emergency number/],
  ['Should I stop my medication?',undefined,/healthcare professional/],
];
