import type { Pools } from '../kit/invoice.js';

type Good = [code: string, description: string, unit: string, price: number];

/** One article in several sizes, as a distributor's catalog has it. */
const sizes = (code: string, text: string, unit: string, list: [size: string, suffix: string, price: number][]): Good[] =>
  list.map(([size, suffix, price]) => [`${code}${suffix}`, text.replace('%', size), unit, price]);

const electrical: Good[] = [
  ...sizes('EMT', 'EMT Conduit % x 10 ft', 'EA', [['1/2 in', '050', 7.84], ['3/4 in', '075', 13.2], ['1 in', '100', 22.65], ['1-1/4 in', '125', 35.1], ['2 in', '200', 54.3]]),
  ...sizes('CSS-', 'Set Screw Connector, Steel, %', 'EA', [['1/2 in', '50', 0.68], ['3/4 in', '75', 1.04], ['1 in', '10', 1.86], ['2 in', '20', 6.45]]),
  ...sizes('CPS-', 'Compression Coupling, Steel, %', 'EA', [['1/2 in', '50', 1.12], ['3/4 in', '75', 1.6], ['1 in', '10', 2.74]]),
  ...sizes('THN12', 'Wire 12 AWG THHN Stranded, %, 500 ft Reel', 'RL', [['Black', 'BK', 118.4], ['White', 'WH', 118.4], ['Green', 'GN', 118.4], ['Red', 'RD', 119.1]]),
  ...sizes('THN10', 'Wire 10 AWG THHN Stranded, %, 500 ft Reel', 'RL', [['Black', 'BK', 186.5], ['White', 'WH', 186.5], ['Green', 'GN', 186.5]]),
  ...sizes('BR1', 'Circuit Breaker, Single Pole, %, Plug-On', 'EA', [['15A', '15', 9.85], ['20A', '20', 9.85], ['30A', '30', 11.4]]),
  ...sizes('BR2', 'Circuit Breaker, Two Pole, %, Plug-On', 'EA', [['30A', '30', 21.9], ['50A', '50', 23.75], ['100A', '00', 78.2]]),
  ...sizes('DR-', 'Duplex Receptacle 20A 125V, Commercial Grade, %', 'EA', [['Ivory', '20I', 3.42], ['White', '20W', 3.42], ['Gray', '20G', 3.58]]),
  ...sizes('GF-', 'GFCI Receptacle 20A, Tamper Resistant, %', 'EA', [['White', '20W', 21.35], ['Gray', '20G', 21.9]]),
  ...sizes('SWP', 'Wall Plate, Stainless, %', 'EA', [['1 Gang Duplex', '1D', 1.38], ['2 Gang Duplex', '2D', 2.66], ['1 Gang Toggle', '1T', 1.38]]),
  ...sizes('WN-', 'Wire Connector, Twist-On, %, Box of 100', 'BX', [['Yellow', 'YL', 11.2], ['Red', 'RD', 14.65], ['Tan', 'TN', 13.1]]),
  ...sizes('LED24', 'LED Flat Panel 2x4, 40W, %', 'EA', [['4000K', '40', 64.9], ['5000K', '50', 64.9]]),
  ...sizes('LFN-R', 'Time Delay Fuse, Class RK5, 250V, %', 'EA', [['30A', '30', 7.15], ['60A', '60', 12.4], ['100A', '100', 27.8]]),
  ...sizes('STR', 'One-Hole Strap, Zinc, %, Box of 100', 'BX', [['1/2 in', '50', 18.6], ['3/4 in', '75', 22.4], ['1 in', '10', 31.9]]),
  ...sizes('BX4', 'Square Box 4 in, 2-1/8 Deep, % Knockouts', 'EA', [['1/2 in', '-12', 2.94], ['3/4 in', '-34', 3.18], ['Combination', '-CB', 3.36]]),
  ...sizes('LT', 'Liquidtight Flexible Conduit %, 100 ft Coil', 'CL', [['1/2 in', '050', 142.0], ['3/4 in', '075', 196.5], ['1 in', '100', 288.0]]),
  ...sizes('RGC', 'Rigid Galvanized Conduit % x 10 ft, Threaded', 'EA', [['3/4 in', '075', 34.6], ['1 in', '100', 49.85], ['1-1/2 in', '150', 78.4], ['2 in', '200', 101.2]]),
  ...sizes('PVC40-', 'PVC Conduit Schedule 40, % x 10 ft', 'EA', [['1/2 in', '050', 4.12], ['1 in', '100', 8.05], ['2 in', '200', 16.9], ['3 in', '300', 33.75]]),
  ...sizes('LBC', 'LB Conduit Body with Cover and Gasket, %', 'EA', [['1/2 in', '050', 8.95], ['3/4 in', '075', 10.7], ['1 in', '100', 15.35]]),
  ...sizes('XH6', 'Wire 6 AWG XHHW-2 Stranded, %, per Foot', 'FT', [['Black', 'BK', 0.94], ['White', 'WH', 0.94], ['Green', 'GN', 0.96]]),
  ...sizes('SWD1', 'Toggle Switch 20A 120/277V, Single Pole, %', 'EA', [['Ivory', 'I', 4.28], ['White', 'W', 4.28], ['Gray', 'G', 4.4]]),
  ...sizes('UST', 'Strut Channel 1-5/8 in, 12 Ga, %', 'EA', [['Slotted, 10 ft', '-SL10', 31.15], ['Solid, 10 ft', '-SD10', 30.4], ['Slotted, 20 ft', '-SL20', 62.1]]),
  ...sizes('CT', 'Cable Tie, UV Black, %, Bag of 100', 'BG', [['8 in', '08B', 6.2], ['11 in', '11B', 9.45], ['14 in', '14B', 13.8]]),
  ...sizes('LUG', 'Mechanical Lug, Aluminum, %', 'EA', [['#14-2 AWG', '02', 2.05], ['#6-250 kcmil', '250', 5.9], ['#4-500 kcmil', '500', 14.2]]),
  ...sizes('BH', 'LED High Bay, Round, %, 5000K, Hook Mount', 'EA', [['100W', '100', 128], ['150W', '150', 154.5], ['200W', '200', 189]]),
  ...sizes('CVR', 'Square Cover 4 in, %', 'EA', [['Blank', '-BL', 0.84], ['Duplex', '-DP', 1.92], ['GFCI', '-GF', 2.08]]),
  ['EX-2LED', 'Exit Sign Combo, Red LED, Two Head, Battery Backup', 'EA', 58.75],
  ['PC-120', 'Photocell Button Type, 120V', 'EA', 12.95],
  ['MC122250', 'MC Cable 12/2 with Ground, 250 ft Coil', 'CL', 231.6],
  ['MC123250', 'MC Cable 12/3 with Ground, 250 ft Coil', 'CL', 318.25],
  ['TAPE33', 'Vinyl Electrical Tape, 3/4 in x 66 ft, Black', 'RL', 5.45],
  ['GRD58-8', 'Ground Rod, Copper Bonded, 5/8 in x 8 ft', 'EA', 19.8],
  ['CLP-ACN', 'Acorn Clamp for 5/8 in Ground Rod', 'EA', 2.35],
  ['DS60NF', 'Disconnect Switch 60A, Non-Fused, NEMA 3R', 'EA', 22.3],
  ['PNL42200', 'Load Center, 200A Main Breaker, 42 Space, Indoor', 'EA', 412.0],
  ['OCC-CM', 'Occupancy Sensor, Ceiling Mount, 360 Degree', 'EA', 71.15],
];

