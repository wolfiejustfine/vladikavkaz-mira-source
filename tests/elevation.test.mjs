import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {restoreFacadeConfigs,parseFacade,serializeFacade,facadeSections,facadeStoreys,facadeCornices,facadeHeight} from '../public/prototypes/lenina-2d/facade-model.js';
import {genericElevation,facadeElevationSummary} from '../public/prototypes/lenina-2d/elevation.js';
const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8')).buildings;
const district=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
const byId=id=>catalog.find(d=>d.id===id),ids=catalog.map(d=>d.id);

test('the one-storey Kirova building stays one-storey even with a high floor',()=>{
  const b=district.contextBuildings.find(b=>b.osmId==='way/331713880');
  assert.equal(genericElevation(b).storeys,1);
  assert.equal(genericElevation({...b,height:{...b.height,meters:5.5}}).storeys,1);
  assert.equal(genericElevation(b).storeysStatus,'map-tag');
  for(const id of ['way/202260340','way/202260345'])assert.equal(genericElevation(district.contextBuildings.find(b=>b.osmId===id)).storeys,5);
  const unknown=district.contextBuildings.find(b=>b.height.levels===null);
  assert.equal(genericElevation(unknown).storeysStatus,'unverified');
});
test('30 photographed facades distinguish storeys from attic ornaments',()=>{
  assert.equal(catalog.length,30);
  for(const d of catalog){assert.deepEqual(d.elevation.storeys,facadeStoreys(d.config));assert.equal(d.elevation.heightStatus,'estimated');assert.ok(d.sources.some(s=>s.url.startsWith('https://commons.wikimedia.org/wiki/File:')));}
  for(const id of ['mira33','mira38','mira40','mira52','mira53','mira55'])assert.deepEqual(facadeStoreys(byId(id).config),[2]);
  assert.deepEqual(facadeStoreys(byId('mira41').config),[1]);assert.deepEqual(facadeStoreys(byId('mira39').config),[3]);assert.deepEqual(facadeStoreys(byId('mira50').config),[5]);
});
test('Mira 20 has two above-ground storeys while the raw map estimate is retained',()=>{
  const b=district.contextBuildings.find(b=>b.osmId==='way/943008811'),e=genericElevation(b);
  assert.equal(e.storeys,2);assert.equal(e.storeysStatus,'document-checked');assert.equal(e.cornice,8);
  assert.equal(b.height.meters,9.6);assert.equal(b.height.levels,null);
  assert.ok(e.sourceUrl.startsWith('https://okn.alania.gov.ru/'));
});
test('mansion third floor is lower and cornice metrics exclude the sprite padding',()=>{
  for(const floorHeight of [3.2,4.2,5.2]){
    const c={...byId('mira34').config,floorHeight},sections=facadeSections(c),top=sections[1].height-2*floorHeight;
    assert.ok(Math.abs(top-floorHeight*.75)<1e-8);assert.ok(top>1.05);
    assert.deepEqual(facadeStoreys(c),[2,3,2]);assert.ok(facadeHeight(c)>facadeCornices(c).at(-1));
  }
  assert.equal(facadeCornices(byId('mira30').config)[0],facadeCornices(byId('mira32').config)[0]);
  assert.ok(facadeCornices(byId('mira53').config)[0]/facadeCornices(byId('mira51').config)[0]>1.25);
});
test('only untouched old presets migrate; custom settings and imported v1 remain intact',()=>{
  const old=structuredClone(byId('mira53').previousDefaults[0]),custom=structuredClone(byId('mira51').previousDefaults[0]);custom.colors.wall='#123456';
  const restored=restoreFacadeConfigs(catalog,JSON.stringify([old,custom]));
  assert.deepEqual(restored.updated,['mira53']);assert.deepEqual(restored.configs.mira53,byId('mira53').config);assert.deepEqual(restored.configs.mira51,custom);
  assert.deepEqual(parseFacade(serializeFacade(old,ids),ids),old,'import is explicit and must not silently migrate');
  const changedHeight={...old,floorHeight:4.7};assert.deepEqual(restoreFacadeConfigs(catalog,JSON.stringify([changedHeight])).configs.mira53,changedHeight);
  assert.deepEqual(restoreFacadeConfigs(catalog,JSON.stringify(Object.values(restored.configs))).configs,restored.configs);
  assert.throws(()=>restoreFacadeConfigs(catalog,'{}'));assert.throws(()=>restoreFacadeConfigs(catalog,'not JSON'));
  assert.throws(()=>restoreFacadeConfigs(catalog,JSON.stringify([{...old,unexpected:'field'}])));
});
test('editor and plan describe the current template without claiming photo verification for a replacement',()=>{
  const d=byId('mira34');assert.equal(facadeElevationSummary(d,d.config).evidence,'Этажность сверена по фото');
  const c={...d.config,template:'ribbon-modern'};assert.equal(facadeElevationSummary(d,c).storeys,'5 этажей');assert.equal(facadeElevationSummary(d,c).evidence,'Этажность выбранного шаблона');
});


test('square facade extension preserves old saved edits and labels restored evidence',()=>{
  const old=catalog.filter(d=>!['theatre','officers'].includes(d.id)).map(d=>structuredClone(d.config));
  old[0].colors.wall='#123456';
  const restored=restoreFacadeConfigs(catalog,JSON.stringify(old));
  assert.equal(Object.keys(restored.configs).length,30);assert.equal(restored.configs.mira26.colors.wall,'#123456');
  assert.deepEqual(restored.configs.theatre,byId('theatre').config);assert.deepEqual(restored.configs.officers,byId('officers').config);
  assert.deepEqual(facadeCornices(byId('officers').config),[10,12]);
  assert.deepEqual(facadeStoreys(byId('officers').config),[3,2]);
  assert.match(facadeElevationSummary(byId('theatre'),byId('theatre').config).storeys,/оконный ярус/);
  assert.match(byId('officers').note,/Условно восстановленный/);
  for(const id of ['theatre','officers'])assert.deepEqual(parseFacade(serializeFacade(byId(id).config,ids),ids),byId(id).config);
});
