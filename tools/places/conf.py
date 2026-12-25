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
    lemans=dict(group=9101, via=[773623628,773623626,226901643,226901631,624045671,34405892,256130501,256130500,1011729892,1011729891,34405909,226901647,226901650,257319131,226901635,226901626,226901639], start=(0.20773, 47.9499), cw=True, real=13626, kind="road"),
    nurburg=dict(rel="nurburg", start=(6.9475, 50.3356), cw=True, real=5148, kind="road"),
    hockenheim=dict(rel="hockenheim", start=(8.5658, 49.3278), cw=True, real=4574, kind="road"),
    austin=dict(rel="austin", start=(-97.6411, 30.1328), cw=False, real=5513, kind="road"),
    montreal=dict(rel="montreal", start=(-73.5224, 45.5005), cw=True, real=4361, kind="road"),
    melbourne=dict(rel="melbourne", start=(144.9690, -37.8497), cw=True, real=5278, kind="road"),
    mugello=dict(rel="mugello", start=(11.3715, 43.9975), cw=True, real=5245, kind="road"),
    portimao=dict(group=9105, via=[363133197,511859285,511859282,363133196,511859283,363133198,39218673,363133199,511858148,363133200,511858147,363133191,511858146,511858151,511858149,511858150,511858549,363133201,511858548,511858547,363133187,511858546,511859284,363133194,511858536,363133190,511858533,511858543,511858539,511859291,511859290,511859289,363133193,511859287,511859288,511859286,363133197], start=(-196, 26, "xz"), cw=True, real=4653, kind="road"),
    brandshatch=dict(rel="brandshatch", via=[25804846,25804824,25804875,820329314,171570164,25804935,171570162,4906929,25804993,25804999,25805047,171570163,25805049,171570165,25805072,171570251,171570252,820329315,25804641,171570166,25805012,25804653,171570161,25804669,171570167,25804846], start=(-140, -403, "xz"), cw=True, real=3916, kind="road"),
    kyalami=dict(group=9106, via=[1359379871,1359379872,1359379873,1359379874,1359379875,1359379876,1359379877,1359379878,1359379879,1359379880,1359379881,1359379882,1359379883,1359379884,1359379885,532871442,1359379864,1359379865,1359379866,1359379867,1359379868,1359379869,1359379870,1359379863,1359379871], start=(28.0686, -25.9976), cw=False, real=4522, kind="road"),
    sebring=dict(rel="sebring", start=(150, 280, "xz"), cw=True, real=6019, kind="road"),
    watkins=dict(rel="watkins", via=[293208062,293208064,293208074,428026652,293208056,50262689,409834185,293208072,293208069,293208073,293208066,293208071,293208068,293208070,293208065,293208075,293208067,20163576,293208063,293208062], start=(-76.9226, 42.3407), cw=True, real=5430, kind="road"),
    elkhart=dict(group=9103, via=[122090289,122090268,122090299,122090258,122090260,122090240,122090275,122090272,122090284,122090298,110527567,122090265,122090279,122090248,122090267,122090239,122090291,122090276,122090286,122090295,122090296,122090243,122090251,122090282,122090297,122090270,122090263,122090289], start=(-87.9897, 43.7979), cw=True, real=6515, kind="road"),
    braselton=dict(group=9104, use=[9292566,1360423184,1360423185], start=(165, -669, "xz"), cw=True, real=4088, kind="road"),
    jeddah=dict(group=9102, via=[1359884758,1359884756,1359884762,1007989410,1359884757,1257884699,1359884761,1359884760,1359884759,1359884758], start=(39.1044, 21.6319), cw=False, real=6174, kind="street"),
    abudhabi=dict(rel="abudhabi", via=[168477013,1469184731,1469184732,188337196,1255169703,1255169704,168477013], start=(54.6015, 24.4699), cw=False, real=5281, kind="road"),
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
    lemans=dict(ride=(0.5, 0.95), name="Le Mans", w=11.5, ws=[(-700, 1900, 13)], m=8, run="gravel", time="dusk", set="forest", h=dict(sig=40, gain=0.8), nodes=460),
    nurburg=dict(ride=(0.5, 0.95), name="Nürburg", w=13, ws=[(-400, 300, 15)], m=12, run="gravel", time="day", set="forest", h=dict(sig=30, gain=0.8)),
    hockenheim=dict(flat=[(-330, 330, 0.05)], name="Hockenheim", w=13, ws=[(-300, 250, 15)], m=12, run="gravel", time="day", set="forest", h=dict(sig=34, scale=1.4, gain=1)),
    austin=dict(ride=(0.5, 0.95), name="Austin", w=14, ws=[(-400, 260, 16)], m=13, run="tarmac", time="day", set="plain", h=dict(sig=28, gain=1)),
    montreal=dict(name="Montréal", w=11.5, ws=[(-300, 250, 14)], m=4.5, run="grass", time="day", set="plain", h=dict(sig=40)),
    melbourne=dict(name="Melbourne", w=12, ws=[(-300, 250, 14)], m=6, run="gravel", time="day", set="plain", h=dict(sig=120, gain=0.2, steep=0.06), pal=1),
    mugello=dict(ride=(0.5, 0.95), name="Mugello", w=14, m=12, run="gravel", time="dusk", set="forest", h=dict(sig=55, gain=0.5, steep=0.15)),
    portimao=dict(flat=[(-330, 330, 0.05)], ride=(0.5, 0.95), name="Portimão", w=14, ws=[(-450, 300, 16)], m=12, run="gravel", time="dusk", set="plain", h=dict(sig=22, gain=0.9)),
    brandshatch=dict(flat=[(-330, 330, 0.05)], ride=(0.5, 1.0), name="Brands Hatch", w=11, ws=[(-250, 150, 12.5)], m=7, run="gravel", time="day", set="forest", h=dict(sig=22, gain=0.9)),
    kyalami=dict(flat=[(-330, 330, 0.05)], ride=(0.5, 0.95), name="Kyalami", w=12.5, m=10, run="gravel", time="dusk", set="plain", h=dict(sig=26, gain=0.8)),
    sebring=dict(name="Sebring", w=13, ws=[(-300, 300, 15)], m=9, run="grass", time="dusk", set="plain", h=dict(sig=60), pal=1),
    watkins=dict(ride=(0.5, 0.95), name="Watkins Glen", w=11.5, m=5.5, run="grass", time="day", set="forest", h=dict(sig=28, gain=0.8)),
    elkhart=dict(flat=[(-330, 330, 0.05)], ride=(0.5, 0.95), name="Elkhart Lake", w=11, ws=[(-400, 250, 12.5)], m=7.5, run="grass", time="day", set="forest", h=dict(sig=28, gain=0.8)),
    braselton=dict(flat=[(-330, 330, 0.05)], ride=(0.5, 0.95), name="Braselton", w=11.5, m=8, run="gravel", time="dusk", set="forest", h=dict(sig=24, gain=0.8)),
    jeddah=dict(name="Jeddah", w=13, ws=[(-400, 250, 15)], m=1.7, run="tarmac", time="night", set="city", pal=1, h=dict(sig=80)),
    abudhabi=dict(name="Abu Dhabi", w=13, ws=[(-300, 200, 15)], m=9, run="tarmac", time="dusk", set="city", pal=1, h=dict(sig=60)),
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
