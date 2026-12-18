// CBA: the one copy of the site's NBA salary-cap and trade rules (2023 CBA), amounts in $M of 2026-27 salary.
// Used by the Trade machine (index.html), Be the GM and its Trade lab (gm.html), the AI GM desk (desk.html),
// the Trade grader (grader.html) and TradeCheck (tradecheck.js, Deadline war room). Change a rule here, not in a page.
// Plain script (no build step): sets window.CBA in the browser; tests load it with require() (tests/cba.test.js).
(function(root){
"use strict";
/** 2023-24 salary cap, $M: the expanded exception's $7.5M middle band grows with the cap from this base (Art. VII 6(j)(1)). */
const CAP_2324=136.021;
/** $250K cushion on incoming salary for teams that stay at or under the 1st apron. */
const CUSHION=0.25;
const EPS=1e-9;
const money=v=>"$"+Math.abs(v).toFixed(1)+"M";

/**
 * @typedef {{cap:number, tax:number, apron1:number, apron2:number}} Lines  League lines for the season, $M
 * @typedef {{ok:boolean, O:number, I:number, n:number, pay:number, post:number, max:number,
 *   exception:string, how:string, hard:string, tier:string}} Match
 */

/** Cap position of a payroll against the lines. */
function status(c,pay){return pay>c.apron2?"over 2nd apron":pay>c.apron1?"over 1st apron":pay>c.tax?"over tax":pay>c.cap?"over cap":"under cap"}

/** Matching tier, set by where the team lands after the trade. */
function tier(c,post,pay){return pay<c.cap&&post<=c.cap+CUSHION?"cap room":post>c.apron2?"2nd apron: 100% match, no aggregation":post>c.apron1?"1st apron: 100% match":"below 1st apron: up to 200% + $250K"}

/** Most incoming salary the expanded exception allows for outgoing salary O (Art. VII 6(j)(1), 2(e)(4) rows E and H). */
function expandedMax(O,cap){return Math.max(Math.min(2*O+CUSHION,O+7.5*cap/CAP_2324),1.25*O+CUSHION)}

/**
 * Salary matching for one side of a trade (Art. VII 6(j)(1), 6(j)(3), 2(e)(4)).
 * Every exception the team qualifies for after the trade is tried; the smallest one that fits is reported.
 * @param {Lines} c          league lines (cap, tax, aprons)
 * @param {number} pay       team payroll before the trade
 * @param {number[]} outs    outgoing player salaries (no picks)
 * @param {number} I         total incoming salary
 * @returns {Match}
 */
function match(c,pay,outs,I){
  outs=outs||[];
  const O=outs.reduce((s,v)=>s+v,0),n=outs.length,post=pay-O+I;
  const res={ok:false,O,I,n,pay,post,max:0,exception:"",how:"",hard:"",tier:tier(c,post,pay)};
  if(I<=EPS){res.ok=true;res.exception="none";res.how="Only sends salary out, so no matching is needed.";return res}
  const cush=post<=c.apron1?CUSHION:0,opts=[];
  if(n){
    opts.push({id:"standard",max:Math.max(...outs)+cush,how:"standard trade exception (one outgoing salary"+(cush?" + $250K)":", no $250K cushion over the 1st apron)"),hard:""});
    if(n>=2&&post<=c.apron2)opts.push({id:"aggregated",max:O+cush,how:"aggregated trade exception (combined outgoing salary"+(cush?" + $250K)":")"),hard:"Hard-capped at the 2nd apron for the rest of the season."});
    if(post<=c.apron1)opts.push({id:"expanded",max:expandedMax(O,c.cap),how:"expanded trade exception",hard:"Hard-capped at the 1st apron for the rest of the season."});
  }
  if(pay<c.cap)opts.push({id:"room",max:c.cap+CUSHION-(pay-O),how:"cap room",hard:""});
  if(!opts.length){res.how="Over the cap after the trade and sends no salary back.";return res}
  const best=opts.slice().sort((x,y)=>y.max-x.max)[0],fit=opts.filter(o=>I<=o.max+EPS).sort((x,y)=>x.max-y.max)[0];
  res.max=best.max;
  if(fit){res.ok=true;res.exception=fit.id;res.how=`Fits the ${fit.how}: can take back up to ${money(fit.max)}.`;res.hard=fit.hard;return res}
  res.exception=best.id;
  res.how=`Takes back ${money(I)} but the most it can take is ${money(best.max)} (${best.how})`+
    (post>c.apron2&&n>=2?". Over the 2nd apron after the trade, so it can't combine salaries":post>c.apron1?". Over the 1st apron after the trade, so the expanded exception is off the table":"")+".";
  return res;
}

/**
 * Stepien rule (Art. VII 8(e)): no team may be left without a first-round pick in two straight future drafts.
 * Only flags gaps the trade creates (conditional picks make some teams look short already).
 * @param {Set<number>} before  draft years the team holds a first in before the trade
 * @param {Set<number>} after   ... and after it
 * @returns {string|null} the reason, or null when the rule is met
 */
function stepien(before,after,from,to){from=from||2027;to=to||2033;
  for(let y=from;y<to;y++)if(!after.has(y)&&!after.has(y+1)&&(before.has(y)||before.has(y+1)))return `Breaks the Stepien rule: no first-round pick in ${y} or ${y+1}.`;
  return null}

/**
 * Luxury tax bill for payroll `over` $M above the tax line (Art. VII 12(a)): rates rise each `step` band.
 * Non-repeater 1.5, 1.75, 2.5, 3.25, then +0.5 per band; repeater 2.5, 2.75, 3.5, 4.25, then +0.5.
 * @param {number} over @param {number} [step] band width, $M (default 5.685, the 2026-27 band) @param {boolean} [repeater]
 */
function taxBill(over,step,repeater){if(!(over>0))return 0;step=step||5.685;const base=repeater?[2.5,2.75,3.5,4.25]:[1.5,1.75,2.5,3.25];
  let bill=0,i=0;while(over>0){const b=Math.min(step,over);bill+=b*(i<4?base[i]:base[3]+0.5*(i-3));over-=b;i++}return bill}

const CBA={CAP_2324,CUSHION,status,tier,expandedMax,match,stepien,taxBill,money};
if(typeof module==="object"&&module.exports)module.exports=CBA;
if(root)root.CBA=CBA;
})(typeof window!=="undefined"?window:null);
