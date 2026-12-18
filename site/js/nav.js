// Shared top bar and theme for every page: section links, day/night toggle, and team colors from the team picked on Home or My team.
(function(){
  // Six sections, each with its own tab row; [href, label, page key]
  var SECTIONS=[["Home",[["home.html","Home","landing"],["about.html","About","about"]]],
    ["This week",[["recap.html","Who's winning","recap"],["predict.html","Tonight's picks","predict"],["live.html","Live","live"],["sentiment.html","Sentiment","sentiment"],["grader.html","Transactions","grader"]]],
    ["My team",[["index.html#home","Roster & value","home"],["capsheet.html","Cap sheet","capsheet"],["styles.html","Play styles","styles"]]],["Style lab",[["stylelab.html","Style lab","stylelab"],["lineup.html","Lineup lab","lineup"]]],
    ["League",[["index.html#players","Players","players"],["index.html#teams","Teams & standings","teams"],["outlook.html","Outlook","outlook"],["tough.html","Tough spots","tough"],["query.html","Ledger query","query"]]],
    ["Front office",[["index.html#trade","Trade machine","trade"],["warroom.html","Deadline war room","warroom"],["gm.html","Be the GM","gm"],["desk.html","AI GM","desk"],["offseason.html","Offseason","offseason"],["franchise.html","Franchise mode","franchise"]]],
    ["Games",[["sim.html","Season sim","sim"],["series.html","Starting 5","series"],["guess.html","Guess the player","guess"]]]];
  // Day and night modes (saved in localStorage "mode", else the system setting). Black top bar in both.
  // NBA blue with black and white; the picked team's colors become the accent (see teamAccent below).
  var mode=null;try{mode=localStorage.getItem("mode")}catch(e){}
  if(mode!=="light"&&mode!=="dark")mode=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";
  var R=document.documentElement;R.dataset.theme=mode;R.dataset.mode=mode;
  var shared="--accent:var(--blue);--accent-ink:var(--blue);--team:var(--blue);--line:var(--rule);--amber:var(--warn);--down:var(--bad);--z1:var(--blue);--seg3:var(--warn);";
  var theme="html:root[data-theme=dark]{color-scheme:dark;--bg:#0D1015;--surface:#151A22;--sunk:#0A0D12;--soft:#1C222C;--ink:#F4F6F9;--muted:#A7B0BE;--rule:#283040;--rule2:#3A4458;--track:#1E2530;--dim:#3A4458;"+
    "--blue:#6E9BFF;--blueblock:#1D428A;--red:#E0243F;--good:#2FBF71;--bad:#FF8A3D;--warn:#F2B53A;--row:rgba(255,255,255,.035);--me:rgba(110,155,255,.12);"+
    "--goodtint:rgba(47,191,113,.10);--badtint:rgba(255,138,61,.10);--warntint:rgba(242,181,58,.10);--tint:rgba(255,255,255,.04);--base:#F8FAFC;--z2:#4F6FB0;--z3:#6B7585;--z4:#4F8DD6;--z5:#2F5F95;--seg1:#5B9BD5;--seg2:#6B7585;--seg4:#2FBF71;--up:#6E9BFF;--mid:#5C6678;"+shared+"}"+
    "html:root[data-theme=light]{color-scheme:light;--bg:#FFFFFF;--surface:#F5F6F8;--sunk:#EEF0F3;--soft:#E9ECF1;--ink:#0B0D12;--muted:#5A6372;--rule:#E3E6EB;--rule2:#C9CED6;--track:#E6E9EE;--dim:#C9CED6;"+
    "--blue:#1D428A;--blueblock:#1D428A;--red:#C8102E;--good:#13804A;--bad:#C2510C;--warn:#9A6A00;--row:rgba(11,13,18,.035);--me:rgba(29,66,138,.08);"+
    "--goodtint:rgba(19,128,74,.08);--badtint:rgba(194,81,12,.08);--warntint:rgba(154,106,0,.08);--tint:rgba(11,13,18,.035);--base:#0B0D12;--z2:#3D5FA8;--z3:#8A93A3;--z4:#2F6DB5;--z5:#1D428A;--seg1:#2F6DB5;--seg2:#8A93A3;--seg4:#13804A;--up:#1D428A;--mid:#8A93A3;"+shared+"}"+
    "html:root[data-theme] body{background:var(--bg);color:var(--ink);font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}"+
    // One readable font everywhere (2026-12-13: the serif and condensed fonts were hard to read)
    "html:root[data-theme] body,html:root[data-theme] body :not(code):not(pre):not(kbd){font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif!important}"+
    "::selection{background:color-mix(in srgb,var(--blue) 35%,transparent)}"+
    "html:root[data-theme] :is(.card,.stat,.panel,.box,.tile){border-radius:3px!important;box-shadow:none!important}"+
    "html:root[data-theme] :is(.btn,button){border-radius:2px}";
  if(!document.querySelector('link[href*="family=Inter"]')){var fl=document.createElement("link");fl.rel="stylesheet";fl.href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap";document.head.appendChild(fl)}
  // Team colors: primary for the accent, second color for stripes and the slash mark. Red-first teams lead with
  // their second color so red stays a small accent. Each shade is nudged until it reads (WCAG) on this mode's background.
  var C={ATL:"#E0A000",BOS:"#007A33",BRK:"#555555",CHO:"#00788C",CHI:"#555555",CLE:"#041E42",DAL:"#00538C",DEN:"#0E2240",DET:"#1D42BA",GSW:"#1D428A",HOU:"#7A8691",IND:"#002D62",LAC:"#1D428A",LAL:"#552583",MEM:"#5D76A9",MIA:"#E58A00",MIL:"#00471B",MIN:"#236192",NOP:"#0C2340",NYK:"#006BB6",OKC:"#007AC1",ORL:"#0077C0",PHI:"#006BB6",PHO:"#1D1160",POR:"#555555",SAC:"#5A2D81",SAS:"#555555",TOR:"#753BBD",UTA:"#002B5C",WAS:"#002B5C"},
    S={ATL:"#C8102E",BOS:"#BA9653",BRK:"#000000",CHO:"#1D1160",CHI:"#CE1141",CLE:"#860038",DAL:"#B8C4CA",DEN:"#FEC524",DET:"#C8102E",GSW:"#FFC72C",HOU:"#CE1141",IND:"#FDBB30",LAC:"#C8102E",LAL:"#FDB927",MEM:"#12173F",MIA:"#98002E",MIL:"#EEE1C6",MIN:"#78BE20",NOP:"#C8102E",NYK:"#F58426",OKC:"#EF3B24",ORL:"#C4CED4",PHI:"#ED174C",PHO:"#E56020",POR:"#E03A3E",SAC:"#63727A",SAS:"#C4CED4",TOR:"#CE1141",UTA:"#F9A01B",WAS:"#E31837"},
    P={ATL:"#C8102E",CHI:"#CE1141",CLE:"#860038",HOU:"#CE1141",MIA:"#98002E",POR:"#E03A3E",TOR:"#CE1141",BRK:"#000000",SAS:"#000000"};
  var rgb=function(h){h=h.replace("#","");return[0,2,4].map(function(i){return parseInt(h.substr(i,2),16)})},
    hex=function(c){return"#"+c.map(function(v){return("0"+Math.round(Math.max(0,Math.min(255,v))).toString(16)).slice(-2)}).join("")},
    lum=function(c){c=c.map(function(v){v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)});return .2126*c[0]+.7152*c[1]+.0722*c[2]},
    con=function(a,b){var x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05)},
    fit=function(c,bg,to,min){for(var k=0;k<20&&con(c,bg)<min;k++)c=c.map(function(v,i){return v+(to[i]-v)*.05});return hex(c)};
  window.teamAccent=function(){var t=null,dark=R.dataset.mode==="dark",st=R.style;try{t=localStorage.getItem("myTeam")}catch(e){}
    if(!t||!C[t]){["--blue","--blueblock","--me","--t1","--t2","--slash","--slashbar"].forEach(function(v){st.removeProperty(v)});return}
    var c=rgb(C[t]),bg=dark?[13,16,21]:[255,255,255],acc=fit(c.slice(),bg,dark?[255,255,255]:[0,0,0],4.5);
    st.setProperty("--blue",acc);st.setProperty("--blueblock",fit(c.slice(),[255,255,255],[0,0,0],5));
    st.setProperty("--t1",P[t]||C[t]);st.setProperty("--t2",S[t]);
    st.setProperty("--slash",fit(rgb(S[t]),bg,dark?[255,255,255]:[0,0,0],3));st.setProperty("--slashbar",fit(rgb(S[t]),[10,11,14],[255,255,255],3));
    st.setProperty("--me","rgba("+rgb(acc).join(",")+","+(dark?.14:.08)+")")};
  window.teamAccent();
  var page=(document.currentScript&&document.currentScript.dataset.page)||"";
  var css=".appnav{display:flex;align-items:center;gap:6px 14px;flex-wrap:wrap;padding:max(8px,env(safe-area-inset-top,0px)) max(16px,env(safe-area-inset-right,0px)) 8px max(16px,env(safe-area-inset-left,0px));background:#0A0B0E;color:#fff;border-bottom:5px solid transparent;border-image:linear-gradient(90deg,var(--t1,#1D428A) 0 72%,var(--t2,#C8102E) 72%) 1;font:500 13px Inter,system-ui,-apple-system,sans-serif;line-height:1.3;position:relative;z-index:40}"+
    ".appnav a{text-decoration:none}"+".appnav .brand span{color:#fff}"+
    ".appnav .brand{font:900 19px/1 Inter,system-ui,sans-serif;letter-spacing:-.01em;text-transform:uppercase;color:#fff;white-space:nowrap;display:inline-flex;align-items:center;gap:7px}"+
    ".appnav .brand::before{content:\"\";width:10px;height:18px;background:var(--slashbar,#C8102E);transform:skewX(-12deg)}"+
    ".appnav .links{display:flex;gap:2px;flex-wrap:nowrap;overflow-x:auto;min-width:0;flex:1 1 auto;scrollbar-width:none}"+
    ".appnav .links::-webkit-scrollbar{display:none}"+
    ".appnav .links a{color:#C9CFD8;padding:5px 9px;border-radius:5px;white-space:nowrap}"+
    ".appnav .links a:hover{color:#fff;background:rgba(255,255,255,.09)}"+
    ".appnav .links a[aria-current=page]{color:#fff;box-shadow:inset 0 -3px 0 var(--t2,#3E7BFA);border-radius:0}"+
    ".appnav .links a:focus-visible,.appnav .mt:focus-visible,.appnav .brand:focus-visible{outline:2px solid #3E7BFA;outline-offset:2px}"+
    ".appnav .mt{display:flex;align-items:center;gap:6px;color:#fff;white-space:nowrap;font-size:12.5px}"+
    ".appnav .mt img{width:22px;height:22px;object-fit:contain;background:#fff;border-radius:50%;padding:1px}"+
    ".appnav .mt select{font:600 12.5px 'IBM Plex Sans',system-ui,sans-serif;color:#fff;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.25);border-radius:5px;padding:4px 6px;max-width:190px;cursor:pointer}"+
    ".appnav .mt.none select{background:#1D428A;border-color:#1D428A;font-weight:700}"+
    ".appnav .mt select option{color:#F8FAFC;background:#0F1C3F}"+
    ".appnav .mt select:focus-visible{outline:2px solid #3E7BFA;outline-offset:2px}"+
    ".appnav .tabs{order:4;flex-basis:100%;display:flex;gap:2px;overflow-x:auto;scrollbar-width:none;border-top:1px solid rgba(255,255,255,.12);padding-top:6px;margin-top:2px}"+
    ".appnav .tabs::-webkit-scrollbar{display:none}"+
    ".appnav .tabs a{color:#C9CFD8;padding:3px 9px;border-radius:999px;white-space:nowrap;font-size:12.5px}"+
    ".appnav .tabs a:hover{color:#fff}.appnav .tabs a[aria-current=page]{color:#fff;box-shadow:inset 0 0 0 1px var(--t2,#3E7BFA)}"+
    ".mode{margin-left:auto;cursor:pointer;font:600 13px Inter,system-ui,sans-serif;color:#fff;background:#1A1E26;border:1px solid #333A46;border-radius:999px;padding:5px 12px;white-space:nowrap}"+
    ".mode:hover{border-color:#3E7BFA}.mode:focus-visible{outline:2px solid #3E7BFA;outline-offset:2px}"+
    "@media (max-width:640px){.mode{order:2}.appnav .links{order:3;flex-basis:100%}.appnav .mt{margin-left:auto}.appnav .mt select{max-width:150px}}"+
    // iPhone: all six sections fit on one row, rows that still scroll fade at the edge, tap targets at least 36px tall
    "@media (max-width:640px){.appnav .links{justify-content:space-between;margin:0 -4px;gap:0}.appnav .links a{padding:9px 4px}.appnav .tabs a{padding:7px 10px}.mode{padding:7px 12px}}"+
    "@media (max-width:400px){.appnav .links a{font-size:12.5px}.appnav .brand{font-size:17px}}@media (max-width:380px){.appnav .links a{font-size:12px}}"+
    ".appnav .fade{-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent)}"+
    ".appnav .back{color:#fff;background:none;border:0;font:600 22px/1 Inter,system-ui,sans-serif;padding:2px 8px 4px 0;cursor:pointer}"+
    // Status bar strip for the installed app (black-translucent status bar): stays black over the page when scrolling
    ".sbar{position:fixed;top:0;left:0;right:0;height:env(safe-area-inset-top,0px);background:#0A0B0E;z-index:60;pointer-events:none}"+
    // Phones: no zoom-in when tapping a field (iOS zooms under 16px), no font inflation in landscape, quiet tap flash
    "html{-webkit-text-size-adjust:100%;text-size-adjust:100%}a,button,summary,label,select{-webkit-tap-highlight-color:rgba(110,155,255,.18)}"+
    "@media (pointer:coarse){input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea{font-size:16px!important}}";
  var st=document.createElement("style");st.textContent=theme+css;document.head.appendChild(st);
  var nav=document.createElement("nav");nav.className="appnav";nav.setAttribute("aria-label","App pages");
  function current(){if(page!=="ledger")return page;var h=(location.hash||"#home").slice(1).split("/")[0];return h==="player"?"players":h||"home"}
  function team(){try{return localStorage.getItem("myTeam")}catch(e){return null}}
  var TEAMS={ATL:"Atlanta Hawks",BOS:"Boston Celtics",BRK:"Brooklyn Nets",CHO:"Charlotte Hornets",CHI:"Chicago Bulls",CLE:"Cleveland Cavaliers",DAL:"Dallas Mavericks",DEN:"Denver Nuggets",DET:"Detroit Pistons",GSW:"Golden State Warriors",HOU:"Houston Rockets",IND:"Indiana Pacers",LAC:"LA Clippers",LAL:"Los Angeles Lakers",MEM:"Memphis Grizzlies",MIA:"Miami Heat",MIL:"Milwaukee Bucks",MIN:"Minnesota Timberwolves",NOP:"New Orleans Pelicans",NYK:"New York Knicks",OKC:"Oklahoma City Thunder",ORL:"Orlando Magic",PHI:"Philadelphia 76ers",PHO:"Phoenix Suns",POR:"Portland Trail Blazers",SAC:"Sacramento Kings",SAS:"San Antonio Spurs",TOR:"Toronto Raptors",UTA:"Utah Jazz",WAS:"Washington Wizards"};
  // Your-team switcher: every page reads the saved team on load, so a change reloads the page
  function teamPicker(t){
    var ok=t&&TEAMS[t];
    return '<label class="mt'+(ok?"":" none")+'" title="Your team">'+(ok?'<img src="img/badges/'+t+'.svg" alt="">':"")+'<select aria-label="Your team">'+(ok?"":'<option value="">Pick your team</option>')+
      Object.keys(TEAMS).sort(function(a,b){return TEAMS[a].localeCompare(TEAMS[b])}).map(function(k){return '<option value="'+k+'"'+(k===t?" selected":"")+">"+TEAMS[k]+"</option>"}).join("")+"</select></label>";
  }
  nav.addEventListener("change",function(e){if(e.target.matches(".mt select")&&e.target.value){try{localStorage.setItem("myTeam",e.target.value)}catch(_){}location.reload()}});
  function draw(){
    var cur=current(),t=team();
    var sec=SECTIONS.filter(function(s){return s[1].some(function(p){return p[2]===cur})})[0];
    nav.innerHTML=(app&&history.length>1&&page!=="landing"?'<button class="back" type="button" aria-label="Back">\u2039</button>':"")+'<a class="brand" href="home.html">The Second <span>Apron</span></a><div class="links">'+SECTIONS.map(function(s){return '<a href="'+s[1][0][0]+'"'+(s===sec?' aria-current="page"':"")+">"+s[0]+"</a>"}).join("")+"</div>"+
      (sec&&sec[1].length>1?'<div class="tabs">'+sec[1].map(function(p){return '<a href="'+p[0]+'"'+(p[2]===cur?' aria-current="page"':"")+">"+p[1]+"</a>"}).join("")+"</div>":"")+'<button class="mode" type="button"></button>';
    var mb=nav.querySelector(".mode");mb.textContent=R.dataset.mode==="dark"?"\u2600 Day":"\u263E Night";mb.setAttribute("aria-label","Switch to "+(R.dataset.mode==="dark"?"day":"night")+" mode");
    mb.onclick=function(){var m=R.dataset.mode==="dark"?"light":"dark";R.dataset.mode=m;R.dataset.theme=m;try{localStorage.setItem("mode",m)}catch(e){}window.teamAccent();draw();window.dispatchEvent(new Event("modechange"))};
    var bk=nav.querySelector(".back");if(bk)bk.onclick=function(){history.back()};
    [].forEach.call(nav.querySelectorAll(".links,.tabs"),function(r){var f=function(){r.classList.toggle("fade",r.scrollWidth-r.clientWidth-r.scrollLeft>4)};r.onscroll=f;setTimeout(f,0)});
    var on=nav.querySelector(".tabs [aria-current]"),ls=nav.querySelector(".tabs");if(on&&ls&&ls.scrollWidth>ls.clientWidth)ls.scrollLeft=Math.max(0,on.offsetLeft-ls.offsetLeft-24);
  }
  // Installed on the home screen (no browser back button): show a back arrow in the bar
  var app=false;try{app=navigator.standalone===true||matchMedia("(display-mode: standalone)").matches}catch(e){}
  if(app)R.classList.add("app");
  function mount(){var sb=document.createElement("div");sb.className="sbar";document.body.insertBefore(nav,document.body.firstChild);document.body.appendChild(sb);draw()}
  // Some pages load nav.js in <head>, before <body> exists
  if(document.body)mount();else document.addEventListener("DOMContentLoaded",mount);
  window.addEventListener("hashchange",draw);
  window.addEventListener("resize",function(){[].forEach.call(nav.querySelectorAll(".links,.tabs"),function(r){r.onscroll&&r.onscroll()})});
  window.addEventListener("storage",function(e){if(e.key==="myTeam"){window.teamAccent();draw()}});
  window.appNav={refresh:draw,team:team,setTeam:function(t){try{t?localStorage.setItem("myTeam",t):localStorage.removeItem("myTeam")}catch(e){}window.teamAccent();draw()}};
})();
