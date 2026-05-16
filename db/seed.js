// db/seed.js — idempotent seeding of all dashboard data tables.
// Loads the dashboard's "first-load" values so the live site renders identically to the
// pre-migration hardcoded version.

module.exports = function seed(db) {
  const platforms = [
    ['all','All Platforms','🌐','#C8102E',7070000,0,13050000,14670000,'4.1M target','2.41M','4.1M+','3.5–4%','2.4%','5.5%','9M–10M squad','7.02M','12M','600K Weibo','331K','900K',0],
    ['instagram','Instagram','📸','#E1306C',963000,0,1838000,1700000,'888K','552K','1.24M','3.5%','~2.5%','5.5%','888K','552K','1.24M','N/A','N/A','N/A',1],
    ['tiktok','TikTok','📱','#C8102E',553000,0,880000,960000,'750K','373.5K','1.02M','5–7%','~7M likes','9%+','750K','373.5K','1.02M','N/A','N/A','N/A',2],
    ['youtube','YouTube','▶️','#FF0000',123000,0,221000,248000,'148K subs','74.1K','207K','3–5%','23.3M total views','5%+','148K subs','74.1K','207K','N/A','N/A','N/A',3],
    ['facebook','Facebook','📘','#1877F2',424000,0,733000,710000,'650K','506.5K','827K','3.75%','19,019 talking','5%+','650K','506.5K','827K','N/A','N/A','N/A',4],
    ['x','X / Twitter','𝕏','#444',45000,0,90000,80000,'420K','364K','590K','1–2%','38.2K posts','3%','420K','364K','590K','N/A','N/A','N/A',5],
    ['weibo','Weibo','微博','#E6162D',600000,0,1000000,900000,'600K','331K','900K','3–6%','331K','7%','600K','331K','900K','600K','331K','900K',6],
    ['douyin','Douyin','抖音','#69C9D0',0,0,200000,300000,'250K by M6','0 — not launched','500K','N/A','No account','8%+','250K','0','500K','250K','0','500K',7],
  ];
  const insPlat = db.prepare(`INSERT OR REPLACE INTO dashboard_platforms
    (code,label,icon,accent,y1_base,y1_ytd,y1_str,y2_base,
     followers_base,followers_curr,followers_str,eng_base,eng_curr,eng_str,
     reach_base,reach_curr,reach_str,china_base,china_curr,china_str,sort_order,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)`);
  platforms.forEach(p => insPlat.run(...p));

  const streams = [
    ['rs-01','Sponsored Series (8)','instagram,tiktok,youtube,facebook,x',1680000,0,2940000,2940000,1],
    ['rs-02','Match-day Takeovers','instagram,tiktok,youtube,facebook',660000,0,1125000,1125000,2],
    ['rs-03','DTC Merch / Social Shops','tiktok,instagram,facebook,weibo',2800000,0,5500000,5200000,3],
    ['rs-04','Programmatic Inventory','youtube,facebook,instagram,weibo',600000,0,950000,1100000,4],
    ['rs-05','Player/Coach IP (club share)','instagram,tiktok,youtube,facebook,x',650000,0,850000,1200000,5],
    ['rs-06','Fan Tokens & Collectibles','instagram,tiktok,x',900000,0,2500000,1200000,6],
    ['rs-07','Creator Programs (YT/TT/FB)','youtube,tiktok,facebook,instagram',87000,0,97800,142000,7],
    ['rs-08','Subscriptions & Memberships','youtube,instagram,facebook',65000,0,65000,115000,8],
    ['rs-09','China Market (Weibo+Douyin)','weibo,douyin',600000,0,800000,900000,9],
  ];
  const insStream = db.prepare(`INSERT OR REPLACE INTO revenue_streams
    (id,label,platforms,base,ytd,str,y2,sort_order,updated_at) VALUES (?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)`);
  streams.forEach(s => insStream.run(...s));

  const programs = [
    ['cp-01','youtube','AdSense (YPP)','€18–25 CPM',1050,12600,0,21000,1],
    ['cp-02','youtube','Super Thanks/Chat','per event',400,4800,0,8400,2],
    ['cp-03','youtube','Content ID royalties','fan usage',400,4800,0,8400,3],
    ['cp-04','tiktok','Pulse Program','€2–4/1K views',2000,24000,0,38400,4],
    ['cp-05','tiktok','Creativity Program','€0.40–1.00/1K',1000,12000,0,19200,5],
    ['cp-06','tiktok','LIVE Gifts','€0.05/diamond',300,3600,0,6000,6],
    ['cp-07','facebook','In-Stream Ads','€8.75–10/1K',1500,18000,0,28800,7],
    ['cp-08','facebook','Stars (Lives)','€0.01/Star',300,3600,0,6000,8],
    ['cp-09','instagram','Content Monetization','€0.05–0.60/1K',300,3600,0,6000,9],
  ];
  const insProg = db.prepare(`INSERT OR REPLACE INTO creator_programs
    (id,platform,program,rate,base_mo,base_yr,ytd,str_yr,sort_order,updated_at) VALUES (?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)`);
  programs.forEach(p => insProg.run(...p));

  const drops = [
    ['drop-01',1,'Season opener hype','Jul','tiktok',180000,0,280000,1],
    ['drop-02',2,"'La Muralla' — Mina capsule",'Aug','all',280000,0,450000,2],
    ['drop-03',3,'Sardinia Heritage','Aug','instagram',120000,0,180000,3],
    ['drop-04',4,'Derby limited drop','Sep','tiktok',200000,0,320000,4],
    ['drop-05',5,"'Il Gallo' — Belotti capsule",'Sep','all',220000,0,360000,5],
    ['drop-06',6,'Away kit drop','Oct','tiktok',140000,0,220000,6],
    ['drop-07',7,"'Hilal' — Kılıçsoy Türkiye ed.",'Oct','all',180000,0,280000,7],
    ['drop-08',8,'Singles Day China (11/11)','Nov','weibo',160000,0,260000,8],
    ['drop-09',9,"'94' — Esposito Naples ed.",'Nov','all',150000,0,240000,9],
    ['drop-10',10,'Christmas capsule','Dec','all',220000,0,360000,10],
    ['drop-11',11,'Chinese New Year drop','Jan','weibo',140000,0,220000,11],
    ['drop-12',12,"Valentine's limited",'Feb','instagram',100000,0,160000,12],
    ['drop-13',13,'Promotion push / playoff','Apr','all',160000,0,260000,13],
    ['drop-14',14,'End-of-season Sardinia ed.','Jun','all',180000,0,280000,14],
  ];
  const insDrop = db.prepare(`INSERT OR REPLACE INTO commerce_drops
    (id,n,name,month,plat,base,ytd,str,sort_order,updated_at) VALUES (?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)`);
  drops.forEach(d => insDrop.run(...d));

  const sponsors = [
    ['sd-01','Sponsored series (6ep)','instagram,tiktok,youtube',1680000,0,2940000,2940000,1],
    ['sd-02','Match-day takeovers','instagram,tiktok,facebook,youtube',660000,0,1125000,1125000,2],
    ['sd-03','Goal celebration sponsor','tiktok,instagram',350000,0,500000,500000,3],
    ['sd-04','Programmatic (GAM+direct)','youtube,facebook,instagram,weibo',600000,0,950000,1600000,4],
    ['sd-05','Squad bundle deals','instagram,tiktok,youtube,facebook,x',800000,0,1400000,1400000,5],
  ];
  const insSp = db.prepare(`INSERT OR REPLACE INTO sponsor_deals
    (id,name,platforms,base,ytd,str,y2,sort_order,updated_at) VALUES (?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)`);
  sponsors.forEach(s => insSp.run(...s));

  const entities = [
    ['club','Cagliari Calcio','club','club','🔴🔵','Official Club',552000,888000,1100000,0,1,
      'https://upload.wikimedia.org/wikipedia/en/thumb/6/6c/Cagliari_Calcio_1920.svg/200px-Cagliari_Calcio_1920.svg.png',
      'linear-gradient(135deg,#C8102E,#003087)','CC',1,
      {instagram:552000,tiktok:373500,youtube:74100,facebook:506477,x:364000,weibo:331000,douyin:0}],
    ['coach','Fabio Pisacane','coach','coach','🇮🇹','Head Coach',45000,80000,150000,15000,1,
      'https://cagliaricalcio.com/wp-content/uploads/2023/06/CAG-01.png',
      'linear-gradient(135deg,#1A3F8A,#0D2660)','FP',2,
      {instagram:45000,tiktok:0,youtube:0,facebook:12000,x:8000,weibo:0,douyin:0}],
    ['mina','Yerry Mina','player','1','🇨🇴','Defender',3000000,4500000,6000000,200000,1,
      'https://cagliaricalcio.com/wp-content/uploads/2025/09/PISACANE-STATICA-copia-scaled.webp',
      'linear-gradient(135deg,#FCD116,#003087)','YM',3,
      {instagram:3000000,tiktok:180000,youtube:22000,facebook:450000,x:95000,weibo:0,douyin:0}],
    ['kili','Semih Kılıçsoy','player','1','🇹🇷','Forward',979000,1500000,2000000,150000,1,
      'https://cagliaricalcio.com/wp-content/uploads/2024/02/MINA-STATICA-HOME-copia-1.webp',
      'linear-gradient(135deg,#E30A17,#1A1A1A)','SK',4,
      {instagram:979000,tiktok:420000,youtube:0,facebook:85000,x:62000,weibo:0,douyin:0}],
    ['belo','Andrea Belotti','player','1','🇮🇹','Forward',804000,1200000,1600000,100000,1,
      'https://cagliaricalcio.com/wp-content/uploads/2025/09/KILICSOY-STATICA-HOME-copia-1.webp',
      'linear-gradient(135deg,#009246,#CE2B37)','AB',5,
      {instagram:804000,tiktok:95000,youtube:0,facebook:395000,x:41000,weibo:0,douyin:0}],
    ['espo','S. Esposito','player','2','🇮🇹','Forward',436000,700000,950000,48000,1,
      'https://cagliaricalcio.com/wp-content/uploads/2025/09/BELOTTI-STATICA-HOME-copia.webp',
      'linear-gradient(135deg,#009246,#1A1A1A)','SE',6,
      {instagram:436000,tiktok:38000,youtube:0,facebook:16000,x:12000,weibo:0,douyin:0}],
    ['pavo','L. Pavoletti','player','2','🇮🇹','Forward',198000,350000,500000,30000,1,
      'https://cagliaricalcio.com/wp-content/uploads/2025/09/ESPOSITO-STATICA-HOME-copia.webp',
      'linear-gradient(135deg,#C8102E,#4A4A4A)','LP',7,
      {instagram:198000,tiktok:0,youtube:0,facebook:45000,x:36000,weibo:0,douyin:0}],
    ['gaet','G. Gaetano','player','2','🇮🇹','Midfielder',158000,300000,450000,18000,1,
      null,'linear-gradient(135deg,#CE2B37,#1A1A1A)','GG',8,
      {instagram:158000,tiktok:12000,youtube:0,facebook:0,x:8000,weibo:0,douyin:0}],
    ['pale','M. Palestra','player','2','🇮🇹','Defender',112000,350000,500000,18000,1,
      'https://cagliaricalcio.com/wp-content/uploads/2025/09/PALESTRA-STATICA-HOME-copia.webp',
      'linear-gradient(135deg,#1A3F8A,#C8102E)','MP',9,
      {instagram:112000,tiktok:8000,youtube:0,facebook:0,x:5000,weibo:0,douyin:0}],
    ['folo','M. Folorunsho','player','2','🇮🇹','Midfielder',108000,250000,400000,18000,1,
      'https://cagliaricalcio.com/wp-content/uploads/2025/09/FOLORUNSHO-STATICA-HOME-copia-1.webp',
      'linear-gradient(135deg,#009B3A,#FEDD00)','MF',10,
      {instagram:108000,tiktok:14000,youtube:0,facebook:0,x:6000,weibo:0,douyin:0}],
    ['capr','E. Caprile','player','2','🇮🇹','Goalkeeper',90000,350000,500000,18000,1,
      'https://cagliaricalcio.com/wp-content/uploads/2025/02/CAPRILE-STATICA-copia.webp',
      'linear-gradient(135deg,#1A1A1A,#C8102E)','EC',11,
      {instagram:90000,tiktok:5000,youtube:0,facebook:0,x:12000,weibo:0,douyin:0}],
    ['sule','I. Sulemana','player','3','🇬🇭','Midfielder',45000,150000,250000,9000,1,
      null,'linear-gradient(135deg,#006B3F,#FCD116)','IS',12,
      {instagram:45000,tiktok:6000,youtube:0,facebook:0,x:3000,weibo:0,douyin:0}],
    ['zep','Zé Pedro','player','3','🇵🇹','Defender',43000,120000,200000,8000,1,
      'https://cagliaricalcio.com/wp-content/uploads/2025/09/ZE-PEDRO-STATICA-HOME-copia.webp',
      'linear-gradient(135deg,#006600,#FF0000)','ZP',13,
      {instagram:43000,tiktok:0,youtube:0,facebook:0,x:4000,weibo:0,douyin:0}],
    ['deil','A. Deiola','player','3','🇮🇹','Midfielder',34000,100000,180000,7000,1,
      'https://cagliaricalcio.com/wp-content/uploads/2023/12/DEIOLA-STATICA-HOME-copia-1.webp',
      'linear-gradient(135deg,#009246,#C8102E)','AD',14,
      {instagram:34000,tiktok:0,youtube:0,facebook:8000,x:5000,weibo:0,douyin:0}],
    ['zapp','G. Zappa','player','3','🇮🇹','Defender',32000,100000,180000,7000,1,
      'https://cagliaricalcio.com/wp-content/uploads/2023/12/ZAPPA-STATICA-HOME-copia-1.webp',
      'linear-gradient(135deg,#C8102E,#003087)','GZ',15,
      {instagram:32000,tiktok:0,youtube:0,facebook:0,x:4000,weibo:0,douyin:0}],
    ['rodr','J. Rodríguez','player','3','🇺🇾','Defender',28000,100000,180000,7000,1,
      'https://cagliaricalcio.com/wp-content/uploads/2025/09/RODRIGUEZ-STATICA-HOME-copia.webp',
      'linear-gradient(135deg,#74ACDF,#FFFFFF)','JR',16,
      {instagram:28000,tiktok:0,youtube:0,facebook:0,x:3000,weibo:0,douyin:0}],
    ['trep','Yael Trepy','player','4','🇫🇷','Forward',0,100000,200000,0,0,
      null,'linear-gradient(135deg,#002395,#ED2939)','YT',17,
      {instagram:0,tiktok:0,youtube:0,facebook:0,x:0,weibo:0,douyin:0}],
  ];
  const insEnt = db.prepare(`INSERT OR REPLACE INTO dashboard_entities
    (id,name,type,tier,flag,pos,ig,target,stretch,rev_y1,active,photo,avatar_bg,initials,sort_order,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)`);
  const insFol = db.prepare(`INSERT OR REPLACE INTO entity_platform_followers
    (entity_id,platform,followers,updated_at) VALUES (?,?,?,CURRENT_TIMESTAMP)`);
  entities.forEach(e => {
    const platFol = e[15] || {};
    insEnt.run(...e.slice(0,15));
    Object.entries(platFol).forEach(([plat,f]) => insFol.run(e[0], plat, f));
  });

  const posts = [
    ['post-01','tiktok','Mina celebration dance vs Parma','2.3M','187K','4.2K','28K',9.2,'Mina',1],
    ['post-02','instagram','Kılıçsoy first day in Sardinia','480K','42K','1.1K','3.2K',8.8,'Kılıçsoy',2],
    ['post-03','tiktok','Mina Copa América locker room dance','1.8M','154K','3.8K','22K',8.4,'Mina',3],
    ['post-04','youtube','From Colombia to Sardinia | Mina story','340K','18K','820','2.1K',5.3,'Mina',4],
    ['post-05','instagram','Unipol Domus at golden hour','220K','28K','640','1.8K',6.2,'Club',5],
    ['post-06','tiktok','Folorunsho thunderball vs Parma','890K','76K','2.1K','14K',8.5,'Folorunsho',6],
    ['post-07','instagram','Belotti rates teammate cooking in 60s','310K','31K','1.4K','2.6K',10.0,'Belotti',7],
    ['post-08','facebook','Cagliari-Napoli lineup announcement','180K','12K','890','3.4K',6.7,'Club',8],
    ['post-09','youtube','Esposito best goals & assists 2025/26','125K','8.2K','340','980',6.5,'Esposito',9],
    ['post-10','x','GOAL! Mina opens the scoring 🔴🔵','890K','45K','2.8K','18K',7.3,'Club',10],
    ['post-11','weibo','Mina sends message to Chinese fans 🇨🇳','620K','58K','3.2K','12K',11.8,'Mina',11],
    ['post-12','douyin','[Account not yet live — launch pending]','—','—','—','—',0,'—',12],
  ];
  const insPost = db.prepare(`INSERT OR REPLACE INTO content_posts
    (id,platform,title,views,likes,comments,shares,eng,player,sort_order,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)`);
  posts.forEach(p => insPost.run(...p));

  const benches = [
    ['bm-01','Goal celebration (Mina dance)','tiktok,instagram','800K–2M','8–14%','3M+','Sponsor tag → Shop',1],
    ['bm-02','Player personality/challenge','tiktok','180K–600K','5–9%','1M+','IP deals + merch',2],
    ['bm-03','Sardinia identity/culture','instagram,tiktok','90K–300K','4–7%','500K+','Tourism sponsor',3],
    ['bm-04','Match recap','youtube,facebook','40K–150K','2–4%','250K+','AdSense + mid-roll',4],
    ['bm-05','Weibo matchday post','weibo','50K–200K','3–6%','400K+','China sponsor deal',5],
    ['bm-06','Douyin short clip','douyin','0 (no presence)','—','500K+ by M6','Douyin creator fund',6],
    ['bm-07','LinkedIn thought leadership','x','8K–25K','0.5–1.5%','50K+','B2B sponsor pipeline',7],
  ];
  const insBench = db.prepare(`INSERT OR REPLACE INTO content_benchmarks
    (id,type,plat,base,curr,str,rev,sort_order,updated_at) VALUES (?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)`);
  benches.forEach(b => insBench.run(...b));

  const revshare = [
    ['rsh-01','Cagliari Calcio','Club','Sponsored series','instagram,tiktok,youtube','100','€0','100%','€1,680K','€0','€1,680K',1],
    ['rsh-02','Cagliari Calcio','Club','Match-day takeovers','instagram,tiktok,facebook','100','€0','100%','€660K','€0','€660K',2],
    ['rsh-03','Cagliari Calcio','Club','Programmatic inventory','youtube,facebook,instagram','100','€0','100%','€600K','€0','€600K',3],
    ['rsh-04','Yerry Mina','T1','Adidas integration (entity-sourced)','instagram,tiktok','6040','€120K (60%)','€80K (40%)','€80K','€0','€80K',4],
    ['rsh-05','Yerry Mina','T1','Regione Sardegna (club-sourced)','tiktok,instagram','4060','€60K (40%)','€90K (60%)','€90K','€0','€90K',5],
    ['rsh-06','Semih Kılıçsoy','T1','Turkey tourism (club-sourced)','tiktok,instagram','4060','€48K (40%)','€72K (60%)','€72K','€0','€72K',6],
    ['rsh-07','Andrea Belotti','T1','Campari integration (club-sourced)','instagram,facebook','4060','€40K (40%)','€60K (60%)','€60K','€0','€60K',7],
    ['rsh-08','S. Esposito','T2','Brand deal (club-sourced)','instagram,tiktok','4060','€16K (40%)','€24K (60%)','€48K','€0','€48K',8],
    ['rsh-09','L. Pavoletti','T2','Sardinian brand (club-sourced)','instagram','4060','€10K (40%)','€15K (60%)','€30K','€0','€30K',9],
    ['rsh-10','T2 Players (×4)','T2','Club-sourced micro deals','instagram,tiktok','4060','€6K ea','€9K ea','€72K','€0','€72K',10],
    ['rsh-11','T3 Players (×5)','T3','Club-sourced micro deals','instagram','4060','€2.8K ea','€4.2K ea','€21K','€0','€21K',11],
    ['rsh-12','Fabio Pisacane','Coach','Coach-sourced deal','instagram,x','6040','€18K (60%)','€12K (40%)','€12K','€0','€12K',12],
  ];
  const insRev = db.prepare(`INSERT OR REPLACE INTO revshare_rows
    (id,entity,tier,deal,plat,split,eg,cg,annual,paid,outstanding,sort_order,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)`);
  revshare.forEach(r => insRev.run(...r));

  const workflows = [
    ['wf-01','WF-01','Daily Squad Intelligence','Head of Player IP','Player IP','1',8000,'Monitors 25 players + coach in 12 languages every morning 06:30 CET. Ranked leverage moments briefing.','instagram,tiktok,youtube,facebook,x,weibo',0,null,1],
    ['wf-02','WF-02','Player Addendum Compliance','Head of Player IP','Player IP','3',6000,'Tracks posting cadence vs minimum. Flags 48hr early, drafts reminders, escalates at Week+1.','instagram,tiktok,youtube,facebook,x',0,null,2],
    ['wf-03','WF-03','Brand-Deal Conflict Clearance','Legal','Player IP','3',10000,'Checks deals against sponsor exclusivity matrix, FIGC rules, image-rights obligations. 24hr clearance.','instagram,tiktok,youtube,facebook,x',0,null,3],
    ['wf-04','WF-04','Image-Rights Pool Allocation','Head of Player IP','Player IP','3',8000,'Tracks every player/coach image use. Calculates 60/40 and 40/60 splits. Generates payment statements.','instagram,tiktok,youtube,facebook,x',0,null,4],
    ['wf-05','WF-05','Match-Day Content Orchestration','Head of Content','Content','2',15000,'Whistle to +24h. 30 cutdown candidates, routes top 12 to editors in 5 languages, schedules drops.','instagram,tiktok,youtube,facebook,x,weibo',0,null,5],
    ['wf-06','WF-06','Multi-Market Content Adaptation','Head of Content','Content','2',12000,'Every Italian piece adapted to EN/ES/TR/ZH/FR/PT. Native creator approval for Mandarin and Turkish.','instagram,tiktok,youtube,facebook,x,weibo,douyin',0,null,6],
    ['wf-07','WF-07','Weekly Calendar Orchestration','Head of Content','Content','2',8000,'Match-relative (not weekday-relative) calendar across 9 platforms. Handles midweek double-fixture reshuffles.','instagram,tiktok,youtube,facebook,x,weibo',0,null,7],
    ['wf-08','WF-08','China Market (Weibo+Douyin+WeChat)','Commercial Director','Platform','5',18000,'Adapts with Shanghai partner QA. Singles Day, 618, CNY, Mid-Autumn activations. China sponsor pitches.','weibo,douyin',0,null,8],
    ['wf-09','WF-09','TikTok Trend Response','TikTok Lead','Platform','2',6000,'Monitors trending sounds in IT/TR/CO/GH/SN daily. Brief with adaptation proposals. 36hr action window.','tiktok',0,null,9],
    ['wf-10','WF-10','Sponsored Series Production','Commercial Director','Commercial','4',12000,'Manages 8 concurrent series: brief → shoot → edit → approval → distribution → daily sponsor reporting.','instagram,tiktok,youtube,facebook',0,null,10],
    ['wf-11','WF-11','Capsule Drop & Social Commerce','Drops Manager','Commercial','4',10000,'14 drops/year: design → manufacturer → IG/TikTok/WeChat sync → token pre-buy → launch → 72hr merch.','instagram,tiktok,weibo',0,null,11],
    ['wf-12','WF-12','Programmatic Yield Optimization','Commercial Director','Commercial','4',8000,'Watches CPMs across 4 inventories. Rebalances hourly. Auto-pauses below-threshold creatives.','youtube,facebook,instagram,weibo',0,null,12],
    ['wf-13','WF-13','Fan Token Utility Engine','Commercial Director','Commercial','5',14000,'Token-gated experiences, voting, MOTM bonus. MiCA/CONSOB-compliant audit trail. FIGC exclusions enforced.','instagram,tiktok,x',0,null,13],
    ['wf-14','WF-14','Fan Tier Scoring (CFI)','CMO','Data','5',12000,'Daily Cagliari Fan Index (0–100) from recency, frequency, monetary, engagement. Pushes to ad platforms.','instagram,tiktok,youtube,facebook,x,weibo',0,null,14],
    ['wf-15','WF-15','Crisis Comms & Brand Safety','CMO + COO','Data','1',10000,'Detects abuse, deepfakes, PR incidents. Triggers crisis playbook in minutes. Drafts holding statement.','instagram,tiktok,youtube,facebook,x,weibo',0,null,15],
    ['wf-16','WF-16','Player Posting Permissions','Head of IP + Engineering','Player IP','6+',45000,'When a player approves a post, system posts directly to their social accounts. OAuth per player per platform, approval workflow, audit log, token refresh.','instagram,tiktok,youtube,facebook,x',1,'⚠️ Non-trivial product scope: (1) OAuth2 integration per player per platform (2) Secure token storage + refresh (3) Multi-step approval UI (draft → review → approve/reject → auto-post) (4) Full audit log per post per player per platform (5) Platform T&C compliance review. Estimated: 3–4 months engineering, €45K.',16],
  ];
  const insWf = db.prepare(`INSERT OR REPLACE INTO workflows
    (id,num,title,owner,pillar,phase,cost,descr,plats,flag,flag_note,sort_order,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)`);
  workflows.forEach(w => insWf.run(...w));

  const china = [
    ['cp-weibo','Weibo 微博','450M','600K','331K ✓','900K','Sponsor posts, ad share','Scale now','tg','gnc',1],
    ['cp-douyin','Douyin 抖音','700M','250K by M6','0 — launch','500K','Creator fund','Day 1','tr','rdc',2],
    ['cp-wechat','WeChat 微信','1.3B','10K Official Acct','0','50K','Mini-store, sponsor','Month 3','to','gnc',3],
    ['cp-red','RED 小红书','300M','50K','0','150K','Lifestyle, brand deals','Month 4','to','gnc',4],
    ['cp-bili','Bilibili 哔哩哔哩','340M','30K','0','80K','Long-form documentary','Month 6','tp','gnc',5],
  ];
  const insCh = db.prepare(`INSERT OR REPLACE INTO china_platforms
    (id,name,mau,base,curr,str,model,priority,priority_tag,curr_class,sort_order,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)`);
  china.forEach(c => insCh.run(...c));

  const tokenKpis = [
    ['ft-01','fan_token','Token Launch Net Y1','€900K','€0',null,'€1.94M','var(--pu)','Baseline','YTD','Stretch',1],
    ['ft-02','fan_token','Collectibles (Sorare+)','€500K','€0',null,'€700K','var(--gn)','Baseline','YTD','Stretch',2],
    ['ft-03','fan_token','Legal Timeline Risk','9 mo','0%',null,'€260K','var(--or)','Est. time','Progress','Legal cost',3],
    ['ch-01','china','Weibo','600K','331K','6.6× peer avg','900K','#E6162D','Baseline','Now','Stretch',1],
    ['ch-02','china','Douyin','250K','0','No presence','500K','#69C9D0','Baseline','Now','Stretch',2],
    ['ch-03','china','China Revenue Y1','€600K','€0',null,'€1M','var(--gn)','Baseline','YTD','Stretch',3],
  ];
  const insFt = db.prepare(`INSERT OR REPLACE INTO fan_token_kpis
    (id,section,label,base,curr,curr_sub,str,accent,base_lbl,curr_lbl,str_lbl,sort_order,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)`);
  tokenKpis.forEach(k => insFt.run(...k));

  const risks = [
    ['risk-01','h','Yerry Mina transfers','46% of squad reach. Cuts IP revenue ~€200K. Mitigation: lock image-rights pool via WF-04, diversify Tier 1 to 5 players ASAP.',1],
    ['risk-02','h','Token regulatory action (CONSOB/MiCA)','Italy DLT framework active. Mitigation: conservative structure, WF-13 compliance gates, 7-year audit trail.',2],
    ['risk-03','m','Player non-cooperation on addendum','Most likely risk. Revenue share is the incentive. WF-02 flags drift 48hr before breach. Player Council keeps agents aligned.',3],
    ['risk-04','m','Relegation from Serie A','CPMs fall, deals re-priced. All series contracts contain 30% rebate clause if relegated. Drop culture + player IP hold value.',4],
  ];
  const insRisk = db.prepare(`INSERT OR REPLACE INTO risks
    (id,level,title,descr,sort_order,updated_at) VALUES (?,?,?,?,?,CURRENT_TIMESTAMP)`);
  risks.forEach(r => insRisk.run(...r));

  const sens = [
    ['p',60,638000,'Player participation rate','% of players signed on addendum and actively posting','IP revenue: {VAL}/yr',1],
    ['f',50,560000,'Follower growth multiplier','% growth above baseline. 100% = doubles all accounts','Creator + Shop: {VAL}/yr',2],
    ['t',50,1800000,'Fan token launch success','0% = no launch this year. 100% = full €1.8M raise','Token revenue: {VAL} Y1',3],
    ['s',65,1680000,'Sponsored series sell-through','% of 8 target series at avg €210K fully sold','Series revenue: {VAL}',4],
  ];
  const insSens = db.prepare(`INSERT OR REPLACE INTO sensitivity_params
    (key,initial_value,base_revenue,label,sub_label,result_template,sort_order,updated_at)
    VALUES (?,?,?,?,?,?,?,CURRENT_TIMESTAMP)`);
  sens.forEach(s => insSens.run(...s));

  const sensGlobals = [
    ['stretch_target', 13050000],
    ['investment',     2310000],
    ['baseline_other', 2000000],
  ];
  const insSG = db.prepare(`INSERT OR REPLACE INTO sensitivity_globals (key,value,updated_at) VALUES (?,?,CURRENT_TIMESTAMP)`);
  sensGlobals.forEach(g => insSG.run(...g));

  const kpiTargets = [
    ['dais_total','Total Workflows','16','0','16','Planned','Live','Target','var(--pu)',1],
    ['dais_invest','DAIS Investment Y1','€300K','€0','€250K','Budget','Spent','Labor saved','var(--gn)',2],
    ['dais_wf16','WF-16 Scope Flag','€45K','Month 6+','3–4 mo','Build cost','ETA','Engineering','var(--or)',3],
  ];
  const insKpi = db.prepare(`INSERT OR REPLACE INTO kpi_targets
    (key,label,base_val,curr_val,str_val,base_lbl,curr_lbl,str_lbl,accent,sort_order,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)`);
  kpiTargets.forEach(k => insKpi.run(...k));

  // ── ENTITY PROFILES (nested rich data stored as JSON) ────────
  const profiles = require('./profiles_seed');
  const insProf = db.prepare(`INSERT OR REPLACE INTO entity_profiles (entity_id,data,updated_at) VALUES (?,?,CURRENT_TIMESTAMP)`);
  Object.entries(profiles).forEach(([id, data]) => insProf.run(id, JSON.stringify(data)));

  console.log('✅ Seed complete.');
};
