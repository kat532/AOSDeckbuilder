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
 // ---- Railing system improvements (V5.3 R, 5 Dec 2026): product railing GEOMETRY profiles -----------------------------
 // The engine keeps one railing LAYOUT (post positions, rail lines, openings, stair runs) for every product; a profile
 // only describes what is drawn on that layout for the selected system/model: post size, rail profiles, infill type and
 // spacing, caps, wood T-top/standard caps, stair handrails, and separate post/infill finishes. Dimensions in inches.
 // fidelity: 'manufacturer' = dimensions from the product library (manufacturer documents); 'aos' = owner-approved AOS
 // wood specification; 'approximate' = representative profile, not the exact manufacturer part (listed for the owner).
 // No profile (null) -> the engine draws its original generic railing unchanged.
 const ALU={archetype:'picket',postW:2.5,capStyle:'flat',topW:1.75,topH:1.375,botW:1.75,botH:1.25,inShape:'square',inW:.75};
 const PROFILE={
  'westbury-tuscany':{...ALU,fidelity:'manufacturer',dims:'Tuscany top rail 1-3/4 x 1-3/8 in., bottom rail 1-3/4 x 1-1/4 in., 3/4 in. balusters (Westbury). Post size: 2-1/2 in. shown; 2 in. where approved (owner W07).',
   models:{'westbury-tuscany--c101':{inShape:'round'}},separatePostFinish:true,separateInfillFinish:'verify'},
  // Railing selection improvements (5 Dec 2026): each Riviera design is drawn as itself (Westbury/DSI: C30 3-rail; C30R
  // 3-rail with rings; C31 all balusters extend to the top rail; C32 every other; C33 every third; C34 every fourth).
  // Rail sizes are Westbury's; the mid-rail position and ring size are approximate (not published).
  'westbury-riviera':{...ALU,fidelity:'approximate',midRail:{w:1.75,h:1.25,drop:4.5},toTop:0,separatePostFinish:true,separateInfillFinish:'verify',
   dims:'Riviera three-rail: rail sizes and 3/4 in. balusters from Westbury; mid-rail position (4-1/2 in. below the top rail) and ring size are approximate.',
   models:Object.fromEntries([['c30',0],['c30r',0,1],['c31',1],['c32',2],['c33',3],['c34',4]].flatMap(([c,n,r])=>[['westbury-riviera--'+c,{toTop:n,rings:!!r}],['westbury-riviera--'+c.replace(/^c3(\d)/,'c3$11').replace(/^c3(\d)1(r?)$/,'c3$11$2'),{toTop:n,rings:!!r,inShape:'round'}]]))},
  'westbury-montego':{...ALU,fidelity:'approximate',dims:'Montego curved architectural balusters drawn as straight balusters (held from sales, owner W04).'},
  'westbury-verticable':{...ALU,archetype:'cable-v',fidelity:'approximate',cableOC:3.875,dims:'VertiCable: vertical 1/8 in. cables with 5/8 in. round balusters, drawn as evenly spaced vertical cables.'},
  'westbury-bella-cavo':{...ALU,archetype:'cable-h',fidelity:'approximate',cableOC:3,dims:'Bella Cavo: horizontal 1/8 in. cables at 3 in. on center; C90 top rail only, C91 top and bottom rail (Westbury); posts approximate.',
   models:{'westbury-bella-cavo--c90':{noBottomRail:true}}},
  'westbury-veranda':{...ALU,archetype:'glass',fidelity:'approximate',dims:'Veranda: 1/4 in. tempered glass panel between rails (Westbury); clips and rail profiles approximate.'},
  // Sorrento is welded STAINLESS-STEEL mesh (Westbury), not glass: drawn as an open stainless wire grid with no panel surface.
  'westbury-sorrento':{...ALU,archetype:'mesh',fidelity:'approximate',meshIn:2.375,meshHex:'#b9bec2',dims:'Sorrento: welded stainless-steel mesh (not glass), drawn as an open stainless wire grid at the selected opening (2-3/8 or 3-5/8 in.); wire gauge and frame profile approximate. No matching stair section (owner W11).',
   models:{'westbury-sorrento--c61':{meshIn:3.625}}},
  'rdi-avalon':{...ALU,topW:2.25,topH:1.75,botW:1.5,botH:1.25,fidelity:'approximate',dims:'Avalon: 2-1/2 in. posts and 3/4 in. square balusters (RDI). Top rail: Tristan (AOS default, owner 5 Dec 2026) or Pellinore; both drawn with the same approximate rail profile (RDI publishes no section dimensions).',
   models:{'rdi-avalon--cable-rail':{archetype:'cable-h',cableOC:3},'rdi-avalon--horizontal-rod-matte-bla':{archetype:'rod-h',rodW:.5,cableOC:3.5},'rdi-avalon--square-balusters-2-to-3':{midRail:{w:1.5,h:1.25,drop:4.5}}}},
  'rdi-excalibur':{...ALU,postW:3,topW:1.5,topH:1.25,botW:1.5,botH:1.25,fidelity:'approximate',dims:'MetalWorks Excalibur steel: welded panel profiles approximate.',models:{'rdi-excalibur--latitudes-horizontal-wel':{archetype:'rod-h',rodW:.5,cableOC:4}}},
  'rdi-elevation':{...ALU,archetype:'cable-h',postW:2,postD:4,topW:2.5,topH:1.5,cableOC:3,fidelity:'approximate',dims:'Elevation cable rail: 2 x 4 in. posts (RDI); flat top rail and cable spacing approximate.'},
  'rdi-fusion':{archetype:'picket',postW:3,capStyle:'flat',topW:3.5,topH:2.25,botW:2.5,botH:1.75,inShape:'square',inW:1.25,fidelity:'approximate',dims:'Fusion composite: 3 x 3 in. post kits (RDI); rail and baluster profiles approximate.'},
  'rdi-transform':{archetype:'picket',postW:4,capStyle:'flat',topW:3.5,topH:2.5,botW:2.5,botH:1.75,inShape:'square',inW:1.25,fidelity:'approximate',dims:'Transform composite: post sleeve, top rail (Presence/Emerge/Aspire) and baluster profiles approximate.',
   models:{'rdi-transform--black-round-aluminum-bal':{inShape:'round',inW:.75,infillHex:'#1d1d1f'},'rdi-transform--cable-rail':{archetype:'cable-h',cableOC:3}}},
  'rdi-overlook':{archetype:'picket',postW:4,capStyle:'flat',topW:3.5,topH:2.5,botW:2.5,botH:1.75,inShape:'square',inW:1.25,tTop:{w:5.5,h:1},fidelity:'approximate',dims:'Overlook T-top: 4 x 4 in. post sleeves (RDI); T-top board and rail profiles approximate.',
   models:{'rdi-overlook--black-round-aluminum-bal':{inShape:'round',inW:.75,infillHex:'#1d1d1f'}}},
  'rdi-bella-premier':{archetype:'picket',postW:4,capStyle:'flat',topW:3.5,topH:2.5,botW:2.5,botH:1.75,inShape:'square',inW:1.25,fidelity:'approximate',dims:'Bella Premier composite: profiles approximate.',
   models:{'rdi-bella-premier--black-round-aluminum-bal':{inShape:'round',inW:.75,infillHex:'#1d1d1f'}}},
  'rdi-endurance':{archetype:'picket',postW:4,capStyle:'flat',topW:3.5,topH:3.5,botW:3.5,botH:2.5,inShape:'square',inW:1.5,fidelity:'approximate',dims:'Endurance vinyl: post sleeve, rail and baluster profiles approximate.',
   models:{'rdi-endurance--black-round-aluminum-bal':{inShape:'round',inW:.75,infillHex:'#1d1d1f'},'rdi-endurance--turned-balusters':{inShape:'turned'},'rdi-endurance--glass-slats-level-only':{archetype:'glass'}}},
  'rdi-finyl-line':{archetype:'picket',postW:4,capStyle:'flat',topW:3.5,topH:3.5,botW:3.5,botH:2.5,inShape:'square',inW:1.5,fidelity:'approximate',dims:'Finyl Line vinyl: profiles approximate. Turned balusters drawn as a simple turned shape; Chippendale drawn as an X lattice; Freeport and the 3x6 screen panel (T-top only, RDI) drawn as plain infill panels (patterns not drawn).',
   models:{'rdi-finyl-line--black-round-aluminum-bal':{inShape:'round',inW:.75,infillHex:'#1d1d1f'},'rdi-finyl-line--turned-balusters':{inShape:'turned'},
    'rdi-finyl-line--chippendale-panel':{archetype:'chippendale'},'rdi-finyl-line--freeport-panel':{archetype:'panel'},'rdi-finyl-line--3x6-decorative-screen-pa':{archetype:'panel',tTop:{w:5.5,h:1}}}},
  // AOS wood railing (owner D4): 4x4 posts; T-top = flat 2x6 cap over a vertical 2x4 upper rail; standard = flat 2x4 cap over
  // a vertical 2x4 upper rail; vertical 2x4 lower rail 3 in. above the decking; 2x2 wood balusters face-mounted outside the
  // rails (default) or between them, or round black aluminum balusters between the rails; continuous cap over the posts
  // (default) or exposed post tops with flat (default) or pyramid wood caps; stairs: sloped cap of the same style and a
  // separate 1-1/2 in. round satin-black handrail on stand-off brackets on the inside post faces, 36 in. above the nosings.
  'aos-wood-railing':{archetype:'wood',postW:3.5,fidelity:'aos',dims:'AOS wood railing per owner D4: 4x4 posts, 2x6 (T-top) or 2x4 (standard) flat cap over a vertical 2x4 upper rail, vertical 2x4 lower rail 3 in. above the decking, 2x2 wood or round black aluminum balusters at 3-3/4 in. clear, 36 in. to the top of the cap. Aluminum balusters: 3/4 in. round satin black (AOS provisional standard, owner 5 Dec 2026); supplier and handrail brackets to be confirmed.',
   topW:1.5,topH:3.5,botW:1.5,botH:3.5,botGap:3,inShape:'square',inW:1.5,
   models:{'aos-wood-railing--ttop-wood':{cap:{w:5.5,h:1.5}},'aos-wood-railing--std-wood':{cap:{w:3.5,h:1.5}},
    'aos-wood-railing--ttop-alum':{cap:{w:5.5,h:1.5},inShape:'round',inW:.75,mountIn:'between',infillHex:'#1d1d1f'},'aos-wood-railing--std-alum':{cap:{w:3.5,h:1.5},inShape:'round',inW:.75,mountIn:'between',infillHex:'#1d1d1f'}},
   handrail:{dia:1.5,hex:'#26272a',heightIn:36,standoffIn:2.5}} // stand-off: 1-1/2 in. hand clearance from the 2x6 cap edge (owner correction 5 Dec 2026; bracket product pending),
 };
 // Railing selection improvements (5 Dec 2026): Westbury model codes that are the SAME design with interchangeable
 // square/round balusters (or mesh openings) are shown once, with a simple option. Every model ID stays in the library.
 const DESIGN_GROUPS={
  'westbury-tuscany':[['tuscany','Tuscany','Two rails',{square:'c10',round:'c101'}]],
  'westbury-riviera':[['riviera','Riviera','Three rails',{square:'c30',round:'c301'}],['riviera-r','Riviera R','Three rails with rings',{square:'c30r',round:'c301r'}],
   ['riviera-i','Riviera I','All balusters to the top rail',{square:'c31',round:'c311'}],['riviera-ii','Riviera II','Every 2nd baluster to the top rail',{square:'c32',round:'c321'}],
   ['riviera-iii','Riviera III','Every 3rd baluster to the top rail',{square:'c33',round:'c331'}],['riviera-iv','Riviera IV','Every 4th baluster to the top rail',{square:'c34',round:'c341'}]],
  'westbury-sorrento':[['sorrento','Sorrento','Stainless mesh panel',{'2-3/8 in. mesh':'c60','3-5/8 in. mesh':'c61'}]],
 };
 const OPTION_AXIS={square:'Balusters',round:'Balusters'};
 // designs(systemId): [{id,name,sub,axis,options:[[label,modelId]],models:[ids]}]; ungrouped models are one design each.
 function designs(systemId){const s=systems.get(systemId);if(!s)return [];const g=DESIGN_GROUPS[systemId]||[],used=new Set(),out=[];
  for(const [id,name,sub,opts] of g){const options=Object.entries(opts).map(([k,c])=>[k,`${systemId}--${c}`]).filter(([,m])=>s.models.some(x=>x.id===m));if(!options.length)continue;
   options.forEach(([,m])=>used.add(m));out.push({id,name,sub,axis:OPTION_AXIS[options[0][0]]||'Mesh opening',options,models:options.map(o=>o[1])});}
  for(const m of s.models)if(!used.has(m.id))out.push({id:m.id,name:m.name,sub:m.code&&/^[A-Z]/.test(m.code)?m.code:'',axis:null,options:[],models:[m.id]});
  return out;}
 const designOf=(systemId,modelId)=>designs(systemId).find(d=>d.models.includes(modelId))||null;
 // Railing span optimization (owner, 5 Dec 2026): how far apart this product's posts may be, from manufacturer data.
 //  - Westbury: Westbury's code report CCRR-0163 covers 4-6 ft sections (brochure), so at most 6 ft clear between posts,
 //    even where 7-8 ft sections are sold (those need a rail support and are outside the report). Riviera 5-8 ft sections
 //    include one bottom-rail support (Westbury), so Riviera sections over 4 ft show one support.
 //  - RDI: RDI states no maximum post spacing; the longest sold kit for the run (level or stair) is the limit. Overlook 8 ft
 //    kits include two bottom-rail supports at the 1/3 points (RDI); other RDI support needs are not published.
 //  - AOS wood: owner design target 6 ft on center (D4; not a verified structural limit).
 // Engine contract: {maxClear (ft) | maxOC (ft), postW (ft), sections, stairSections, support:{overFt,count,basis}|null, basis}.
 const SPAN_SUPPORT={'westbury-riviera':{overFt:4,count:1,basis:'Riviera 5-8 ft sections include a rail support'},'rdi-overlook':{overFt:6,count:2,basis:'RDI Overlook 8 ft kits: two supports at 1/3 points'}};
 function railSpan(q,ref){const p=railPick(q,ref);if(!p)return null;const s=systems.get(p.systemId);if(!s)return null;
  const P={...(PROFILE[p.systemId]||ALU),...((PROFILE[p.systemId]||{}).models||{})[p.modelId]},postW=(P.postW||2.5)/12;
  if(p.brandId==='aos-wood-railing')return {maxOC:6,postW:3.5/12,sections:[],stairSections:[],support:null,basis:'AOS wood railing: owner design target 6 ft on center (D4; not a verified structural limit)'};
  const lv=s.sections?.level?.length?s.sections.level:[6],st=s.sections?.stair?.length?s.sections.stair:lv;
  if(p.brandId==='westbury'){
   // Owner (5 Dec 2026): the longest VERIFIED span for the actual configuration. A code-report entry applies only when the
   // model, top rail, guard height (Deck Studio draws 36 in.) and mounting (surface mount, owner W06) all match; otherwise 6 ft.
   const code=(s.models.find(m=>m.id===p.modelId)?.code)||'',top=p.topRail==='heavy'?'heavy':'standard';
   const hit=(s.codeReportSpans||[]).filter(c=>c.model===code&&c.topRail===top&&c.guardHeightIn===36&&(!c.mounting||c.mounting==='surface mount')).sort((a,b)=>b.maxRailLengthIn-a.maxRailLengthIn)[0];
   const mc=hit&&hit.maxRailLengthIn>72?hit.maxRailLengthIn/12:6,cap=l=>l.filter(x=>x<=mc+1e-9);
   const support=mc>6&&p.systemId==='westbury-tuscany'?{overFt:6,count:1,basis:'Tuscany 7-8 ft sections include one railing support'}:SPAN_SUPPORT[p.systemId]||null;
   return {maxClear:mc,postW,sections:cap(lv),stairSections:cap(st).filter(x=>x<=6),maxClearStair:6,support,
    basis:hit&&mc>6?`${hit.report} (rev. ${hit.revision}): Tuscany ${code} heavy top rail, ${hit.guardHeightIn} in., ${hit.occupancy}, ${hit.post||'posts per report'}, ${hit.mounting} — rail lengths up to ${hit.maxRailLengthIn} in. (${hit.status})`:'Westbury: 6 ft between posts (CCRR-0163 covers 4-6 ft sections; no longer span verified for this configuration)'};}
  const isStair=Boolean(ref&&ref.stair!=null&&!ref.level),L=isStair?st:lv;
  return {maxClear:Math.max(...lv),maxClearStair:Math.max(...st),postW,sections:lv,stairSections:st,support:SPAN_SUPPORT[p.systemId]||null,basis:`RDI ${s.name}: longest kit ${Math.max(...lv)} ft level / ${Math.max(...st)} ft stair (RDI states no maximum post spacing)`};}
 // Drink rail (owner, 5 Dec 2026): a selection's drinkRail = the cap choice ('field' | 'frame' | a decking color ID | 'lumber'
 // for the AOS wood 2x6 cap). Offered only where the library records a manufacturer drink-rail route (system.drinkRail), and
 // drawn on level railings only. Returns the engine spec or null.
 const CAP_BOARD={w:5.5,t:1};
 function railDrink(q,ref){const p=railPick(q,ref);if(!p||!p.drinkRail)return null;const s=systems.get(p.systemId),D=s&&s.drinkRail;if(!D||D.kind==='none')return null;
  if(D.kind==='wood-cap'&&!/--ttop-/.test(p.modelId||''))return null;
  const cap=p.drinkRail,capHex=cap==='field'||cap==='frame'||cap==='lumber'?null:hexOf(cap);
  return {kind:D.kind,name:D.name,status:D.status,note:D.note||'',adapterW:D.widthIn||3.25,adapterH:D.kind==='adapter'?(D.heightIn||.5):0,lengthsIn:D.lengthsIn||[],piecesPerKit:D.piecesPerKit||1,
   capW:CAP_BOARD.w,capT:CAP_BOARD.t,cap,capRole:cap==='field'||cap==='frame'?cap:null,capHex,capName:capHex?deckColor.get(cap)?.name:cap==='frame'?'border color':cap==='lumber'?'2x6 lumber':'decking color'};}
 // Privacy & Screens (owner, 5 Dec 2026): the saved selections (q.privacy) resolved against the RDI privacy records.
 //  q.privacy = { rail: { <edge>: { configurationId, frameFinishId, infillFinishId } },
 //                screens: [ { id, edge, offset, setback, panelId, color, panels } ], reviewAck }
 // Nothing here is added by default (PS-Q02). Privacy Rail guard use: library isGuard 'verified-conditional' — RDI PE report
 // (4/8/2026) evaluates it for IBC/IRC 2024 guard loads within stated limits (guardEvaluation). Freestyle screens are never guards.
 const PV=cat?.privacy||null,pvHex=id=>PV?.finishes?.[id]?.look?.hex||null,pvName=id=>PV?.finishes?.[id]?.name||'';
 function privacy(q){const x=q&&q.privacy;if(!PV||!x||typeof x!=='object')return null;const pr=PV.privacyRail,fs=PV.freestyle,ir=pr.installReference||{};
  // Screen Frame on a railing edge (owner, 6 Dec 2026): { assembly:'frame', panelId, color, rows } — RDI Horizontal Frame Kit
  // + Line Post Kits along the edge holding Decorative Screen Panels (any of the 10 designs). Not a guard.
  const edgeFrames=[];for(const [k,v] of Object.entries(x.rail||{})){if(v?.assembly!=='frame'||!/^\d+$/.test(k))continue;const panel=fs.panels.find(p=>p.id===v.panelId)||fs.panels[0];
   const max=panel.size==='3x6'?2:3,color=panel.colors.includes(v.color)?v.color:null;
   edgeFrames.push({edge:Number(k),panel,rows:Math.max(1,Math.min(max,Math.round(Number(v.rows)||max))),maxRows:max,color,colorHex:color?pvHex('rdi-screen--'+color.toLowerCase()):'#9aa0a6',frameHex:pvHex('rdi-privacy--matte-black')||'#1e1e1f'});}
  const rail=[];for(const [k,v] of Object.entries(x.rail||{})){const cfg=pr.configurations.find(c=>c.id===v?.configurationId);if(!cfg||!/^\d+$/.test(k))continue;
   const fr=pr.frameFinishIds.includes(v.frameFinishId)?v.frameFinishId:PV.defaults.privacyRail.frameFinishId,inf=pr.infillFinishIds.includes(v.infillFinishId)?v.infillFinishId:PV.defaults.privacyRail.infillFinishId;
   // Screen infill (owner, 5 Dec 2026): a 3x6 Decorative Screen Panel in the section via RDI's adapter kit — top or bottom of a
   // full section, or the infill of a half section. James picks the pattern and the color (no preselected color, D-05).
   const screen=/screen-top/.test(cfg.id)?'top':/screen-bottom/.test(cfg.id)?'bottom':/^half-.*-screen$/.test(cfg.id)?'half':null,SI=pr.screenInfill||{};
   const sp=screen?(fs.panels.find(p=>p.id===v.screenPanelId&&(SI.panelIds||[]).includes(p.id))||fs.panels.find(p=>p.id===(SI.panelIds||[])[0])):null,scol=sp&&sp.colors.includes(v.screenColor)?v.screenColor:null;
   rail.push({edge:Number(k),cfg:{...cfg,screen},frameFinishId:fr,infillFinishId:inf,frameHex:pvHex(fr),infillHex:pvHex(inf),frameName:pvName(fr),infillName:pvName(inf),
    screenPanel:sp||null,screenColor:scol,screenHex:scol?pvHex('rdi-screen--'+scol.toLowerCase()):'#4a4a4a'});}
  // Freestyle screens (owner, 5 Dec 2026): { id, cx, cz, angle (deg), panelId, color, rows (panels stacked), runs (bays) }.
  // Older saves { edge, offset, setback, panels } still load: the engine places them from the edge; panels -> rows.
  const screens=[];for(const sc of Array.isArray(x.screens)?x.screens:[]){const panel=fs.panels.find(p=>p.id===sc?.panelId);if(!panel)continue;
   const free=Number.isFinite(Number(sc.cx))&&Number.isFinite(Number(sc.cz))&&sc.cx!==null&&sc.cz!==null;if(!free&&!Number.isInteger(sc.edge))continue;
   const max=panel.size==='3x6'?2:3,rows=Math.max(1,Math.min(max,Math.round(Number(sc.rows??sc.panels)||max))),runs=Math.max(1,Math.min(4,Math.round(Number(sc.runs)||1))),color=panel.colors.includes(sc.color)?sc.color:null;
   screens.push({id:String(sc.id||''),free,cx:free?Number(sc.cx):null,cz:free?Number(sc.cz):null,angle:free?((Number(sc.angle)||0)%360+360)%360:null,
    edge:Number.isInteger(sc.edge)?sc.edge:null,offset:Number(sc.offset)||0,setback:Math.max(.5,Math.min(6,Number(sc.setback)||1)),panel,rows,runs,maxRows:max,
    color,colorHex:color?pvHex('rdi-screen--'+color.toLowerCase()):'#9aa0a6',frameHex:pvHex('rdi-privacy--matte-black')||'#1e1e1f'});}
  // Launch availability (owner, 6 Dec 2026): decorative screen options are not offered for now. A saved selection is kept as
  // saved (drawn and counted) and listed here so the engine flags it for review; it is never replaced automatically.
  // Test-only switch (never set by the app): every option offered, so the hidden options' tests keep running until they return.
  const AV=typeof window!=='undefined'&&window.__AOS_OFFER_ALL_PRIVACY?null:PV.availability,offeredCfg=AV?.offered?.privacyRailConfigurations||null,unavailable=[];
  if(AV){for(const r of rail)if(offeredCfg&&!offeredCfg.includes(r.cfg.id))unavailable.push({kind:'rail-screen',edge:r.edge,label:`Privacy Rail with a decorative screen panel (${r.cfg.label}${r.screenPanel?`, ${r.screenPanel.name}`:''})`});
   if(AV.offered?.screenFrame===false)for(const f of edgeFrames)unavailable.push({kind:'frame',edge:f.edge,label:`Screen Frame with ${f.panel.name} ${f.panel.size} panels`});
   if(AV.offered?.freestandingDividers===false)screens.forEach((s,k)=>unavailable.push({kind:'divider',id:s.id,index:k,label:`Freestanding privacy divider ${k+1} (${s.panel.name} ${s.panel.size})`}));}
  return {edgeFrames,guardVerified:/^verified/.test(pr.isGuard||''),guard:pr.guardEvaluation||null,rail,screens,unavailable,offered:AV?.offered||null,reviewAck:Boolean(x.reviewAck),
   railSpec:{postAlongIn:(pr.posts?.endMidIn||[2,4])[0],postAcrossIn:(pr.posts?.endMidIn||[2,4])[1],cornerIn:(pr.posts?.cornerIn||[3.3])[0],railLengthIn:ir.railLengthIn||66.875,boardIn:(pr.infillBoardIn||[6])[0],packCount:pr.infillPackCount||6},
   skus:pr.skus||{},frames:fs.frames||[],screenLayout:fs.layout||null};}
 // ---- Step 9 Accessories, Gates & Lighting (owner, 6 Dec 2026) ----------------------------------------------------------
 // Lighting and gates follow each railing section's ACTUAL product (railPick per edge or stair): Westbury -> Magena Star
 // (DSI posts 2/2.5/3/4 in.); RDI Avalon -> RDI LED (lighted caps fit Avalon 2-1/2 and 4-1/4 in. posts only); anything
 // else -> no railing light is offered (deck and stair lights stay available). Gates: Westbury per series, RDI Avalon kits.
 const ACC=cat?.accessories||null,FAM=new Map((ACC?.lighting?.families||[]).map(f=>[f.id,f])),FIX=new Map();for(const f of FAM.values())for(const x of f.fixtures)FIX.set(x.id,{...x,family:f.id,familyName:f.name});
 // Effective railing (owner, 6 Dec 2026): what Step 7 SHOWS for this section. A saved catalog selection (with its edge or
 // stair overrides) wins; a design that never changed the railing uses the Step 7 default, which is the legacy
 // railStyle/railColor (per-edge railOverrides) mapped exactly as Step 7 maps it (Westbury Tuscany -> C10). Step 9 never
 // asks James to reselect the default railing.
 const LEGACY_FIN={'Textured Black':'westbury--black-fine-texture','Bronze':'westbury--bronze-fine-texture','White':'westbury--white-fine-texture'};
 // Layered exactly as Step 7 resolves it (owner, 6 Dec 2026 gates fix): AOS default (legacy railStyle/railColor with its
 // per-edge overrides -> Westbury Tuscany C10, Black Fine Texture) <- deck-wide catalog selection <- edge override <- stair
 // override. Partial objects (a saved {libraryVersion, edges, stairs} with no product, or a finish-only edge override)
 // fill in from the layer below instead of hiding the railing.
 function legacyRail(q,edge){const o=(Number.isInteger(edge)&&q.railOverrides&&q.railOverrides[edge])||{},style=o.railStyle||q.railStyle||'Westbury Tuscany',color=o.railColor||q.railColor;
  return style==='Westbury Tuscany'?{brandId:'westbury',systemId:'westbury-tuscany',modelId:'westbury-tuscany--c10',finishId:LEGACY_FIN[color]||'westbury--black-fine-texture',legacy:true}:null;}
 function effectiveRail(q,ref){if(!q)return null;const s=ref&&ref.stair,edge=s?s.edge:ref&&ref.edge,r=q.catalogRailing&&typeof q.catalogRailing==='object'?q.catalogRailing:null;
  const strip=x=>{if(!x||typeof x!=='object')return {};const {edges,stairs,libraryVersion,...rest}=x;for(const k of Object.keys(rest))if(rest[k]==null)delete rest[k];return rest;};
  let p=legacyRail(q,edge);const layers=[strip(r),strip(r&&Number.isInteger(edge)&&r.edges&&r.edges[edge]),strip(r&&s&&r.stairs&&r.stairs[s.id])];
  for(const L of layers){if(!Object.keys(L).length)continue;if(L.systemId&&(!p||L.systemId!==p.systemId))p={...L};else if(L.systemId||p)p={...(p||{}),...L,legacy:false};}
  if(!p||!p.systemId)return null;if(!p.brandId)p.brandId=/^westbury-/.test(p.systemId)?'westbury':/^rdi-/.test(p.systemId)?'rdi':p.brandId;
  if(!p.finishId&&p.brandId==='westbury')p.finishId=LEGACY_FIN[q.railColor]||'westbury--black-fine-texture';return p;}
 function lightOptions(q,ref){const p=effectiveRail(q,ref);if(!p||!p.systemId)return {family:null,why:'This railing has no manufacturer product selected in Step 7, so no matching railing light can be verified.'};
  const P=railProfile(q,ref),base=PROFILE[p.systemId],postW=P?.postW||(base?{...base,...(base.models&&base.models[p.modelId]||{})}.postW:null)||null,sys=p.systemId,brand=p.brandId;let fam=null;
  if(brand==='westbury')fam=FAM.get('magena-star');else if(sys==='rdi-avalon')fam=FAM.get('rdi-led');
  if(!fam)return {family:null,systemId:sys,why:brand==='aos-wood-railing'?'No manufacturer post light is verified for AOS wood 4x4 posts.':'No lighting in the library is verified for this railing system.'};
  const fits=x=>(!x.sizesIn||(postW&&x.sizesIn.some(z=>Math.abs(z-postW)<.01)))&&(!x.systems||x.systems.includes(sys));
  const list=fam.fixtures.filter(x=>x.mount!=='deck'&&x.mount!=='riser'&&fits(x)).map(x=>({...x,family:fam.id}));
  // Configuration, not just brand: a drink rail (deck board over the post tops) leaves no post top for a cap light, and the
  // RDI under-rail strip is listed for the Avalon top rails, not the Oberon drink-rail profile. Side lights still fit.
  const dk=!!railDrink(q,ref),notes=[];if(dk)notes.push('Drink rail: the deck-board cap covers the post tops, so post cap lights are not offered; side lights still fit.');
  const under=dk?null:list.find(x=>x.mount==='under-rail')||null;
  return {family:fam.id,familyName:fam.name,systemId:sys,brandId:brand,modelId:p.modelId,finishId:p.finishId,postW,legacy:!!p.legacy,drink:dk,notes,caps:dk?[]:list.filter(x=>x.mount==='post-cap'),sides:list.filter(x=>x.mount==='post-side'),under,colorTemps:fam.colorTemps||null};}
 // Step 7 card hint: does this exact railing configuration have matching manufacturer lights? (family name or null)
 function lightingFor(sel){if(!sel||!sel.systemId)return null;const O=lightOptions({catalogRailing:{edges:{},stairs:{},...sel}},null);return O.family&&(O.caps.length||O.sides.length||O.under)?O.familyName:null;}
 function gateOptions(q,ref){const p=effectiveRail(q,ref);if(!p||!p.systemId)return {ok:false,why:'This railing has no manufacturer product selected in Step 7, so no matching gate can be verified.'};const G=ACC?.gates||{};
  if(p.brandId==='westbury'){const g=G.westbury?.bySystem?.[p.systemId];if(!g)return {ok:false,why:'No Westbury gate is listed for this series.'};
   return {ok:true,brand:'westbury',systemId:g.gateSystem||p.systemId,type:g.type,openingsIn:g.openingsIn,hinges:G.westbury.hinges,latches:G.westbury.latches,note:g.note||null,finishId:p.finishId,modelId:p.modelId};}
  const g=G.rdi?.bySystem?.[p.systemId];if(!g)return {ok:false,why:p.brandId==='aos-wood-railing'?'No manufacturer gate for AOS wood railing in the library.':'No gate is listed for this railing system.'};
  if((g.notWith||[]).includes(p.modelId))return {ok:false,why:'RDI gate kits cannot be used with Avalon cable rail.'};
  return {ok:true,brand:'rdi',systemId:p.systemId,type:g.type,openingsIn:[36,48].filter(w=>w<=g.maxOpeningIn),maxOpeningIn:g.maxOpeningIn,heightsIn:g.heightsIn,sku:g.sku,contents:g.contents,hinges:G.rdi.hinges,latches:G.rdi.latches,finishId:p.finishId,modelId:p.modelId};}
 const fixture=id=>FIX.get(id)||null,families=()=>[...FAM.values()];
 function railProfile(q,ref){const p=railPick(q,ref);if(!p||!p.systemId)return null;const base=PROFILE[p.systemId];if(!base)return null;
  const s=systems.get(p.systemId),m=base.models&&base.models[p.modelId]||{},f=finishes.get(p.finishId),hex=f?f.look.hex:null;if(!hex)return null;
  const out={...base,...m,systemId:p.systemId,modelId:p.modelId||null,finishId:p.finishId,models:undefined};
  out.render=(s&&(s.models.find(x=>x.id===p.modelId)||{}).render)||(s&&s.render)||'approximate';
  if(out.render==='placeholder'&&out.fidelity==='manufacturer')out.fidelity='approximate';
  const pf=p.postFinishId&&base.separatePostFinish&&finishes.get(p.postFinishId),inf=p.infillFinishId&&base.separateInfillFinish&&finishes.get(p.infillFinishId);
  out.colors={rail:hex,post:pf?pf.look.hex:hex,infill:out.infillHex||(inf?inf.look.hex:hex),cap:hex,handrail:base.handrail?base.handrail.hex:hex};
  if(p.systemId==='rdi-avalon')out.topRail=p.topRail==='pellinore'?'Pellinore':'Tristan';
  const dk=railDrink(q,ref);if(dk){out.drink=dk;if(p.systemId==='rdi-avalon')out.topRail='Oberon';}
  if(p.systemId==='westbury-tuscany'&&p.topRail==='heavy'&&/--c10$/.test(p.modelId||'')){out.topRail='Heavy';out.dims+=' Heavy top rail (CCRR-0530 Style C10 Hvy): drawn with the standard top-rail profile (heavy-rail section dimensions not published here).';}
  if(out.archetype==='wood'){out.mount=out.mountIn||(p.balusterMount==='between'?'between':'face');out.postTop=['flat','pyramid'].includes(p.postTop)?p.postTop:'continuous';out.capStyle=out.postTop==='continuous'?'none':out.postTop;}
  return out;}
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
 return {lightOptions,gateOptions,lightingFor,effectiveRail,fixture,families,accessoriesCatalog:ACC,deck,rail,railProfile,railSpan,railDrink,privacy,PROFILE,designs,designOf,shade,style,fascia,deckPick,deckUnchosen,NEUTRAL,railPick,deckColor:id=>deckColor.get(id)||null,line:id=>deckLine.get(id)||null,brandOfLine:id=>deckBrand.get(id)||null,
  finish:id=>finishes.get(id)||null,system:id=>systems.get(id)||null,railBrand:id=>railBrand.get(id)||null};
}
global.AOSAppearance={create};
})(window);
