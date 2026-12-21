type RecordSpec = [artist: string, album: string, year: number, background: string, tracks: string, composer?: string];

interface GenreSample {
  tag: string;
  title: string;
  subtitle: string;
  records: RecordSpec[];
}

export const genreSamples = {
  rock: {
    tag: 'Rock', title: '铁杆歌迷', subtitle: '同一支乐队的三张专辑都有歌上榜',
    records: [
      ['路边野餐', '返场', 2016, '#211e1d', '大雨|推开门|最后一班车|野火|岔路口|旱季|摩托车|上星期六|房东|返场'],
      ['路边野餐', '城南公路', 2022, '#ff4b24', '走道|离城|老杨|老电影院|夏天的尽头|背光|城南公路|十二站|三楼|落灰'],
      ['路边野餐', '噪声', 2025, '#f4cc4d', '距离|凌晨三点|噪声|快递|回头路|路灯|沙堆|北门|熄火|合租'],
      ['The Offcuts', 'Loose Ends', 2007, '#5664fb', 'Frank|Rescue|Kerosene|Birthday|Chains|Riverside|Red Brick|Vans|Bones|Last Orders'],
      ['Lower Level', 'Billboard', 2024, '#e3e1d8', 'Wiring|Bright Lights|Zigzag|Windows Down|Nobody|Sundays|Cutout|Break Even|Slower|Front Row'],
    ],
  },
  jazz: {
    tag: 'Jazz', title: '爵士迷', subtitle: '同一首曲子，两组乐手的版本',
    records: [
      ['Ida Reed Trio', 'Table for Two', 1966, '#20389f', 'After Five|Small Hours|Piano Bar|Leaving Soon|Joe|Sundown|Oakland|After the Rain|One More|At Dawn', 'Ida Reed'],
      ['Len Webb', 'Late Set', 1999, '#f6ce47', 'After Five|Song for C|Miles Away|Easy Now|Fourth Street|Waltz in Blue|Closing|Old Room|Turnpike|Trains', 'Ida Reed'],
      ['Hal Drew', 'Once', 1958, '#f2e4c3', 'Taxi|Brass|Chapel|Pocket Watch|Soul Food|A.M.|Solar|Run Along|Harbor|Close to Home'],
      ['Lena Gold', 'Corner Booth', 1985, '#ae341e', 'Tomato Red|Sign|For Jack|Dusk|Beat Four|Time Away|Your Town|Seven|On My Way|Trolley'],
      ['Ben Oswin', 'Prospect Park', 2026, '#17353a', 'April Again|57th Street|Kites|Orange Tree|Monday|Downbeat|Picnic|Serenade|July|Backyard'],
    ],
  },
  hiphop: {
    tag: 'Hip-Hop/Rap', title: '说唱迷', subtitle: '前十名里有几首来自同一位说唱歌手',
    records: [
      ['Kid Archer', 'Day One', 2025, '#f1ed30', 'No Signal|Southbound|On Foot|Low Key|Double Shift|Face Value|Pagers|New Lease|Twelve|Front Steps'],
      ['Kit Vale', 'Off the Books', 2026, '#4139bc', 'Real Ones|Corner Store|Rearview|Payday|Three Deep|Sixth Man|Too Late|Layover|Blue Car|Reverse'],
      ['Smoke 86', 'Home Court', 2024, '#132a1f', 'Walk It|Loose Change|On Me|Halftime|West End|Side B|East Bank|Ash|Jersey|Hold Up'],
      ['The Fold', 'South Station', 2017, '#d95f23', 'Rerun|Right Lane|Rhymes|Woodwork|Stop Here|Twenty|Chestnut|Minute Back|Options|Draw'],
      ['Jay Cadet', 'Common Law', 2021, '#e0dfdc', 'White Tees|My City|First Time|Interlude|Pavement|Jukebox|Calling Home|Savings|Fold|Rent'],
    ],
  },
  electronic: {
    tag: 'Techno', title: '电音迷', subtitle: '一首六分钟以上的 Techno 进了前十',
    records: [
      ['Loop Sector', 'Phase Shift', 2024, '#181b25', 'Index|Operator|Contact|Flash|Carrier|Base|Static|Gate|Sync|Relay'],
      ['Vera Strand', 'Plateau', 2025, '#baff00', 'Plateau|Glacier|Fault|Bridge|Pressure|Rail|Waterline|Switch|Route|Night'],
      ['K2 Main', 'Memory', 2026, '#ef88da', 'Cycle|Battery|Line Test|Pixel|Crush|Track Five|Pickup|Terminal|Pause|Push'],
      ['Lydon', 'East', 2016, '#1643e6', 'Way Out|Curve|Pressure Drop|Salt|Beatdown|Distance|Density|Soft Cut|Depth|Edge'],
      ['Room 9', 'Off Air', 2018, '#8c9eaa', 'Roller|Matrix|Blast|Digital|Opening|Strobe|Wires|Unit|Island|Half Tone'],
    ],
  },
  kpop: {
    tag: 'K-Pop', title: '专辑党', subtitle: '榜单以这两年发行的韩国流行乐为主',
    records: [
      ['YUNA CLUB', 'Sugar High', 2026, '#e2e557', 'Zip!|Lemon Soda|Apple Pie|Shoot|New Crush|S.O.S.|Fast Forward|My Team|Clover|Paper Hearts'],
      ['E:LIT', 'Good Luck', 2025, '#8a64e0', 'One More Time|88|Cherry|My Bad|Candy Store|Touch Down|Sugar Kiss|Level Up|It’s You|Outro'],
      ['HEARTSET', 'Mania', 2025, '#ff77bd', 'After School|Away|Favorite|Roses|Moon Shot|Run|Goodbye|Hush|Sleepover|Cruise'],
      ['FIVE/L', '5AM', 2026, '#1796cf', 'Heartbeat|Good Night|Dance With Me|Ring Ring|Dare|So Cool|Pillow Talk|Holidays|Hologram|No More'],
      ['Monday Pop', 'Sparkler', 2022, '#fb4335', 'Lucky 7|Now or Never|Skates|Bon Bon|Confetti|No Way|Take Care|Fifteen|Step Up|Magic Trick'],
    ],
  },
  rnb: {
    tag: 'R&B/Soul', title: '偏爱现场版', subtitle: '前两张是演唱会录音',
    records: [
      ['Lea March', 'Songs at Home', 2023, '#6c2344', 'Rooftop (Live)|Velvet (Live)|Quiet (Live)|Your Side (Live)|Gold (Live)|Baby Blue (Live)|Never Say (Live)|Telephone (Live)|Two A.M. (Live)|Still Here (Live)'],
      ['Ben Tide', 'Live in June', 2025, '#581638', 'Wish Well (Live)|Secrets (Live)|One Week (Live)|Candles (Live)|June (Live)|Waiting (Live)|All Hours (Live)|Even Now (Live)|Private (Live)|A Little More (Live)'],
      ['Isla Brooks', 'Heart First', 2015, '#e5d6ad', 'Halfway|The Deal|Over|Summer Rain|Something|Oceans|Falling|I Know|Distant|Trust'],
      ['Rose Anna', 'West Side', 2020, '#12212e', 'Time Out|Sweet|Need|Love Letter|Flowers|Reset|New City|Warm|This Love|Stay'],
      ['Malik Ford', 'For You', 2010, '#8b759f', 'Take Me|Undercover|Once|Step|Wrong Turn|Seat|Lucky Day|First Light|Again|Footsteps'],
    ],
  },
  soundtrack: {
    tag: 'Soundtrack', title: '原声带迷', subtitle: '同一部电影的多首配乐上榜',
    records: [
      ['白桥', '回南天', 2006, '#b2cfda', '天台|落雨|候车室|出发|回南天|游泳池|暗房|一封信|开往深圳|片尾曲', '白桥'],
      ['林向北', '十月的海', 2025, '#19344a', '序幕|岛上|阿杰|看海|沿岸公路|信号塔|十月|水下|重逢|彩蛋', '林向北'],
      ['左秋', '失物招领', 2016, '#eee7dc', '站台|柯先生|弄堂|跟踪|橘子汽水|照片|对话|回家路上|倒计时|石板桥', '左秋'],
      ['Lisa Lake', 'New Moon', 2014, '#444231', 'Main Titles|At the Door|By the River|Stairs|Turning|Wait for Me|Fall|Snow|Alone|Credits', 'Lisa Lake'],
      ['K. Pierce', 'One Day in May', 2021, '#e9875b', 'Daybreak|Window|Passing|Morning|Kites|Dan|Pool|Late|A Call|End Titles', 'K. Pierce'],
    ],
  },
  cantopop: {
    tag: 'Cantopop', title: '怀旧派', subtitle: '从八十年代到千禧年的粤语歌',
    records: [
      ['許嘉文', '末班電車', 1981, '#dc8459', '末班電車|我們倆|想念|半杯茶|老友記|心上人|窗邊|一刻|夏夜|海旁'],
      ['季晴', '夜車', 1989, '#33204d', '早晨|紅雨|星光|在路上|那晚|晚安|對白|怕黑|半島|再會'],
      ['羅宇寧', '大雨之後', 1996, '#84ae95', '戲院|你的信|遠方|客人|看風景|小店|演出|不再等|北角|茶餐廳'],
      ['月臺樂隊', '過海', 2003, '#f1e1c7', '過海|鐘樓|散場|一盞燈|房租|慢步|白日|列車|上環|手錶'],
      ['葉以琳', '花墟', 2008, '#db4c56', '花墟|九龍|急轉彎|剪影|昨夜|第五封信|半途|等候|謝幕|長假'],
    ],
  },
} satisfies Record<string, GenreSample>;

export type GenreSampleId = keyof typeof genreSamples;
