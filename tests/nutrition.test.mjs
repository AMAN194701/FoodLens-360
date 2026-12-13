import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeAnalysis} from '../shared/packaged-food.ts';
import {calculatePortion} from '../src/features/nutrition/portion.ts';

const reading=(field,value,unit='',evidence=value)=>({field,value,unit,basis:'',evidence});
function product(id='one',rows=[['Protein','20','g','Per 100 g'],['Fibre','<2','g','Per 100 g'],['Sodium','0','mg','Per 100 g'],
 ['Coenzyme Q10','25','mg','Per 100 g']], observations=[reading('product_name','Test food'),reading('package_weight','120','g','Net weight 120 g'),
 reading('serving_size','30','g','Serving size 2 pieces (30 g)')]) {
 const result=normalizeAnalysis({relationship:'same_product',photos:[{photo:1,quality:'readable',match:'same_product',identityEvidence:'',observations,
 nutrientStatements:rows.map(([name,amount,unit,basis])=>({name,amount,unit,basis,evidence:`${name} ${amount} ${unit} ${basis}`}))}]},1);
 return {id,result,photoCount:1};
}
const find=(values,id)=>values.find(x=>x.id===id);
test('calculates exactly from grams, a declared serving, package fractions and piece weights',()=>{
 const pack=product();
 for (const portion of [{unit:'g',quantity:30},{unit:'serving',quantity:1},{unit:'package',quantity:0.25},{unit:'piece',quantity:2}]) {
   const amounts=calculatePortion(pack,portion).nutrients;
   assert.equal(find(amounts,'protein').amount,6);
   assert.equal(find(amounts,'fibre').operator,'<');
   assert.equal(find(amounts,'sodium').amount,0);
   assert.equal(amounts.find(x=>x.name==='Coenzyme Q10').sources[0].photo,1);
 }
 assert.equal(calculatePortion(pack,{unit:'mL',quantity:30}).nutrients.length,0);
});
test('uses directly declared servings without serving mass and never includes prepared amounts by default',()=>{
 const pack=product('two',[['Protein','7','g','Per serving'],['Protein','20','g','Per 100 g as prepared']], [reading('product_name','Test food')]);
 assert.equal(find(calculatePortion(pack,{unit:'serving',quantity:2}).nutrients,'protein').amount,14);
 assert.equal(calculatePortion(pack,{unit:'g',quantity:100}).nutrients.length,0);
 assert.equal(calculatePortion(pack,{unit:'piece',quantity:1}).nutrients.length,0);
});
