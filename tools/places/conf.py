"""Everything that is particular to one circuit.

C: what the lap is made of. rel/group: where the pieces come from. skip: pieces that are not part of the lap. via: pieces the lap runs over, in order.
cw: direction on the map (True = clockwise). start: node id, (lon, lat), or (x, z) metres with "xz". real: official length in metres.

K: how each circuit drives and looks. Distances are metres from the start line along the line on the map.
w: road width, ws: [(from, to, width)]. m: room to the barrier, ms: [(from, to, room)]. o: [(from, to, side)] speedway wall on that side (1 right).
bank: [(from, to, degrees)] in the direction of the bend. ob: (degrees, bend from, bend to, straights) for speedway parts. h: heights.
ride: (crest, dip) in g that a car at racing speed may feel, rides: [(from, to, crest, dip)] where the real road is wilder.
flat: [(from, to, slope)] where it may not be steeper, so that a pit lane fits.

P: what to know about each place beyond the map. h: usual height of a building and how much it varies. sea: level of the sea, metres above the zero of the survey.
coast=0: no sea in sight. tunnel: metres from the start line. stand: tallest grandstand where the map does not say."""
C = dict(
    # --- race tracks
    francorchamps=dict(rel="spa", cw=True, start=258602622, real=7004, kind="road"),
    monza=dict(rel="monza", cw=True, start=1828499259, real=5793, kind="road"),
    suzuka=dict(rel="suzuka", cw=True, start=(136.5405, 34.8430), real=5807, kind="road"),
    silverstone=dict(rel="silverstone", cw=True, start=(-1.02225, 52.06925), real=5891, kind="road"),
    zandvoort=dict(rel="zandvoort", cw=True, start=12148116709, real=4259, kind="road"),
    saopaulo=dict(rel="interlagos", cw=False, start=13826424125, real=4309, kind="road"),
    bathurst=dict(rel="bathurst", cw=False, start=(149.5585, -33.4393), real=6213, kind="road"),
    monterey=dict(group=89865280, skip=[109859349], pit=[109859349], cw=False, start=(-121.7567, 36.5863), real=3602, kind="road"),
    spielberg=dict(rel="spielberg", skip=[289111668, 823820476, 1077423714], pit=[289111668], cw=True, start=13826152421, real=4318, kind="road"),
    imola=dict(rel="imola", skip=[176764793, 1025616646, 1025616647], cw=False, start=5106325593, real=4909, kind="road"),
    # --- streets
    monaco=dict(rel="monaco", skip=[850261588, 1388331347, 1551240830], pit=[850261588], cw=True, start=4937755860, real=3337, kind="street"),
    macau=dict(rel="macau", skip=[708541835, 1475293961, 1584495770, 1475293959, 1475293960], reach=8, ends=True, via=[173844911, 206824212, 640086522, 488112039, 642263265, 1231146590, 208241286, 820210981, 139156754, 178446356, 703982337, 178446357], start=(113.5583, 22.1987), cw=True, real=6120, kind="street"),
    baku=dict(rel="baku", cw=False, start=13826310746, real=6003, kind="street"),
    singapore=dict(rel="singapore", cw=False, start=4281759834, real=4940, kind="street"),
    lasvegas=dict(rel="vegas", cw=False, start=13016217986, real=6201, kind="street"),
    longbeach=dict(rel="longbeach", cw=True, start=(-118.1912, 33.7624), real=3167, kind="street"),
    nuremberg=dict(rel="norisring", cw=False, start=12037503466, real=2300, kind="street"),
    pau=dict(rel="pau", cw=True, start=(-0.3657, 43.2917), real=2760, kind="street"),
    # --- speedways with an infield
    daytona=dict(rel="daytona", start=(-81.0727394, 29.1877713), skip=[352067003, 198465570], pit=[352067003], cw=False, real=5730, kind="road"),
    speedway=dict(rel="indy", start=(-86.23885, 39.79316), cw=True, real=3925, kind="road"),
    concord=dict(group=4045926923, start=("px", 74, 630), pit=[116034339, 401660631, 1052107105], px=[(47,727),(22,905),(205,1017),(412,850),(478,735),(704,795),(640,1030),(420,1058),(385,1110),(440,1185),(540,1137),(590,1190),(500,1273),(403,1297),(245,1330),(140,1265,116107359),(110,1130,116107359),(85,1047,116107359),(57,1100,116107359),(75,1297,116107359),(355,1480),(700,1190),(781,823),(800,755),(760,690),(775,640),(850,557),(890,330),(585,20),(293,197),(226,295),(101,535)], cw=False, real=3670, kind="road"),
    klettwitz=dict(group=3629768916, pit=[766116000], start=("px", 870, 605), px=[(700,930,115077605),(980,1045,115077605),(1060,1012),(1158,985),(1130,945),(810,908),(770,860),(820,803),(1130,850),(1070,745),(1080,665),(1105,650),(1140,680),(1160,665),(1060,555),(665,665),(652,735),(620,780),(680,840),(650,875)], cw=False, real=4534, kind="road"),
    loudon=dict(rel="newhampshire", start=(-71.4616, 43.36328), cw=False, real=2574, kind="road"),
    monza10=dict(group=2049526369, start=1828499259, skip=[38168747, 34404709, 193475050, 1443867790, 231262585, 1443867791], pit=[38168747], px=[(50,900),(90,490),(104,290),(313,118),(540,102),(563,73),(735,22),(790,65),(805,200),(795,227),(612,327),(545,380),(290,605),(283,640),(240,728),(176,1300),(125,1350),(45,1270),(60,800),(70,718),(83,655),(135,480),(270,402),(440,470),(487,640),(413,1267),(395,1350),(180,1478),(40,1370),(20,1245),(25,1203),(33,1120),(36,1055)], cw=True, real=10000, kind="road"),
    nordschleife=dict(group=10183181487, start=(6.951275, 50.337751), via=[799394496,799394497,41395684,799394498,799394499,799394500,799394501,799394502,799394503,799394504,799394506,799394507,683006908,245166664,799394508,799394509,683061804,799394510,799394511,799394512,799394513,414785755,414785756,799394515,799394514,799394516,799394517,799394518,799394519,799394520,799394521,799394522,799394523,799394524,41395652,683303211,683303210,683303209,683303208,41792406,1571450724,799394494,799394495], cw=True, real=20832, kind="road"),
    # --- speedways
    daytonaoval=dict(rel="daytonaoval", skip=[352067003], pit=[352067003], cw=False, start=(-81.0727394, 29.1877713), real=4023, kind="oval"),
    speedwayoval=dict(rel="indyoval", start=(-86.23885, 39.79316), cw=False, real=4023, kind="oval"),
)
K = dict(
    francorchamps=dict(ride=(0.5, 0.95), rides=[(820, 1330, 0.95, 1.9)], name="Francorchamps", w=12.5, ws=[(-250, 200, 15), (6650, 7004, 15)], m=11, run="gravel", time="dawn", set="forest", h=dict(sig=26, fix=[[(-440, None), (-60, 418.5), (225, 424), (330, 421), (520, None)]], known=[[(840, None), (925, 22.6), (985, 24.0), (1090, 42.0), (1180, 60.4), (1250, 72.0), (1330, 75.6), (1600, None)]], steep=0.225)),
    monza=dict(name="Monza", w=11.5, ws=[(-500, 500, 14)], m=11, run="gravel", time="day", set="forest", h=dict(sig=36, gain=0.55)),
    suzuka=dict(name="Suzuka", w=11.5, ws=[(-400, 300, 13.5)], m=9, run="gravel", time="day", set="forest", h=dict(sig=30), over=1),
    silverstone=dict(name="Silverstone", w=14.5, m=15, run="tarmac", time="day", set="plain", h=dict(sig=32, scale=1.6, gain=1)),
    zandvoort=dict(ride=(0.57, 0.99), name="Zandvoort", w=10.5, ws=[(-350, 250, 13)], m=7, run="gravel", time="day", set="coast", h=dict(sig=26, scale=2, gain=1.2), bank=[(720, 880, 17), (3560, 3860, 17)]),
    saopaulo=dict(ride=(0.5, 0.95), name="São Paulo", w=12.5, ws=[(-300, 250, 14.5)], m=8, run="grass", time="dusk", set="plain", h=dict(sig=36), pal=1),
    bathurst=dict(ride=(0.57, 0.99), name="Bathurst", w=10.5, ws=[(-250, 200, 13)], m=6.5, ms=[(1500, 4060, 1.3)], run="grass", time="dawn", set="forest", h=dict(sig=30)),
    monterey=dict(ride=(0.5, 0.95), flat=[(-330, 330, 0.054)], name="Monterey", w=12, ws=[(-250, 200, 14)], m=9, run="gravel", time="day", set="desert", h=dict(sig=22, gain=0.9, steep=0.24)),
    spielberg=dict(ride=(0.5, 1.1), name="Spielberg", w=12.5, m=11, run="gravel", time="day", set="forest", h=dict(sig=26, gain=0.8)),
    imola=dict(ride=(0.5, 0.95), name="Imola", w=12, ws=[(-300, 300, 14)], m=8, run="gravel", time="dusk", set="plain", h=dict(sig=30)),
    monaco=dict(ride=(0.66, 0.99), name="Monaco", w=9.6, ws=[(-300, 200, 11), (1000, 1330, 9.2)], m=0.7, run="tarmac", time="day", set="city", pal=1, h=dict(anchors=[(0, 5), (190, 8), (300, 12), (460, 27), (620, 40), (720, 43.5), (830, 44), (960, 38), (1080, 32), (1180, 26), (1290, 20), (1390, 13), (1470, 9.5), (1600, 8.5), (1800, 7), (1950, 4.5), (2080, 3), (2300, 2.6), (2700, 2.4), (2950, 2.6), (3080, 3.6)])),
    macau=dict(ride=(0.57, 0.95), name="Macau", w=9.2, ws=[(-400, 1560, 12.5), (3950, 4400, 8.4), (5100, 6121, 12)], m=0.7, run="tarmac", time="dusk", set="city", h=dict(low=1, sig=70, anchors=[(0, 4), (500, 4), (1100, 4), (1600, 4.5)], tail=[(4950, 5), (5300, 4), (5700, 4)])),
    baku=dict(name="Baku", w=10.8, ws=[(-1500, 200, 13), (2880, 3300, 8.4)], m=0.9, run="tarmac", time="dusk", set="city", h=dict(low=1, sig=70, scale=1)),
    singapore=dict(name="Singapore", w=11.5, m=1, run="tarmac", time="night", set="city", pal=1, h=dict(low=1, sig=130, scale=0.14)),
    lasvegas=dict(name="Las Vegas", s0=-175, w=13, m=1.2, run="tarmac", time="night", set="city", h=dict(sig=60)),
    longbeach=dict(name="Long Beach", w=11.5, m=0.9, run="tarmac", time="day", set="city", pal=1, h=dict(anchors=[(0, 2.6), (380, 2.6), (900, 3), (1300, 3), (1620, 5.4), (2200, 5), (2520, 2.8)])),
    nuremberg=dict(name="Nuremberg", w=11, ws=[(-420, 120, 14)], m=1.1, run="tarmac", time="day", set="plain", h=dict(sig=70, scale=0.6)),
    pau=dict(ride=(0.57, 0.95), name="Pau", w=8.8, ws=[(-350, 200, 10.5)], m=0.8, run="tarmac", time="day", set="city", h=dict(low=1, sig=40, scale=1)),
    daytona=dict(name="Daytona Beach", w=11.5, m=9, run="grass", time="night", set="coast", pal=1, o=[(-1560, 225, 1), (2440, 3770, 1)], ow=15, ob=(31, 0.0016, 0.0031, 3), tri=18, h=dict(sig=36)),
    speedway=dict(name="Speedway", w=13, m=11, run="grass", time="day", set="plain", o=[(-260, 600, -1), (2620, 3010, -1)], ow=16, ob=(9.2, 0.0016, 0.0034, 0.6), h=dict(sig=40, clip=1)),
    concord=dict(name="Concord", w=11, m=8, run="grass", time="night", set="forest", o=[(-40, 170, 1), (1960, 2740, 1), (2980, 3750, 1)], ow=15, ob=(24, 0.0022, 0.0045, 4), h=dict(sig=30)),
    klettwitz=dict(name="Klettwitz", w=12, m=10, run="grass", time="dusk", set="plain", o=[(-557, 310, 1), (960, 1500, 1)], ow=17, ob=(5.7, 0.0012, 0.003, 1.5), h=dict(sig=50, scale=0.4)),
    loudon=dict(ride=(0.5, 0.95), name="Loudon", w=11, m=7, run="grass", time="day", set="forest", o=[(-274, 780, 1)], ow=15, ob=(7, 0.0022, 0.006, 2), h=dict(sig=26, clip=1)),
    monza10=dict(ride=(0.5, 0.95), name="Monza 1955", share="monza", w=10.5, m=9, run="gravel", time="day", set="forest", o=[(6150, 9400, -1)], lift=1, ow=12, ob=(30, 0.0010, 0.0026, 2), h=dict(sig=45, scale=0.8), over=1, pit="left", shift=[(5150, 5345, 6060, 6260, 8.6), (9350, 9560, 10420, 10610, -8.0)]),
    nordschleife=dict(ride=(0.66, 1.32), name="Nordschleife", s0=-2230, w=9.2, ws=[(-700, 1400, 11)], m=3.4, run="grass", time="dawn", set="forest", h=dict(sig=30), nodes=700),
    daytonaoval=dict(name="Daytona Beach Oval", share="daytona", w=15, m=9, run="grass", time="night", set="coast", ob=(31, 0.0016, 0.0031, 3), tri=18, h=dict(sig=36)),
    speedwayoval=dict(name="Speedway Oval", share="speedway", w=15.5, m=9, run="grass", time="day", set="plain", ob=(9.2, 0.0016, 0.0034, 0.6), h=dict(sig=40, clip=1)),
)
P = dict(
    monaco=dict(h=(21, 9), tunnel=[(1521, 1883)]),
    macau=dict(h=(26, 16)), baku=dict(h=(17, 8), sea=-28.5), singapore=dict(h=(20, 14), sea=7.2, allsea=1), lasvegas=dict(h=(9, 4), coast=0, base=2, sandy=1), longbeach=dict(h=(11, 6)), pau=dict(h=(11, 4), coast=0), nuremberg=dict(h=(8, 3), coast=0, bare=1),
    francorchamps=dict(h=(7, 2), coast=0), monza=dict(h=(9, 3), coast=0), suzuka=dict(h=(6.5, 1.5)), silverstone=dict(h=(6.5, 1.5), coast=0), zandvoort=dict(h=(8, 2)), saopaulo=dict(h=(6, 2), coast=0), bathurst=dict(h=(5, 1), coast=0), monterey=dict(h=(5, 1), coast=0, base=4, sandy=1), spielberg=dict(h=(7, 2), coast=0), imola=dict(h=(9, 3), coast=0),
    daytona=dict(h=(7, 2), stand=34), speedway=dict(h=(6, 1.5), coast=0, stand=26), concord=dict(h=(6, 1.5), coast=0, stand=30), klettwitz=dict(h=(8, 2), coast=0), loudon=dict(h=(6, 1.5), coast=0, stand=26), nordschleife=dict(h=(7, 2), coast=0, eyes=70, pad=620),
)