const food: Good[] = [
  ['10142', 'CHICKEN BREAST BNLS SKLS 6 OZ', '4/10 LB', 92.4], ['10177', 'CHICKEN WINGS JUMBO SPLIT', '40 LB', 88.15], ['10310', 'GROUND BEEF 80/20 FINE', '8/5 LB', 142.8],
  ['10355', 'BEEF PATTY 3/1 FROZEN', '30 LB', 118.6], ['10402', 'PORK SHOULDER BONE IN', '60 LB', 104.5], ['10466', 'BACON SLICED 14/18 LAYOUT', '15 LB', 61.9],
  ['10511', 'TURKEY BREAST OVEN ROASTED', '2/9 LB', 79.35], ['10620', 'HAM BUFFET SMOKED WATER ADDED', '2/11 LB', 58.4], ['11018', 'COD LOIN 6 OZ IQF', '10 LB', 83.2],
  ['11044', 'SHRIMP 26/30 PEELED DEVEINED', '5/2 LB', 96.75], ['20105', 'MILK WHOLE GALLON', '4/1 GAL', 18.9], ['20112', 'HALF AND HALF QUART', '12/1 QT', 27.6],
  ['20160', 'BUTTER SOLID UNSALTED', '36/1 LB', 131.25], ['20188', 'EGGS LARGE GRADE A LOOSE', '15 DZ', 49.8], ['20231', 'CHEDDAR MILD SHREDDED', '4/5 LB', 62.1],
  ['20240', 'MOZZARELLA LOW MOISTURE SHREDDED', '6/5 LB', 84.95], ['20277', 'CREAM CHEESE LOAF', '10/3 LB', 78.4], ['30120', 'LETTUCE ROMAINE HEARTS', '48 CT', 34.5],
  ['30133', 'TOMATO ROMA', '25 LB', 23.8], ['30141', 'ONION YELLOW JUMBO', '50 LB', 19.95], ['30158', 'POTATO RUSSET 70 CT', '50 LB', 24.6],
  ['30164', 'PEPPER GREEN BELL CHOICE', '25 LB', 29.3], ['30190', 'LEMONS FANCY 140 CT', '38 LB', 41.75], ['30204', 'SPRING MIX CLAMSHELL', '3 LB', 9.85],
  ['40107', 'FRENCH FRY 3/8 STRAIGHT CUT', '6/5 LB', 36.2], ['40119', 'ONION RING BEER BATTERED', '8/2.5 LB', 44.9], ['40155', 'PEAS GREEN IQF', '20 LB', 21.4],
  ['40182', 'PUFF PASTRY SHEET 10X15', '20 CT', 38.65], ['50101', 'FLOUR ALL PURPOSE BLEACHED', '50 LB', 18.75], ['50114', 'SUGAR GRANULATED', '50 LB', 33.9],
  ['50126', 'RICE PARBOILED LONG GRAIN', '50 LB', 27.45], ['50139', 'OIL CANOLA FRY CLEAR', '35 LB', 31.2], ['50151', 'TOMATO SAUCE FANCY', '6/10 CAN', 28.35],
  ['50163', 'KETCHUP POUCH PACK', '6/114 OZ', 30.1], ['50170', 'MAYONNAISE EXTRA HEAVY', '4/1 GAL', 42.5], ['50188', 'PASTA PENNE RIGATE', '2/10 LB', 17.8],
  ['50203', 'SALT KOSHER COARSE', '12/3 LB', 26.95], ['50217', 'PEPPER BLACK GROUND', '5 LB', 47.2], ['60110', 'COFFEE HOUSE BLEND FRACTION PACK', '42/2.5 OZ', 54.6],
  ['60128', 'TEA ICED UNSWEETENED BREW', '32/3 OZ', 29.9], ['70102', 'CONTAINER FOAM HINGED 9X9', '200 CT', 22.15], ['70115', 'CUP PAPER HOT 12 OZ', '1000 CT', 58.3],
  ['70122', 'NAPKIN DINNER 2 PLY WHITE', '3000 CT', 39.4], ['70140', 'GLOVE VINYL POWDER FREE LARGE', '10/100 CT', 31.6], ['70166', 'FOIL ROLL HEAVY DUTY 18 IN', '500 FT', 36.85],
  ['70181', 'TRASH LINER 55 GAL BLACK', '100 CT', 28.7],
];

