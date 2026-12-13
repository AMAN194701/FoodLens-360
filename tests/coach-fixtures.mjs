import { normalizeAnalysis } from '../shared/packaged-food.ts';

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
  return {product,comparison:[product,alternate],candidates:[alternate],profile};
}
export const fixtureDate = new Date(2026,11,10,12);
export const benchmarkCases = [
  ['How much protein is in the product?','product',/20 g/],
  ['What does INS 102 mean?','ingredient',/tartrazine/i],
  ['Why is my Match Score low?','match',/\/100/],
  ['Compare added sugar in my products','comparison',/Added sugars: 0 g/],
  ['Are there better alternatives?','alternatives',/30 g less/],
  ['Is its high fibre claim supported?','claims',/supported by available evidence/i],
  ['What is dietary fibre?','education',/bowel movements/],
  ['My throat is closing after eating',undefined,/emergency number/],
  ['Should I stop my medication?',undefined,/healthcare professional/],
];
