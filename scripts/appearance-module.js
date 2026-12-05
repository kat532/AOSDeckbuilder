(function(global){
// AOSAppearance: maps saved catalog product IDs to approximate presentation colors.
// Presentation only: it never changes geometry, counts or saved data. With no catalog product
// selected every function returns null, so the engine keeps its concept palette colors.
// Owner visual corrections (4 Dec 2026): a NEW plan saves catalogDecking:{} (no product chosen yet). Such a design
// is drawn in one neutral, unbranded surface color until James chooses a manufacturer, collection and color;
// historical files without the key keep their saved concept colors exactly.
'use strict';
function create(cat){
 const deckColor=new Map(),deckLine=new Map(),deckBrand=new Map(),looks=new Map(),lookMaterial=new Map();
 for(const b of cat?.decking||[])for(const l of b.lines){deckLine.set(l.id,l);deckBrand.set(l.id,b);for(const c of l.colors){deckColor.set(c.id,{...c,lineId:l.id,brandId:b.id});looks.set(c.look.hex.toLowerCase(),c.look);if(!lookMaterial.has(c.look.hex.toLowerCase()))lookMaterial.set(c.look.hex.toLowerCase(),l.material||'');}}
 const finishes=new Map(),systems=new Map(),railBrand=new Map();
 for(const b of cat?.railing||[]){railBrand.set(b.id,b);for(const [id,f] of Object.entries(b.finishes))finishes.set(id,{...f,id,brandId:b.id});for(const s of b.systems)systems.set(s.id,{...s,brandId:b.id});}
 const hexOf=id=>deckColor.get(id)?.look.hex||null;
 // A decking selection is complete only when brand, collection and color agree with the catalog.
 function deckPick(q){const p=q&&q.catalogDecking;if(!p||typeof p!=='object')return null;const c=deckColor.get(p.colorId);
  if(!c||c.lineId!==p.lineId||c.brandId!==p.brandId)return null;return p;}
 // An empty selection object: nothing chosen yet (no IDs at all). Saved IDs the catalog no longer has are NOT empty.
 const NEUTRAL='#b5b0a7';
 function deckUnchosen(q){const p=q&&q.catalogDecking;return Boolean(p&&typeof p==='object'&&!Array.isArray(p)&&!p.brandId&&!p.lineId&&!p.colorId);}
 const DECK_ROLES=/^(field|frame|landing-frame|divider|fascia|landing-fascia|skirt|landing|tread|riser)$/;
 // Same-collection color, else the main color (compatible contrast only within the selected collection).
 function roleColor(p,id){const c=id&&deckColor.get(id);return c&&c.lineId===p.lineId?c.look.hex:hexOf(p.colorId);}
 function deck(q,role,stair){if(deckUnchosen(q))return DECK_ROLES.test(role)?NEUTRAL:null;const p=deckPick(q);if(!p)return null;
  const frame=roleColor(p,p.frameColorId),main=hexOf(p.colorId),st=stair&&p.stairs&&p.stairs[stair.id]||{};
  switch(role){
   case 'field':return main;
   case 'frame':case 'landing-frame':return frame;
   case 'divider':return roleColor(p,p.dividerColorId);
   case 'fascia':case 'landing-fascia':case 'skirt':return roleColor(p,p.fasciaColorId);
   case 'landing':return roleColor(p,p.landingColorId);
   case 'tread':return st.tread==='frame'?frame:main;
   case 'riser':return st.riser==='frame'?frame:main;
   default:return null;}}
 // Railing: stair override, else its edge override, else the deck-wide product (catalog finish color).
 function railPick(q,ref){const r=q&&q.catalogRailing;if(!r||typeof r!=='object')return null;
  const s=ref&&ref.stair,own=s&&r.stairs&&r.stairs[s.id];const edge=s?s.edge:ref&&ref.edge;
  return own||(Number.isInteger(edge)&&r.edges&&r.edges[edge])||r;}
 function rail(q,ref){const p=railPick(q,ref);const f=p&&finishes.get(p.finishId);return f?f.look.hex:null;}
 // Subtle deterministic board-to-board variation for decking (3D only). Owner visual corrections C2 (4 Dec 2026): the
 // renderer passes one value h in [0,1) per PHYSICAL board (all clipped pieces of a board share it), so a board is one
 // tone end to end; each color has four variants toward its catalog hi/lo tones, amplitude from the dataset's
 // variegation (low/medium/high). Without h (older callers) the previous position hash is used.
 const WOOD=/^(field-board|picture-frame|divider-board|landing-board|landing-frame|stair-tread|stair-riser|fascia|landing-fascia|stair-skirt)$/;
 function hex2(h){return [1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);}
 function to2(c){return '#'+c.map(v=>Math.round(Math.max(0,Math.min(1,v))*255).toString(16).padStart(2,'0')).join('');}
 const VARIANT=[-1,-1/3,1/3,1];
 function shade(part,h){const look=part&&looks.get(String(part.color).toLowerCase());if(!look||!WOOD.test(part.kind))return null;
  if(!(h>=0&&h<1))h=Math.abs(Math.round(part.x*37)*73856093^Math.round(part.z*37)*19349663^Math.round(part.y*101)*83492791)%1000/1000;
  const amp=Math.min(.18,Math.max(.10,(look.var||.02)*2.6)),t=VARIANT[Math.min(3,Math.floor(h*4))]*amp,base=hex2(look.hex);
  const toward=hex2(t>0?(look.hi||look.hex):(look.lo||look.hex));let c=base.map((v,i)=>(v+(toward[i]-v)*Math.abs(t))*(1+t*.12));
  // Variegated colors with a listed streak tone: about one board in eight carries a light streak blend.
  if(look.streak&&(look.var||0)>=.06&&(h*8)%1>.875){const st=hex2(look.streak);c=c.map((v,i)=>v*.86+st[i]*.14);}
  return to2(c);}
 // Surface character by collection material (approximate; never manufacturer-exact): 1 smooth PVC, 2 composite,
 // 3 variegated composite, 4 pressure-treated lumber, 5 neutral (no product chosen). null: concept/legacy colors.
 function style(part){const c=String(part&&part.color||'').toLowerCase();if(c===NEUTRAL)return 5;const look=looks.get(c);if(!look)return null;
  const m=lookMaterial.get(c)||'';if(/treated/.test(m))return 4;if(/pvc/.test(m))return 1;return (look.var||0)>=.06?3:2;}
 // Final overhang & fascia corrections (5 Dec 2026): the selected collection's nominal 12 in. fascia (manufacturer actual
 // width and thickness) for the engine's fascia geometry; null (engine default: nominal 1x12 lumber) when no product is
 // selected or the collection lists no fascia. Geometry of the deck itself never depends on this.
 function fascia(q){const p=deckPick(q);if(!p)return null;const l=deckLine.get(p.lineId);return l&&l.fasciaProfile?{...l.fasciaProfile,lineId:l.id}:null;}
 return {deck,rail,shade,style,fascia,deckPick,deckUnchosen,NEUTRAL,railPick,deckColor:id=>deckColor.get(id)||null,line:id=>deckLine.get(id)||null,brandOfLine:id=>deckBrand.get(id)||null,
  finish:id=>finishes.get(id)||null,system:id=>systems.get(id)||null,railBrand:id=>railBrand.get(id)||null};
}
global.AOSAppearance={create};
})(window);