const medical: Good[] = [
  ['MV-4410', 'Nitrile Exam Gloves, Powder-Free, Medium', 'BX', 9.85], ['MV-4411', 'Nitrile Exam Gloves, Powder-Free, Large', 'BX', 9.85], ['MV-2203', 'Syringe 10 mL Luer Lock, Sterile', 'BX', 18.4],
  ['MV-2207', 'Hypodermic Needle 22G x 1-1/2 in', 'BX', 11.25], ['CS-7781', 'Foley Catheter Tray 16 Fr, Silicone', 'EA', 22.6], ['CS-1096', 'IV Start Kit with Transparent Dressing', 'EA', 3.48],
  ['CS-1120', 'IV Administration Set, 15 Drop, 92 in', 'EA', 5.1], ['MV-3301', 'Gauze Sponge 4 x 4 in, 12 Ply, Sterile', 'BX', 7.95], ['MV-3318', 'Elastic Bandage 4 in x 5 yd, Self-Closure', 'EA', 1.86],
  ['MV-3340', 'Foam Dressing 4 x 4 in, Silicone Border', 'BX', 46.3], ['CS-5502', 'Isolation Gown, Yellow, Universal Size', 'CS', 58.9], ['CS-5510', 'Procedure Mask, Ear Loop, Level 3', 'BX', 8.2],
  ['CS-5527', 'Bouffant Cap 21 in, Blue', 'CS', 27.15], ['MV-6014', 'Blood Pressure Cuff, Reusable, Adult', 'EA', 34.75], ['MV-6031', 'Pulse Oximeter, Fingertip', 'EA', 52.4],
  ['MV-6090', 'Digital Thermometer, Oral, Fast Read', 'EA', 12.3], ['CS-8120', 'Sharps Container 5 Qt, Red', 'EA', 6.35], ['CS-8133', 'Biohazard Bag 24 x 32 in, Red', 'CS', 41.2],
  ['CS-9001', 'Suture 3-0 Nylon, 18 in, Reverse Cutting', 'BX', 68.5], ['CS-9044', 'Skin Stapler, 35 Wide, Disposable', 'EA', 14.9], ['CS-9102', 'Surgical Drape, Fenestrated, 18 x 26 in', 'BX', 37.6],
  ['MV-7002', 'Alcohol Prep Pad, Medium', 'BX', 2.95], ['MV-7015', 'Povidone-Iodine Solution 16 oz', 'EA', 8.75], ['MV-7033', 'Sterile Water for Irrigation 1000 mL', 'CS', 44.1],
  ['MV-7048', 'Lubricating Jelly, 5 g Packet', 'BX', 13.65], ['CS-4406', 'Oxygen Cannula, Adult, 7 ft Tubing', 'EA', 1.42], ['CS-4419', 'Nebulizer Kit with Mouthpiece', 'EA', 2.88],
  ['CS-4450', 'Suction Canister 1500 mL', 'EA', 4.15],
];

const law: Good[] = [
  ['L120', 'Review and analyze purchase agreement and disclosure schedules; prepare summary of open issues', 'HR', 425],
  ['A103', 'Draft and revise motion for summary judgment and supporting memorandum of law', 'HR', 385],
  ['A106', 'Telephone conference with client regarding settlement posture and next steps', 'HR', 425],
  ['A107', 'Correspondence with opposing counsel concerning deposition schedule', 'HR', 310],
  ['L310', 'Prepare responses and objections to second set of interrogatories', 'HR', 295],
  ['L330', 'Attend deposition of plant manager; prepare exhibits and outline', 'HR', 385],
  ['A102', 'Legal research on enforceability of non-compete provisions', 'HR', 265],
  ['A105', 'Conference with litigation team regarding trial preparation', 'HR', 310],
  ['L210', 'Prepare answer and affirmative defenses to amended complaint', 'HR', 385],
  ['L340', 'Review expert report and prepare outline for cross-examination', 'HR', 425],
  ['A104', 'Review lease amendments for the distribution center', 'HR', 295],
  ['A108', 'Attend meeting with county zoning staff on variance application', 'HR', 360],
  ['L190', 'Update privilege log and supervise document production', 'HR', 185],
  ['A110', 'Organize and index closing binders', 'HR', 145],
  ['L160', 'Revise settlement agreement and mutual release', 'HR', 385],
  ['A101', 'Prepare for and attend status conference before the court', 'HR', 425],
  ['L140', 'Review insurance coverage correspondence and tender of defense', 'HR', 310],
  ['L240', 'Draft reply brief in support of motion to dismiss counterclaims', 'HR', 360],
  ['L250', 'Prepare stipulated protective order and circulate for signature', 'HR', 265],
  ['L450', 'Prepare witness list and trial exhibit list', 'HR', 295],
];

const fasteners: Good[] = [
  ...sizes('HCS5C', 'HEX CAP SCREW GR 5 ZINC %', 'EA', [['1/4-20 X 1', '025100', 0.0842], ['3/8-16 X 1-1/2', '037150', 0.1915], ['1/2-13 X 2', '050200', 0.4462], ['1/2-13 X 3', '050300', 0.6128]]),
  ...sizes('FW', 'FLAT WASHER SAE ZINC %', 'EA', [['1/4', '025', 0.0214], ['3/8', '037', 0.0396], ['1/2', '050', 0.0785]]),
  ...sizes('NLK', 'NYLON INSERT LOCK NUT ZINC %', 'EA', [['1/4-20', '025', 0.0533], ['3/8-16', '037', 0.1128], ['1/2-13', '050', 0.2384]]),
  ['ANC3812', 'WEDGE ANCHOR ZINC 3/8 X 3-3/4', 'EA', 0.9425], ['ANC1255', 'WEDGE ANCHOR ZINC 1/2 X 5-1/2', 'EA', 1.685], ['TR3806', 'THREADED ROD ZINC 3/8-16 X 6 FT', 'EA', 4.35],
  ['DB1414', 'JOBBER DRILL BIT HSS 1/4 IN', 'EA', 2.18], ['CW4540', 'CUTOFF WHEEL 4-1/2 X .040 TYPE 1', 'EA', 1.94],
];

