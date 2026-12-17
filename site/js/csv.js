// Shared CSV readers for every page (load right after nav.js). Both return an array of objects keyed by the header row.
// parseCSV: one row per line, quotes only group commas; missing cells are "". Used by most pages.
// csv: full quoted-field parser ("" escapes, line breaks inside quotes); missing cells are undefined.
// Page code calls them as plain functions; don't redeclare them in a page.
(function(){
window.parseCSV=function(t){
  var rows=String(t||"").trim().split("\n").filter(Boolean).map(function(l){var out=[],cur="",q=false;l=l.replace(/\r$/,"");for(var i=0;i<l.length;i++){var c=l[i];if(c==='"')q=!q;else if(c===","&&!q){out.push(cur);cur=""}else cur+=c}out.push(cur);return out});
  var h=rows.shift()||[];return rows.map(function(r){var o={};h.forEach(function(k,i){o[k]=r[i]==null?"":r[i]});return o});
};
window.csv=function(t){
  t=String(t||"");var r=[],row=[],f="",q=false;
  for(var i=0;i<t.length;i++){var c=t[i];if(q){if(c=='"'){if(t[i+1]=='"'){f+='"';i++}else q=false}else f+=c}else if(c=='"')q=true;else if(c==','){row.push(f);f=""}else if(c=='\n'){row.push(f);r.push(row);row=[];f=""}else if(c!='\r')f+=c}
  if(f||row.length){row.push(f);r.push(row)}
  var h=r.shift()||[];return r.filter(function(x){return x.length>1}).map(function(x){var o={};h.forEach(function(k,j){o[k]=x[j]});return o});
};
})();
