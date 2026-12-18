// Original illustration strips, four poses per file. Load only the strip in use.
(function () {
  "use strict";
  const players = [
    /tatum/, /jokic/, /gilgeous.alexander|sga/, /giannis|antetokounmpo/,
    /curry/, /lebron/, /luka|doncic/, /wembanyama|wemby/,
    /anthony edwards/, /durant/, /brunson/, /donovan mitchell/,
    /jaylen brown/, /cunningham/, /booker/, /haliburton/,
    /harden/, /kawhi/, /maxey/, /fox/,
    /pritchard/, /josh hart/, /anunoby/, /jarrett allen/,
    /derrick white/, /caruso/, /aaron gordon/, /hartenstein/,
    /duncan robinson/, /hauser|michael porter jr|mpj/, /divincenzo/, /jaden mcdaniels/
  ];
  const topics = [
    /dip|fall|plummet|drop|slide|sink|tumble/, /rise|soar|jump|surge|climb|gain/,
    /trade|swap|deal|acquire/, /free agen|waiver|waive/,
    /sign|extension|contract/, /payroll|salary|salaries/, /apron|tax|cap space/, /deadline/,
    /streak|wins|winning|hot/, /cold|skid|slump|losing/, /shoot|pointer|three/, /matchup|face/,
    /injur|ankle|knee|sidelined|ruled out/, /lineup|rotation|scheme/, /locker room/, /spotlight/,
    /draft|prospect|scout/, /rumor|report|press/, /title|champion|playoff|finals/, /odds|predict|forecast/
  ];
  function pose(text) {
    const s = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    let first = Infinity, index = -1;
    players.forEach((pattern, i) => {
      const pos = s.search(new RegExp("\\b(" + pattern.source + ")\\b"));
      if (pos >= 0 && pos < first) { first = pos; index = i; }
    });
    return index;
  }

  function element(tag, cls, text) {
    const node = document.createElement(tag);
    node.className = cls;
    if (text) node.textContent = text;
    return node;
  }

  function art(name, index) {
    const frame = element("div", "cover-art");
    const img = new Image();
    img.alt = "";
    if (index != null) {
      name += "-" + Math.floor(index / 4);
      img.className = "cover-strip";
      img.style.left = -(index % 4 * 102.5 + 1.25) + "%";
    }
    img.src = "img/covers/" + name + ".webp";
    frame.append(img);
    return frame;
  }

  // Date-only transaction records use local noon, as in Home's breaking-news window.
  // Pick one player by current salary per group. Only transactions establish destinations.
  function tradeWeek(deal) {
    const groups = deal.groups;
    const previous = Object.keys(groups).filter(id => id !== deal.officialId)
      .map(id => ({id, t: Date.parse(groups[id][0].date + "T12:00:00")}))
      .filter(item => item.t <= deal.t && Date.now() - item.t < 7 * 86400000)
      .sort((a, b) => b.t - a.t)[0];
    function lead(id) {
      return groups[id].reduce((a, b) => (deal.salary[b.player] || 0) > (deal.salary[a.player] || 0) ? b : a);
    }
    const latest = lead(deal.officialId);
    const other = previous && lead(previous.id);
    return other && latest.player !== other.player ? [latest, other] : [latest];
  }

  function route(row, teams) {
    const match = (row.description || "").match(/^(.+?) received .+ from (.+?)\.?$/);
    if (!match) return "To " + (teams[row.team] || row.team);
    function place(team) {
      const name = Object.values(teams).find(n => team.endsWith(" " + n));
      const city = name && team.slice(0, -name.length - 1);
      return city && city !== "LA" && city !== "Los Angeles" ? city : team;
    }
    return place(match[2]) + " → " + place(match[1]);
  }

  function split(cover, rows, teams) {
    cover.classList.add("cover-pair");
    const scenes = element("div", "cover-scenes");
    // The illustrated skyline belongs to this pairing only. Other trades use the pose library.
    if (rows[0].team === "LAC" && rows[1].team === "NOP" &&
        rows[0].player === "Aaron Gordon" && rows[1].player === "Michael Porter Jr.") {
      scenes.append(art("los-angeles-new-orleans"));
    } else {
      rows.forEach((row, i) => {
        const n = pose(row.player);
        scenes.append(art("players", n < 0 ? (i ? 4 : 8) : n));
      });
    }
    const labels = element("div", "cover-labels");
    rows.forEach(row => {
      const label = element("div", "cover-route");
      const date = new Date(row.date + "T12:00:00");
      label.append(element("span", "", date.toLocaleDateString("en-US", {month:"short",day:"numeric"})),
        element("strong", "", row.player),
        element("span", "", route(row, teams)));
      labels.append(label);
    });
    cover.append(element("div", "cover-banner", "Two trades. Two new homes."), scenes, labels);
  }

  function animate(cover) {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const button = element("button", "cover-toggle");
    button.type = "button";
    const stop = () => {
      cover.classList.remove("playing");
      button.textContent = "↻ Replay";
      button.setAttribute("aria-label", "Replay cover animation");
    };
    function play() {
      cover.classList.add("playing");
      button.textContent = "Ⅱ Stop";
      button.setAttribute("aria-label", "Stop cover animation");
    }
    button.onclick = () => cover.classList.contains("playing") ? stop() : play();
    cover.addEventListener("animationend", e => { if (e.animationName === "cover-glint") stop(); });
    cover.after(button);
    reduced.onchange = () => { if (reduced.matches) stop(); };
    if (reduced.matches) stop();
    else play();
  }

  window.homeCover = function (box, deal, teams) {
    const heading = box.querySelector("h3");
    if (!heading || !window.matchMedia || !window.CSS || !CSS.supports("width", "1cqw") ||
        !HTMLImageElement.prototype.decode || getComputedStyle(box).containerType !== "inline-size") return;
    const cover = element("div", "edition");
    const rows = deal && deal.officialId ? tradeWeek(deal) : [];
    if (rows.length === 2) split(cover, rows, teams);
    else {
      const story = heading.textContent;
      const player = pose(rows.length ? rows[0].player : story);
      const words = story.toLowerCase();
      const topic = deal ? 2 : topics[12].test(words) ? 12 : topics.findIndex(r => r.test(words));
      cover.classList.add("cover-single");
      if (topic === 12) cover.classList.add("cover-quiet");
      const copy = element("div", "cover-copy");
      copy.append(element("div", "cover-imprint", "The Second Apron"));
      cover.append(copy, player >= 0 ? art("players", player) : art("topics", topic < 0 ? 15 : topic));
    }
    // Keep the text edition intact on an image failure or if the reader switched stories.
    Promise.all(Array.from(cover.querySelectorAll("img"), img => img.decode())).then(() => {
      if (!box.contains(heading)) return;
      heading.before(cover);
      if (rows.length !== 2) cover.querySelector(".cover-copy").append(heading);
      animate(cover);
    }).catch(() => {});
  };
})();