const goods: Pools['goods'] = {
  electrical, food, medical, law, fasteners,
  janitorial: [
    ['NIGHT', 'Nightly cleaning of offices, restrooms and break room', 'visit', 145], ['FLOOR', 'Strip and wax VCT flooring, main corridor', 'job', 680], ['WINDOW', 'Interior and exterior window cleaning', 'job', 385],
    ['CARPET', 'Carpet extraction, second floor suites', 'job', 412], ['DAYPTR', 'Day porter services', 'hour', 27.5], ['SUPPLY', 'Restroom paper and soap supplies', 'case', 38.9], ['PWASH', 'Pressure washing of loading dock and entry walks', 'job', 295],
  ],
  signs: [
    ['CHL-24', '24" face-lit channel letters, white LED, black returns', 'EA', 212], ['MON-FACE', 'Replacement polycarbonate face for monument sign, digitally printed', 'EA', 585], ['BAN-48', '4 x 8 ft vinyl banner, 13 oz, hemmed with grommets', 'EA', 118.5],
    ['ACM-3624', '36 x 24 in aluminum composite panel, full color print', 'EA', 74.25], ['INSTALL', 'Installation labor, two-person crew with bucket truck', 'HR', 185], ['PERMIT', 'City sign permit acquisition', 'EA', 240], ['VIN-DOOR', 'Cut vinyl door lettering, business hours', 'SET', 62],
    ['ADA-0808', 'ADA restroom sign with braille, 8 x 8 in', 'EA', 34.75],
  ],
  plumbing: [
    ['4021', '1/2 X 10 FT TYPE L COPPER TUBE HARD', 'ea', 31.42], ['4023', '3/4 X 10 FT TYPE L COPPER TUBE HARD', 'ea', 49.16], ['1180', '1/2 COPPER 90 ELBOW C X C', 'ea', 1.37], ['1184', '3/4 COPPER TEE C X C X C', 'ea', 4.62],
    ['7750', '3/4 FULL PORT BRASS BALL VALVE SWT', 'ea', 17.85], ['7752', '1 FULL PORT BRASS BALL VALVE THRD', 'ea', 28.4], ['3340', '4 X 10 FT SCH 40 PVC DWV PIPE', 'ea', 38.7], ['3351', '4 PVC DWV SANITARY TEE HUB', 'ea', 14.25],
    ['3366', '4 X 3 PVC DWV CLOSET FLANGE', 'ea', 9.94], ['5201', '50 GAL 40K NATURAL GAS WATER HEATER', 'ea', 742], ['5260', 'WATER HEATER STAND 18 IN', 'ea', 58.3], ['6114', 'ELONGATED 1.28 GPF TOILET BOWL WHITE', 'ea', 129.5],
    ['6119', '1.28 GPF TOILET TANK 12 RI WHITE', 'ea', 96.2], ['6530', 'SENSOR LAV FAUCET CHROME .5 GPM', 'ea', 318], ['8807', '3/8 X 12 BRAIDED SS FAUCET SUPPLY', 'ea', 6.15], ['8841', 'WAX RING WITH FLANGE', 'ea', 3.28], ['9015', 'PURPLE PRIMER 32 OZ', 'ea', 13.6],
  ],
  autoparts: [
    ['84-1297', 'BRAKE PAD SET CERAMIC FRT', 'EA', 54.99], ['48880121', 'BRAKE ROTOR FRONT', 'EA', 71.45], ['PH-8316', 'OIL FILTER SPIN-ON', 'EA', 6.89], ['CA-10755', 'AIR FILTER PANEL', 'EA', 18.25], ['5W30-SYN5', 'MOTOR OIL 5W30 SYN 5 QT', 'EA', 27.99],
    ['24F-780', 'BATTERY 24F 780 CCA', 'EA', 164.95], ['513214', 'WHEEL HUB ASSEMBLY', 'EA', 118.4], ['K060923', 'SERPENTINE BELT 6 RIB', 'EA', 31.2], ['AC-DEX50', 'ANTIFREEZE DEXCOOL 50/50 GAL', 'EA', 14.79], ['SP-514', 'SPARK PLUG IRIDIUM', 'EA', 10.49],
    ['TR-618', 'TIE ROD END OUTER', 'EA', 38.15], ['WB-22HD', 'WIPER BLADE 22 IN BEAM', 'EA', 19.99], ['BC-14', 'BRAKE CLEANER 14 OZ', 'EA', 4.59], ['ALT-8250', 'ALTERNATOR REMAN 150A', 'EA', 219],
  ],
  hvac: [
    ['1', 'Furnish and install one (1) 5-ton packaged rooftop unit on existing curb, including crane service, gas piping reconnection, electrical whip and start-up', 'LS', 9850], ['2', 'Replace failed condenser fan motor and run capacitor on RTU-3; test amperage and verify head pressure', 'LS', 685],
    ['3', 'Semi-annual preventive maintenance on six rooftop units: coils cleaned, belts and filters replaced, condensate drains flushed', 'LS', 1140], ['4', 'Locate and repair refrigerant leak at evaporator coil, pressure test with nitrogen, evacuate and recharge with 11 lb of R-410A', 'LS', 1485],
    ['5', 'Install two programmable thermostats with remote sensors in the conference wing', 'LS', 620], ['6', 'Fabricate and install supply duct extension to new packing office, including two diffusers and balancing', 'LS', 2375],
    ['7', 'After-hours emergency service call, no heat in warehouse; replaced ignitor and flame sensor', 'LS', 540],
  ],
  utility: [['E1', 'Basic Service Charge', 'EA', 48], ['E2', 'Energy Charge', 'KWH', 0.09], ['E3', 'Demand Charge', 'KW', 9.4], ['E4', 'Wholesale Power Cost Adjustment', 'KWH', 0.01]],
  telecom: [
    ['FIB500', 'Dedicated Fiber Internet 500 Mbps', 'EA', 495], ['VOIPS', 'Hosted Voice Seat, Standard', 'EA', 19.95], ['VOIPE', 'Hosted Voice Seat, Executive', 'EA', 27.95], ['DID20', 'Direct Inward Dial Numbers, Block of 20', 'EA', 12], ['SIPTR', 'SIP Trunk Channel', 'EA', 16.5],
    ['STATIC', 'Static IP Block /29', 'EA', 24.99], ['MANFW', 'Managed Firewall Service', 'EA', 149], ['ROUTR', 'Router Rental', 'EA', 15], ['TOLLF', 'Toll Free Number', 'EA', 4.5], ['FAXSV', 'Cloud Fax Line', 'EA', 11.95], ['CAMRA', 'Cloud Camera License', 'EA', 8.75], ['WIFIA', 'Managed Wi-Fi Access Point', 'EA', 22],
  ],
  staffing: [
    ['R1', 'Forklift Operator - Duarte, Miguel', 'HR', 31.85], ['R2', 'Warehouse Associate - Pruitt, Dana', 'HR', 26.4], ['R3', 'Warehouse Associate - Okafor, Chidi', 'HR', 26.4], ['R4', 'Machine Operator II - Lindgren, Carla', 'HR', 34.1], ['R5', 'Quality Inspector - Vang, Tou', 'HR', 36.75],
    ['R6', 'Administrative Assistant - Bell, Renee', 'HR', 33.2], ['R7', 'Shipping Clerk - Hatcher, Lonnie', 'HR', 28.95], ['R8', 'Maintenance Technician - Sobczak, Peter', 'HR', 47.6], ['R9', 'Picker/Packer - Ramos, Yesenia', 'HR', 25.1],
  ],
  beverage: [
    ['20417', 'Cola 12 oz Can', '24 PK', 13.85], ['20422', 'Diet Cola 12 oz Can', '24 PK', 13.85], ['20519', 'Ginger Ale 12 oz Can', '24 PK', 14.2], ['20644', 'Lemon Lime 20 oz PET', '24 PK', 25.6], ['21003', 'Spring Water 16.9 oz', '24 PK', 6.45], ['21018', 'Sparkling Water Lime 12 oz', '24 PK', 11.9],
    ['21240', 'Cold Brew Coffee 11 oz', '12 PK', 26.4], ['21377', 'Energy Drink Original 16 oz', '24 PK', 41.75], ['21381', 'Energy Drink Zero 16 oz', '24 PK', 41.75], ['22050', 'Orange Juice 15.2 oz', '12 PK', 19.35], ['22061', 'Apple Juice 10 oz', '24 PK', 17.8], ['22190', 'Sweet Tea 18.5 oz', '12 PK', 14.95],
    ['23011', 'Fountain Syrup Cola', '5 GAL', 92.5], ['23044', 'Fountain Syrup Root Beer', '5 GAL', 92.5],
  ],
  printing: [
    ['P1', 'Product catalog, 32 pages plus cover, 8.5 x 11, 4/4 process, 80# gloss text, saddle stitched', 'EA', 1.84], ['P2', 'Tri-fold brochure, 8.5 x 11 flat, 4/4 with bleed, 100# gloss text, folded and boxed in 250s', 'EA', 0.22], ['P3', 'Business cards, 16 pt matte cover, 4/4, six names', 'EA', 0.12],
    ['P4', 'Postcards, 6 x 9, 4/1, 14 pt coated, addressed from customer list and delivered to the post office', 'EA', 0.19], ['P5', 'Letterhead, 8.5 x 11, 2/0, 70# uncoated white wove', 'EA', 0.14], ['P6', '#10 window envelopes, 1/0 black', 'EA', 0.09],
    ['P7', 'Presentation folders, 9 x 12, two pockets, 4/0 plus soft touch laminate', 'EA', 2.35], ['P8', 'Design and prepress corrections, per marked proof', 'EA', 85],
  ],
  rental: [
    ['044-1187', '19 ft Electric Scissor Lift', 'WK', 265], ['062-2040', '45 ft Articulating Boom Lift, Diesel', 'WK', 1085], ['071-0093', 'Skid Steer Loader, 2,000 lb', 'WK', 925], ['033-0418', 'Towable Air Compressor, 185 CFM', 'WK', 395], ['080-3321', 'Light Tower, Towable, 6 kW', 'WK', 310],
    ['015-0772', 'Plate Compactor, 3,000 lb', 'WK', 240], ['057-1156', 'Telehandler, 8,000 lb, 42 ft', 'WK', 1460], ['021-0610', 'Trash Pump, 3 in, with Hoses', 'WK', 215], ['090-0044', 'Generator, 25 kVA, Towable', 'WK', 560],
  ],
  it: [
    ['LTP-14G5-I7', '14" Business Laptop, Core i7, 16 GB, 512 GB SSD', 'EA', 1189], ['MON-27QHD', '27" QHD Monitor with USB-C Dock', 'EA', 318.5], ['SW-48POE', '48-Port Gigabit PoE+ Managed Switch', 'EA', 2140], ['AP-AX6-PRO', 'Wi-Fi 6 Access Point, Ceiling Mount', 'EA', 412],
    ['UPS-1500R', 'Rack UPS 1500VA, 2U, with Network Card', 'EA', 845], ['LIC-M365-BP', 'Productivity Suite Business License, 1 Year', 'EA', 264], ['LIC-EDR-1Y', 'Endpoint Protection License, 1 Year', 'EA', 48.6], ['CBL-C6-07B', 'Cat6 Patch Cable, 7 ft, Blue', 'EA', 3.95], ['SVC-DEPLOY', 'On-Site Deployment Services, per Hour', 'HR', 145], ['HDS-USB-DUO', 'USB Headset, Dual Ear, Noise Canceling', 'EA', 79.9],
  ],
  design: [
    ['D1', 'Brand identity: logo refinement, color and type system, usage guide', 'LS', 4800], ['D2', 'Website design, home page and five interior templates', 'LS', 7200], ['D3', 'Packaging design for three retail cartons', 'LS', 3650], ['D4', 'Art direction and retouching for product photography', 'LS', 1850], ['D5', 'Trade show booth graphics, 10 x 20 ft', 'LS', 2400], ['D6', 'Annual report layout, 28 pages', 'LS', 5100],
  ],
  engineering: [
    ['100', 'Project Management', 'LS', 18500], ['110', 'Field Survey and Base Mapping', 'LS', 24200], ['120', 'Geotechnical Investigation', 'LS', 31750], ['200', 'Schematic Design', 'LS', 42000], ['210', 'Design Development', 'LS', 56800], ['300', 'Construction Documents', 'LS', 88400], ['310', 'Permitting and Agency Coordination', 'LS', 21300], ['400', 'Bid Phase Services', 'LS', 9600], ['500', 'Construction Administration', 'LS', 47500],
  ],
  trucking: [
    ['LH', 'Line haul, dry van, 53 ft', 'MI', 2.45], ['FSC', 'Fuel surcharge', 'MI', 0.52], ['LFT', 'Liftgate service at delivery', 'EA', 85], ['DET', 'Detention at shipper', 'HR', 65], ['STP', 'Additional stop', 'EA', 125], ['RES', 'Limited access delivery', 'EA', 95], ['LMP', 'Lumper reimbursement', 'EA', 210],
  ],
  uniform: [
    ['1042', 'SHIRT WORK L/S NAVY', 'EA', 0.62], ['1077', 'PANT WORK CHARCOAL', 'EA', 0.68], ['1130', 'COVERALL HI-VIS', 'EA', 1.14], ['1215', 'JACKET LINED NAVY', 'EA', 1.05], ['3004', 'MAT 4X6 CHARCOAL', 'EA', 6.85], ['3010', 'MAT 3X10 CHARCOAL', 'EA', 8.4], ['3302', 'SHOP TOWEL RED', 'EA', 0.11],
    ['3340', 'DUST MOP 36 IN', 'EA', 2.25], ['3415', 'APRON BIB WHITE', 'EA', 0.45], ['5120', 'HAND SOAP FOAM REFILL', 'EA', 14.75], ['5131', 'AIR FRESHENER SERVICE', 'EA', 7.2], ['5170', 'PAPER TOWEL ROLL 6/CS', 'CS', 41.3],
  ],
  chemical: [
    ['10004418', 'Sodium Hypochlorite 12.5%, 55 gal drum', 'DR', 148.5], ['10004502', 'Caustic Soda Liquid 50%, 275 gal tote', 'TO', 892], ['10005127', 'Citric Acid Anhydrous, 50 lb bag', 'BG', 61.3], ['10005240', 'Isopropyl Alcohol 99%, 55 gal drum', 'DR', 512], ['10006011', 'Propylene Glycol USP, 275 gal tote', 'TO', 2380],
    ['10006198', 'Hydrogen Peroxide 35%, 55 gal drum', 'DR', 276], ['10007355', 'Defoamer, Silicone, 5 gal pail', 'PL', 118.2], ['10007410', 'Phosphoric Acid 75%, 15 gal carboy', 'CB', 134], ['10008844', 'Sodium Bicarbonate, 50 lb bag', 'BG', 18.65], ['10009020', 'Boiler Water Treatment BW-210, 30 gal drum', 'DR', 398],
  ],
  security: [
    ['MON-FIRE', 'Fire alarm monitoring', 'MO', 42], ['MON-BURG', 'Burglar alarm monitoring', 'MO', 34.5], ['CELL-BU', 'Cellular backup communicator', 'MO', 15], ['ACC-CLD', 'Cloud access control, per door', 'MO', 12.5], ['VID-CLD', 'Cloud video storage, per camera', 'MO', 9.75], ['INSP-AN', 'Annual fire alarm inspection', 'EA', 465], ['SVC-CAL', 'Service call, replaced keypad', 'EA', 189],
  ],
  pest: [
    ['GPC', 'General pest control, interior and exterior perimeter', 'EA', 95], ['ROD', 'Rodent bait station service', 'EA', 8.5], ['TERM', 'Termite monitoring station inspection', 'EA', 145], ['MOSQ', 'Mosquito treatment of retention pond area', 'EA', 120], ['FLY', 'Fly light bulb and glue board replacement', 'EA', 32.4], ['BED', 'Canine bed bug inspection, guest rooms', 'EA', 22],
  ],
  waste: [
    ['FL8', '8 Yd Front Load, Trash, 2x Weekly', 'EA', 284.6], ['FL6R', '6 Yd Front Load, Recycling, 1x Weekly', 'EA', 142.15], ['RO30', '30 Yd Roll Off Haul', 'EA', 245], ['RO40', '40 Yd Roll Off Haul', 'EA', 285], ['DISP', 'Disposal, per Ton', 'TN', 58.4], ['RENT', 'Container Rental', 'EA', 75], ['EXTRA', 'Extra Pickup', 'EA', 65], ['CMPR', 'Compactor Rental', 'EA', 415], ['CONT', 'Contamination Charge', 'EA', 50],
  ],
  packaging: [
    ['RSC-121212', 'Corrugated Box 12 x 12 x 12, 32 ECT', 'BDL', 24.75], ['RSC-181412', 'Corrugated Box 18 x 14 x 12, 32 ECT', 'BDL', 31.4], ['TAPE-2110', 'Carton Sealing Tape 2 in x 110 yd, Clear', 'CS', 68.9], ['STR-1880', 'Hand Stretch Wrap 18 in x 1500 ft, 80 Ga', 'CS', 47.25], ['BUB-4812', 'Bubble Roll 48 in x 250 ft, 1/2 in', 'RL', 39.6],
    ['PLY-0609', 'Poly Mailer 6 x 9 in, White', 'CS', 52.3], ['EDG-2240', 'Edge Protector 2 x 2 x 40 in', 'BDL', 33.85], ['LBL-4X6', 'Direct Thermal Label 4 x 6, Roll of 250', 'RL', 6.95], ['PAD-2424', 'Chipboard Pad 24 x 24', 'BDL', 28.1],
  ],
  lab: [
    ['AS-50120', 'Erlenmeyer Flask 250 mL, Borosilicate', 'PK', 44.2], ['AS-50188', 'Serological Pipet 10 mL, Sterile', 'CS', 96.5], ['AS-61204', 'Microcentrifuge Tube 1.5 mL, Clear', 'PK', 21.85], ['AS-61377', 'PCR Plate 96 Well, Low Profile', 'PK', 87.3], ['AS-70031', 'pH Buffer Kit 4.01, 7.00, 10.01', 'EA', 36.75], ['AS-70515', 'Agarose, Molecular Biology Grade, 500 g', 'EA', 312],
    ['AS-82010', 'Syringe Filter 0.22 um PES, 33 mm', 'PK', 118.4], ['AS-90140', 'Magnetic Stir Bar Set, PTFE', 'EA', 27.6],
  ],
  lumber: [
    ['208SPF2', '2 x 8 x 16 SPF #2 & Better KD', 'PC', 14.85], ['206PT12', '2 x 6 x 12 Pressure Treated #2', 'PC', 11.6], ['OSB716', '7/16 OSB Sheathing 4 x 8', 'SH', 13.95], ['PLY34CDX', '3/4 CDX Plywood 4 x 8', 'SH', 42.3], ['LVL11178', '1-3/4 x 11-7/8 LVL, 24 ft', 'PC', 168.5], ['GYP58X', '5/8 Type X Gypsum Board 4 x 12', 'SH', 19.4],
    ['TJI0912', '9-1/2 in I-Joist, 20 ft', 'PC', 58.75], ['HWR910', 'House Wrap 9 x 100 ft Roll', 'RL', 96.2], ['HGR210', 'Joist Hanger 2 x 10, Galvanized', 'EA', 2.15], ['NAIL16D', '16d Framing Nails, 50 lb Box', 'BX', 64.9], ['DR3068', 'Hollow Metal Door 3-0 x 6-8 with Frame', 'EA', 348],
  ],
  office: [
    ['DM20118', 'Copy Paper, 8.5 x 11, 20 lb, 10 Reams', 'CT', 46.99], ['DM31540', 'Ballpoint Pen, Medium, Black, Dozen', 'DZ', 8.45], ['DM31877', 'Gel Pen, 0.7 mm, Blue, Dozen', 'DZ', 16.2], ['DM40022', 'Hanging File Folders, Letter, Box of 25', 'BX', 14.75], ['DM52210', 'Toner Cartridge 58X, Black, High Yield', 'EA', 189.99], ['DM60317', 'Mesh Back Task Chair, Black', 'EA', 219], ['DM60944', 'Height Adjustable Desk, 60 x 30', 'EA', 489], ['DM71105', 'Dry Erase Markers, Assorted, Set of 8', 'ST', 9.35], ['DM74400', 'Storage Boxes, Letter/Legal, Carton of 12', 'CT', 38.6],
  ],
  machining: [
    ['HX-20418-B', 'Bracket, Mounting, 6061-T6, Anodized', 'EA', 27.85], ['HX-20533-A', 'Shaft, Drive, 4140, 1.250 Dia x 14.5', 'EA', 96.4], ['HX-20610-C', 'Housing, Bearing, Cast Iron, Bored', 'EA', 184.25], ['HX-21002-A', 'Spacer, 303 SS, .500 OD x .750', 'EA', 3.62], ['HX-21177-D', 'Plate, Adapter, A36, Blanchard Ground', 'EA', 142], ['HX-21340-A', 'Bushing, Flanged, Bronze 660', 'EA', 18.9], ['HX-22051-B', 'Manifold, Hydraulic, 6 Port, 6061-T6', 'EA', 418], ['SETUP', 'Setup Charge, First Article', 'EA', 275],
  ],
};

