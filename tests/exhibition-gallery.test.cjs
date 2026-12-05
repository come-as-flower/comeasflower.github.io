const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { join } = require('node:path');
const original = readFileSync(join(__dirname,'../news/exhibition.js'),'utf8');
// 공개 페이지 초기화는 별도 동작 테스트에서 검증; 이 테스트는 상세 갤러리 렌더링만 확인.
const script = original.replace(/\ninitializeExhibition\(\);\s*$/, '');
function render(items) {
  let slides;
  const gallery = {hidden:true};
  const image = { addEventListener(){}, hidden:false };
  const title = {textContent:''};
  const text = {innerHTML:''};
  const nodesBySelector = {
    '.exhibitionGallery':gallery, '.flowerNight img':image,
    '.flowerNight h2':title, '.flowerNightText':text
  };
  const ctx = {
    document:{querySelector:s=>nodesBySelector[s]||null,createElement:tag=>({tag})},
    window:{location:{href:'https://example.github.io/repo/news/exhibition.html?id=ex1'}},
    URL,console,FlowerSite:{
      escapeHtml:s=>String(s),safeRichText:s=>String(s),
      createImageGallery(container, images) {
        assert.equal(container, gallery);
        slides = images;
      }
    }
  };
  vm.createContext(ctx);vm.runInContext(script,ctx);
  ctx.fixture=items;vm.runInContext('renderExhibition(fixture)',ctx);
  return {slides,gallery,title};
}
test('전시 대표 이미지와 별도로 여러 상세 사진을 렌더링한다',()=>{
  const result=render({id:'ex1',title:'꽃밤',image:'../assets/img/exhib/exhib_1.jpg',images:[
    {url:'../assets/img/exhib/detail.jpg',alt:'설치 장면'},
    null, 'https://cdn.example.com/2.webp']});
  assert.equal(result.slides.length,2);
  assert.equal(result.gallery.hidden,false);
  assert.equal(result.slides[0].src,'https://example.github.io/repo/assets/img/exhib/detail.jpg');
  assert.equal(result.slides[0].alt,'설치 장면');
  assert.equal(result.slides[1].src,'https://cdn.example.com/2.webp');
  assert.equal(result.slides[1].alt,'꽃밤 상세 이미지');
});
test('기존 전시 데이터에 images가 없으면 갤러리를 숨긴다',()=>{
  const result=render({id:'ex1',title:'기존 전시',image:'../assets/img/exhib/exhib_1.jpg'});
  assert.equal(result.slides.length,0);
  assert.equal(result.gallery.hidden,true);
});