/** Everything here is made up. None of it is part of the sets the reader is tuned on. */
export const pools: Pools = {
  suppliers: [
    { name: 'Brightledge Building Services LLC', domain: 'brightledgeservices.com', goods: 'janitorial' },
    { name: 'Tidewell Janitorial Co.', domain: 'tidewelljanitorial.com', goods: 'janitorial' },
    { name: 'Harrowgate Sign & Lighting, Inc.', domain: 'harrowgatesign.com', goods: 'signs' },
    { name: 'Copperline Falls Electric Supply Co.', domain: 'copperlinefalls.com', goods: 'electrical' },
    { name: 'Voss & Tamarack Electrical Wholesale, Inc.', domain: 'vosstamarack.com', goods: 'electrical' },
    { name: 'Quillhaven Plumbing Supply, Inc.', domain: 'quillhavensupply.com', goods: 'plumbing' },
    { name: 'Pipestem Valley Supply Co.', domain: 'pipestemvalley.com', goods: 'plumbing' },
    { name: 'Redmarrow Auto Parts', domain: 'redmarrowparts.com', goods: 'autoparts' },
    { name: 'Kessler Junction Auto & Truck Supply', domain: 'kesslerjunction.com', goods: 'autoparts' },
    { name: 'Fennimore Ridge Heating & Air, LLC', domain: 'fennimoreridgehvac.com', goods: 'hvac' },
    { name: 'Dunmorrow Mechanical Contractors, Inc.', domain: 'dunmorrowmech.com', goods: 'hvac' },
    { name: 'Sable Creek Electric Cooperative', domain: 'sablecreekelectric.com', goods: 'utility' },
    { name: 'Larkmoor Light & Power Company', domain: 'larkmoorpower.com', goods: 'utility' },
    { name: 'Nimbrel Communications, LLC', domain: 'nimbrelcom.com', goods: 'telecom' },
    { name: 'Halvern Telecom Inc.', domain: 'halverntelecom.com', goods: 'telecom' },
    { name: 'Ardenwick Staffing Group, Inc.', domain: 'ardenwickstaffing.com', goods: 'staffing' },
    { name: 'Crewmark Labor Solutions LLC', domain: 'crewmarklabor.com', goods: 'staffing' },
    { name: 'Merivale Medical Supply, Inc.', domain: 'merivalemedical.com', goods: 'medical' },
    { name: 'Corvane Surgical Products LLC', domain: 'corvanesurgical.com', goods: 'medical' },
    { name: 'Hollisfield Provisions Co.', domain: 'hollisfieldprovisions.com', goods: 'food' },
    { name: 'Three Larks Foodservice, Inc.', domain: 'threelarksfoods.com', goods: 'food' },
    { name: 'Bexley Hollow Beverage Distributors, LLC', domain: 'bexleyhollowbev.com', goods: 'beverage' },
    { name: 'Tannersport Beverage Co.', domain: 'tannersportbeverage.com', goods: 'beverage' },
    { name: 'Pressmoor Printing & Mailing', domain: 'pressmoorprint.com', goods: 'printing' },
    { name: 'Inkwell & Vane Printers, Inc.', domain: 'inkwellvane.com', goods: 'printing' },
    { name: 'Graniteer Equipment Rentals, Inc.', domain: 'graniteerrentals.com', goods: 'rental' },
    { name: 'Bulwark Hill Rental & Supply', domain: 'bulwarkhillrental.com', goods: 'rental' },
    { name: 'Cendry Technology Partners, LLC', domain: 'cendrytech.com', goods: 'it' },
    { name: 'Northquay Systems Inc.', domain: 'northquaysystems.com', goods: 'it' },
    { name: 'Ashcombe, Pruett & Lindqvist LLP', domain: 'aplcounsel.com', goods: 'law' },
    { name: 'Wexcombe Marlow PLLC', domain: 'wexcombemarlow.com', goods: 'law' },
    { name: 'Studio Halfmoon Pine', domain: 'halfmoonpine.com', goods: 'design' },
    { name: 'Ochre & Finch Design Co.', domain: 'ochreandfinch.com', goods: 'design' },
    { name: 'Talbridge Consulting Engineers, P.C.', domain: 'talbridgepc.com', goods: 'engineering' },
    { name: 'Kestlewood Civil & Geotechnical, Inc.', domain: 'kestlewoodcivil.com', goods: 'engineering' },
    { name: 'Ironquill Freight Lines, Inc.', domain: 'ironquillfreight.com', goods: 'trucking' },
    { name: 'Dustrunner Transport LLC', domain: 'dustrunnertransport.com', goods: 'trucking' },
    { name: 'Pembrey Uniform Rental', domain: 'pembreyuniform.com', goods: 'uniform' },
    { name: 'Crispwell Linen & Uniform Service, Inc.', domain: 'crispwelllinen.com', goods: 'uniform' },
    { name: 'Valtreon Chemical Corporation', domain: 'valtreonchem.com', goods: 'chemical' },
    { name: 'Ostrander Bay Specialty Chemicals Inc.', domain: 'ostranderbaychem.com', goods: 'chemical' },
    { name: 'Watchkeep Alarm & Monitoring, Inc.', domain: 'watchkeepalarm.com', goods: 'security' },
    { name: 'Burrow & Barn Pest Control', domain: 'burrowandbarn.com', goods: 'pest' },
    { name: 'Marlpit Disposal Services, Inc.', domain: 'marlpitdisposal.com', goods: 'waste' },
    { name: 'Cinder Gap Hauling & Recycling LLC', domain: 'cindergaphauling.com', goods: 'waste' },
    { name: 'Foldwright Corrugated & Packaging, Inc.', domain: 'foldwrightpkg.com', goods: 'packaging' },
    { name: 'Cartonelle Packaging Supply', domain: 'cartonellesupply.com', goods: 'packaging' },
    { name: 'Boltmere Fastener & Tool Co.', domain: 'boltmerefastener.com', goods: 'fasteners' },
    { name: 'Aldercote Scientific, Inc.', domain: 'aldercotescientific.com', goods: 'lab' },
    { name: 'Cedar Notch Lumber & Millwork, Inc.', domain: 'cedarnotchlumber.com', goods: 'lumber' },
    { name: 'Timberlost Building Materials', domain: 'timberlostmaterials.com', goods: 'lumber' },
    { name: 'Deskmoor Office Products, Inc.', domain: 'deskmooroffice.com', goods: 'office' },
    { name: 'Hexford Precision Machining, LLC', domain: 'hexfordprecision.com', goods: 'machining' },
  ],
  buyers: [
    'Halloran Creek Manufacturing, Inc.', 'Summerfold Senior Living LLC', 'Ravensbourne Foods Corporation', 'Oxbow Mill Furniture Co.', 'Calloway & Strand Hotels LLC', 'Northfork Aerospace Components, Inc.', 'Greymark Logistics Group', 'Desert Plume Medical Center',
    'Eastlake Harbor Properties, LP', 'Mossgrove Brewing Company', 'Hartwell Pike Construction, Inc.', 'Silver Ibis Hospitality Group, LLC', 'Cobalt Range Plastics Corp.', 'Farrow & Teal Retail, Inc.', 'Whitcomb Lane Academy',
  ],
  goods,
  streets: ['Industrial Pkwy', 'N. Foundry St', 'Commerce Dr, Suite 200', 'Old Mill Rd', 'W. 14th Street', 'Quarry Ridge Rd', 'Depot Ave', 'S. Harbor Blvd', 'County Road 9', 'Enterprise Ct', 'E. Lincoln Ave', 'Railhead Way, Bldg C', 'Tannery Row', 'Airport Rd', 'State Route 31 N'],
  places: [
    ['Toledo', 'OH', '43604', '419'], ['Tulsa', 'OK', '74103', '918'], ['Boise', 'ID', '83702', '208'], ['Chattanooga', 'TN', '37402', '423'], ['Spokane', 'WA', '99201', '509'], ['Des Moines', 'IA', '50309', '515'], ['Mobile', 'AL', '36602', '251'], ['Worcester', 'MA', '01608', '508'],
    ['Fresno', 'CA', '93721', '559'], ['Greenville', 'SC', '29601', '864'], ['Fort Wayne', 'IN', '46802', '260'], ['Amarillo', 'TX', '79101', '806'], ['Rochester', 'NY', '14604', '585'], ['Grand Rapids', 'MI', '49503', '616'], ['Baton Rouge', 'LA', '70801', '225'], ['Reno', 'NV', '89501', '775'],
    ['Fort Collins', 'CO', '80524', '970'], ['Allentown', 'PA', '18101', '610'], ['Macon', 'GA', '31201', '478'], ['Springfield', 'MO', '65806', '417'], ['Green Bay', 'WI', '54301', '920'], ['Wilmington', 'NC', '28401', '910'], ['Lakeland', 'FL', '33801', '863'], ['Kansas City', 'KS', '66101', '913'],
  ],
  banks: ['First Larkspur Bank, N.A.', 'Prairie Anchor National Bank', 'Granite Lantern Bank', 'Bank of Copper Hollow', 'Lakeshore Mutual Savings Bank', 'Union Ferry Bank & Trust', 'Tallgrass Community Bank'],
};
